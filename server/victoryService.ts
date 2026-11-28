import crypto from 'node:crypto';
import { GameId, GlobalVictoryEvent, UserRole } from '../src/shared/types';
import { GAME_CATALOG } from '../src/shared/awaisBoardData';
import { DistributedStore } from './redisStore';

export interface VictoryAnnounceParams {
  gameId: GameId;
  winnerSessionId: string;
  verifiedUsername: string;
  verifiedRole: UserRole;
}

export class VictoryService {
  private store: DistributedStore;
  private localRecentIds = new Map<string, number>();

  constructor(store: DistributedStore) {
    this.store = store;
  }

  async announceVictory(params: VictoryAnnounceParams): Promise<GlobalVictoryEvent | null> {
    const game = GAME_CATALOG.find((g) => g.id === params.gameId);
    const gameName = game ? game.title : params.gameId;

    const activeSession = await this.store.getSessionById(params.winnerSessionId);
    const role: UserRole = activeSession ? activeSession.role : params.verifiedRole;
    const username = activeSession ? activeSession.username : params.verifiedUsername;

    const variant: GlobalVictoryEvent['variant'] =
      role === 'owner' ? 'kings_win' : role === 'admin' ? 'queens_win' : 'standard_win';

    const title =
      role === 'owner'
        ? "KING'S WIN"
        : role === 'admin'
        ? "QUEEN'S WIN"
        : `${username} Won ${gameName}`;

    const now = Date.now();
    const event: GlobalVictoryEvent = {
      eventId: crypto.randomUUID(),
      gameId: params.gameId,
      gameName,
      winnerSessionId: params.winnerSessionId,
      winnerUsername: username,
      winnerRole: role,
      variant,
      title,
      timestamp: now,
    };

    const isFresh = await this.store.markEventSeen(`victory:${event.eventId}`, 60_000);
    if (!isFresh) return null;

    this.localRecentIds.set(event.eventId, now);
    if (this.localRecentIds.size > 100) {
      const cutoff = now - 60_000;
      for (const [id, ts] of this.localRecentIds.entries()) {
        if (ts < cutoff) this.localRecentIds.delete(id);
      }
    }

    const seq = await this.store.nextSeq('global');
    await this.store.publish('awais:global', {
      type: 'platform:victory',
      seq,
      eventId: event.eventId,
      payload: event,
    });

    return event;
  }
}
