import React from 'react';
import { motion } from 'framer-motion';
import { useBattleStore, BattleResultData } from '../store/battleStore';
import Modal from './ui/Modal';

interface BattleResultsModalProps {
  isOpen: boolean;
  onClose: () => void;
  result: BattleResultData | null;
  currentUserId: string | null;
}

const BattleResultsModal: React.FC<BattleResultsModalProps> = ({
  isOpen,
  onClose,
  result,
  currentUserId
}) => {
  const { requestRematch, findNextMatch, hideBattleResults } = useBattleStore();

  if (!result || !currentUserId) return null;

  const isWinner = result.winnerId === currentUserId;
  const isDraw = result.winnerId === result.loserId; // Shouldn't happen but just in case

  // Get stats for current user
  const myStats = isWinner ? result.stats.winner : result.stats.loser;

  // ELO change display
  const eloChange = isWinner ? result.eloGained : -result.eloLost;
  const newElo = isWinner ? result.winnerNewElo : result.loserNewElo;
  const eloSign = eloChange >= 0 ? '+' : '';
  const eloArrow = eloChange >= 0 ? '↑' : '↓';
  const eloColor = eloChange >= 0 ? 'text-green-400' : 'text-red-400';
  const eloBgColor = eloChange >= 0 ? 'bg-green-500/20' : 'bg-red-500/20';

  // Reason display
  const reasonMap: Record<string, string> = {
    'hp_depleted': 'HP Depleted',
    'timer_expired': 'Time Expired',
    'forfeit': 'Forfeit',
    'disconnect': 'Disconnect'
  };

  // Format duration
  const formatDuration = (ms: number) => {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  };

  const handleRematch = () => {
    requestRematch();
    hideBattleResults();
  };

  const handleNextMatch = () => {
    findNextMatch();
    hideBattleResults();
  };

  const handleViewReplay = () => {
    // TODO: Navigate to replay page
    console.log('View replay:', result);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      variant="neon"
      showCloseButton={false}
    >
      <div className="text-center space-y-6">
        {/* Result Banner */}
        <motion.div
          initial={{ scale: 0, rotate: -10 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 200, damping: 15 }}
          className={`
            inline-block px-8 py-4 rounded-xl font-black text-4xl tracking-wider uppercase
            ${isWinner 
              ? 'bg-gradient-to-r from-yellow-500/30 to-amber-500/30 border-2 border-yellow-400 text-yellow-300 shadow-lg shadow-yellow-500/30' 
              : isDraw
                ? 'bg-gradient-to-r from-gray-500/30 to-slate-500/30 border-2 border-gray-400 text-gray-300'
                : 'bg-gradient-to-r from-red-500/30 to-rose-500/30 border-2 border-red-400 text-red-300 shadow-lg shadow-red-500/30'
            }
          `}
        >
          {isWinner ? 'VICTORY' : isDraw ? 'DRAW' : 'DEFEAT'}
        </motion.div>

        {/* Reason subtitle */}
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="text-gray-400 text-sm uppercase tracking-widest"
        >
          {reasonMap[result.reason] || result.reason}
        </motion.p>

        {/* ELO Change */}
        <motion.div
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.3, type: 'spring' }}
          className={`
            inline-flex items-center gap-3 px-6 py-3 rounded-full font-bold text-2xl
            ${eloBgColor} border border-white/10
          `}
        >
          <span className={eloColor}>
            {eloSign}{eloChange} ELO {eloArrow}
          </span>
        </motion.div>

        {/* New ELO Display */}
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.4 }}
          className="text-gray-400"
        >
          New Rating: <span className="text-white font-semibold">{newElo}</span>
        </motion.p>

        {/* Battle Stats Grid */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="grid grid-cols-3 gap-4 mt-6"
        >
          {/* Submissions */}
          <div className="bg-gray-800/50 rounded-xl p-4 border border-gray-700/50">
            <div className="text-2xl font-bold text-cyan-400">{myStats.submissionCount}</div>
            <div className="text-xs text-gray-500 uppercase tracking-wider">Submissions</div>
          </div>

          {/* Final HP */}
          <div className="bg-gray-800/50 rounded-xl p-4 border border-gray-700/50">
            <div className={`text-2xl font-bold ${myStats.finalHp > 0 ? 'text-green-400' : 'text-red-400'}`}>
              {myStats.finalHp}%
            </div>
            <div className="text-xs text-gray-500 uppercase tracking-wider">Final HP</div>
          </div>

          {/* Duration */}
          <div className="bg-gray-800/50 rounded-xl p-4 border border-gray-700/50">
            <div className="text-2xl font-bold text-purple-400">{formatDuration(result.duration)}</div>
            <div className="text-xs text-gray-500 uppercase tracking-wider">Duration</div>
          </div>
        </motion.div>

        {/* Problem Info */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.6 }}
          className="text-sm text-gray-500"
        >
          Problem: <span className="text-gray-300">{result.problemTitle}</span>
        </motion.div>

        {/* Action Buttons */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.7 }}
          className="flex flex-col sm:flex-row gap-3 pt-4"
        >
          <button
            onClick={handleRematch}
            className="flex-1 px-6 py-3 bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 text-white font-semibold rounded-xl transition-all transform hover:scale-105 shadow-lg shadow-cyan-500/25"
          >
            <span className="flex items-center justify-center gap-2">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              Rematch
            </span>
          </button>

          <button
            onClick={handleNextMatch}
            className="flex-1 px-6 py-3 bg-gray-800 hover:bg-gray-700 text-white font-semibold rounded-xl transition-all transform hover:scale-105 border border-gray-700"
          >
            <span className="flex items-center justify-center gap-2">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              Next Match
            </span>
          </button>

          <button
            onClick={handleViewReplay}
            className="flex-1 px-6 py-3 bg-gray-800/50 hover:bg-gray-700/50 text-gray-300 font-semibold rounded-xl transition-all transform hover:scale-105 border border-gray-700/50"
          >
            <span className="flex items-center justify-center gap-2">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              View Replay
            </span>
          </button>
        </motion.div>

        {/* Opponent Info */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.8 }}
          className="pt-4 text-sm text-gray-500 border-t border-gray-800"
        >
          vs <span className="text-gray-300 font-medium">
            {isWinner ? result.loserUsername : result.winnerUsername}
          </span>
        </motion.div>
      </div>
    </Modal>
  );
};

export default BattleResultsModal;
