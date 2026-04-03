import React, { useEffect, useState } from 'react';

interface DamageFloatProps {
  damage: number;
  isMine: boolean;
  onComplete: () => void;
}

export const DamageFloat: React.FC<DamageFloatProps> = ({ damage, isMine, onComplete }) => {
  useEffect(() => {
    const timer = setTimeout(onComplete, 1200);
    return () => clearTimeout(timer);
  }, [onComplete]);

  return (
    <div
      className={`damage-float ${isMine ? 'damage-float-mine' : 'damage-float-opponent'}`}
      style={{
        position: 'fixed',
        left: isMine ? '70%' : '30%',
        top: '40%',
        transform: 'translate(-50%, -50%)',
        fontSize: '3rem',
        fontWeight: 900,
        fontFamily: 'var(--font-code)',
        color: isMine ? 'var(--green)' : 'var(--red)',
        textShadow: `0 0 20px ${isMine ? 'rgba(0,255,136,0.8)' : 'rgba(255,48,96,0.8)'}`,
        pointerEvents: 'none',
        zIndex: 100,
        animation: 'damageFloatUp 1.2s ease-out forwards',
      }}
    >
      {isMine ? '+' : ''}{damage}
    </div>
  );
};

interface FirstSolveBannerProps {
  isOpponent?: boolean;
  onComplete?: () => void;
}

export const FirstSolveBanner: React.FC<FirstSolveBannerProps> = ({ isOpponent, onComplete }) => {
  useEffect(() => {
    if (onComplete) {
      const timer = setTimeout(onComplete, 4000);
      return () => clearTimeout(timer);
    }
  }, [onComplete]);

  if (isOpponent) {
    return (
      <div
        className="first-solve-warning"
        style={{
          position: 'fixed',
          top: 100,
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(255,48,96,0.95)',
          border: '2px solid var(--red)',
          borderRadius: 'var(--radius-md)',
          padding: '16px 32px',
          zIndex: 100,
          animation: 'warningPulse 0.5s ease-in-out infinite, slideDown 0.3s ease',
          boxShadow: '0 0 30px rgba(255,48,96,0.5)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: '1.5rem' }}>⚠️</span>
          <div>
            <div style={{ fontWeight: 800, color: '#fff', fontSize: '1rem' }}>
              Opponent solved it!
            </div>
            <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.8)' }}>
              Hurry up and finish!
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="first-solve-banner"
      style={{
        position: 'fixed',
        top: 100,
        left: '50%',
        transform: 'translateX(-50%)',
        background: 'linear-gradient(135deg, rgba(0,255,136,0.95), rgba(0,200,100,0.95))',
        border: '2px solid var(--green)',
        borderRadius: 'var(--radius-md)',
        padding: '20px 40px',
        zIndex: 100,
        animation: 'slideDown 0.5s ease, glowPulse 1s ease-in-out infinite alternate',
        boxShadow: '0 0 40px rgba(0,255,136,0.5)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <span style={{ fontSize: '2rem' }}>🎉</span>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontWeight: 900, color: '#fff', fontSize: '1.2rem' }}>
            FIRST SOLVE! +25 BONUS
          </div>
          <div style={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.9)' }}>
            You were the first to solve this puzzle!
          </div>
        </div>
        <span style={{ fontSize: '2rem' }}>🎉</span>
      </div>
    </div>
  );
};

interface OpponentPulseProps {
  text: string;
}

export const OpponentPulse: React.FC<OpponentPulseProps> = ({ text }) => {
  return (
    <div
      className="opponent-pulse"
      style={{
        position: 'fixed',
        bottom: 120,
        right: 24,
        background: 'rgba(255,0,128,0.2)',
        border: '1px solid var(--magenta)',
        borderRadius: 'var(--radius-md)',
        padding: '8px 16px',
        zIndex: 50,
        animation: 'pulse 1s ease-in-out infinite',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
      }}
    >
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          background: 'var(--magenta)',
          animation: 'blink 0.5s ease-in-out infinite',
        }}
      />
      <span style={{ color: 'var(--magenta)', fontWeight: 700, fontSize: '0.85rem' }}>
        {text}
      </span>
    </div>
  );
};

interface DamageToastProps {
  breakdown: {
    base: number;
    speed: number;
    efficiency: number;
    allPass: boolean;
    firstSolve: boolean;
    chip: number;
  };
  totalDamage: number;
}

export const DamageToast: React.FC<DamageToastProps> = ({ breakdown, totalDamage }) => {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), 5000);
    return () => clearTimeout(timer);
  }, []);

  if (!visible) return null;

  const parts: string[] = [];
  parts.push(`Base ${breakdown.base}`);
  if (breakdown.speed > 0) parts.push(`Speed ×${breakdown.speed.toFixed(2)}`);
  if (breakdown.efficiency > 0) parts.push(`Efficiency +${breakdown.efficiency}`);
  if (breakdown.allPass) parts.push(`All Pass +15`);
  if (breakdown.firstSolve) parts.push(`First Solve +25`);
  if (breakdown.chip > 0) parts.push(`Chip +${breakdown.chip}`);

  return (
    <div
      className="damage-toast-detailed"
      style={{
        position: 'fixed',
        top: 80,
        right: 16,
        background: 'var(--bg-card)',
        border: '1px solid var(--green)',
        borderRadius: 'var(--radius-md)',
        padding: '12px 16px',
        zIndex: 50,
        maxWidth: 300,
        animation: 'toastIn 0.3s ease',
        boxShadow: '0 0 20px rgba(0,255,136,0.2)',
      }}
    >
      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: 4 }}>
        Damage Calculation
      </div>
      <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
        {parts.join(' + ')}
      </div>
      <div
        style={{
          fontSize: '1.2rem',
          fontWeight: 900,
          color: 'var(--green)',
          fontFamily: 'var(--font-code)',
          borderTop: '1px solid var(--border-dim)',
          paddingTop: 8,
        }}
      >
        = {totalDamage} DMG
      </div>
    </div>
  );
};

interface SubmissionBadgeProps {
  count: number;
}

export const SubmissionBadge: React.FC<SubmissionBadgeProps> = ({ count }) => {
  if (count <= 0) return null;

  return (
    <div
      className="submission-badge"
      style={{
        position: 'absolute',
        top: -8,
        right: -8,
        background: 'var(--magenta)',
        color: '#fff',
        borderRadius: '50%',
        width: 24,
        height: 24,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '0.75rem',
        fontWeight: 800,
        fontFamily: 'var(--font-code)',
        animation: 'popIn 0.2s ease',
      }}
    >
      {count}
    </div>
  );
};

// CSS animations to be added to index.css
export const submitWorkflowStyles = `
@keyframes damageFloatUp {
  0% {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -150%) scale(0.8);
  }
}

@keyframes slideDown {
  0% {
    opacity: 0;
    transform: translateX(-50%) translateY(-20px);
  }
  100% {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
  }
}

@keyframes glowPulse {
  0% {
    box-shadow: 0 0 20px rgba(0,255,136,0.3);
  }
  100% {
    box-shadow: 0 0 50px rgba(0,255,136,0.6);
  }
}

@keyframes warningPulse {
  0%, 100% {
    opacity: 1;
  }
  50% {
    opacity: 0.8;
  }
}

@keyframes toastIn {
  0% {
    opacity: 0;
    transform: translateX(20px);
  }
  100% {
    opacity: 1;
    transform: translateX(0);
  }
}

@keyframes popIn {
  0% {
    transform: scale(0);
  }
  80% {
    transform: scale(1.2);
  }
  100% {
    transform: scale(1);
  }
}

/* Submit button state styles */
.submit-disabled {
  background: var(--bg-disabled) !important;
  color: var(--text-muted) !important;
  cursor: not-allowed !important;
  opacity: 0.6;
}

.submit-idle {
  background: linear-gradient(135deg, var(--green), #00cc66);
  color: #000;
  font-weight: 700;
}

.submit-submitting {
  background: linear-gradient(135deg, var(--cyan), #0099cc);
  color: #000;
  animation: pulse 1s ease-in-out infinite;
}

.submit-judging {
  background: linear-gradient(135deg, var(--gold), #cc9900);
  color: #000;
  animation: pulse 0.8s ease-in-out infinite;
}

.submit-cooldown {
  background: var(--bg-disabled);
  color: var(--text-muted);
  position: relative;
  overflow: hidden;
}

.submit-cooldown-ring {
  position: absolute;
  inset: 0;
  border: 2px solid var(--cyan);
  border-radius: inherit;
  animation: cooldownDeplete var(--cooldown-duration, 8s) linear forwards;
  clip-path: inset(0 0 0 0);
}

@keyframes cooldownDeplete {
  0% {
    clip-path: inset(0 0 0 0);
  }
  100% {
    clip-path: inset(0 100% 0 0);
  }
}

.submit-all-passed {
  background: linear-gradient(135deg, #00ff88, #00cc66);
  color: #000;
  animation: glow 2s ease-in-out infinite alternate;
  box-shadow: 0 0 20px rgba(0,255,136,0.4);
}

.submit-partial {
  background: linear-gradient(135deg, var(--gold), #cc9900);
  color: #000;
}

.submit-failed {
  background: linear-gradient(135deg, var(--red), #cc0044);
  color: #fff;
}

@keyframes glow {
  0% {
    box-shadow: 0 0 10px rgba(0,255,136,0.4);
  }
  100% {
    box-shadow: 0 0 30px rgba(0,255,136,0.8);
  }
}

/* Test result rows */
.judging-panel {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  margin-top: 8px;
  background: var(--bg-card);
  border: 1px solid var(--border-dim);
  border-radius: var(--radius-md);
  padding: 12px;
  z-index: 10;
  max-height: 200px;
  overflow-y: auto;
}

.judging-panel-header {
  display: flex;
  alignItems: center;
  gap: 8;
  font-size: 0.75rem;
  color: var(--text-muted);
  margin-bottom: 8px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 1px;
}

.judging-panel-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--cyan);
  animation: blink 1s ease-in-out infinite;
}

.judging-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  font-size: 0.8rem;
  margin-bottom: 4px;
  opacity: 0;
  animation: fadeInUp 0.3s ease forwards;
}

.judging-row-pending {
  background: var(--bg-deep);
  color: var(--text-muted);
}

.judging-row-running {
  background: rgba(0,245,255,0.1);
  color: var(--cyan);
}

.judging-row-passed {
  background: rgba(0,255,136,0.1);
  color: var(--green);
}

.judging-row-failed {
  background: rgba(255,48,96,0.1);
  color: var(--red);
}

@keyframes fadeInUp {
  0% {
    opacity: 0;
    transform: translateY(10px);
  }
  100% {
    opacity: 1;
    transform: translateY(0);
  }
}

.judging-row-icon {
  font-size: 1rem;
}

.judging-row-label {
  flex: 1;
}

.judging-row-status {
  font-weight: 700;
  font-family: var(--font-code);
  font-size: 0.7rem;
}

.judging-status-passed {
  color: var(--green);
}

.judging-status-failed {
  color: var(--red);
}

.judging-status-running {
  color: var(--cyan);
}
`;
