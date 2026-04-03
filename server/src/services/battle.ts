import { Server, Socket } from 'socket.io';
import { RedisClientType } from 'redis';
import { JudgeService, Verdict } from './judgeService';
import { UserService } from './userService';
import { AchievementService } from './achievementService';

interface BattleState {
  player1Id: string;
  player2Id: string;
  problemId: string;
  hp1: number;
  hp2: number;
  startTimestamp: number;
  status: 'WAITING' | 'COUNTDOWN' | 'ACTIVE' | 'JUDGING' | 'ENDED';
  sub1Count: number;
  sub2Count: number;
  matchId?: string;
  timeLimitSeconds?: number;
  lastHeartbeat?: number;
  // Track total damage dealt per player for the 70-cap rule (Case 9)
  totalDamage1?: number;
  totalDamage2?: number;
}

const INITIAL_HP = 500;
const MAX_DAMAGE_PER_PLAYER = 70; // Case 9: cap from same player across all submissions
const JUDGE_TIMEOUT_MS = 30_000; // Case 13: 30s global judge timeout

export class BattleService {
  private io: Server;
  private redis: RedisClientType;
  private socketRegistry: Map<string, Socket>;

  constructor(io: Server, redis: RedisClientType, socketRegistry: Map<string, Socket>) {
    this.io = io;
    this.redis = redis;
    this.socketRegistry = socketRegistry;
  }

  /** Public accessor used by spell handler in index.ts */
  async getBattleStatePublic(roomId: string): Promise<BattleState | null> {
    return this.getBattleState(roomId);
  }

  /** Check for orphaned battles on server startup */
  async checkOrphanedBattles(): Promise<void> {
    try {
      const battleKeys = await this.redis.keys('battle:*');
      const now = Date.now();
      const heartbeatTimeout = 2 * 60 * 1000;

      for (const key of battleKeys) {
        const battleState = await this.redis.get(key);
        if (battleState) {
          const battle = JSON.parse(battleState) as BattleState;
          if (
            battle.status === 'ACTIVE' &&
            battle.lastHeartbeat &&
            now - battle.lastHeartbeat > heartbeatTimeout
          ) {
            console.log(`[Recovery] Found orphaned battle: ${key.replace('battle:', '')}`);
            battle.hp1 = 0;
            battle.hp2 = 0;
            battle.status = 'ENDED';
            await this.saveBattleState(key.replace('battle:', ''), battle);

            const socket1 = this.socketRegistry.get(battle.player1Id);
            const socket2 = this.socketRegistry.get(battle.player2Id);
            const notification = { reason: 'server_crash', message: 'Battle ended due to server restart' };
            if (socket1) socket1.emit('battle:crash_recovery', notification);
            if (socket2) socket2.emit('battle:crash_recovery', notification);
          }
        }
      }
      console.log(`[Recovery] Checked ${battleKeys.length} battles for orphaned states`);
    } catch (error) {
      console.error('[Recovery] Error checking orphaned battles:', error);
    }
  }

  /** Get test cases for a battle's problem (used for hint spells) */
  async getPuzzleTestCases(roomId: string): Promise<Array<{ input: string; expectedOutput: string }>> {
    const state = await this.getBattleState(roomId);
    if (!state) return [];
    try {
      const { prisma } = await import('../lib/prisma');
      const problem = await prisma.problem.findUnique({
        where: { id: state.problemId },
        select: { testCases: true },
      });
      const tcs = (problem?.testCases as unknown as any[]) || [];
      return tcs.map((tc: any) => ({ input: tc.input, expectedOutput: tc.expectedOutput }));
    } catch {
      return [];
    }
  }

  // ════════════════════════════════════════════════════════════════════════════
  //  HANDLE SUBMIT — All 13 Cases
  // ════════════════════════════════════════════════════════════════════════════
  async handleSubmit(
    socket: Socket,
    data: { code: string; languageId?: number; language?: number; roomId: string; userId: string }
  ): Promise<void> {
    const { code, roomId, userId } = data;
    const languageId: number = (data.languageId ?? data.language ?? 63) as number;

    try {
      // ── Case 10: Empty editor guard (server-side backup) ──────────────────
      if (!code || code.trim() === '') {
        socket.emit('submit:error', { code: 'EMPTY_CODE', message: 'Write some code first!' });
        return;
      }

      // ── Step 1: Ack immediately ───────────────────────────────────────────
      socket.emit('submit:received', { timestamp: Date.now() });

      // ── Step 2: Validate room + status ───────────────────────────────────
      const battleState = await this.getBattleState(roomId);

      // ── Case 11: Submit after battle ends ─────────────────────────────────
      if (battleState?.status === 'ENDED') {
        socket.emit('submit:error', { code: 'BATTLE_ENDED', message: 'Battle has already ended.' });
        return;
      }

      if (!battleState || battleState.status !== 'ACTIVE') {
        socket.emit('submit:error', { code: 'NOT_ACTIVE', message: 'Battle not active.' });
        return;
      }
      if (!this.isPlayerInBattle(userId, battleState)) {
        socket.emit('submit:error', { code: 'NOT_IN_BATTLE', message: 'Not in this battle.' });
        return;
      }

      const isPlayer1 = battleState.player1Id === userId;

      // ── Step 3: Cooldown check (Redis NX lock) ────────────────────────────
      const lockKey = `lock:submit:${roomId}:${userId}`;
      const lock = await this.redis.set(lockKey, '1', { NX: true, EX: 8 });
      if (!lock) {
        const ttl = await (this.redis as any).ttl(lockKey);
        socket.emit('submit:cooldown', { retryIn: ttl > 0 ? ttl : 8 });
        return;
      }

      // ── Step 4: Security scan ─────────────────────────────────────────────
      // ── Case 12: Forbidden pattern ────────────────────────────────────────
      const blocked = this.scanForForbiddenPatterns(code, languageId);
      if (blocked) {
        await this.redis.del(lockKey); // refund cooldown
        console.warn(`[Moderation] Forbidden pattern "${blocked}" submitted by userId=${userId} in room=${roomId}`);
        socket.emit('submit:error', {
          code: 'FORBIDDEN_PATTERN',
          message: `Forbidden function detected: ${blocked}`,
        });
        return;
      }

      // ── Step 5: Notify opponent ───────────────────────────────────────────
      socket.to(roomId).emit('opponent:submitted', { submittedAt: Date.now() });

      if (isPlayer1) battleState.sub1Count++;
      else battleState.sub2Count++;

      socket.to(roomId).emit('battle:opponent_activity', {
        submissionCount: isPlayer1 ? battleState.sub1Count : battleState.sub2Count,
      });

      // ── Fetch problem data ────────────────────────────────────────────────
      const { problem, testCases } = await this.getProblemData(battleState.problemId);
      if (!problem || testCases.length === 0) {
        socket.emit('submit:error', { code: 'NO_PROBLEM', message: 'Problem data not found.' });
        await this.redis.del(lockKey);
        return;
      }

      const totalTests = testCases.length;
      socket.emit('submit:judging', { currentTest: 1, totalTests, message: 'Running test cases...' });

      // ── Step 6: Judge with timeout guard (Case 13) ────────────────────────
      let judgeSummary;
      try {
        judgeSummary = await Promise.race([
          JudgeService.judgeWithProgress(
            code,
            languageId,
            testCases,
            (current: number, total: number) => {
              socket.emit('submit:judging', { currentTest: current, totalTests: total });
            }
          ),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('JUDGE_TIMEOUT')), JUDGE_TIMEOUT_MS)
          ),
        ]);
      } catch (err: any) {
        // ── Case 13: Judge unreachable / timeout ──────────────────────────
        if (err.message === 'JUDGE_TIMEOUT') {
          await this.redis.del(lockKey); // refund cooldown
          socket.emit('submit:judge_timeout', {
            message: 'Execution service unavailable — your submit was not counted.',
          });
          return;
        }
        throw err;
      }

      const { overallVerdict, passedTests, firstFailingTest } = judgeSummary;
      const allPassed = passedTests === judgeSummary.totalTests;

      // ── Case 5: Compile error — refund cooldown, no damage ────────────────
      if (overallVerdict === 'CE') {
        await this.redis.del(lockKey); // refund cooldown for CE
        socket.emit('submit:result', {
          verdict: 'CE',
          passed: false,
          passedTests: 0,
          totalTests,
          damage: 0,
          error: firstFailingTest?.error,
          lineNumber: firstFailingTest?.lineNumber,
          results: judgeSummary.results.map(r => ({
            passed: r.passed,
            verdict: r.verdict,
            runtimeMs: r.runtimeMs,
            error: r.error,
          })),
        });
        return;
      }

      // ── Step 7: First-solve check (atomic) ───────────────────────────────
      let isFirstSolve = false;
      // ── Case 9: Already solved (resubmit after all-pass) ─────────────────
      const alreadySolvedKey = `solved:${roomId}:${userId}`;
      const alreadySolved = await this.redis.get(alreadySolvedKey);

      if (allPassed) {
        const claimed = await this.redis.set(`firstsolve:${roomId}`, userId, { NX: true });
        isFirstSolve = claimed !== null;
        // Mark this player as having solved
        await this.redis.setEx(alreadySolvedKey, 7200, '1');
      }

      // ── Step 8: Calculate damage ──────────────────────────────────────────
      const elapsedMs = Date.now() - battleState.startTimestamp;
      const timeLimitMs = (problem.timeLimitMs || 300000);

      const { damage: rawDamage, breakdown } = this.calculateDamage(
        judgeSummary, elapsedMs, timeLimitMs, problem.p50RuntimeMs || 1000, isFirstSolve
      );
      let damage = rawDamage;

      // ── Case 9: Resubmit after already solving ────────────────────────────
      if (allPassed && alreadySolved) {
        damage = Math.min(damage, 10); // small efficiency re-improvement bonus
      }

      // Enforce per-player 70-damage cap across all submissions
      const totalDamageKey = isPlayer1 ? 'totalDamage1' : 'totalDamage2';
      const playerTotalDamage = (battleState[totalDamageKey] as number) ?? 0;
      const remainingCap = Math.max(0, MAX_DAMAGE_PER_PLAYER - playerTotalDamage);
      damage = Math.min(damage, remainingCap);
      (battleState[totalDamageKey] as any) = playerTotalDamage + damage;

      // ── Step 9: Apply damage ──────────────────────────────────────────────
      if (damage > 0) {
        if (isPlayer1) battleState.hp2 = Math.max(0, battleState.hp2 - damage);
        else battleState.hp1 = Math.max(0, battleState.hp1 - damage);
      }

      battleState.status = 'ACTIVE';
      await this.saveBattleState(roomId, battleState);

      const attacker = await UserService.getUserById(userId);
      const attackerName = attacker?.username || 'Unknown';
      const submissionCount = isPlayer1 ? battleState.sub1Count : battleState.sub2Count;
      const newOpponentHP = isPlayer1 ? battleState.hp2 : battleState.hp1;

      // Collect hidden test summary for partial pass UI (Case 3)
      const hiddenTotal = testCases.filter(tc => tc.isHidden).length;
      const hiddenPassed = judgeSummary.results
        .filter((r, i) => testCases[i]?.isHidden && r.passed)
        .length;

      // ── Step 10: Broadcast submit:result to both players ──────────────────
      this.io.to(roomId).emit('submit:result', {
        attackerId: userId,
        attackerName,
        verdict: overallVerdict,
        passed: allPassed,
        passedTests,
        totalTests,
        damage,
        newOpponentHP: Math.max(0, newOpponentHP),
        avgRuntimeMs: Math.round(judgeSummary.avgRuntimeMs),
        isFirstSolve,
        isResubmit: allPassed && !!alreadySolved,
        // Case 4: WA diff info
        firstFailingTest: firstFailingTest ?? null,
        // Case 3: hidden test summary
        hiddenTotal,
        hiddenPassed,
        breakdown, // real values from spec formula
        submissionCount,
        results: judgeSummary.results.map((r, i) => ({
          passed: r.passed,
          verdict: r.verdict,
          runtimeMs: r.runtimeMs,
          error: r.error,
          isHidden: testCases[i]?.isHidden ?? false,
        })),
      });

      // Backward‑compat HP events
      if (damage > 0) {
        this.io.to(roomId).emit('battle:damage', {
          attackerName,
          damage,
          hp1: battleState.hp1,
          hp2: battleState.hp2,
          passedTests,
          totalTests,
        });
      } else {
        this.io.to(roomId).emit('battle:no_damage', {
          attackerName,
          passedTests,
          totalTests,
        });
      }

      // ── Step 11: Check win condition ──────────────────────────────────────
      if (battleState.hp1 <= 0 || battleState.hp2 <= 0) {
        await this.endBattle(roomId, battleState);
      }

      // ── Step 12: Save submission to DB ────────────────────────────────────
      try {
        await this.saveSubmission({
          matchId: battleState.matchId,
          userId,
          problemId: battleState.problemId,
          code,
          language: this.languageIdToName(languageId),
          passedTests,
          totalTests,
          execTimeMs: Math.round(judgeSummary.avgRuntimeMs),
          damageDealt: damage,
        });
      } catch (e) {
        console.error('[Battle] Failed to save submission:', e);
      }

    } catch (error) {
      console.error('[Battle] Submit error:', error);
      socket.emit('submit:error', { code: 'INTERNAL', message: 'Execution failed — please try again.' });
      const s = await this.getBattleState(roomId);
      if (s && s.status === 'JUDGING') {
        s.status = 'ACTIVE';
        await this.saveBattleState(roomId, s);
      }
    }
  }

  /** Handle forfeit */
  async handleForfeit(
    socket: Socket,
    data: { roomId: string; userId: string }
  ): Promise<void> {
    const { roomId, userId } = data;
    try {
      const battleState = await this.getBattleState(roomId);
      if (!battleState || !this.isPlayerInBattle(userId, battleState)) {
        socket.emit('error', 'Not in this battle');
        return;
      }
      const isPlayer1 = battleState.player1Id === userId;
      if (isPlayer1) battleState.hp1 = 0;
      else battleState.hp2 = 0;
      await this.endBattle(roomId, battleState, isPlayer1 ? battleState.player2Id : battleState.player1Id);
    } catch (e) {
      console.error('[Battle] Forfeit error:', e);
    }
  }

  /** Start countdown then battle, then arm server-side timer */
  async startCountdown(roomId: string): Promise<void> {
    const battleState = await this.getBattleState(roomId);
    if (!battleState || battleState.status !== 'WAITING') return;

    battleState.status = 'COUNTDOWN';
    await this.saveBattleState(roomId, battleState);

    for (let i = 3; i >= 1; i--) {
      setTimeout(() => {
        this.io.to(roomId).emit('battle:countdown', { secondsLeft: i });
      }, (3 - i) * 1000);
    }

    setTimeout(async () => {
      const bs = await this.getBattleState(roomId);
      if (!bs) return;
      bs.status = 'ACTIVE';
      bs.startTimestamp = Date.now();
      await this.saveBattleState(roomId, bs);
      this.io.to(roomId).emit('battle:start');

      // ─── Phase 6: server-side timer ─────────────────────────────────────
      const timeLimitMs = (bs.timeLimitSeconds || 300) * 1000;
      setTimeout(async () => {
        const current = await this.getBattleState(roomId);
        if (!current || current.status !== 'ACTIVE') return; // already ended
        // Higher HP wins; equal HP → draw (player1 wins tiebreak)
        const winnerId = current.hp1 >= current.hp2 ? current.player1Id : current.player2Id;
        await this.endBattle(roomId, current, winnerId, 'timer_expired');
      }, timeLimitMs);
    }, 3000);
  }

  /** End a battle and update ELO */
  async endBattle(
    roomId: string,
    battleState: BattleState,
    overrideWinnerId?: string,
    reason: string = 'hp_depleted'
  ): Promise<void> {
    // Double-end guard
    if (battleState.status === 'ENDED') return;

    const winnerId = overrideWinnerId || (
      battleState.hp1 > battleState.hp2 ? battleState.player1Id : battleState.player2Id
    );
    const loserId = winnerId === battleState.player1Id
      ? battleState.player2Id
      : battleState.player1Id;

    battleState.status = 'ENDED';
    await this.saveBattleState(roomId, battleState);

    try {
      const [winner, loser] = await Promise.all([
        UserService.getUserById(winnerId),
        UserService.getUserById(loserId),
      ]);

      const winnerElo = winner?.elo || 1000;
      const loserElo = loser?.elo || 1000;
      const { winnerChange, loserChange } = this.calculateEloChange(winnerElo, loserElo, winner?.wins || 0, loser?.wins || 0);

      await UserService.updateBattleStats(winnerId, loserId, winnerChange, loserChange);

      const battleDurationMs = Date.now() - battleState.startTimestamp;
      const winnerDamageReceived = winnerId === battleState.player1Id
        ? INITIAL_HP - battleState.hp1
        : INITIAL_HP - battleState.hp2;

      const [winnerUser] = await Promise.all([UserService.getUserById(winnerId)]);
      const newAchievements = await AchievementService.checkAndGrant(winnerId, {
        wins: (winnerUser?.wins || 0) + 1,
        losses: winnerUser?.losses || 0,
        winStreak: (winnerUser as any)?.winStreak || 0,
        battleDurationMs,
        damageReceived: winnerDamageReceived,
        firstWin: (winnerUser?.wins || 0) === 0,
      });

      await UserService.incrementWinStreak(winnerId);
      await UserService.resetWinStreak(loserId);

      this.io.to(roomId).emit('battle:end', {
        winnerId,
        winnerName: winner?.username || 'Unknown',
        loserId,
        loserName: loser?.username || 'Unknown',
        reason,
        finalHp1: battleState.hp1,
        finalHp2: battleState.hp2,
        winnerEloChange: winnerChange,
        loserEloChange: loserChange,
        winnerNewElo: winnerElo + winnerChange,
        loserNewElo: loserElo + loserChange,
        battleDurationMs,
        newAchievements: newAchievements.map(a => ({ id: a.id, name: a.name, icon: a.icon })),
      });

      setTimeout(() => this.redis.del(`battle:${roomId}`), 30000);
      console.log(`[Battle] End (${reason}): ${winner?.username} wins +${winnerChange} ELO`);
    } catch (e) {
      console.error('[Battle] End error:', e);
    }
  }

  /** ELO calculation */
  private calculateEloChange(
    winnerElo: number,
    loserElo: number,
    winnerGames: number,
    loserGames: number,
  ): { winnerChange: number; loserChange: number } {
    const expected = 1 / (1 + Math.pow(10, (loserElo - winnerElo) / 400));
    const winnerK = winnerGames < 30 ? 40 : winnerGames < 100 ? 32 : 24;
    const loserK = loserGames < 30 ? 40 : loserGames < 100 ? 32 : 24;
    const winnerChange = Math.round(winnerK * (1 - expected));
    const loserChange = Math.round(loserK * (0 - (1 - expected)));
    return { winnerChange: Math.max(1, winnerChange), loserChange: Math.min(-1, loserChange) };
  }

  /** Damage calculation — matches Phase 4 spec exactly */
  private calculateDamage(
    judgeSummary: { passedTests: number; totalTests: number; avgRuntimeMs: number; overallVerdict: Verdict },
    elapsedMs: number,
    timeLimitMs: number,
    p50RuntimeMs: number,
    isFirstSolve: boolean = false
  ): { damage: number; breakdown: { base: number; speed: number; efficiency: number; allPass: number; firstSolve: number; chip: number } } {
    const { passedTests, totalTests, avgRuntimeMs } = judgeSummary;

    const passRatio = passedTests / totalTests;
    const speedMult = Math.max(0.5, 1 - elapsedMs / timeLimitMs);
    const base = Math.round(20 * passRatio * speedMult);
    const allPassed = passedTests === totalTests;
    const effBonus = (allPassed && avgRuntimeMs > 0 && avgRuntimeMs < p50RuntimeMs) ? 10 : 0;
    const allBonus = allPassed ? 15 : 0;
    const firstBonus = isFirstSolve ? 25 : 0;
    const chip = passedTests * 2; // always applied, even on wrong answer

    const damage = Math.min(70, base + effBonus + allBonus + firstBonus + chip);

    return {
      damage,
      breakdown: {
        base,
        speed: Math.round(speedMult * 100), // as integer percentage
        efficiency: effBonus,
        allPass: allBonus,
        firstSolve: firstBonus,
        chip,
      },
    };
  }

  /** Security scan — reject dangerous patterns */
  private scanForForbiddenPatterns(code: string, _languageId: number): string | null {
    const forbiddenPatterns: Array<{ regex: RegExp; label: string }> = [
      { regex: /\bprocess\.exit\b/i, label: 'process.exit' },
      { regex: /\brequire\s*\(\s*['"]child_process['"]\s*\)/i, label: 'child_process' },
      { regex: /\brequire\s*\(\s*['"]fs['"]\s*\)/i, label: 'fs module' },
      { regex: /\beval\s*\(/i, label: 'eval()' },
      { regex: /\bFunction\s*\(/i, label: 'Function()' },
      { regex: /\bexec\s*\(/i, label: 'exec()' },
      { regex: /\bspawn\s*\(/i, label: 'spawn()' },
      { regex: /\bimport\s*\(\s*['"]os['"]\s*\)/i, label: 'os import' },
      { regex: /\b__import__\s*\(/i, label: '__import__' },
      { regex: /\bopen\s*\(\s*['"]\//, label: 'file read' },
      { regex: /system\s*\(/i, label: 'system()' },
      { regex: /Runtime\.getRuntime\(\)/i, label: 'Runtime.getRuntime()' },
    ];
    for (const { regex, label } of forbiddenPatterns) {
      if (regex.test(code)) return label;
    }
    return null;
  }

  /** Helpers */
  private async getBattleState(roomId: string): Promise<BattleState | null> {
    const raw = await this.redis.get(`battle:${roomId}`);
    return raw ? JSON.parse(raw) : null;
  }

  private async saveBattleState(roomId: string, state: BattleState): Promise<void> {
    state.lastHeartbeat = Date.now();
    await this.redis.setEx(`battle:${roomId}`, 7200, JSON.stringify(state));
  }

  private isPlayerInBattle(userId: string, state: BattleState): boolean {
    return state.player1Id === userId || state.player2Id === userId;
  }

  private async getProblemData(problemId: string) {
    try {
      const { prisma } = await import('../lib/prisma');
      const problem = await prisma.problem.findUnique({ where: { id: problemId } });
      if (!problem) return { problem: null, testCases: [] };
      const testCases = (problem.testCases as unknown as any[]).map((tc: any) => ({
        input: tc.input,
        expectedOutput: tc.expectedOutput,
        isHidden: tc.isHidden || false,
      }));
      return { problem, testCases };
    } catch (e) {
      console.error('[Battle] getProblemData error:', e);
      return { problem: null, testCases: [] };
    }
  }

  private async saveSubmission(data: {
    matchId?: string;
    userId: string;
    problemId: string;
    code: string;
    language: string;
    passedTests: number;
    totalTests: number;
    execTimeMs: number;
    damageDealt: number;
  }) {
    if (!data.matchId) return;
    const { prisma } = await import('../lib/prisma');
    await prisma.submission.create({ data: data as any });
  }

  private languageIdToName(id: number): string {
    const map: Record<number, string> = {
      63: 'javascript', 71: 'python', 54: 'cpp', 62: 'java',
      74: 'typescript', 68: 'php', 72: 'ruby', 60: 'go',
    };
    return map[id] || 'unknown';
  }
}
