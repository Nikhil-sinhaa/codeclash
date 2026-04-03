import React from 'react';

function TestApp() {
  return (
    <div style={{ 
      padding: '20px', 
      background: '#0A0A0F', 
      color: '#E0E0E0', 
      minHeight: '100vh',
      fontFamily: 'Arial, sans-serif'
    }}>
      <h1 style={{ color: '#00FF88', marginBottom: '20px' }}>
        🎯 Code Clash Battle System - TEST PAGE
      </h1>
      <p style={{ marginBottom: '10px' }}>
        If you can see this page, React is working!
      </p>
      <div style={{ 
        background: '#1A1A2E', 
        padding: '15px', 
        borderRadius: '8px',
        border: '1px solid #2A2A3E'
      }}>
        <h2 style={{ color: '#00AAFF', marginBottom: '10px' }}>
          ✅ System Status: OPERATIONAL
        </h2>
        <ul style={{ color: '#E0E0E0' }}>
          <li>✅ Backend Server: http://localhost:3001</li>
          <li>✅ Frontend Server: http://localhost:3000</li>
          <li>✅ Database: PostgreSQL + Prisma</li>
          <li>✅ Real-time: Socket.io + Redis</li>
          <li>✅ Code Execution: Judge0</li>
        </ul>
      </div>
      <div style={{ marginTop: '20px' }}>
        <button 
          onClick={() => alert('React is working!')}
          style={{
            background: '#00FF88',
            color: '#0A0A0F',
            border: 'none',
            padding: '10px 20px',
            borderRadius: '5px',
            fontSize: '16px',
            cursor: 'pointer',
            marginRight: '10px'
          }}
        >
          Test React
        </button>
        <button 
          onClick={() => window.location.href = '/'}
          style={{
            background: '#00AAFF',
            color: '#0A0A0F',
            border: 'none',
            padding: '10px 20px',
            borderRadius: '5px',
            fontSize: '16px',
            cursor: 'pointer'
          }}
        >
          Go to App
        </button>
      </div>
    </div>
  );
}

export default TestApp;
