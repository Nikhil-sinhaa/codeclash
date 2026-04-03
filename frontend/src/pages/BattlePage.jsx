import { motion, AnimatePresence } from 'framer-motion'
import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import Editor from '@monaco-editor/react'
import { useAuthStore } from '../stores/authStore'
import { useSocketStore } from '../stores/socketStore'
import toast from 'react-hot-toast'
import confetti from 'canvas-confetti'

// ─── Constants ─────────────────────────────────────────────────────────────
const LANGUAGE_OPTIONS = [
  { id: 63, name: 'JavaScript', monaco: 'javascript' },
  { id: 71, name: 'Python',     monaco: 'python'     },
  { id: 54, name: 'C++',        monaco: 'cpp'        },
  { id: 62, name: 'Java',       monaco: 'java'       },
  { id: 74, name: 'TypeScript', monaco: 'typescript' },
]
const STARTER_CODE = {
  63: `// JavaScript\nfunction solution(input) {\n  // your code here\n}`,
  71: `# Python\ndef solution(input):\n    pass`,
  54: `// C++\n#include <bits/stdc++.h>\nusing namespace std;\nint main() {\n}`,
  62: `// Java\nclass Solution {\n  public static void main(String[] args) {}\n}`,
  74: `// TypeScript\nfunction solution(input: any): any {\n}`,
}
const VERDICT_CONFIG = {
  AC:  { label: 'Accepted',              color: '#00ff88', bg: 'bg-green-500/10',  border: 'border-green-500/40',  icon: '✅' },
  WA:  { label: 'Wrong Answer',          color: '#ef4444', bg: 'bg-red-500/10',    border: 'border-red-500/40',    icon: '❌' },
  TLE: { label: 'Time Limit Exceeded',   color: '#f59e0b', bg: 'bg-yellow-500/10', border: 'border-yellow-500/40', icon: '⏱️' },
  RE:  { label: 'Runtime Error',         color: '#ef4444', bg: 'bg-red-500/10',    border: 'border-red-500/40',    icon: '💥' },
  CE:  { label: 'Compile Error',         color: '#a78bfa', bg: 'bg-purple-500/10', border: 'border-purple-500/40', icon: '🔧' },
  MLE: { label: 'Memory Limit Exceeded', color: '#f97316', bg: 'bg-orange-500/10', border: 'border-orange-500/40', icon: '🧠' },
}

// ─── Phase 1: Submit button state machine ──────────────────────────────────
// 8 states: disabled | idle | submitting | judging | cooldown | all_passed | partial | failed

const CooldownRing = ({ seconds, maxSeconds = 8 }) => {
  const r = 10
  const circ = 2 * Math.PI * r
  const offset = circ * (1 - Math.max(0, seconds) / maxSeconds)
  return (
    <svg width="32" height="32" viewBox="0 0 28 28"
      className="absolute inset-0 m-auto -rotate-90 pointer-events-none">
      <circle cx="14" cy="14" r={r} fill="none" stroke="#374151" strokeWidth="3" />
      <circle cx="14" cy="14" r={r} fill="none" stroke="#9ca3af" strokeWidth="3"
        strokeDasharray={circ} strokeDashoffset={offset}
        style={{ transition: 'stroke-dashoffset 1s linear' }} />
    </svg>
  )
}

const SubmitButton = ({ state, cooldownLeft, currentTest, totalTests, hasSolved, onClick, disabled }) => {
  const cfg = {
    disabled:   { label: 'Submit',           cls: 'bg-gray-700 text-gray-500 cursor-not-allowed opacity-60' },
    idle:       { label: 'Submit ⚡',          cls: 'bg-neon-green text-black hover:bg-green-400' },
    submitting: { label: 'Sending...',        cls: 'bg-blue-500 text-white animate-pulse' },
    judging:    { label: currentTest > 0 ? `Running tests... ${currentTest}/${totalTests}` : 'Running tests...', cls: 'bg-amber-500 text-black animate-pulse' },
    cooldown:   { label: `Wait ${cooldownLeft}s`, cls: 'bg-gray-600 text-gray-300 relative overflow-hidden' },
    all_passed: { label: hasSolved ? 'Improve ↑' : '✓ Solved!', cls: hasSolved ? 'bg-cyan-500 text-black hover:bg-cyan-400' : 'bg-green-400 text-black animate-pulse hover:bg-green-300' },
    partial:    { label: 'Improve score ↑',  cls: 'bg-amber-500 text-black hover:bg-amber-400' },
    failed:     { label: 'Try again ↺',      cls: 'bg-red-500 text-white hover:bg-red-400' },
  }[state] ?? { label: 'Submit ⚡', cls: 'bg-neon-green text-black' }

  const isDisabled = state === 'disabled' || state === 'cooldown' || state === 'submitting' || state === 'judging' || disabled

  return (
    <motion.button
      id="submit-btn"
      whileHover={!isDisabled ? { scale: 1.05 } : {}}
      whileTap={!isDisabled ? { scale: 0.95 } : {}}
      onClick={!isDisabled ? onClick : undefined}
      disabled={isDisabled}
      className={`relative px-5 py-1.5 font-bold text-sm rounded-lg transition-all ${cfg.cls}`}
      style={state === 'all_passed' && !hasSolved ? { boxShadow: '0 0 14px #00ff8880' } : {}}
    >
      {state === 'cooldown' && <CooldownRing seconds={cooldownLeft} />}
      <span className="relative z-10">{cfg.label}</span>
    </motion.button>
  )
}

// ─── HP Bar ────────────────────────────────────────────────────────────────
const HPBar = ({ current, max = 500, label, color, isOpponent }) => {
  const pct = Math.max(0, (current / max) * 100)
  const barColor = pct > 60 ? color : pct > 30 ? '#f59e0b' : '#ef4444'
  return (
    <div className={`flex flex-col gap-1 ${isOpponent ? 'items-end' : 'items-start'} flex-1`}>
      <div className={`flex items-center gap-2 ${isOpponent ? 'flex-row-reverse' : ''}`}>
        <span className="text-xs font-bold text-gray-400">{label}</span>
        <span className="text-sm font-bold" style={{ color: barColor }}>{current} HP</span>
      </div>
      <div className="w-full h-4 bg-gray-800 rounded-full overflow-hidden border border-gray-700">
        <motion.div className="h-full rounded-full"
          style={{ backgroundColor: barColor, boxShadow: `0 0 8px ${barColor}60` }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.5, ease: 'easeOut' }} />
      </div>
    </div>
  )
}

// ─── Forfeit Modal (Phase 6: 5s countdown) ─────────────────────────────────
const ForfeitModal = ({ onConfirm, onCancel }) => {
  const [countdown, setCountdown] = useState(5)
  useEffect(() => {
    const t = setInterval(() => setCountdown(p => Math.max(0, p - 1)), 1000)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        className="bg-gray-900 border border-red-500/40 rounded-2xl p-8 text-center max-w-sm w-full mx-4">
        <div className="text-5xl mb-4">🏳️</div>
        <h3 className="text-xl font-black text-red-400 mb-2">Forfeit Battle?</h3>
        <p className="text-gray-400 text-sm mb-6">You will lose the match and take an ELO penalty.</p>
        <div className="flex gap-3 justify-center">
          <motion.button whileTap={{ scale: 0.95 }} onClick={onCancel}
            className="px-6 py-2 border border-gray-600 text-gray-300 rounded-lg hover:bg-gray-800 transition-colors">
            Cancel
          </motion.button>
          <motion.button whileTap={{ scale: 0.95 }}
            onClick={countdown === 0 ? onConfirm : undefined}
            className={`px-6 py-2 rounded-lg font-bold transition-colors ${
              countdown === 0 ? 'bg-red-500 text-white hover:bg-red-400 cursor-pointer' : 'bg-red-500/30 text-red-400/60 cursor-not-allowed'
            }`}>
            {countdown > 0 ? `Forfeit (${countdown}s)` : 'Confirm Forfeit'}
          </motion.button>
        </div>
      </motion.div>
    </div>
  )
}

// ─── SubmitResultPanel ─────────────────────────────────────────────────────
const SubmitResultPanel = ({ result, onClose, visibleTestCount }) => {
  const [cooldownLeft, setCooldownLeft] = useState(result?.retryIn || 0)
  useEffect(() => {
    if (!result?.cooldown) return
    setCooldownLeft(result.retryIn || 8)
    const t = setInterval(() => setCooldownLeft(p => Math.max(0, p - 1)), 1000)
    return () => clearInterval(t)
  }, [result])

  if (!result) return null

  if (result.judging) {
    const cur = result.currentTest || 0, tot = result.totalTests || 0
    const pct = tot > 0 ? Math.round((cur / tot) * 100) : 0
    return (
      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
        className="border-t border-gray-700/50 bg-gray-900/90">
        <div className="p-3">
          <div className="flex justify-between mb-1">
            <span className="text-yellow-400 text-xs font-bold">⏳ Judging…</span>
            {tot > 0 && <span className="text-gray-400 text-xs">{cur}/{tot}</span>}
          </div>
          <div className="w-full h-1.5 bg-gray-800 rounded-full overflow-hidden">
            <motion.div className="h-full bg-yellow-400 rounded-full"
              animate={{ width: tot > 0 ? `${pct}%` : '25%' }}
              transition={tot > 0 ? { duration: 0.3 } : { repeat: Infinity, duration: 1, ease: 'easeInOut' }}
              style={{ boxShadow: '0 0 6px #f59e0b80' }} />
          </div>
        </div>
      </motion.div>
    )
  }

  if (result.cooldown) return (
    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
      className="border-t border-yellow-500/30 bg-yellow-500/5">
      <div className="p-3 flex items-center gap-3">
        <motion.span animate={{ scale: [1, 1.2, 1] }} transition={{ repeat: Infinity, duration: 1 }} className="text-xl">⏳</motion.span>
        <div className="flex-1">
          <p className="text-yellow-400 text-sm font-bold">Cooldown</p>
          <p className="text-gray-400 text-xs">Retry in <span className="text-yellow-300 font-bold">{cooldownLeft}s</span></p>
        </div>
        <button onClick={onClose} className="text-gray-600 hover:text-gray-300 text-xs">✕</button>
      </div>
    </motion.div>
  )

  if (result.verdict === 'JUDGE_TIMEOUT') return (
    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
      className="border-t border-orange-500/30 bg-orange-500/5">
      <div className="p-3 flex items-center gap-3">
        <span className="text-2xl">⚡</span>
        <p className="text-orange-400 text-sm flex-1">Execution service unavailable — submit not counted.</p>
        <button onClick={onClose} className="text-gray-600 hover:text-gray-300 text-xs">✕</button>
      </div>
    </motion.div>
  )

  if (result.error && !result.verdict) return (
    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
      className="border-t border-red-500/30 bg-red-500/5">
      <div className="p-3 flex items-center gap-3">
        <span className="text-2xl">{result.code === 'BATTLE_ENDED' ? '🏁' : result.code === 'FORBIDDEN_PATTERN' ? '🚫' : '❌'}</span>
        <p className="text-sm text-red-300 flex-1">{result.error}</p>
        <button onClick={onClose} className="text-gray-600 hover:text-gray-300 text-xs">✕</button>
      </div>
    </motion.div>
  )

  if (result.hint) return (
    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
      className="border-t border-yellow-500/30 bg-yellow-500/5">
      <div className="p-3 flex items-center gap-3">
        <span className="text-2xl">💡</span>
        <p className="text-yellow-300 text-sm flex-1">{result.hint}</p>
        <button onClick={onClose} className="text-gray-600 hover:text-gray-300 text-xs">✕</button>
      </div>
    </motion.div>
  )

  const verdict = result.verdict || (result.passed ? 'AC' : 'WA')
  const vc = VERDICT_CONFIG[verdict] || VERDICT_CONFIG.WA
  const allPassed = result.passedTests === result.totalTests

  return (
    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
      className={`border-t overflow-hidden ${vc.border} ${vc.bg}`}>
      <div className="p-3 space-y-2">
        <div className="flex items-center gap-3">
          <span className="text-xl">{vc.icon}</span>
          <div className="flex-1">
            {result.isFirstSolve && (
              <motion.p initial={{ scale: 0.8 }} animate={{ scale: 1 }}
                className="text-yellow-300 font-black text-xs mb-0.5" style={{ textShadow: '0 0 10px #fde047' }}>
                🏆 FIRST SOLVE! +25 bonus damage!
              </motion.p>
            )}
            {result.isResubmit && !result.isFirstSolve && allPassed && (
              <p className="text-cyan-400 text-xs mb-0.5">🔁 Score improved!</p>
            )}
            <p className="font-bold text-sm" style={{ color: vc.color }}>{vc.label}</p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            {result.damage > 0 && <span className="text-orange-400 font-bold">💥 {result.damage} dmg</span>}
            {result.avgRuntimeMs > 0 && <span className="text-gray-400">⏱ {result.avgRuntimeMs}ms</span>}
            {result.totalTests > 0 && (
              <span className={allPassed ? 'text-green-400' : 'text-gray-400'}>
                {result.passedTests}/{result.totalTests}
              </span>
            )}
          </div>
          <button onClick={onClose} className="text-gray-600 hover:text-gray-300 text-xs">✕</button>
        </div>

        {/* Breakdown string — Phase 5 spec */}
        {result.isMine && result.damage > 0 && result.breakdown && (
          <p className="text-xs text-gray-500 font-mono">
            Base {result.breakdown.base} × {(result.breakdown.speed / 100).toFixed(2)} spd
            {result.breakdown.allPass > 0 ? ` +${result.breakdown.allPass} all` : ''}
            {result.breakdown.firstSolve > 0 ? ` +${result.breakdown.firstSolve} 1st` : ''}
            {result.breakdown.efficiency > 0 ? ` +${result.breakdown.efficiency} eff` : ''}
            {result.breakdown.chip > 0 ? ` +${result.breakdown.chip} chip` : ''}
            {' '}= {result.damage} dmg
          </p>
        )}

        {/* CE: compile error */}
        {verdict === 'CE' && result.error && (
          <div className="bg-black/40 rounded p-2 font-mono text-xs text-purple-300 border border-purple-500/20">
            {result.lineNumber && <span className="text-purple-500 mr-2">Line {result.lineNumber}:</span>}
            {result.error}
          </div>
        )}

        {/* WA: diff card */}
        {verdict === 'WA' && result.firstFailingTest && !result.firstFailingTest.isHidden && (
          <div className="bg-black/40 rounded p-2 border border-red-500/20 space-y-0.5 font-mono text-xs">
            {result.firstFailingTest.input && (
              <div><span className="text-gray-500">Input:    </span><span className="text-cyan-300">{result.firstFailingTest.input}</span></div>
            )}
            <div><span className="text-gray-500">Expected: </span><span className="text-green-300">{result.firstFailingTest.expected}</span></div>
            <div><span className="text-gray-500">Got:      </span><span className="text-red-300">{result.firstFailingTest.actual || '(empty)'}</span></div>
          </div>
        )}

        {/* Test rows with stagger reveal — Phase 5 */}
        {result.results && result.results.length > 0 && verdict !== 'CE' && (
          <div className="space-y-1">
            {result.results.filter(r => !r.isHidden).slice(0, visibleTestCount ?? result.results.length).map((r, i) => (
              <motion.div key={i} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.08 }}
                className="flex items-center gap-2 text-xs">
                <span>{r.passed ? '✅' : VERDICT_CONFIG[r.verdict]?.icon || '❌'}</span>
                <span className="text-gray-400">Test {i + 1}</span>
                {r.runtimeMs > 0 && <span className="text-gray-600">{r.runtimeMs}ms</span>}
                {!r.passed && r.verdict && r.verdict !== 'WA' && (
                  <span style={{ color: VERDICT_CONFIG[r.verdict]?.color }} className="text-xs">
                    {VERDICT_CONFIG[r.verdict]?.label}
                  </span>
                )}
              </motion.div>
            ))}
            {result.hiddenTotal > 0 && (
              <p className="text-gray-500 text-xs pt-1 border-t border-gray-700/40">
                🔒 {result.hiddenPassed}/{result.hiddenTotal} hidden tests
              </p>
            )}
          </div>
        )}
      </div>
    </motion.div>
  )
}

// ─── Main BattlePage ───────────────────────────────────────────────────────
function BattlePage() {
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const {
    battle, battleStatus, countdownSeconds, hp,
    battleResult, submitResult, spellEffects, opponentEvent,
    submitCode, castSpell, forfeit, resetBattle, clearSubmitResult,
    myUserId,
  } = useSocketStore()

  const editorRef = useRef(null)
  const [langId, setLangId] = useState(63)
  const [mana, setMana] = useState(100)
  const [timeLeft, setTimeLeft] = useState(null)
  const [activeTab, setActiveTab] = useState('problem')

  // Phase 1: submit state machine
  const [submitState, setSubmitState] = useState('idle')
  const [cooldownLeft, setCooldownLeft] = useState(0)
  const [hasSolved, setHasSolved] = useState(false)
  const cooldownRef = useRef(null)
  const submitTimeoutRef = useRef(null)

  // Phase 5: stagger reveal
  const [visibleTestCount, setVisibleTestCount] = useState(0)
  const [floatingDamage, setFloatingDamage] = useState(null)
  const [firstSolveBanner, setFirstSolveBanner] = useState(false)
  const [opponentSolvedBanner, setOpponentSolvedBanner] = useState(false)
  const [submissionBadge, setSubmissionBadge] = useState(0)
  const [showResult, setShowResult] = useState(false)

  // Phase 6
  const [showForfeit, setShowForfeit] = useState(false)
  const timerRef = useRef(null)

  // Redirect if no battle
  useEffect(() => {
    if (!battle && battleStatus === 'idle') navigate('/lobby')
  }, [battle, battleStatus])

  // Timer
  useEffect(() => {
    if (battle && battleStatus === 'active') {
      setTimeLeft(battle.timeLimitSeconds || 300)
      timerRef.current = setInterval(() => {
        setTimeLeft(p => { if (p <= 1) { clearInterval(timerRef.current); return 0 } return p - 1 })
      }, 1000)
    }
    return () => clearInterval(timerRef.current)
  }, [battleStatus, battle])

  // Reset editor on language change
  useEffect(() => {
    if (editorRef.current) editorRef.current.setValue(STARTER_CODE[langId] || '')
  }, [langId])

  // ── Drive submitState from socketStore submitResult ──────────────────────
  useEffect(() => {
    if (!submitResult) {
      if (battleStatus !== 'active') setSubmitState('disabled')
      // don't reset from all_passed/partial/failed automatically — keep label
      return
    }
    if (submitResult.judging) {
      setSubmitState(submitResult.received ? 'judging' : 'submitting')
      return
    }
    if (submitResult.cooldown) {
      setSubmitState('cooldown')
      setCooldownLeft(submitResult.retryIn || 8)
      clearInterval(cooldownRef.current)
      cooldownRef.current = setInterval(() => {
        setCooldownLeft(p => {
          if (p <= 1) { clearInterval(cooldownRef.current); setSubmitState(hasSolved ? 'all_passed' : 'idle'); return 0 }
          return p - 1
        })
      }, 1000)
      return
    }
    // Verdict arrived — clear any pending 12s timeout
    clearTimeout(submitTimeoutRef.current)

    if (!submitResult.isMine) return // opponent's result, don't change our button

    const allPassed = submitResult.passedTests === submitResult.totalTests && submitResult.passedTests > 0
    if (allPassed) {
      setSubmitState('all_passed')
      setHasSolved(true)
    } else if ((submitResult.passedTests || 0) > 0) {
      setSubmitState('partial')
    } else {
      setSubmitState(submitResult.verdict || submitResult.error ? 'failed' : 'idle')
    }
  }, [submitResult, battleStatus])

  // ── Phase 5: stagger reveal of test rows ────────────────────────────────
  useEffect(() => {
    if (!submitResult || submitResult.judging) return
    const total = submitResult.results?.filter(r => !r.isHidden).length || 0
    if (total === 0) return
    setVisibleTestCount(0)
    setShowResult(true)
    let i = 0
    const t = setInterval(() => {
      i++
      setVisibleTestCount(i)
      if (i >= total) clearInterval(t)
    }, 80)
    return () => clearInterval(t)
  }, [submitResult])

  // ── Phase 5: first-solve banner + confetti ───────────────────────────────
  useEffect(() => {
    if (!submitResult || submitResult.judging) return
    if (submitResult.isMine && submitResult.isFirstSolve) {
      setFirstSolveBanner(true)
      confetti({ particleCount: 150, spread: 70, origin: { y: 0.6 }, colors: ['#00ff88', '#00d4ff', '#fde047', '#f97316'] })
      setTimeout(() => setFirstSolveBanner(false), 5000)
    }
    if (!submitResult.isMine && submitResult.isFirstSolve) {
      setOpponentSolvedBanner(true)
      setTimeout(() => setOpponentSolvedBanner(false), 4000)
    }
    if (submitResult.damage > 0 && submitResult.isMine !== undefined) {
      const id = Date.now()
      setFloatingDamage({ amount: submitResult.damage, id })
      setTimeout(() => setFloatingDamage(null), 1400)
    }
    if (submitResult.submissionCount) setSubmissionBadge(submitResult.submissionCount)
  }, [submitResult])

  // ── Handler ───────────────────────────────────────────────────────────────
  const handleSubmit = () => {
    const { socket, connected } = useSocketStore.getState()

    // Phase 1 guards (in order)
    if (!connected || !socket?.connected) { toast.error('Reconnecting...'); return }
    if (battleStatus !== 'active') { toast.error("Battle hasn't started yet"); return }
    if (!battle?.roomId) { toast.error('Room not found'); return }
    if (submitState === 'cooldown') { toast.error(`Wait ${cooldownLeft}s`); return }
    const code = editorRef.current?.getValue() ?? ''
    if (!code.trim()) { toast.error('Editor is empty'); return }

    clearSubmitResult()
    setShowResult(false)
    setSubmitState('submitting')

    // Optimistic 8s cooldown
    setCooldownLeft(8)

    // 12s client timeout (Phase 1 spec)
    clearTimeout(submitTimeoutRef.current)
    submitTimeoutRef.current = setTimeout(() => {
      setSubmitState('idle')
      clearSubmitResult()
      toast.error('No response from server — try again')
    }, 12000)

    submitCode(battle.roomId, code, langId)
  }

  const handleForfeitConfirm = () => {
    setShowForfeit(false)
    forfeit(battle?.roomId)
  }

  const formatTime = (s) => {
    if (s === null || s === undefined) return '--:--'
    const m = Math.floor(s / 60), sec = s % 60
    return `${m}:${sec.toString().padStart(2, '0')}`
  }

  const puzzle = battle?.puzzle

  // ── Countdown screen ─────────────────────────────────────────────────────
  if (battleStatus === 'countdown') return (
    <div className="fixed inset-0 flex items-center justify-center bg-black/80 z-50">
      <div className="text-center">
        <p className="text-2xl text-gray-300 mb-4">Battle starts in</p>
        <AnimatePresence mode="wait">
          <motion.div key={countdownSeconds} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 2, opacity: 0 }} transition={{ duration: 0.5 }}
            className="text-9xl font-black text-neon-blue" style={{ textShadow: '0 0 40px #00d4ff' }}>
            {countdownSeconds || '⚔️'}
          </motion.div>
        </AnimatePresence>
        {battle?.opponentName && (
          <p className="text-xl text-gray-400 mt-4">
            vs <span className="text-neon-green font-bold">{battle.opponentName}</span>
            <span className="text-gray-500"> (ELO: {battle.opponentElo})</span>
          </p>
        )}
      </div>
    </div>
  )

  // ── Battle ended screen (Phase 6) ────────────────────────────────────────
  if (battleStatus === 'ended' && battleResult) {
    const isWinner = battleResult.winnerId === (myUserId || user?.id)
    const isDraw = battleResult.reason === 'timer_expired' && battleResult.finalHp1 === battleResult.finalHp2
    const eloChange = isWinner ? battleResult.winnerEloChange : battleResult.loserEloChange
    const newElo = isWinner ? battleResult.winnerNewElo : battleResult.loserNewElo

    return (
      <div className="fixed inset-0 flex items-center justify-center bg-black/90 z-50 overflow-y-auto py-4">
        <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
          className="glass-card p-8 text-center max-w-md w-full mx-4">
          <motion.div animate={{ rotate: isWinner && !isDraw ? [0, -10, 10, 0] : 0 }}
            transition={{ repeat: 3, duration: 0.3 }} className="text-7xl mb-3">
            {isDraw ? '🤝' : isWinner ? '🏆' : '💀'}
          </motion.div>

          <h2 className={`text-4xl font-black mb-1 ${isDraw ? 'text-yellow-400' : isWinner ? 'text-yellow-400' : 'text-red-400'}`}>
            {isDraw ? 'DRAW!' : isWinner ? 'VICTORY!' : 'DEFEAT'}
          </h2>
          {battleResult.reason === 'timer_expired' && (
            <p className="text-gray-500 text-xs mb-2">⏱ Time's up — decided by HP</p>
          )}
          {battleResult.reason === 'forfeit' && (
            <p className="text-gray-500 text-xs mb-2">🏳️ Opponent forfeited</p>
          )}

          <p className="text-gray-400 mb-4">
            {isDraw ? "It's a draw!" : isWinner
              ? `You defeated ${battle?.opponentName || battleResult.loserName}!`
              : `${battleResult.winnerName} defeated you!`}
          </p>

          {/* ELO change */}
          <div className={`text-3xl font-black mb-4 ${eloChange >= 0 ? 'text-green-400' : 'text-red-400'}`}>
            {eloChange >= 0 ? `+${eloChange}` : eloChange} ELO {eloChange >= 0 ? '↑' : '↓'}
          </div>
          {newElo && <p className="text-gray-500 text-xs mb-4">New ELO: {newElo}</p>}

          {/* Achievements */}
          {battleResult.newAchievements?.length > 0 && (
            <div className="mb-4 p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/30">
              <p className="text-yellow-400 font-bold text-sm mb-2">🎖️ New Achievements!</p>
              {battleResult.newAchievements.map(a => (
                <div key={a.id} className="flex items-center gap-2 justify-center text-xs text-gray-300">
                  <span>{a.icon}</span><span>{a.name}</span>
                </div>
              ))}
            </div>
          )}

          {/* Phase 6: Rematch / Next Match / Back */}
          <div className="flex flex-col gap-2 mt-4">
            <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}
              onClick={() => { resetBattle(); navigate('/lobby') }}
              className="px-6 py-2.5 bg-neon-green text-black font-bold rounded-lg hover:bg-green-400 transition-colors">
              ⚡ Next Match
            </motion.button>
            <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}
              onClick={() => { resetBattle(); navigate('/lobby') }}
              className="px-6 py-2 border border-cyan-500/50 text-cyan-400 font-bold rounded-lg hover:bg-cyan-500/10 transition-colors">
              🔁 Rematch
            </motion.button>
            <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}
              onClick={() => { resetBattle(); navigate('/lobby') }}
              className="px-6 py-2 text-gray-500 text-sm hover:text-gray-300 transition-colors">
              ← Back to Lobby
            </motion.button>
          </div>
        </motion.div>
      </div>
    )
  }

  // ── Main battle UI ────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-screen max-h-screen overflow-hidden">

      {/* ── Phase 5 banners ── */}
      <AnimatePresence>
        {firstSolveBanner && (
          <motion.div initial={{ y: -60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -60, opacity: 0 }}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-yellow-500/90 text-black px-8 py-3 rounded-xl font-black text-lg shadow-lg"
            style={{ boxShadow: '0 0 30px #fde04780' }}>
            🏆 FIRST SOLVE! +25 bonus damage!
          </motion.div>
        )}
        {opponentSolvedBanner && (
          <motion.div initial={{ y: -60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -60, opacity: 0 }}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-red-600/90 text-white px-8 py-3 rounded-xl font-black text-sm shadow-lg"
            style={{ boxShadow: '0 0 20px #ef444480' }}>
            ⚠ Opponent solved it!
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Top Bar: HP + Timer ── */}
      <div className="flex items-center gap-4 px-4 py-2 bg-gray-900/80 border-b border-gray-700/50 backdrop-blur-sm relative">
        <HPBar current={hp.my} label={user?.username || 'You'} color="#00ff88" isOpponent={false} />

        <div className="flex flex-col items-center min-w-[90px] relative">
          {/* Opponent submitting pulse */}
          <AnimatePresence>
            {opponentEvent?.type === 'submitted' && (
              <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
                className="absolute -top-7 left-1/2 -translate-x-1/2 bg-red-500/90 text-white text-xs px-3 py-1 rounded-full font-bold whitespace-nowrap z-10"
                style={{ boxShadow: '0 0 10px #ef4444' }}>
                <motion.span animate={{ opacity: [1, 0.5, 1] }} transition={{ repeat: Infinity, duration: 0.8 }}>
                  🔥 Opponent submitting...
                </motion.span>
              </motion.div>
            )}
          </AnimatePresence>

          <div className={`text-2xl font-black tabular-nums ${timeLeft !== null && timeLeft < 60 ? 'text-red-400' : 'text-neon-blue'}`}>
            {formatTime(timeLeft)}
          </div>
          <div className="text-xs text-gray-500">Time Left</div>

          {/* Floating damage number */}
          <AnimatePresence>
            {floatingDamage && (
              <motion.div key={floatingDamage.id}
                initial={{ opacity: 1, y: 0, scale: 1 }} animate={{ opacity: 0, y: -50, scale: 2 }}
                exit={{ opacity: 0 }} transition={{ duration: 1.2, ease: 'easeOut' }}
                className="absolute text-xl font-black text-orange-400 pointer-events-none z-20"
                style={{ textShadow: '0 0 10px #f97316', top: '50%', left: '50%', transform: 'translate(-50%,-50%)' }}>
                -{floatingDamage.amount}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <HPBar current={hp.opponent} label={battle?.opponentName || 'Opponent'} color="#00d4ff" isOpponent={true} />
      </div>

      {/* ── Main Layout ── */}
      <div className="flex flex-1 overflow-hidden">

        {/* ── Left Panel: Problem + Spells ── */}
        <div className="w-[380px] min-w-[280px] flex flex-col border-r border-gray-700/50 bg-gray-900/50">
          <div className="flex border-b border-gray-700/50">
            {['problem', 'testcases'].map(tab => (
              <button key={tab} onClick={() => setActiveTab(tab)}
                className={`flex-1 py-2 text-sm font-medium capitalize transition-colors ${
                  activeTab === tab ? 'text-neon-blue border-b-2 border-neon-blue bg-neon-blue/5' : 'text-gray-500 hover:text-gray-300'
                }`}>
                {tab === 'problem' ? '📋 Problem' : '🧪 Tests'}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 text-sm">
            {activeTab === 'problem' && puzzle && (
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-white">{puzzle.title}</h2>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                    puzzle.difficulty === 'easy' ? 'bg-green-500/20 text-green-400' :
                    puzzle.difficulty === 'medium' ? 'bg-yellow-500/20 text-yellow-400' :
                    'bg-red-500/20 text-red-400'}`}>{puzzle.difficulty}</span>
                </div>
                <p className="text-gray-300 leading-relaxed whitespace-pre-wrap">{puzzle.description}</p>
                {puzzle.examples?.length > 0 && (
                  <div>
                    <p className="text-gray-400 font-semibold mb-2">Examples:</p>
                    {puzzle.examples.map((ex, i) => (
                      <div key={i} className="bg-black/40 rounded-lg p-3 mb-2 border border-gray-700/50 font-mono text-xs">
                        <div className="text-gray-400">Input: <span className="text-cyan-300">{ex.input}</span></div>
                        <div className="text-gray-400">Output: <span className="text-green-300">{ex.output || ex.expectedOutput}</span></div>
                        {ex.explanation && <div className="text-gray-500 mt-1">{ex.explanation}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {activeTab === 'testcases' && puzzle?.testCases && (
              <div className="space-y-3">
                <p className="text-gray-400 text-xs">Visible cases (hidden cases run on submit)</p>
                {puzzle.testCases.map((tc, i) => (
                  <div key={i} className="bg-black/40 rounded-lg p-3 border border-gray-700/50 font-mono text-xs">
                    <div className="text-gray-400 mb-1 font-bold">Test {i + 1}</div>
                    <div className="text-gray-400">Input: <span className="text-cyan-300">{tc.input}</span></div>
                    <div className="text-gray-400">Expected: <span className="text-green-300">{tc.expectedOutput}</span></div>
                  </div>
                ))}
              </div>
            )}
            {!puzzle && <div className="text-gray-500 text-center py-8">Loading problem...</div>}
          </div>

          {/* Spells */}
          <div className="border-t border-gray-700/50 p-3 bg-black/20">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-gray-400 font-semibold">✨ Spells</span>
              <span className="text-xs text-purple-400 font-bold">{mana}/100 mana</span>
            </div>
            <div className="w-full h-1.5 bg-gray-800 rounded-full mb-3 overflow-hidden">
              <motion.div className="h-full rounded-full bg-purple-500"
                animate={{ width: `${mana}%` }} style={{ boxShadow: '0 0 8px #a855f760' }} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[{id:'hint',icon:'💡',name:'Hint',cost:30},{id:'time_freeze',icon:'❄️',name:'Freeze',cost:50},{id:'slow',icon:'🐌',name:'Slow',cost:40}].map(s => (
                <motion.button key={s.id} whileHover={{ scale: mana >= s.cost ? 1.05 : 1 }} whileTap={{ scale: mana >= s.cost ? 0.95 : 1 }}
                  onClick={() => {
                    if (mana < s.cost) return
                    castSpell(battle?.roomId, s.id)
                    setMana(m => Math.max(0, m - s.cost))
                    toast(`🪄 ${s.name} cast!`, { duration: 2000 })
                  }}
                  className={`flex flex-col items-center gap-0.5 p-2 rounded-lg border text-xs transition-all ${
                    mana >= s.cost ? 'border-purple-500/50 hover:bg-purple-500/20 cursor-pointer' : 'border-gray-700 opacity-40 cursor-not-allowed'
                  }`}>
                  <span className="text-xl">{s.icon}</span>
                  <span className="text-gray-300">{s.name}</span>
                  <span className="text-purple-400 font-bold">{s.cost}✨</span>
                </motion.button>
              ))}
            </div>
          </div>
        </div>

        {/* ── Right Panel: Editor ── */}
        <div className="flex-1 flex flex-col">
          {/* Toolbar */}
          <div className="flex items-center gap-3 px-4 py-2 bg-gray-900/70 border-b border-gray-700/50 flex-wrap">
            <select value={langId} onChange={e => setLangId(Number(e.target.value))}
              className="bg-gray-800 border border-gray-600 text-sm text-white rounded px-2 py-1 focus:outline-none focus:border-cyan-500">
              {LANGUAGE_OPTIONS.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>

            <div className="flex-1" />

            {/* Submission count badge */}
            {submissionBadge > 0 && (
              <span className="text-xs bg-gray-700 text-gray-300 px-2 py-0.5 rounded-full">
                #{submissionBadge} submit
              </span>
            )}

            {/* Live verdict pill */}
            {submitResult && !submitResult.judging && submitResult.verdict && submitResult.isMine && (
              <motion.span initial={{ scale: 0.8 }} animate={{ scale: 1 }}
                className="text-xs font-bold px-2 py-0.5 rounded-full"
                style={{ color: VERDICT_CONFIG[submitResult.verdict]?.color || '#9ca3af',
                         background: `${VERDICT_CONFIG[submitResult.verdict]?.color || '#9ca3af'}20` }}>
                {VERDICT_CONFIG[submitResult.verdict]?.icon} {submitResult.verdict}
              </motion.span>
            )}

            {/* Phase 1 state machine button */}
            <SubmitButton
              state={submitState}
              cooldownLeft={cooldownLeft}
              currentTest={submitResult?.currentTest || 0}
              totalTests={submitResult?.totalTests || 0}
              hasSolved={hasSolved}
              onClick={handleSubmit}
            />

            <motion.button id="forfeit-btn" whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}
              onClick={() => setShowForfeit(true)}
              className="px-3 py-1.5 border border-red-500/50 text-red-400 text-sm rounded-lg hover:bg-red-500/10 transition-colors">
              🏳️ Forfeit
            </motion.button>
          </div>

          {/* Monaco */}
          <div className="flex-1 overflow-hidden">
            <Editor height="100%"
              language={LANGUAGE_OPTIONS.find(l => l.id === langId)?.monaco || 'javascript'}
              defaultValue={STARTER_CODE[langId] || ''}
              onMount={editor => { editorRef.current = editor }}
              theme="vs-dark"
              options={{
                fontSize: 14, minimap: { enabled: false }, scrollBeyondLastLine: false,
                wordWrap: 'on', lineNumbers: 'on', padding: { top: 12, bottom: 12 },
                fontFamily: "'JetBrains Mono', 'Fira Code', monospace", fontLigatures: true,
              }} />
          </div>

          {/* Submit result panel */}
          <AnimatePresence>
            {showResult && submitResult && (
              <SubmitResultPanel result={submitResult} visibleTestCount={visibleTestCount}
                onClose={() => { setShowResult(false); clearSubmitResult() }} />
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Spell overlay */}
      <AnimatePresence>
        {spellEffects?.length > 0 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 pointer-events-none z-40 flex items-center justify-center">
            {spellEffects.map(effect => (
              <motion.div key={effect.id} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 1.5, opacity: 0 }} className="absolute text-8xl"
                style={{ textShadow: '0 0 30px rgba(168,85,247,0.8)' }}>
                {effect.spellType === 'time_freeze' ? '❄️' : effect.spellType === 'slow' ? '🐌' : '💡'}
              </motion.div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Phase 6: forfeit modal */}
      {showForfeit && (
        <ForfeitModal
          onConfirm={handleForfeitConfirm}
          onCancel={() => setShowForfeit(false)}
        />
      )}
    </div>
  )
}

export default BattlePage
