import React, { useState, useEffect, useRef } from 'react';
import { Editor } from '@monaco-editor/react';
import { 
  CpuChipIcon,
  ShieldCheckIcon, 
  ClockIcon, 
  CodeBracketIcon,
  FireIcon,
  HeartIcon,
  FlagIcon
} from '@heroicons/react/24/outline';
import { useSocket } from '../hooks/useSocket';
import { useAuthStore } from '../stores/authStore';

interface BattleArenaProps {
  battleData: {
    roomId: string;
    opponentName: string;
    puzzle: any;
    timeLimitSeconds: number;
  };
  onBattleEnd: () => void;
}

export const BattleArena: React.FC<BattleArenaProps> = ({ battleData, onBattleEnd }) => {
  const { roomId, opponentName, puzzle } = battleData;
  const [code, setCode] = useState(puzzle?.starterCode || '');
  const [language, setLanguage] = useState('javascript');
  const [timeLeft, setTimeLeft] = useState(battleData.timeLimitSeconds);
  const [myHp, setMyHp] = useState(300);
  const [opponentHp, setOpponentHp] = useState(300);
  const [battleStatus, setBattleStatus] = useState<'waiting' | 'countdown' | 'active' | 'ended'>('waiting');
  const [countdown, setCountdown] = useState(0);
  const [submissionResult, setSubmissionResult] = useState<any>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [opponentActivity, setOpponentActivity] = useState({ submissionCount: 0 });
  
  const { socket } = useSocket();
  const { user } = useAuthStore();
  const editorRef = useRef<any>(null);

  const languageIds: { [key: string]: number } = {
    javascript: 63,
    python: 71,
    java: 62,
    cpp: 54,
    typescript: 63,
  };

  useEffect(() => {
    if (!socket) return;

    // Authenticate with socket
    const { token } = useAuthStore.getState();
    if (token) {
      socket.emit('authenticate', { token });
    }

    // Listen for battle events
    socket.on('battle:countdown', (data: { secondsLeft: number }) => {
      setCountdown(data.secondsLeft);
      setBattleStatus('countdown');
    });

    socket.on('battle:start', () => {
      setBattleStatus('active');
      setCountdown(0);
    });

    socket.on('battle:damage', (data: any) => {
      if (data.attackerName === user?.username) {
        setOpponentHp(data.hp2);
      } else {
        setMyHp(data.hp1);
      }
    });

    socket.on('battle:opponent_activity', (data: any) => {
      setOpponentActivity(data);
      console.log(data);
    });

    socket.on('battle:time_warning', () => {
      setTimeLeft(60);
    });

    socket.on('battle:end', () => {
      setBattleStatus('ended');
      // Handle battle end
      setTimeout(() => onBattleEnd(), 3000);
    });

    socket.on('error', (error: string) => {
      console.error('Battle error:', error);
      setIsSubmitting(false);
    });

    // Join battle room
    socket.emit('battle:ready', { roomId });

    return () => {
      socket.off('battle:countdown');
      socket.off('battle:start');
      socket.off('battle:damage');
      socket.off('battle:opponent_activity');
      socket.off('battle:time_warning');
      socket.off('battle:end');
      socket.off('error');
    };
  }, [socket, user, roomId, onBattleEnd]);

  useEffect(() => {
    if (battleStatus !== 'active') return;

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          setBattleStatus('ended');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [battleStatus]);

  const handleSubmit = async () => {
    if (!socket || !user || isSubmitting) return;

    setIsSubmitting(true);
    setSubmissionResult(null);

    socket.emit('battle:submit', {
      roomId,
      code,
      languageId: languageIds[language] || 63,
    });
  };

  const handleForfeit = () => {
    if (!socket || !user) return;

    socket.emit('battle:forfeit', {
      roomId,
    });
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const getHealthBarColor = (hp: number, maxHp: number) => {
    const percentage = (hp / maxHp) * 100;
    if (percentage > 60) return 'bg-green-500';
    if (percentage > 30) return 'bg-yellow-500';
    return 'bg-red-500';
  };

  if (battleStatus === 'waiting') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-white mx-auto mb-4"></div>
          <h2 className="text-2xl font-bold text-white mb-2">Preparing Battle Arena...</h2>
          <p className="text-blue-200">Get ready to face {opponentName}!</p>
        </div>
      </div>
    );
  }

  if (battleStatus === 'countdown') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 flex items-center justify-center">
        <div className="text-center">
          <div className="text-8xl font-bold text-white mb-4 animate-pulse">{countdown}</div>
          <h2 className="text-3xl font-bold text-white mb-2">Get Ready!</h2>
          <p className="text-blue-200">Battle vs {opponentName} starting soon...</p>
        </div>
      </div>
    );
  }

  if (battleStatus === 'ended') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 flex items-center justify-center">
        <div className="text-center">
          <div className="text-6xl mb-4">
            {myHp > opponentHp ? '🏆' : '💔'}
          </div>
          <h2 className="text-3xl font-bold text-white mb-2">
            {myHp > opponentHp ? 'Victory!' : 'Defeat!'}
          </h2>
          <p className="text-blue-200 mb-4">
            {myHp > opponentHp ? 'You destroyed their tower!' : 'Your tower was destroyed...'}
          </p>
          <div className="flex gap-4 justify-center">
            <div className="text-center">
              <div className="text-2xl font-bold text-green-400">{myHp}</div>
              <div className="text-sm text-blue-200">Your HP</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-red-400">{opponentHp}</div>
              <div className="text-sm text-blue-200">Enemy HP</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 text-white">
      {/* Battle Header */}
      <div className="bg-gray-800/50 backdrop-blur-sm border-b border-gray-700 px-4 py-3">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-between">
            {/* Player Health */}
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <HeartIcon className="w-5 h-5 text-red-400" />
                <span className="font-semibold">{user?.username || 'You'}</span>
              </div>
              <div className="w-32 bg-gray-700 rounded-full h-3">
                <div 
                  className={`h-3 rounded-full transition-all duration-300 ${getHealthBarColor(myHp, 300)}`}
                  style={{ width: `${(myHp / 300) * 100}%` }}
                ></div>
              </div>
              <span className="text-sm font-bold">{myHp}/300</span>
            </div>

            {/* Battle Info */}
            <div className="text-center">
              <h1 className="text-lg font-bold text-yellow-400">{puzzle?.title || 'Loading...'}</h1>
              <div className="flex items-center gap-2 justify-center text-sm">
                <ClockIcon className="w-4 h-4 text-blue-400" />
                <span className={`font-mono ${timeLeft < 60 ? 'text-red-400 animate-pulse' : 'text-blue-400'}`}>
                  {formatTime(timeLeft)}
                </span>
                <span className="text-gray-400">vs</span>
                <span className="text-purple-400">{opponentName}</span>
              </div>
            </div>

            {/* Opponent Health */}
            <div className="flex items-center gap-4">
              <span className="text-sm font-bold">{opponentHp}/300</span>
              <div className="w-32 bg-gray-700 rounded-full h-3">
                <div 
                  className={`h-3 rounded-full transition-all duration-300 ${getHealthBarColor(opponentHp, 300)}`}
                  style={{ width: `${(opponentHp / 300) * 100}%` }}
                ></div>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-semibold">{opponentName}</span>
                <HeartIcon className="w-5 h-5 text-red-400" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex h-[calc(100vh-80px)]">
        {/* Problem Panel */}
        <div className="w-1/2 bg-gray-800/50 border-r border-gray-700 overflow-y-auto">
          <div className="p-6">
            <div className="mb-4">
              <div className="flex items-center gap-2 mb-2">
                <CodeBracketIcon className="w-5 h-5 text-blue-400" />
                <h2 className="text-xl font-bold">Problem</h2>
                <span className="px-2 py-1 bg-blue-500/20 text-blue-300 text-xs rounded-full">
                  {puzzle?.difficulty || 'Easy'}
                </span>
              </div>
              <div className="prose prose-invert max-w-none">
                <p className="text-gray-300">{puzzle?.description || 'Loading problem...'}</p>
              </div>
            </div>

            {puzzle?.examples && (
              <div className="mb-4">
                <h3 className="text-lg font-semibold mb-2 text-yellow-400">Examples:</h3>
                {puzzle.examples.map((example: any, index: number) => (
                  <div key={index} className="mb-3 p-3 bg-gray-900/50 rounded border border-gray-700">
                    <div className="text-sm">
                      <div className="text-green-400 mb-1">Input: {example.input}</div>
                      <div className="text-blue-400">Output: {example.output}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Opponent Activity */}
            {opponentActivity.submissionCount > 0 && (
              <div className="mb-4 p-3 bg-purple-500/10 border border-purple-500/30 rounded">
                <div className="flex items-center gap-2">
                  <FireIcon className="w-4 h-4 text-purple-400 animate-pulse" />
                  <span className="text-sm text-purple-300">
                    {opponentName} has submitted {opponentActivity.submissionCount} time{opponentActivity.submissionCount > 1 ? 's' : ''}!
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Code Editor Panel */}
        <div className="w-1/2 flex flex-col">
          {/* Editor Controls */}
          <div className="bg-gray-800/50 border-b border-gray-700 px-4 py-2">
            <div className="flex items-center justify-between">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="bg-gray-700 text-white px-3 py-1 rounded border border-gray-600 text-sm"
              >
                <option value="javascript">JavaScript</option>
                <option value="python">Python</option>
                <option value="java">Java</option>
                <option value="cpp">C++</option>
                <option value="typescript">TypeScript</option>
              </select>

              <div className="flex gap-2">
                <button
                  onClick={handleSubmit}
                  disabled={isSubmitting || battleStatus !== 'active'}
                  className="bg-green-600 hover:bg-green-700 disabled:bg-gray-600 disabled:cursor-not-allowed text-white px-4 py-2 rounded flex items-center gap-2 transition-colors"
                >
                  <CpuChipIcon className="w-4 h-4" />
                  {isSubmitting ? 'Executing...' : 'Submit Attack'}
                </button>
                
                <button
                  onClick={handleForfeit}
                  className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded flex items-center gap-2 transition-colors"
                >
                  <FlagIcon className="w-4 h-4" />
                  Forfeit
                </button>
              </div>
            </div>
          </div>

          {/* Code Editor */}
          <div className="flex-1">
            <Editor
              height="100%"
              language={language}
              theme="vs-dark"
              value={code}
              onChange={(value) => setCode(value || '')}
              onMount={(editor) => {
                editorRef.current = editor;
                editor.focus();
              }}
              options={{
                minimap: { enabled: false },
                fontSize: 14,
                lineNumbers: 'on',
                roundedSelection: false,
                scrollBeyondLastLine: false,
                automaticLayout: true,
                tabSize: 2,
                insertSpaces: true,
              }}
            />
          </div>

          {/* Submission Result */}
          {submissionResult && (
            <div className={`p-4 border-t border-gray-700 ${
              submissionResult.success ? 'bg-green-900/30' : 'bg-red-900/30'
            }`}>
              <div className="flex items-center gap-2 mb-2">
                {submissionResult.success ? (
                  <CpuChipIcon className="w-5 h-5 text-green-400" />
                ) : (
                  <ShieldCheckIcon className="w-5 h-5 text-red-400" />
                )}
                <span className={`font-semibold ${
                  submissionResult.success ? 'text-green-400' : 'text-red-400'
                }`}>
                  {submissionResult.success ? `Attack Successful! ${submissionResult.damage} damage dealt!` : 'Attack Failed!'}
                </span>
              </div>
              {submissionResult.details && (
                <div className="text-sm text-gray-300">
                  {submissionResult.details}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
