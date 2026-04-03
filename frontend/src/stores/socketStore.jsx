import { create } from 'zustand'
import { io } from 'socket.io-client'
import toast from 'react-hot-toast'

const SERVER_URL = 'http://localhost:3001'

export const useSocketStore = create((set, get) => ({
  socket: null,
  connected: false,
  authenticated: false,

  // Queue state
  inQueue: false,
  queuePosition: null,
  queueWaitSeconds: 0,

  // Battle state
  battle: null, // { roomId, puzzle, myHp, opponentHp, opponentName, opponentElo, timeLimitSeconds }
  battleStatus: 'idle', // 'idle' | 'countdown' | 'active' | 'ended'
  countdownSeconds: null,
  hp: { my: 500, opponent: 500 },
  lastDamageEvent: null,
  battleResult: null, // { winnerId, winnerName, winnerEloChange, loserEloChange, newAchievements }
  submitResult: null,
  spellEffects: [], // active spell effects on me
  opponentEvent: null, // { type: 'submitted' | 'damage', message: string, damage?: number }
  myUserId: null, // set on authenticated

  connect: (token) => {
    const existing = get().socket
    if (existing) existing.disconnect()

    const socket = io(SERVER_URL, { transports: ['websocket'] })

    socket.on('connect', () => {
      set({ connected: true })
      socket.emit('authenticate', { token })
    })

    socket.on('authenticated', (data) => {
      set({ authenticated: true, myUserId: data.userId })
    })

    socket.on('auth:error', () => {
      set({ authenticated: false })
    })

    socket.on('disconnect', () => {
      set({ connected: false, authenticated: false, inQueue: false })
    })

    // Queue events
    socket.on('queue:joined', () => set({ inQueue: true, queueWaitSeconds: 0 }))
    socket.on('queue:position', (data) =>
      set({ queuePosition: data, queueWaitSeconds: data.waitSeconds })
    )
    socket.on('queue:error', (msg) => console.error('[Queue]', msg))

    // Match found
    socket.on('match:found', (data) => {
      set({
        inQueue: false,
        battle: data,
        battleStatus: 'countdown',
        hp: { my: data.myHp, opponent: data.opponentHp },
      })
    })

    // Countdown
    socket.on('battle:countdown', (data) => {
      set({ countdownSeconds: data.secondsLeft, battleStatus: 'countdown' })
    })

    // Battle start
    socket.on('battle:start', (data) => {
      set({ battleStatus: 'active', countdownSeconds: null })
      if (data?.puzzle) {
        set((s) => ({ battle: { ...s.battle, puzzle: data.puzzle } }))
      }
    })

    // Damage events
    socket.on('battle:damage', (data) => {
      set({ hp: { my: data.hp1, opponent: data.hp2 }, lastDamageEvent: data })
    })
    socket.on('battle:no_damage', (data) => set({ lastDamageEvent: { ...data, damage: 0 } }))

    // ── Submit events (all 13 cases) ──────────────────────────────────────────

    // Ack received (ux: stop spinner after this)
    socket.on('submit:received', () => {
      set((s) => ({ submitResult: { ...s.submitResult, received: true } }))
    })

    // Judging in progress (Cases 1–9: live per-test progress)
    socket.on('submit:judging', (data) => {
      set({ submitResult: { judging: true, currentTest: data.currentTest, totalTests: data.totalTests } })
    })

    // ── Opponent activity indicators ────────────────────────────────────────────
    socket.on('opponent:submitted', () => {
      set({ opponentEvent: { type: 'submitted', message: 'Opponent submitting...', timestamp: Date.now() } })
      // Clear after 3 seconds
      setTimeout(() => {
        set((s) => s.opponentEvent?.type === 'submitted' ? { opponentEvent: null } : s)
      }, 3000)
    })

    // Final verdict (Cases 1–9) — handles both mine and opponent submissions
    socket.on('submit:result', (data) => {
      const myUserId = get().myUserId
      const isMine = data.attackerId === myUserId

      // Update HP for both players
      const isPlayer1 = get().battle?.isPlayer1
      let newHp = { ...get().hp }
      if (isMine) {
        // My submission: opponent's HP changed
        newHp = { ...newHp, opponent: data.newOpponentHP }
      } else {
        // Opponent submission: my HP changed (I'm the opponent from their view)
        newHp = { ...newHp, my: data.newOpponentHP }
      }

      set({
        hp: newHp,
        submitResult: { ...data, judging: false, isMine },
        lastDamageEvent: data.damage > 0 ? {
          attackerId: data.attackerId,
          attackerName: data.attackerName,
          damage: data.damage,
          isMine,
          isFirstSolve: data.isFirstSolve,
        } : null,
      })

      // Show opponent event for opponent's submission
      if (!isMine && data.damage > 0) {
        set({
          opponentEvent: {
            type: 'damage',
            message: `Opponent dealt ${data.damage} damage`,
            damage: data.damage,
            isFirstSolve: data.isFirstSolve,
            timestamp: Date.now(),
          }
        })
      }
    })

    // Error variants — normalise all into submitResult shape
    socket.on('submit:error', (payload) => {
      // payload may be a string (legacy) or { code, message }
      const isObj = payload && typeof payload === 'object'
      const code = isObj ? payload.code : 'INTERNAL'
      const message = isObj ? payload.message : payload

      // Case 10: Empty code — already caught client side, but handle server echo
      if (code === 'EMPTY_CODE') {
        toast.error('✏️ Write some code first!')
        set({ submitResult: null })
        return
      }

      // Case 11: Battle ended
      if (code === 'BATTLE_ENDED') {
        toast.error('⛔ Battle already ended — your submit was not counted.')
        set({ submitResult: { error: message, code, judging: false } })
        return
      }

      // Case 12: Forbidden pattern
      if (code === 'FORBIDDEN_PATTERN') {
        toast.error(`🚫 ${message}`, { duration: 5000 })
        set({ submitResult: { error: message, code, judging: false } })
        return
      }

      set({ submitResult: { error: message, code, judging: false } })
    })

    // Cooldown (Case 3/any — too-soon resubmit)
    socket.on('submit:cooldown', (data) => {
      set({ submitResult: { cooldown: true, retryIn: data.retryIn, judging: false } })
    })

    // Case 13: Judge timeout
    socket.on('submit:judge_timeout', (data) => {
      toast.error(`⚡ ${data.message || 'Execution service unavailable — submit not counted.'}`, { duration: 6000 })
      set({ submitResult: { verdict: 'JUDGE_TIMEOUT', error: data.message, judging: false } })
    })

    // Battle end
    socket.on('battle:end', (data) => {
      set({ battleStatus: 'ended', battleResult: data })
    })
    socket.on('battle:timeout', (data) => {
      set({ battleStatus: 'ended', battleResult: { ...data, timeout: true } })
    })

    // Spell events
    socket.on('spell:incoming', (data) => {
      const effect = { ...data, id: Date.now() }
      set((s) => ({ spellEffects: [...s.spellEffects, effect] }))
      setTimeout(() => {
        set((s) => ({ spellEffects: s.spellEffects.filter((e) => e.id !== effect.id) }))
      }, data.duration || 3000)
    })
    socket.on('spell:hint', (data) => {
      set({ submitResult: { hint: data.text } })
    })
    socket.on('spell:cast_success', (data) => {
      console.log('[Spell] Cast success:', data)
    })
    socket.on('spell:error', (msg) => console.error('[Spell]', msg))
    socket.on('battle:time_warning', (data) => {
      console.log('[Battle] Time warning:', data.secondsLeft, 's left')
    })

    set({ socket })
  },

  disconnect: () => {
    const { socket } = get()
    if (socket) {
      socket.disconnect()
      set({ socket: null, connected: false, authenticated: false })
    }
  },

  joinQueue: () => {
    const { socket } = get()
    if (socket) socket.emit('queue:join')
  },

  leaveQueue: () => {
    const { socket } = get()
    if (socket) {
      socket.emit('queue:leave')
      set({ inQueue: false, queuePosition: null })
    }
  },

  /**
   * Submit code — includes Case 10 client-side empty guard.
   */
  submitCode: (roomId, code, languageId) => {
    // Case 10: Client-side empty guard — never send to server
    if (!code || code.trim() === '') {
      toast.error('✏️ Write some code first!')
      return
    }

    const { socket } = get()
    if (socket) {
      set({ submitResult: { judging: true, currentTest: 0, totalTests: 0 } })
      socket.emit('battle:submit', { roomId, code, languageId })
    }
  },

  castSpell: (roomId, spellType) => {
    const { socket } = get()
    if (socket) socket.emit('spell:cast', { roomId, spellType })
  },

  forfeit: (roomId) => {
    const { socket } = get()
    if (socket) socket.emit('battle:forfeit', { roomId })
  },

  resetBattle: () => {
    set({
      battle: null,
      battleStatus: 'idle',
      countdownSeconds: null,
      hp: { my: 500, opponent: 500 },
      lastDamageEvent: null,
      battleResult: null,
      submitResult: null,
      spellEffects: [],
      opponentEvent: null,
    })
  },

  clearSubmitResult: () => set({ submitResult: null }),
}))
