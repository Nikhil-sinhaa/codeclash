import { Server, Socket } from 'socket.io';
import { InMemoryRedis } from '../lib/inMemoryRedis';
import { BattleSubmitService } from '../services/battleSubmit';

export class SubmitSocketHandler {
  private battleSubmitService: BattleSubmitService;
  private socketMap: Map<string, Socket>;

  constructor(io: Server, redis: InMemoryRedis, socketMap: Map<string, Socket>) {
    this.battleSubmitService = new BattleSubmitService(io, redis, socketMap);
    this.socketMap = socketMap;
  }

  registerHandlers(socket: Socket): void {
    // Main submit handler
    socket.on('battle:submit', async (data) => {
      const userId = socket.data?.userId;
      if (!userId) {
        socket.emit('submit:error', { code: 'NOT_AUTHENTICATED' });
        return;
      }

      await this.battleSubmitService.handleBattleSubmit(socket, {
        ...data,
        userId,
      });
    });

    // Forfeit handler
    socket.on('battle:forfeit', async (data: { roomId: string }) => {
      const userId = socket.data?.userId;
      if (!userId) return;

      // Set opponent as winner
      const roomId = data.roomId;
      const { redis } = this.battleSubmitService as any;
      
      try {
        const battleData = await redis.get(`battle:${roomId}`);
        if (!battleData) return;
        
        const battle = JSON.parse(battleData);
        const opponentId = battle.player1Id === userId ? battle.player2Id : battle.player1Id;
        
        await this.battleSubmitService.endBattle(roomId, opponentId, 'forfeit');
      } catch (e) {
        console.error('[SubmitSocket] Forfeit error:', e);
      }
    });

    // Timer expired handler
    socket.on('battle:timer_expired', async (data: { roomId: string }) => {
      const roomId = data.roomId;
      const { redis } = this.battleSubmitService as any;
      
      try {
        const battleData = await redis.get(`battle:${roomId}`);
        if (!battleData) return;
        
        const battle = JSON.parse(battleData);
        if (battle.status === 'ENDED') return;

        // Determine winner by HP
        const winnerId = battle.hp1 >= battle.hp2 ? battle.player1Id : battle.player2Id;
        await this.battleSubmitService.endBattle(roomId, winnerId, 'timer_expired');
      } catch (e) {
        console.error('[SubmitSocket] Timer expired error:', e);
      }
    });
  }
}
