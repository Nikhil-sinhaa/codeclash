const io = require('socket.io-client');

// Player 1
const player1Token = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJjbW5pOTl3M3QwMDAwMTRiem1vY3llcnBzIiwidXNlcm5hbWUiOiJwbGF5ZXIxIiwiZW1haWwiOiJwbGF5ZXIxQHRlc3QuY29tIiwiaWF0IjoxNzc1MTgxNTczLCJleHAiOjE3NzU3ODYzNzN9.H3UOA2BVHIWq';
const player1Id = 'cmni99w3t000014bzmocyerps';

// Player 2
const player2Token = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJjbW5pOTl4a3kwMDAxMTRiejlqdG1rcjVvIiwidXNlcm5hbWUiOiJwbGF5ZXIyIiwiZW1haWwiOiJwbGF5ZXIyQHRlc3QuY29tIiwiaWF0IjoxNzc1MTgxNTc0LCJleHAiOjE3NzU3ODYzNzR9.LlLCL95TIXer';
const player2Id = 'cmni99xky000114bz9jtmkr5o';

console.log('Testing queue system...');

// Connect Player 1
const socket1 = io('http://localhost:3001');
socket1.on('connect', () => {
    console.log('Player 1 connected');
    socket1.emit('authenticate', { token: player1Token });
});

socket1.on('authenticated', () => {
    console.log('Player 1 authenticated');
    setTimeout(() => {
        console.log('Player 1 joining queue...');
        socket1.emit('queue:join', { userId: player1Id });
    }, 1000);
});

socket1.on('queue:joined', (data) => {
    console.log('Player 1 in queue:', data);
});

socket1.on('match:found', (data) => {
    console.log('Player 1 match found:', data);
    setTimeout(() => {
        socket1.emit('battle:ready', { roomId: data.roomId });
    }, 1000);
});

socket1.on('battle:countdown', (data) => {
    console.log('Player 1 countdown:', data.secondsLeft);
});

socket1.on('battle:start', () => {
    console.log('Player 1 battle started!');
});

socket1.on('battle:damage', (data) => {
    console.log('Player 1 damage event:', data);
});

socket1.on('battle:end', (data) => {
    console.log('Player 1 battle ended:', data);
});

// Connect Player 2
const socket2 = io('http://localhost:3001');
socket2.on('connect', () => {
    console.log('Player 2 connected');
    socket2.emit('authenticate', { token: player2Token });
});

socket2.on('authenticated', () => {
    console.log('Player 2 authenticated');
    setTimeout(() => {
        console.log('Player 2 joining queue...');
        socket2.emit('queue:join', { userId: player2Id });
    }, 2000);
});

socket2.on('queue:joined', (data) => {
    console.log('Player 2 in queue:', data);
});

socket2.on('match:found', (data) => {
    console.log('Player 2 match found:', data);
    setTimeout(() => {
        socket2.emit('battle:ready', { roomId: data.roomId });
    }, 1000);
});

socket2.on('battle:countdown', (data) => {
    console.log('Player 2 countdown:', data.secondsLeft);
});

socket2.on('battle:start', () => {
    console.log('Player 2 battle started!');
});

socket2.on('battle:damage', (data) => {
    console.log('Player 2 damage event:', data);
});

socket2.on('battle:end', (data) => {
    console.log('Player 2 battle ended:', data);
});

// Handle errors
socket1.on('error', (error) => {
    console.error('Player 1 error:', error);
});

socket2.on('error', (error) => {
    console.error('Player 2 error:', error);
});

console.log('Test script started. Waiting for connections...');
