import { ExecutionResult, DamageCalculation, BattleDamageResult, PuzzleBenchmark } from '../types';
import { DAMAGE_CONFIG } from '../config/constants';

export interface CalcDamageParams {
  results: { passed: boolean; runtime: number }[];
  submittedAt: number;
  battle: { startedAt: number | string };
  puzzle: { timeLimitSeconds: number; p50BenchmarkMs?: Record<string, number> };
  language: string;
  isFirstSolve: boolean;
}

export function calcDamage({ results, submittedAt, battle, puzzle, language, isFirstSolve }: CalcDamageParams) {
  const passed = results.filter(r => r.passed).length;
  const total = results.length;
  const allPassed = passed === total;

  const elapsed = submittedAt - Number(battle.startedAt);
  const timeLimit = puzzle.timeLimitSeconds * 1000;
  const speedMult = Math.max(0.5, 1 - elapsed / timeLimit);
  const passRatio = passed / total || 0;

  const base = Math.round(20 * passRatio * speedMult);

  const avgRuntime = results.filter(r => r.passed).reduce((a, r) => a + r.runtime, 0) / (passed || 1);
  const benchmark = puzzle.p50BenchmarkMs?.[language] ?? Infinity;
  const effBonus = (allPassed && avgRuntime < benchmark) ? 10 : 0;
  const allBonus = allPassed ? 15 : 0;
  const firstBonus = isFirstSolve ? 25 : 0;
  const chip = passed * 2;

  const total_dmg = Math.min(70, base + effBonus + allBonus + firstBonus + chip);

  return {
    total: total_dmg,
    base,
    speed: speedMult,
    efficiency: effBonus,
    allPass: allBonus,
    firstSolve: firstBonus,
    chip
  };
}

export class DamageCalculator {

  calculateDamage(
    executionResult: ExecutionResult,
    elapsedSeconds: number,
    timeLimitSeconds: number,
    puzzleBenchmark?: PuzzleBenchmark,
    isFirstSolve: boolean = false
  ): DamageCalculation {
    const { passed, total, runtime_ms } = executionResult;

    const results = Array(total).fill(null).map((_, i) => ({
      passed: i < passed,
      runtime: runtime_ms
    }));

    const dmg = calcDamage({
      results,
      submittedAt: Date.now(),
      battle: { startedAt: Date.now() - elapsedSeconds * 1000 },
      puzzle: {
        timeLimitSeconds,
        p50BenchmarkMs: puzzleBenchmark ? { [puzzleBenchmark.language]: puzzleBenchmark.p50_runtime_ms } : undefined
      },
      language: puzzleBenchmark?.language || 'unknown',
      isFirstSolve
    });

    return {
      baseDamage: dmg.base,
      speedMultiplier: dmg.speed,
      efficiencyBonus: dmg.efficiency,
      allPassBonus: dmg.allPass,
      firstSolveBonus: dmg.firstSolve,
      partialDamage: dmg.chip,
      totalDamage: dmg.total,
      cappedDamage: dmg.total,
    };
  }

  calculateBattleDamage(
    userId: string,
    roomId: string,
    executionResult: ExecutionResult,
    elapsedSeconds: number,
    timeLimitSeconds: number,
    opponentHp: number,
    puzzleBenchmark?: PuzzleBenchmark,
    isFirstSolve: boolean = false
  ): BattleDamageResult {
    const damageBreakdown = this.calculateDamage(
      executionResult,
      elapsedSeconds,
      timeLimitSeconds,
      puzzleBenchmark,
      isFirstSolve
    );

    const finalDamage = damageBreakdown.cappedDamage;
    const newOpponentHp = Math.max(0, opponentHp - finalDamage);
    const isBattleOver = newOpponentHp <= 0;

    return {
      userId,
      roomId,
      damage: finalDamage,
      executionResult,
      damageBreakdown,
      opponentHp: newOpponentHp,
      isBattleOver,
      winner: isBattleOver ? userId : undefined,
    };
  }

  async updatePuzzleBenchmark(
    puzzleId: string,
    language: string,
    runtimeMs: number,
    prisma: any
  ): Promise<PuzzleBenchmark | null> {
    try {
      // Get current benchmark or create new one
      const existing = await prisma.puzzleBenchmark.findUnique({
        where: {
          puzzleId_language: {
            puzzleId,
            language
          }
        }
      });

      if (!existing) {
        // Create new benchmark
        const newBenchmark = await prisma.puzzleBenchmark.create({
          data: {
            puzzleId,
            language,
            p50_runtime_ms: runtimeMs,
            sampleSize: 1,
          }
        });
        return newBenchmark;
      }

      // Update existing benchmark with new sample
      const newSampleSize = existing.sampleSize + 1;
      
      // Simple running average for p50 (median would be more accurate but requires more storage)
      const newP50 = ((existing.p50_runtime_ms * existing.sampleSize) + runtimeMs) / newSampleSize;

      const updatedBenchmark = await prisma.puzzleBenchmark.update({
        where: { id: existing.id },
        data: {
          p50_runtime_ms: Math.round(newP50),
          sampleSize: newSampleSize,
          updatedAt: new Date(),
        }
      });

      return updatedBenchmark;
    } catch (error) {
      console.error('Error updating puzzle benchmark:', error);
      return null;
    }
  }

  getDamageDescription(damageBreakdown: DamageCalculation): string {
    const parts: string[] = [];
    
    if (damageBreakdown.baseDamage > 0) {
      parts.push(`Base: ${damageBreakdown.baseDamage.toFixed(1)}`);
    }
    
    if (damageBreakdown.speedMultiplier < 1) {
      parts.push(`Speed: ${damageBreakdown.speedMultiplier.toFixed(2)}x`);
    }
    
    if (damageBreakdown.efficiencyBonus > 0) {
      parts.push(`Efficiency: +${damageBreakdown.efficiencyBonus}`);
    }
    
    if (damageBreakdown.allPassBonus > 0) {
      parts.push(`All tests: +${damageBreakdown.allPassBonus}`);
    }
    
    if (damageBreakdown.firstSolveBonus > 0) {
      parts.push(`First solve: +${damageBreakdown.firstSolveBonus}`);
    }

    if (damageBreakdown.partialDamage > 0 && damageBreakdown.baseDamage === 0) {
      parts.push(`Partial: ${damageBreakdown.partialDamage}`);
    }

    return parts.length > 0 ? parts.join(', ') : 'No damage';
  }

  validateDamageLimits(damage: number): boolean {
    return damage >= 0 && damage <= DAMAGE_CONFIG.MAX_DAMAGE;
  }

  getMaxDamage(): number {
    return DAMAGE_CONFIG.MAX_DAMAGE;
  }

  getStartingHp(): number {
    return DAMAGE_CONFIG.STARTING_HP;
  }
}
