import { useCallback, useEffect, useRef, useState } from 'react';
import { Socket } from 'socket.io-client';
import { useAuthStore } from '../stores/authStore';
import { useBattleStore } from '../stores/battleStore';
import type { SubmitState, TestCaseStatus } from '../components/SubmitButton';

export interface SubmitResultData {
  attackerId: string;
  attackerName: string;
  damage: number;
  newOpponentHP: number;
  passed: boolean;
  passedTests: number;
  totalTests: number;
  verdict: string;
  avgRuntimeMs: number;
  isFirstSolve: boolean;
  isResubmit?: boolean;
  breakdown: {
    base: number;
    speed: number;
    efficiency: number;
    allPass: boolean;
    firstSolve: boolean;
    chip: number;
  };
  submissionCount: number;
  results: Array<{
    passed: boolean;
    verdict: string;
    runtimeMs: number;
    error?: string;
    isHidden: boolean;
  }>;
  firstFailingTest?: {
    input: string;
    expected: string;
    actual: string;
    verdict: string;
    error?: string;
    lineNumber?: number;
  };
  hiddenTotal?: number;
  hiddenPassed?: number;
}

export interface UseSubmitHandlerOptions {
  socket: Socket | null;
  roomId: string | null;
  editorRef: React.MutableRefObject<any>;
  langId: number;
  status: string;
  hasAllPassed: boolean;
  setHasAllPassed: (val: boolean) => void;
  addToast: (text: string, color: string) => void;
  triggerConfetti: () => void;
  showOpponentPulse: (text: string) => void;
  showDamageFloat: (damage: number, isMine: boolean) => void;
  animateHPBar: (target: 'self' | 'opponent', newHP: number, damage: number) => void;
  showTestResults: (results: SubmitResultData['results']) => void;
  showDamageToast: (breakdown: SubmitResultData['breakdown'], totalDamage: number) => void;
  showFirstSolveBanner: () => void;
  showOpponentFirstSolveWarning: () => void;
  showOpponentEvent: (text: string) => void;
  showResultsScreen: () => void;
  setSubmissionBadge: (count: number) => void;
}

export interface UseSubmitHandlerReturn {
  submitState: SubmitState;
  cooldownLeft: number;
  judgingProgress: string;
  testCases: TestCaseStatus[];
  handleSubmit: () => void;
  resetSubmitState: () => void;
}

const ERROR_MESSAGES: Record<string, string> = {
  BATTLE_NOT_ACTIVE: "Battle hasn't started or already ended",
  NOT_IN_BATTLE: "You're not in this battle",
  BATTLE_ENDED: "Battle has already ended",
  FORBIDDEN_PATTERN: "Forbidden code pattern detected",
  JUDGE_UNAVAILABLE: "Code execution service unavailable",
  COMPILE_ERROR: "Compilation error - check your syntax",
  INTERNAL: "Server error - please try again",
  EMPTY_CODE: "Editor is empty",
  NO_PROBLEM: "Problem data not found",
};

export function useSubmitHandler(options: UseSubmitHandlerOptions): UseSubmitHandlerReturn {
  const {
    socket,
    roomId,
    editorRef,
    langId,
    status,
    hasAllPassed,
    setHasAllPassed,
    addToast,
    triggerConfetti,
    showOpponentPulse,
    showDamageFloat,
    animateHPBar,
    showTestResults,
    showDamageToast,
    showFirstSolveBanner,
    showOpponentFirstSolveWarning,
    showOpponentEvent,
    showResultsScreen,
    setSubmissionBadge,
  } = options;

  const { user } = useAuthStore();
  const { setHp, myHp, opponentHp } = useBattleStore();

  const [submitState, setSubmitState] = useState<SubmitState>('disabled');
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [judgingProgress, setJudgingProgress] = useState('');
  const [testCases, setTestCases] = useState<TestCaseStatus[]>([]);

  const submitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cooldownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isPlayer1Ref = useRef<boolean | null>(null);

  // ── Cooldown timer ────────────────────────────────────────────
  const startCooldown = useCallback((seconds: number) => {
    setSubmitState('cooldown');
    setCooldownLeft(seconds);

    if (cooldownIntervalRef.current) clearInterval(cooldownIntervalRef.current);

    cooldownIntervalRef.current = setInterval(() => {
      setCooldownLeft((prev) => {
        if (prev <= 1) {
          if (cooldownIntervalRef.current) clearInterval(cooldownIntervalRef.current);
          setSubmitState(hasAllPassed ? 'all_passed' : 'idle');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, [hasAllPassed]);

  const resetCooldown = useCallback(() => {
    if (cooldownIntervalRef.current) clearInterval(cooldownIntervalRef.current);
    setCooldownLeft(0);
  }, []);

  // ── Socket listeners (register once) ────────────────────────────
  useEffect(() => {
    if (!socket) return;

    // Ack from server that submission was received
    socket.on('submit:received', () => {
      setSubmitState('judging');
      setJudgingProgress('Running tests...');
    });

    // Progress updates during judging
    socket.on('submit:judging', (data: { currentTest: number; totalTests: number }) => {
      setJudgingProgress(`Running test ${data.currentTest}/${data.totalTests}...`);
      
      // Update test case statuses
      setTestCases((prev) => {
        const newCases: TestCaseStatus[] = [];
        for (let i = 0; i < data.totalTests; i++) {
          let tcStatus: TestCaseStatus['status'] = 'pending';
          if (i < data.currentTest - 1) tcStatus = 'running';
          else if (i === data.currentTest - 1) tcStatus = 'running';
          
          newCases.push({
            index: i,
            status: tcStatus,
          });
        }
        return newCases;
      });
    });

    // Final result
    socket.on('submit:result', (data: SubmitResultData) => {
      // Clear timeout
      if (submitTimeoutRef.current) clearTimeout(submitTimeoutRef.current);

      const isMine = data.attackerId === user?.id;

      // Update test cases with final results
      const finalTestCases: TestCaseStatus[] = data.results.map((r, i) => ({
        index: i,
        status: r.passed ? 'passed' : 'failed',
      }));
      setTestCases(finalTestCases);

      // Show test results with stagger
      setTimeout(() => showTestResults(data.results), 100);

      if (isMine) {
        // My submission result
        const allPassed = data.passed || data.passedTests === data.totalTests;
        
        if (allPassed) {
          setHasAllPassed(true);
          setSubmitState('all_passed');
          if (data.isFirstSolve) {
            triggerConfetti();
            showFirstSolveBanner();
          }
        } else if (data.passedTests > 0) {
          setSubmitState('partial');
        } else {
          setSubmitState('failed');
        }

        // Show damage breakdown toast
        showDamageToast(data.breakdown, data.damage);
        setSubmissionBadge(data.submissionCount);

        // After 3s, transition partial/failed back
        if (!allPassed) {
          setTimeout(() => {
            setSubmitState((prev) => {
              if (prev === 'partial' || prev === 'failed') {
                return hasAllPassed ? 'all_passed' : 'idle';
              }
              return prev;
            });
          }, 3000);
        }
      } else {
        // Opponent submission
        showOpponentEvent(`Opponent dealt ${data.damage} damage!`);
        if (data.isFirstSolve) {
          showOpponentFirstSolveWarning();
        }
      }

      // Both players: animate HP bar and spawn damage float
      const targetBar = isMine ? 'opponent' : 'self';
      animateHPBar(targetBar, data.newOpponentHP, data.damage);
      showDamageFloat(data.damage, isMine);

      // Check for battle end
      if (data.newOpponentHP <= 0) {
        setTimeout(showResultsScreen, 1500);
      }

      // Clear judging state
      setJudgingProgress('');
      setTestCases([]);
    });

    // Error handling
    socket.on('submit:error', ({ code }: { code: string }) => {
      setSubmitState(hasAllPassed ? 'all_passed' : 'idle');
      setJudgingProgress('');
      setTestCases([]);
      addToast(`⚠️ ${ERROR_MESSAGES[code] || code}`, 'var(--red)');
      if (submitTimeoutRef.current) clearTimeout(submitTimeoutRef.current);
    });

    // Server-authoritative cooldown
    socket.on('submit:cooldown', ({ retryIn }: { retryIn: number }) => {
      resetCooldown();
      startCooldown(retryIn);
    });

    // Opponent activity
    socket.on('opponent:submitted', () => {
      showOpponentPulse('Opponent submitting...');
    });

    // Battle state sync
    socket.on('battle:state_sync', (data: { player1Id: string }) => {
      isPlayer1Ref.current = data.player1Id === user?.id;
    });

    return () => {
      socket.off('submit:received');
      socket.off('submit:result');
      socket.off('submit:error');
      socket.off('submit:cooldown');
      socket.off('opponent:submitted');
      socket.off('submit:judging');
      socket.off('battle:state_sync');
    };
  }, [socket, user?.id, hasAllPassed, setHasAllPassed]);

  // ── Submit state derived from battle status ────────────────────
  useEffect(() => {
    if (status === 'ACTIVE' && submitState === 'disabled') {
      setSubmitState(hasAllPassed ? 'all_passed' : 'idle');
    }
    if (status === 'ENDED') {
      setSubmitState('disabled');
    }
    if (status !== 'ACTIVE' && status !== 'ENDED' && submitState !== 'disabled') {
      if (!['submitting', 'judging', 'cooldown'].includes(submitState)) {
        setSubmitState('disabled');
      }
    }
  }, [status, submitState, hasAllPassed]);

  // ── Main submit handler ────────────────────────────────────────
  const handleSubmit = useCallback(() => {
    // Guard 1: socket connected
    if (!socket?.connected) {
      addToast('Reconnecting to server...', 'var(--gold)');
      return;
    }

    // Guard 2: battle is active
    if (status !== 'ACTIVE') {
      addToast("Battle hasn't started yet", 'var(--gold)');
      return;
    }

    // Guard 3: room exists
    if (!roomId) {
      addToast('Room not found — try refreshing', 'var(--red)');
      return;
    }

    // Guard 4: cooldown check
    if (submitState === 'cooldown') {
      addToast(`Wait ${cooldownLeft}s before submitting again`, 'var(--gold)');
      return;
    }

    // Guard 5: not in non-clickable states
    if (['disabled', 'submitting', 'judging'].includes(submitState)) {
      return;
    }

    // Guard 6: editor has code (from Monaco ref, not React state)
    const freshCode = editorRef.current?.getValue() ?? '';
    if (!freshCode.trim()) {
      addToast('Editor is empty', 'var(--red)');
      return;
    }

    // Transition to submitting
    setSubmitState('submitting');

    // Optimistic cooldown (server may correct)
    startCooldown(8);

    // Emit submission
    socket.emit('battle:submit', {
      roomId,
      userId: user?.id,
      code: freshCode,
      language: langId,
      submittedAt: Date.now(),
    });

    // Timeout safety: reset if no response in 12s
    submitTimeoutRef.current = setTimeout(() => {
      setSubmitState(hasAllPassed ? 'all_passed' : 'idle');
      addToast('No response from server', 'var(--red)');
    }, 12000);
  }, [
    socket,
    status,
    roomId,
    submitState,
    cooldownLeft,
    langId,
    user?.id,
    hasAllPassed,
    editorRef,
    addToast,
    startCooldown,
  ]);

  // Reset function
  const resetSubmitState = useCallback(() => {
    setSubmitState('disabled');
    setCooldownLeft(0);
    setJudgingProgress('');
    setTestCases([]);
    setHasAllPassed(false);
    if (submitTimeoutRef.current) clearTimeout(submitTimeoutRef.current);
    if (cooldownIntervalRef.current) clearInterval(cooldownIntervalRef.current);
  }, [setHasAllPassed]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (submitTimeoutRef.current) clearTimeout(submitTimeoutRef.current);
      if (cooldownIntervalRef.current) clearInterval(cooldownIntervalRef.current);
    };
  }, []);

  return {
    submitState,
    cooldownLeft,
    judgingProgress,
    testCases,
    handleSubmit,
    resetSubmitState,
  };
}
