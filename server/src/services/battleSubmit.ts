import { Server, Socket } from 'socket.io';
import axios from 'axios';
import { InMemoryRedis } from '../lib/inMemoryRedis';

// ════════════════════════════════════════════════════════════════════════════
// TYPES & CONSTANTS
// ════════════════════════════════════════════════════════════════════════════

export type Verdict = 'AC' | 'WA' | 'TLE' | 'RE' | 'CE' | 'MLE';

export interface TestCase {
  input: string;
  expectedOutput: string;
  isHidden: boolean;
}

export interface BattleState {
  player1Id: string;
  player2Id: string;
  problemId: string;
  hp1: number;
  hp2: number;
  startedAt: number;
  status: 'WAITING' | 'COUNTDOWN' | 'ACTIVE' | 'JUDGING' | 'ENDED';
  submissions1: number;
  submissions2: number;
  timeLimitSeconds: number;
  // Total damage dealt per player for the 70-cap rule
  totalDamageDealt1: number;
  totalDamageDealt2: number;
}

export interface PuzzleData {
  id: string;
  title: string;
  description: string;
  difficulty: 'easy' | 'medium' | 'hard';
  timeLimitSeconds: number;
  p50BenchmarkMs: Record<number, number>; // language_id -> benchmark ms
  testCases: TestCase[];
}

export interface TestResult {
  testIndex: number;
  passed: boolean;
  status: Verdict;
  runtime: number; // ms
  memory: number; // KB
  stdout?: string;
  stderr?: string;
  compileOutput?: string;
  isHidden: boolean;
}

export interface DamageBreakdown {
  base: number;
  speed: number; // multiplier * 100 for display
  efficiency: number; // bonus
  allPass: number; // bonus
  firstSolve: number; // bonus
  chip: number; // per-passed test
}

// Language IDs for Judge0
const LANGUAGE_IDS: Record<string, number> = {
  python: 71,
  javascript: 63,
  cpp: 54,
  java: 62,
  go: 60,
  typescript: 74,
};

// Judge0 status IDs
const JUDGE0_STATUS = {
  ACCEPTED: 3,
  WRONG_ANSWER: 4,
  TLE: 5,
  COMPILE_ERROR: 6,
  RUNTIME_ERROR: 11,
  MLE: 10,
};

const MAX_DAMAGE = 70;
const COOLDOWN_SECONDS = 8;
const SUBMIT_TIMEOUT_MS = 12000;
const JUDGE0_URL = process.env.JUDGE0_URL || 'http://localhost:2358';

// ════════════════════════════════════════════════════════════════════════════
// SUBMIT BUTTON WORKFLOW - SERVER IMPLEMENTATION
// ════════════════════════════════════════════════════════════════════════════

export class BattleSubmitService {
  private io: Server;
  private redis: InMemoryRedis;
  private socketMap: Map<string, Socket>;

  constructor(io: Server, redis: InMemoryRedis, socketMap: Map<string, Socket>) {
    this.io = io;
    this.redis = redis;
    this.socketMap = socketMap;
  }

  // ════════════════════════════════════════════════════════════════════════════
  // PHASE 2: RECEIVE + VALIDATE
  // ════════════════════════════════════════════════════════════════════════════
  async handleBattleSubmit(
    socket: Socket,
    data: {
      roomId: string;
      userId: string;
      code: string;
      language: number | string;
      submittedAt: number;
    }
  ): Promise<void> {
    const { roomId, userId, code, language, submittedAt } = data;

    try {
      // ── Step 1: Ack immediately ───────────────────────────────────────────
      socket.emit('submit:received', { timestamp: Date.now() });

      // ── Step 2: Validate room + status ───────────────────────────────────
      const battle = await this.getBattle(roomId);

      if (!battle) {
        socket.emit('submit:error', { code: 'BATTLE_NOT_ACTIVE' });
        return;
      }

      if (battle.status !== 'ACTIVE') {
        socket.emit('submit:error', { code: 'BATTLE_NOT_ACTIVE' });
        return;
      }

      // Identify player slot
      let slot: 1 | 2;
      if (battle.player1Id === userId) slot = 1;
      else if (battle.player2Id === userId) slot = 2;
      else {
        socket.emit('submit:error', { code: 'NOT_IN_BATTLE' });
        return;
      }
      const oppSlot = slot === 1 ? 2 : 1;
      const opponentId = slot === 1 ? battle.player2Id : battle.player1Id;

      // ── Step 3: Notify opponent ───────────────────────────────────────────
      socket.to(roomId).emit('opponent:submitted', { submittedAt });

      // ── Step 4: Cooldown lock (Redis NX) ──────────────────────────────────
      const lockKey = `lock:submit:${roomId}:${userId}`;
      const lock = await this.redis.set(lockKey, '1', { NX: true, EX: COOLDOWN_SECONDS });
      if (!lock) {
        const ttl = await this.redis.ttl(lockKey);
        socket.emit('submit:cooldown', { retryIn: ttl > 0 ? ttl : COOLDOWN_SECONDS });
        return;
      }

      // ── Step 5: Security scan ───────────────────────────────────────────────
      const languageId = typeof language === 'number' ? language : LANGUAGE_IDS[language] || 63;
      const forbiddenPattern = this.scanForForbiddenPatterns(code, languageId);
      if (forbiddenPattern) {
        await this.redis.del(lockKey); // refund cooldown
        // Log to security log (async, don't block)
        this.logSecurityEvent(userId, roomId, forbiddenPattern, code);
        socket.emit('submit:error', { code: 'FORBIDDEN_PATTERN', pattern: forbiddenPattern });
        return;
      }

      // ── Step 6: Validate non-empty code ──────────────────────────────────
      if (!code || code.trim().length === 0) {
        await this.redis.del(lockKey);
        socket.emit('submit:error', { code: 'EMPTY_CODE' });
        return;
      }

      // ════════════════════════════════════════════════════════════════════════════
      // PHASE 3: JUDGE0 EXECUTION
      // ════════════════════════════════════════════════════════════════════════════
      const puzzle = await this.getPuzzleData(battle.problemId);
      if (!puzzle || puzzle.testCases.length === 0) {
        await this.redis.del(lockKey);
        socket.emit('submit:error', { code: 'NO_PROBLEM' });
        return;
      }

      // Execute tests
      const testResults = await this.executeTests(code, languageId, puzzle.testCases);

      // Check for compile error
      const compileError = testResults.find(r => r.status === 'CE');
      if (compileError) {
        await this.redis.del(lockKey); // refund cooldown for CE
        socket.emit('submit:error', {
          code: 'COMPILE_ERROR',
          compileOutput: compileError.compileOutput,
          lineNumber: this.extractLineNumber(compileError.stderr),
        });
        return;
      }

      // ════════════════════════════════════════════════════════════════════════════
      // PHASE 4: DAMAGE CALCULATION
      // ════════════════════════════════════════════════════════════════════════════
      const passed = testResults.filter(r => r.passed).length;
      const total = testResults.length;
      const allPassed = passed === total;

      // First-solve check (atomic)
      let isFirstSolve = false;
      if (allPassed) {
        const firstSolveKey = `firstsolve:${roomId}`;
        const claimed = await this.redis.set(firstSolveKey, userId, { NX: true });
        isFirstSolve = claimed === 'OK';
      }

      // Calculate damage using the formula from spec
      const elapsed = submittedAt - battle.startedAt;
      const damageResult = this.calculateDamage({
        passed,
        total,
        allPassed,
        isFirstSolve,
        elapsedMs: elapsed,
        timeLimitSeconds: puzzle.timeLimitSeconds,
        avgRuntime: this.calculateAvgRuntime(testResults),
        p50BenchmarkMs: puzzle.p50BenchmarkMs[languageId] || 1000,
      });

      // Apply damage cap per player
      const totalDamageKey = slot === 1 ? 'totalDamageDealt1' : 'totalDamageDealt2';
      const prevTotal = (battle as any)[totalDamageKey] || 0;
      const cappedDamage = Math.min(damageResult.totalDamage, MAX_DAMAGE - prevTotal);
      (battle as any)[totalDamageKey] = prevTotal + cappedDamage;

      // Apply damage to opponent HP
      const oppHpKey = oppSlot === 1 ? 'hp1' : 'hp2';
      const rawNewHP = Math.max(0, (battle as any)[oppHpKey] - cappedDamage);
      (battle as any)[oppHpKey] = rawNewHP;

      // Update submission count
      const subKey = slot === 1 ? 'submissions1' : 'submissions2';
      (battle as any)[subKey] = ((battle as any)[subKey] || 0) + 1;
      const submissionCount = (battle as any)[subKey];

      // Save battle state
      await this.saveBattle(roomId, battle);

      // Save submission to database
      await this.saveSubmission({
        battleId: roomId,
        userId,
        code,
        language: this.languageIdToName(languageId),
        passed,
        total,
        damage: cappedDamage,
        breakdown: damageResult.breakdown,
        runtimes: testResults.map(r => r.runtime),
        timestamp: new Date(),
      });

      // ════════════════════════════════════════════════════════════════════════════
      // PHASE 5: BROADCAST TO BOTH PLAYERS
      // ════════════════════════════════════════════════════════════════════════════
      const broadcastData = {
        attackerId: userId,
        damage: cappedDamage,
        breakdown: damageResult.breakdown,
        newOpponentHP: rawNewHP,
        testResults: testResults.map(r => ({
          passed: r.passed,
          isHidden: r.isHidden,
          // Only include details for visible tests
          ...(r.isHidden ? {} : {
            status: r.status,
            runtime: r.runtime,
            stdout: r.stdout,
            stderr: r.stderr,
          }),
        })),
        isFirstSolve,
        submissionCount,
        passed,
        total,
      };

      this.io.to(roomId).emit('submit:result', broadcastData);

      // ════════════════════════════════════════════════════════════════════════════
      // PHASE 6: WIN CHECK + END BATTLE
      // ════════════════════════════════════════════════════════════════════════════
      if (rawNewHP <= 0) {
        await this.endBattle(roomId, userId, 'hp_depleted');
      }

    } catch (error) {
      console.error('[BattleSubmit] Error:', error);
      socket.emit('submit:error', { code: 'INTERNAL' });
    }
  }

  // ════════════════════════════════════════════════════════════════════════════
  // HELPER METHODS
  // ════════════════════════════════════════════════════════════════════════════

  /**
   * Execute all test cases using Judge0 batch API
   */
  private async executeTests(
    code: string,
    languageId: number,
    testCases: TestCase[]
  ): Promise<TestResult[]> {
    const submissions = testCases.map(tc => ({
      source_code: Buffer.from(code).toString('base64'),
      language_id: languageId,
      stdin: Buffer.from(tc.input).toString('base64'),
      expected_output: Buffer.from(tc.expectedOutput).toString('base64'),
      cpu_time_limit: 2,
      wall_time_limit: 6,
      memory_limit: 262144,
    }));

    try {
      // Submit batch
      const submitRes = await axios.post(
        `${JUDGE0_URL}/submissions/batch?base64_encoded=true`,
        { submissions },
        { timeout: 10000 }
      );

      const tokens: string[] = submitRes.data.map((s: any) => s.token);

      // Poll for results
      let attempts = 0;
      const maxAttempts = 30;
      const pollInterval = 500;

      while (attempts < maxAttempts) {
        await new Promise(r => setTimeout(r, pollInterval));

        const resultRes = await axios.get(
          `${JUDGE0_URL}/submissions/batch?tokens=${tokens.join(',')}&base64_encoded=true`,
          { timeout: 10000 }
        );

        const submissions = resultRes.data.submissions;
        const allDone = submissions.every((s: any) => s.status.id > 2);

        if (allDone) {
          return submissions.map((s: any, i: number) => this.parseJudgeResult(s, testCases[i], i));
        }

        attempts++;
      }

      throw new Error('Judge0 polling timeout');

    } catch (error) {
      // Retry once after 3s delay if Judge0 unreachable
      await new Promise(r => setTimeout(r, 3000));
      try {
        const submitRes = await axios.post(
          `${JUDGE0_URL}/submissions/batch?base64_encoded=true`,
          { submissions },
          { timeout: 15000 }
        );
        const tokens: string[] = submitRes.data.map((s: any) => s.token);

        // Wait and get results
        await new Promise(r => setTimeout(r, 2000));
        const resultRes = await axios.get(
          `${JUDGE0_URL}/submissions/batch?tokens=${tokens.join(',')}&base64_encoded=true`,
          { timeout: 15000 }
        );

        return resultRes.data.submissions.map((s: any, i: number) =>
          this.parseJudgeResult(s, testCases[i], i)
        );
      } catch {
        throw new Error('JUDGE_UNAVAILABLE');
      }
    }
  }

  private parseJudgeResult(submission: any, testCase: TestCase, index: number): TestResult {
    const status = submission.status.id;
    const passed = status === JUDGE0_STATUS.ACCEPTED;

    let verdict: Verdict = 'AC';
    if (status === JUDGE0_STATUS.WRONG_ANSWER) verdict = 'WA';
    else if (status === JUDGE0_STATUS.TLE) verdict = 'TLE';
    else if (status === JUDGE0_STATUS.COMPILE_ERROR) verdict = 'CE';
    else if (status === JUDGE0_STATUS.RUNTIME_ERROR) verdict = 'RE';
    else if (status === JUDGE0_STATUS.MLE) verdict = 'MLE';

    return {
      testIndex: index,
      passed,
      status: verdict,
      runtime: submission.time ? submission.time * 1000 : 0,
      memory: submission.memory || 0,
      stdout: submission.stdout ? Buffer.from(submission.stdout, 'base64').toString() : '',
      stderr: submission.stderr ? Buffer.from(submission.stderr, 'base64').toString() : '',
      compileOutput: submission.compile_output
        ? Buffer.from(submission.compile_output, 'base64').toString()
        : '',
      isHidden: testCase.isHidden,
    };
  }

  private calculateAvgRuntime(results: TestResult[]): number {
    const passedResults = results.filter(r => r.passed);
    if (passedResults.length === 0) return 0;
    return passedResults.reduce((sum, r) => sum + r.runtime, 0) / passedResults.length;
  }

  /**
   * Calculate damage using the formula from specification
   */
  private calculateDamage(params: {
    passed: number;
    total: number;
    allPassed: boolean;
    isFirstSolve: boolean;
    elapsedMs: number;
    timeLimitSeconds: number;
    avgRuntime: number;
    p50BenchmarkMs: number;
  }): { totalDamage: number; breakdown: DamageBreakdown } {
    const { passed, total, allPassed, isFirstSolve, elapsedMs, timeLimitSeconds, avgRuntime, p50BenchmarkMs } = params;

    const passRatio = passed / total;
    const speedMult = Math.max(0.5, 1 - elapsedMs / (timeLimitSeconds * 1000));
    const base = Math.round(20 * passRatio * speedMult);

    const effBonus = allPassed && avgRuntime < p50BenchmarkMs ? 10 : 0;
    const allBonus = allPassed ? 15 : 0;
    const firstBonus = isFirstSolve ? 25 : 0;
    const chip = passed * 2;

    const totalDamage = Math.min(MAX_DAMAGE, base + effBonus + allBonus + firstBonus + chip);

    return {
      totalDamage,
      breakdown: {
        base,
        speed: Math.round(speedMult * 100),
        efficiency: effBonus,
        allPass: allBonus,
        firstSolve: firstBonus,
        chip,
      },
    };
  }

  /**
   * Security scan for forbidden patterns
   */
  private scanForForbiddenPatterns(code: string, languageId: number): string | null {
    // Python patterns
    if (languageId === 71) {
      const pythonPatterns = [
        { regex: /import\s+os/, label: 'os import' },
        { regex: /import\s+subprocess/, label: 'subprocess import' },
        { regex: /__import__/, label: '__import__' },
        { regex: /open\s*\(/, label: 'open()' },
        { regex: /exec\s*\(/, label: 'exec()' },
        { regex: /eval\s*\(/, label: 'eval()' },
      ];
      for (const { regex, label } of pythonPatterns) {
        if (regex.test(code)) return label;
      }
    }

    // JS/TS patterns
    if (languageId === 63 || languageId === 74) {
      const jsPatterns = [
        { regex: /require\s*\(\s*['"`]fs['"`]/, label: 'fs require' },
        { regex: /require\s*\(\s*['"`]child_process['"`]/, label: 'child_process require' },
        { regex: /require\s*\(\s*['"`]os['"`]/, label: 'os require' },
        { regex: /eval\s*\(/, label: 'eval()' },
        { regex: /process\.exit/, label: 'process.exit' },
        { regex: /Function\s*\(/, label: 'Function()' },
        { regex: /setTimeout\s*\(\s*.*,\s*\d{5,}/, label: 'long timeout' },
      ];
      for (const { regex, label } of jsPatterns) {
        if (regex.test(code)) return label;
      }
    }

    // C++ patterns
    if (languageId === 54) {
      const cppPatterns = [
        { regex: /#include\s*<fstream>/, label: 'fstream include' },
        { regex: /system\s*\(/, label: 'system()' },
        { regex: /popen\s*\(/, label: 'popen()' },
      ];
      for (const { regex, label } of cppPatterns) {
        if (regex.test(code)) return label;
      }
    }

    // Java patterns
    if (languageId === 62) {
      const javaPatterns = [
        { regex: /Runtime\.getRuntime/, label: 'Runtime.getRuntime()' },
        { regex: /ProcessBuilder/, label: 'ProcessBuilder' },
        { regex: /FileInputStream/, label: 'FileInputStream' },
      ];
      for (const { regex, label } of javaPatterns) {
        if (regex.test(code)) return label;
      }
    }

    return null;
  }

  private extractLineNumber(stderr?: string): number | undefined {
    if (!stderr) return undefined;
    const match = stderr.match(/:(\d+):/);
    return match ? parseInt(match[1], 10) : undefined;
  }

  private async logSecurityEvent(userId: string, roomId: string, pattern: string, code: string): Promise<void> {
    console.warn(`[SECURITY] Forbidden pattern "${pattern}" by user ${userId} in room ${roomId}`);
    // In production, log to database or security service
  }

  private async getBattle(roomId: string): Promise<BattleState | null> {
    const data = await this.redis.get(`battle:${roomId}`);
    return data ? JSON.parse(data) : null;
  }

  private async saveBattle(roomId: string, battle: BattleState): Promise<void> {
    await this.redis.setEx(`battle:${roomId}`, 7200, JSON.stringify(battle));
  }

  private async getPuzzleData(problemId: string): Promise<PuzzleData | null> {
    // Try to get from Redis cache first
    const cached = await this.redis.get(`puzzle:${problemId}`);
    if (cached) return JSON.parse(cached);

    // Fetch from database (Prisma)
    try {
      const { prisma } = await import('../lib/prisma');
      const problem = await prisma.problem.findUnique({
        where: { id: problemId },
        include: { testCases: true },
      });

      if (!problem) return null;

      const puzzleData: PuzzleData = {
        id: problem.id,
        title: problem.title,
        description: problem.description,
        difficulty: problem.difficulty as any,
        timeLimitSeconds: (problem as any).timeLimitSeconds || 300,
        p50BenchmarkMs: (problem as any).p50BenchmarkMs || {},
        testCases: (problem.testCases as any[]).map(tc => ({
          input: tc.input,
          expectedOutput: tc.expectedOutput,
          isHidden: tc.isHidden || false,
        })),
      };

      // Cache for 1 hour
      await this.redis.setEx(`puzzle:${problemId}`, 3600, JSON.stringify(puzzleData));
      return puzzleData;
    } catch (e) {
      console.error('[BattleSubmit] Failed to fetch puzzle:', e);
      return null;
    }
  }

  private async saveSubmission(data: {
    battleId: string;
    userId: string;
    code: string;
    language: string;
    passed: number;
    total: number;
    damage: number;
    breakdown: DamageBreakdown;
    runtimes: number[];
    timestamp: Date;
  }): Promise<void> {
    try {
      const { prisma } = await import('../lib/prisma');
      await prisma.submission.create({ data: data as any });
    } catch (e) {
      console.error('[BattleSubmit] Failed to save submission:', e);
    }
  }

  private languageIdToName(id: number): string {
    const map: Record<number, string> = {
      71: 'python',
      63: 'javascript',
      54: 'cpp',
      62: 'java',
      60: 'go',
      74: 'typescript',
    };
    return map[id] || 'unknown';
  }

  // ════════════════════════════════════════════════════════════════════════════
  // PHASE 6: END BATTLE
  // ════════════════════════════════════════════════════════════════════════════
  async endBattle(roomId: string, winnerId: string, reason: 'hp_depleted' | 'timer_expired' | 'forfeit'): Promise<void> {
    const battle = await this.getBattle(roomId);
    if (!battle || battle.status === 'ENDED') return;

    battle.status = 'ENDED';
    await this.saveBattle(roomId, battle);

    const loserId = winnerId === battle.player1Id ? battle.player2Id : battle.player1Id;

    try {
      const { prisma } = await import('../lib/prisma');

      // Get player data for ELO calculation
      const [winner, loser] = await Promise.all([
        prisma.user.findUnique({ where: { id: winnerId } }),
        prisma.user.findUnique({ where: { id: loserId } }),
      ]);

      if (!winner || !loser) return;

      // ELO calculation with K-factor
      const winnerGames = winner.wins + winner.losses;
      const loserGames = loser.wins + loser.losses;
      const kWinner = winnerGames < 30 ? 40 : 32;
      const kLoser = loserGames < 30 ? 40 : 32;

      const expectedWinner = 1 / (1 + Math.pow(10, (loser.elo - winner.elo) / 400));
      const eloGained = Math.round(kWinner * (1 - expectedWinner));
      const eloLost = Math.round(kLoser * expectedWinner);

      const winnerNewElo = winner.elo + eloGained;
      const loserNewElo = Math.max(100, loser.elo - eloLost);

      // Update users
      await Promise.all([
        prisma.user.update({
          where: { id: winnerId },
          data: { elo: winnerNewElo, wins: { increment: 1 } },
        }),
        prisma.user.update({
          where: { id: loserId },
          data: { elo: loserNewElo, losses: { increment: 1 } },
        }),
      ]);

      // Update leaderboards - skip if not supported
      // Note: zadd not implemented in InMemoryRedis, skipping leaderboard updates

      // Create battle record
      await prisma.battleRecord.create({
        data: {
          winnerId,
          loserId,
          reason,
          eloGained,
          eloLost,
          duration: Math.round((Date.now() - battle.startedAt) / 1000),
          puzzleId: battle.problemId,
        },
      });

      // Emit battle end
      this.io.to(roomId).emit('battle:end', {
        winnerId,
        loserId,
        reason,
        eloGained,
        eloLost,
        winnerNewElo,
        loserNewElo,
        winnerName: winner.username,
      });

      // Cleanup after 30s
      setTimeout(() => {
        this.redis.del(`battle:${roomId}`);
      }, 30000);

    } catch (e) {
      console.error('[BattleSubmit] End battle error:', e);
    }
  }

  private async getCurrentSeasonId(): Promise<string> {
    const season = await this.redis.get('current:season');
    return season || 'default';
  }
}
