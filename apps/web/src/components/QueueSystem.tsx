import React, { useState, useEffect } from 'react';
import { UserIcon, PlayIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { useSocket } from '../hooks/useSocket';
import { useAuthStore } from '../stores/authStore';

interface QueueSystemProps {
  onMatchFound: (data: any) => void;
}

export const QueueSystem: React.FC<QueueSystemProps> = ({ onMatchFound }) => {
  const [isInQueue, setIsInQueue] = useState(false);
  const [queueSize, setQueueSize] = useState(0);
  const [estimatedWaitTime, setEstimatedWaitTime] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  
  const { socket } = useSocket();
  const { user } = useAuthStore();

  useEffect(() => {
    if (!socket) return;

    // Listen for queue updates
    socket.on('queue:joined', (data: { queueSize: number }) => {
      setQueueSize(data.queueSize);
      setIsSearching(true);
    });

    socket.on('queue:status', (data: { 
      status: string; 
      queueSize?: number; 
      estimatedWaitTime?: number;
    }) => {
      setQueueSize(data.queueSize || 0);
      setEstimatedWaitTime(data.estimatedWaitTime || 0);
      
      if (data.status === 'searching') {
        setIsSearching(true);
      } else if (data.status === 'found') {
        setIsSearching(false);
        setIsInQueue(false);
      }
    });

    socket.on('match:found', (data: any) => {
      setIsInQueue(false);
      setIsSearching(false);
      onMatchFound(data);
    });

    socket.on('error', (error: string) => {
      console.error('Queue error:', error);
      setIsInQueue(false);
      setIsSearching(false);
    });

    return () => {
      socket.off('queue:joined');
      socket.off('queue:status');
      socket.off('match:found');
      socket.off('error');
    };
  }, [socket, onMatchFound]);

  const handleJoinQueue = () => {
    if (!socket || !user) return;
    
    setIsInQueue(true);
    socket.emit('queue:join', { userId: user.id });
  };

  const handleLeaveQueue = () => {
    if (!socket) return;
    
    setIsInQueue(false);
    setIsSearching(false);
    socket.emit('queue:leave');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 flex items-center justify-center p-4">
      <div className="bg-white/10 backdrop-blur-lg rounded-2xl shadow-2xl p-8 max-w-md w-full border border-white/20">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-20 h-20 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full mb-4">
            <UserIcon className="w-10 h-10 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-white mb-2">Code Clash Arena</h1>
          <p className="text-blue-200">Ready to test your coding skills?</p>
        </div>

        {!isInQueue ? (
          <div className="text-center">
            <div className="mb-6 p-4 bg-white/5 rounded-lg border border-white/10">
              <h3 className="text-lg font-semibold text-white mb-2">How it works:</h3>
              <ul className="text-sm text-blue-200 space-y-1 text-left">
                <li>• Join the queue to find an opponent</li>
                <li>• Solve coding problems faster than your rival</li>
                <li>• Deal damage with correct solutions</li>
                <li>• Destroy their tower to win!</li>
              </ul>
            </div>
            
            <button
              onClick={handleJoinQueue}
              disabled={!user}
              className="w-full bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 disabled:from-gray-500 disabled:to-gray-600 text-white font-bold py-4 px-6 rounded-xl transition-all duration-200 transform hover:scale-105 flex items-center justify-center gap-2 shadow-lg"
            >
              <PlayIcon className="w-6 h-6" />
              {user ? 'Join Battle Queue' : 'Login to Join Queue'}
            </button>
            
            <div className="mt-4 text-sm text-blue-200">
              {queueSize > 0 && `${queueSize} players in queue`}
            </div>
          </div>
        ) : (
          <div className="text-center">
            <div className="mb-6">
              {isSearching && (
                <div className="flex justify-center mb-4">
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-white"></div>
                </div>
              )}
              
              <h2 className="text-2xl font-bold text-white mb-2">
                {isSearching ? 'Searching for opponent...' : 'Waiting for match...'}
              </h2>
              
              <div className="space-y-2 text-blue-200">
                <p>Players in queue: {queueSize}</p>
                {estimatedWaitTime > 0 && (
                  <p>Estimated wait: {Math.ceil(estimatedWaitTime / 60)} min</p>
                )}
              </div>
            </div>

            <div className="mb-6 p-4 bg-white/5 rounded-lg border border-white/10">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-blue-200">Match Status</span>
                <span className={`px-2 py-1 rounded-full text-xs font-semibold ${
                  isSearching 
                    ? 'bg-yellow-500/20 text-yellow-300' 
                    : 'bg-blue-500/20 text-blue-300'
                }`}>
                  {isSearching ? 'Searching' : 'Waiting'}
                </span>
              </div>
              
              <div className="w-full bg-white/10 rounded-full h-2">
                <div 
                  className="bg-gradient-to-r from-blue-500 to-purple-500 h-2 rounded-full animate-pulse"
                  style={{ width: '60%' }}
                ></div>
              </div>
            </div>

            <button
              onClick={handleLeaveQueue}
              className="w-full bg-gradient-to-r from-red-500 to-pink-500 hover:from-red-600 hover:to-pink-600 text-white font-bold py-3 px-6 rounded-xl transition-all duration-200 transform hover:scale-105 flex items-center justify-center gap-2 shadow-lg"
            >
              <XMarkIcon className="w-5 h-5" />
              Leave Queue
            </button>
          </div>
        )}

        <div className="mt-8 pt-6 border-t border-white/10">
          <div className="flex justify-around text-center">
            <div>
              <div className="text-2xl font-bold text-white">1v1</div>
              <div className="text-xs text-blue-200">Real-time Battles</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-white">ELO</div>
              <div className="text-xs text-blue-200">Ranked Matchmaking</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-white">⚡</div>
              <div className="text-xs text-blue-200">Speed Matters</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
