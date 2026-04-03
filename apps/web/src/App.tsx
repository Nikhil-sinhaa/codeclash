import { useState } from 'react';
import { QueueSystem } from './components/QueueSystem';
import { BattleArena } from './components/BattleArena';
import { useAuthStore } from './stores/authStore';
import { LoginModal } from './components/LoginModal';

function App() {
  const [currentView, setCurrentView] = useState<'queue' | 'battle'>('queue');
  const [battleData, setBattleData] = useState<any>(null);
  const { isAuthenticated } = useAuthStore();

  const handleMatchFound = (data: any) => {
    setBattleData(data);
    setCurrentView('battle');
  };

  const handleBattleEnd = () => {
    setBattleData(null);
    setCurrentView('queue');
  };

  return (
    <div className="App">
      {/* Show login modal if not authenticated */}
      {!isAuthenticated && <LoginModal />}
      
      {/* Main application */}
      {currentView === 'queue' && (
        <QueueSystem onMatchFound={handleMatchFound} />
      )}
      
      {currentView === 'battle' && battleData && (
        <BattleArena 
          battleData={battleData} 
          onBattleEnd={handleBattleEnd} 
        />
      )}
    </div>
  );
}

export default App;
