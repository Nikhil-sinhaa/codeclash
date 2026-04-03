import { useState } from 'react';
import { useAuthStore } from './stores/authStore';

function SimpleApp() {
  const [showLogin, setShowLogin] = useState(false);
  const { isAuthenticated, login, register } = useAuthStore();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const email = (form.elements.namedItem('email') as HTMLInputElement).value;
    const password = (form.elements.namedItem('password') as HTMLInputElement).value;
    
    try {
      await login(email, password);
      setShowLogin(false);
    } catch (error) {
      console.error('Login failed:', error);
    }
  };

  if (!isAuthenticated) {
    return (
      <div style={{ 
        padding: '50px', 
        background: '#0A0A0F', 
        color: '#E0E0E0', 
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }}>
        <div style={{ 
          background: '#1A1A2E', 
          padding: '30px', 
          borderRadius: '10px',
          maxWidth: '400px',
          width: '100%'
        }}>
          <h1 style={{ 
            color: '#00FF88', 
            marginBottom: '20px',
            textAlign: 'center'
          }}>
            🎯 Code Clash Arena
          </h1>
          <form onSubmit={handleLogin}>
            <div style={{ marginBottom: '15px' }}>
              <label style={{ display: 'block', marginBottom: '5px', color: '#E0E0E0' }}>
                Email:
              </label>
              <input 
                name="email"
                type="email" 
                required
                style={{
                  width: '100%',
                  padding: '10px',
                  background: '#2A2A3E',
                  border: '1px solid #3A3A4E',
                  borderRadius: '5px',
                  color: '#E0E0E0'
                }}
              />
            </div>
            <div style={{ marginBottom: '20px' }}>
              <label style={{ display: 'block', marginBottom: '5px', color: '#E0E0E0' }}>
                Password:
              </label>
              <input 
                name="password"
                type="password" 
                required
                style={{
                  width: '100%',
                  padding: '10px',
                  background: '#2A2A3E',
                  border: '1px solid #3A3A4E',
                  borderRadius: '5px',
                  color: '#E0E0E0'
                }}
              />
            </div>
            <button 
              type="submit"
              style={{
                width: '100%',
                padding: '12px',
                background: '#00FF88',
                color: '#0A0A0F',
                border: 'none',
                borderRadius: '5px',
                fontSize: '16px',
                fontWeight: 'bold',
                cursor: 'pointer'
              }}
            >
              Login to Battle
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div style={{ 
      padding: '20px', 
      background: '#0A0A0F', 
      color: '#E0E0E0', 
      minHeight: '100vh'
    }}>
      <div style={{ textAlign: 'center', marginBottom: '30px' }}>
        <h1 style={{ color: '#00FF88', fontSize: '32px', marginBottom: '10px' }}>
          🎯 Code Clash Arena
        </h1>
        <p style={{ fontSize: '18px', marginBottom: '30px' }}>
          Real-time multiplayer coding battles are LIVE!
        </p>
        <div style={{ 
          background: '#1A1A2E', 
          padding: '20px', 
          borderRadius: '10px',
          display: 'inline-block'
        }}>
          <h2 style={{ color: '#00AAFF', marginBottom: '15px' }}>
            ✅ System Status: OPERATIONAL
          </h2>
          <div style={{ textAlign: 'left', color: '#E0E0E0' }}>
            <p>🚀 <strong>Frontend:</strong> http://localhost:3000</p>
            <p>⚡ <strong>Backend:</strong> http://localhost:3001</p>
            <p>🗄️ <strong>Database:</strong> PostgreSQL + Prisma</p>
            <p>🔌 <strong>Real-time:</strong> Socket.io + Redis</p>
            <p>⚔️ <strong>Code Judge:</strong> Judge0 Integration</p>
          </div>
        </div>
      </div>
      
      <div style={{ marginTop: '30px', textAlign: 'center' }}>
        <h3 style={{ color: '#FFAA00', marginBottom: '15px' }}>
          🎮 How to Play:
        </h3>
        <div style={{ 
          background: '#1A1A2E', 
          padding: '20px', 
          borderRadius: '10px',
          textAlign: 'left',
          maxWidth: '600px',
          margin: '0 auto'
        }}>
          <ol style={{ color: '#E0E0E0', lineHeight: '1.6' }}>
            <li><strong>1. Login:</strong> Use credentials: player1@test.com / password123</li>
            <li><strong>2. Join Queue:</strong> Click "Join Battle Queue"</li>
            <li><strong>3. Auto-Match:</strong> System pairs 2+ players automatically</li>
            <li><strong>4. Battle:</strong> Real-time coding combat with health system</li>
            <li><strong>5. Victory:</strong> Submit correct solutions to damage opponent</li>
          </ol>
        </div>
      </div>
    </div>
  );
}

export default SimpleApp;
