import { motion, AnimatePresence } from 'framer-motion'
import { Trophy, Skull, Timer, Zap, Sword, Shield, FileCode, ChevronUp, ChevronDown, X } from 'lucide-react'
import { useBattleStore, type BattleResultData } from '../../store/battleStore'

interface BattleResultsProps {
  onRematch?: () => void
  onNextMatch?: () => void
  onClose?: () => void
}

export function BattleResults({ onRematch, onNextMatch, onClose }: BattleResultsProps) {
  const { battleResult, showBattleResults, currentUserId, hideBattleResults } = useBattleStore()

  if (!showBattleResults || !battleResult) return null

  const isWinner = currentUserId === battleResult.winnerId
  const isLoser = currentUserId === battleResult.loserId

  const formatDuration = (ms: number) => {
    const minutes = Math.floor(ms / 60000)
    const seconds = Math.floor((ms % 60000) / 1000)
    return `${minutes}m ${seconds}s`
  }

  const getReasonLabel = (reason: string) => {
    switch (reason) {
      case 'hp_depleted':
        return 'Opponent HP depleted'
      case 'timer_expired':
        return 'Time expired - Higher HP wins'
      case 'forfeit':
        return 'Opponent forfeited'
      case 'disconnect':
        return 'Opponent disconnected'
      default:
        return 'Battle ended'
    }
  }

  const getReasonIcon = (reason: string) => {
    switch (reason) {
      case 'hp_depleted':
        return <Sword className="w-5 h-5" />
      case 'timer_expired':
        return <Timer className="w-5 h-5" />
      case 'forfeit':
        return <X className="w-5 h-5" />
      case 'disconnect':
        return <Zap className="w-5 h-5" />
      default:
        return <Shield className="w-5 h-5" />
    }
  }

  const myStats = isWinner ? battleResult.stats.winner : battleResult.stats.loser
  const opponentStats = isWinner ? battleResult.stats.loser : battleResult.stats.winner

  const myEloChange = isWinner ? battleResult.eloGained : -battleResult.eloLost
  const myNewElo = isWinner ? battleResult.winnerNewElo : battleResult.loserNewElo
  const myOldElo = isWinner ? battleResult.winnerNewElo - battleResult.eloGained : battleResult.loserNewElo + battleResult.eloLost

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
      >
        <motion.div
          initial={{ scale: 0.9, y: 50 }}
          animate={{ scale: 1, y: 0 }}
          exit={{ scale: 0.9, y: 50 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="w-full max-w-lg mx-4 bg-slate-900 rounded-2xl border border-slate-700 shadow-2xl overflow-hidden"
        >
          {/* Header Banner */}
          <div
            className={`relative p-6 text-center ${
              isWinner
                ? 'bg-gradient-to-r from-amber-500 to-yellow-500'
                : isLoser
                ? 'bg-gradient-to-r from-slate-700 to-slate-800'
                : 'bg-gradient-to-r from-blue-500 to-cyan-500'
            }`}
          >
            <motion.div
              initial={{ scale: 0, rotate: -180 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ delay: 0.2, type: 'spring', stiffness: 200 }}
              className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-white/20 backdrop-blur-sm mb-4"
            >
              {isWinner ? (
                <Trophy className="w-10 h-10 text-white" />
              ) : isLoser ? (
                <Skull className="w-10 h-10 text-white" />
              ) : (
                <Shield className="w-10 h-10 text-white" />
              )}
            </motion.div>

            <motion.h2
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="text-4xl font-bold text-white mb-2"
            >
              {isWinner ? 'VICTORY!' : isLoser ? 'DEFEAT' : 'DRAW'}
            </motion.h2>

            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.4 }}
              className="text-white/80 flex items-center justify-center gap-2"
            >
              {getReasonIcon(battleResult.reason)}
              {getReasonLabel(battleResult.reason)}
            </motion.p>
          </div>

          {/* Content */}
          <div className="p-6 space-y-6">
            {/* ELO Change */}
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.5 }}
              className="text-center"
            >
              <div className="inline-flex items-center gap-3 bg-slate-800 rounded-xl px-6 py-4">
                <div className="text-slate-400">
                  <span className="text-sm">ELO Rating</span>
                  <div className="text-xl font-bold text-white">{myOldElo}</div>
                </div>

                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ delay: 0.7, type: 'spring' }}
                  className={`flex items-center gap-1 px-3 py-1 rounded-full font-bold ${
                    myEloChange > 0
                      ? 'bg-green-500/20 text-green-400'
                      : myEloChange < 0
                      ? 'bg-red-500/20 text-red-400'
                      : 'bg-slate-600/50 text-slate-400'
                  }`}
                >
                  {myEloChange > 0 ? (
                    <>
                      <ChevronUp className="w-5 h-5" />
                      +{myEloChange}
                    </>
                  ) : myEloChange < 0 ? (
                    <>
                      <ChevronDown className="w-5 h-5" />
                      {myEloChange}
                    </>
                  ) : (
                    '0'
                  )}
                  <span className="ml-1 text-sm">ELO</span>
                </motion.div>

                <div className="text-slate-400">
                  <span className="text-sm">New Rating</span>
                  <div className="text-xl font-bold text-white">{myNewElo}</div>
                </div>
              </div>
            </motion.div>

            {/* Stats Grid */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.6 }}
              className="grid grid-cols-2 gap-4"
            >
              <div className="bg-slate-800/50 rounded-xl p-4 border border-slate-700">
                <div className="flex items-center gap-2 text-slate-400 mb-2">
                  <Sword className="w-4 h-4" />
                  <span className="text-sm">Damage Dealt</span>
                </div>
                <div className="text-2xl font-bold text-white">{myStats.damageDealt}</div>
              </div>

              <div className="bg-slate-800/50 rounded-xl p-4 border border-slate-700">
                <div className="flex items-center gap-2 text-slate-400 mb-2">
                  <Shield className="w-4 h-4" />
                  <span className="text-sm">Damage Received</span>
                </div>
                <div className="text-2xl font-bold text-white">{myStats.damageReceived}</div>
              </div>

              <div className="bg-slate-800/50 rounded-xl p-4 border border-slate-700">
                <div className="flex items-center gap-2 text-slate-400 mb-2">
                  <FileCode className="w-4 h-4" />
                  <span className="text-sm">Submissions</span>
                </div>
                <div className="text-2xl font-bold text-white">{myStats.submissionCount}</div>
              </div>

              <div className="bg-slate-800/50 rounded-xl p-4 border border-slate-700">
                <div className="flex items-center gap-2 text-slate-400 mb-2">
                  <Timer className="w-4 h-4" />
                  <span className="text-sm">Battle Duration</span>
                </div>
                <div className="text-2xl font-bold text-white">{formatDuration(battleResult.duration)}</div>
              </div>
            </motion.div>

            {/* Opponent Stats */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.7 }}
              className="bg-slate-800/30 rounded-xl p-4 border border-slate-700"
 >
              <h3 className="text-slate-400 text-sm mb-3">
                vs {isWinner ? battleResult.loserUsername : battleResult.winnerUsername}
              </h3>
              <div className="grid grid-cols-3 gap-4 text-center">
                <div>
                  <div className="text-xs text-slate-500">Damage Dealt</div>
                  <div className="text-lg font-semibold text-slate-300">{opponentStats.damageDealt}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Submissions</div>
                  <div className="text-lg font-semibold text-slate-300">{opponentStats.submissionCount}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Final HP</div>
                  <div className="text-lg font-semibold text-slate-300">{opponentStats.finalHp}</div>
                </div>
              </div>
            </motion.div>

            {/* Puzzle Info */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.8 }}
              className="text-center text-slate-500 text-sm"
            >
              Problem: {battleResult.problemTitle}
            </motion.div>

            {/* Action Buttons */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.9 }}
              className="grid grid-cols-2 gap-4"
            >
              <button
                onClick={() => {
                  hideBattleResults()
                  onRematch?.()
                }}
                className="flex items-center justify-center gap-2 py-3 px-4 bg-slate-700 hover:bg-slate-600 text-white rounded-xl font-semibold transition-colors"
              >
                <Zap className="w-5 h-5" />
                Rematch
              </button>
              <button
                onClick={() => {
                  hideBattleResults()
                  onNextMatch?.()
                }}
                className="flex items-center justify-center gap-2 py-3 px-4 bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-600 hover:to-purple-600 text-white rounded-xl font-semibold transition-colors"
              >
                <Trophy className="w-5 h-5" />
                Next Match
              </button>
            </motion.div>

            {/* Close Button */}
            {onClose && (
              <motion.button
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 1 }}
                onClick={() => {
                  hideBattleResults()
                  onClose()
                }}
                className="w-full py-2 text-slate-500 hover:text-slate-300 text-sm transition-colors"
              >
                Close
              </motion.button>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  )
}
