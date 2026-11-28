import crypto from 'node:crypto';
import {
  AwaisBoardGameState,
  BoardDebtState,
  BoardMatchStats,
  BoardPlayerState,
  BoardTransactionEvent,
  ExtraTimeRequestState,
  PendingAuctionState,
  PendingTradeOffer,
  PropertyGroupId,
  PropertyOwnershipState,
  UserRole,
} from '../src/shared/types';
import { AWAIS_BOARD_SPACES, NORMAL_PLAYER_TOKENS } from '../src/shared/awaisBoardData';

const STARTING_CASH = 1500;
const GO_SALARY = 200;
const JAIL_BAIL = 50;
const TURN_PHASE_DURATION_SEC = 60;
const EXTRA_TIME_WINDOW_MS = 20_000;
const EXTRA_TIME_BONUS_SEC = 60;

interface CardDef {
  title: string;
  description: string;
  effect:
    | { kind: 'cash'; amount: number }
    | { kind: 'move_to'; spaceIndex: number; collectGo: boolean }
    | { kind: 'move_rel'; delta: number }
    | { kind: 'nearest_railway' }
    | { kind: 'nearest_utility' }
    | { kind: 'go_to_jail' }
    | { kind: 'jail_card' }
    | { kind: 'repairs'; perHouse: number; perHotel: number }
    | { kind: 'each_player'; amount: number }; // positive = collect from each, negative = pay each
}

const CHANCE_CARDS: CardDef[] = [
  { title: 'Grand Express Dispatch', description: 'Advance directly to GO and collect $200.', effect: { kind: 'move_to', spaceIndex: 0, collectGo: true } },
  { title: 'Royal Heritage Tour', description: 'Advance to Lahore. If you pass GO, collect $200.', effect: { kind: 'move_to', spaceIndex: 1, collectGo: true } },
  { title: 'West Coast Charter', description: 'Advance to California. If you pass GO, collect $200.', effect: { kind: 'move_to', spaceIndex: 16, collectGo: true } },
  { title: 'Metropolitan Flight', description: 'Advance to London. If you pass GO, collect $200.', effect: { kind: 'move_to', spaceIndex: 24, collectGo: true } },
  { title: 'Skyline Showcase', description: 'Advance to Chengdu. Prepare for premium district fees.', effect: { kind: 'move_to', spaceIndex: 39, collectGo: true } },
  { title: 'Transit Priority', description: 'Advance to the nearest Railway. Pay standard rent or buy if unowned.', effect: { kind: 'nearest_railway' } },
  { title: 'Grid Inspection', description: 'Advance to the nearest Utility.', effect: { kind: 'nearest_utility' } },
  { title: 'Trade Dividend', description: 'Awais World Treasury pays you a $150 trade dividend.', effect: { kind: 'cash', amount: 150 } },
  { title: 'Urban Grant', description: 'Receive $50 innovation grant from the city council.', effect: { kind: 'cash', amount: 50 } },
  { title: 'Detour Ahead', description: 'Move back 3 spaces.', effect: { kind: 'move_rel', delta: -3 } },
  { title: 'District Maintenance', description: 'Pay $25 for each House and $100 for each Hotel you own.', effect: { kind: 'repairs', perHouse: 25, perHotel: 100 } },
  { title: 'Speeding Fine', description: 'Pay $15 traffic citation.', effect: { kind: 'cash', amount: -15 } },
  { title: 'Council Election', description: 'Pay each active player $50 as campaign hospitality.', effect: { kind: 'each_player', amount: -50 } },
  { title: 'Diplomatic Pass', description: 'Keep this card to leave Jail free once.', effect: { kind: 'jail_card' } },
  { title: 'Regulatory Audit', description: 'Go directly to Jail. Do not pass GO, do not collect $200.', effect: { kind: 'go_to_jail' } },
];

const COMMUNITY_CARDS: CardDef[] = [
  { title: 'Charter Bonus', description: 'Advance to GO and collect $200.', effect: { kind: 'move_to', spaceIndex: 0, collectGo: true } },
  { title: 'Treasury Correction', description: 'Bank audit finds an error in your favor. Collect $200.', effect: { kind: 'cash', amount: 200 } },
  { title: 'Clinic Fee', description: 'Pay $50 civic health contribution.', effect: { kind: 'cash', amount: -50 } },
  { title: 'Market Appreciation', description: 'Collect $50 from portfolio yield.', effect: { kind: 'cash', amount: 50 } },
  { title: 'Tax Refund', description: 'Income tax refund! Collect $20.', effect: { kind: 'cash', amount: 20 } },
  { title: 'Festival Host', description: 'Collect $10 from every active player for the city gala.', effect: { kind: 'each_player', amount: 10 } },
  { title: 'Property Maturity', description: 'Collect $100 maturing bond.', effect: { kind: 'cash', amount: 100 } },
  { title: 'Hospitality Grant', description: 'Collect $100 tourism bonus.', effect: { kind: 'cash', amount: 100 } },
  { title: 'Civic Academy Fee', description: 'Pay $50 education levy.', effect: { kind: 'cash', amount: -50 } },
  { title: 'Architecture Prize', description: 'Second prize in urban design contest! Collect $10.', effect: { kind: 'cash', amount: 10 } },
  { title: 'Consulting Retainer', description: 'Receive $25 consulting fee.', effect: { kind: 'cash', amount: 25 } },
  { title: 'Street Paving Assessment', description: 'Pay $40 per House and $115 per Hotel.', effect: { kind: 'repairs', perHouse: 40, perHotel: 115 } },
  { title: 'Inheritance Trust', description: 'Receive $100 estate trust.', effect: { kind: 'cash', amount: 100 } },
  { title: 'Pardon Writ', description: 'Keep this card to leave Jail free once.', effect: { kind: 'jail_card' } },
  { title: 'Warrant Issued', description: 'Go directly to Jail. Do not pass GO, do not collect $200.', effect: { kind: 'go_to_jail' } },
];

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface BoardEngineSnapshot {
  roomId: string;
  status: AwaisBoardGameState['status'];
  players: BoardPlayerState[];
  turnOrder: string[];
  currentTurnIndex: number;
  turnPhase: AwaisBoardGameState['turnPhase'];
  turnDeadlineAt: number | null;
  extraTimeUsedThisTurn: boolean;
  extraTimeRequest: ExtraTimeRequestState | null;
  lastDice: [number, number] | null;
  rolledDoublesThisTurn: boolean;
  properties: Record<number, PropertyOwnershipState>;
  auction: PendingAuctionState | null;
  activeTrades: PendingTradeOffer[];
  pendingDebt: BoardDebtState | null;
  lastCardDrawn: AwaisBoardGameState['lastCardDrawn'];
  activityLog: AwaisBoardGameState['activityLog'];
  recentTransactions: BoardTransactionEvent[];
  matchStats: BoardMatchStats;
  winnerSessionId: string | null;
  winnerUsername: string | null;
  winnerRole: UserRole | null;
  chanceDeck: CardDef[];
  communityDeck: CardDef[];
}

export type BoardVictoryCallback = (params: {
  gameId: 'awais-world';
  winnerSessionId: string;
  verifiedUsername: string;
  verifiedRole: UserRole;
}) => void | Promise<unknown>;

export class AwaisBoardEngine {
  public readonly roomId: string;
  private status: AwaisBoardGameState['status'] = 'waiting';
  private players = new Map<string, BoardPlayerState>();
  private turnOrder: string[] = [];
  private currentTurnIndex = 0;
  private turnPhase: AwaisBoardGameState['turnPhase'] = 'roll';
  private turnDeadlineAt: number | null = null;
  private extraTimeUsedThisTurn = false;
  private extraTimeRequest: ExtraTimeRequestState | null = null;
  private lastDice: [number, number] | null = null;
  private rolledDoublesThisTurn = false;
  private properties: Record<number, PropertyOwnershipState> = {};
  private auction: PendingAuctionState | null = null;
  private activeTrades: PendingTradeOffer[] = [];
  private pendingDebt: BoardDebtState | null = null;
  private lastCardDrawn: AwaisBoardGameState['lastCardDrawn'] = null;
  private activityLog: AwaisBoardGameState['activityLog'] = [];
  private recentTransactions: BoardTransactionEvent[] = [];
  private matchStats: BoardMatchStats = {
    turnsPlayed: 0,
    totalRolls: 0,
    propertiesBought: 0,
    startedAt: null,
  };
  private winnerSessionId: string | null = null;
  private winnerUsername: string | null = null;
  private winnerRole: UserRole | null = null;

  private chanceDeck: CardDef[] = shuffle(CHANCE_CARDS);
  private communityDeck: CardDef[] = shuffle(COMMUNITY_CARDS);
  private onStateUpdate: (state: AwaisBoardGameState) => void;
  private onVictory: BoardVictoryCallback;

  constructor(
    roomId: string,
    onStateUpdate: (state: AwaisBoardGameState) => void,
    onVictory?: BoardVictoryCallback
  ) {
    this.roomId = roomId;
    this.onStateUpdate = onStateUpdate;
    this.onVictory = onVictory || (() => {});
    this.initProperties();
  }

  destroy(): void {
    this.turnDeadlineAt = null;
    this.extraTimeRequest = null;
  }

  exportSnapshot(): string {
    const snap: BoardEngineSnapshot = {
      roomId: this.roomId,
      status: this.status,
      players: Array.from(this.players.values()).map((p) => ({ ...p })),
      turnOrder: [...this.turnOrder],
      currentTurnIndex: this.currentTurnIndex,
      turnPhase: this.turnPhase,
      turnDeadlineAt: this.turnDeadlineAt,
      extraTimeUsedThisTurn: this.extraTimeUsedThisTurn,
      extraTimeRequest: this.extraTimeRequest
        ? {
            ...this.extraTimeRequest,
            votes: { ...this.extraTimeRequest.votes },
            eligibleVoterIds: [...this.extraTimeRequest.eligibleVoterIds],
          }
        : null,
      lastDice: this.lastDice ? [...this.lastDice] : null,
      rolledDoublesThisTurn: this.rolledDoublesThisTurn,
      properties: JSON.parse(JSON.stringify(this.properties)),
      auction: this.auction ? JSON.parse(JSON.stringify(this.auction)) : null,
      activeTrades: JSON.parse(JSON.stringify(this.activeTrades)),
      pendingDebt: this.pendingDebt ? { ...this.pendingDebt } : null,
      lastCardDrawn: this.lastCardDrawn ? { ...this.lastCardDrawn } : null,
      activityLog: [...this.activityLog],
      recentTransactions: [...this.recentTransactions],
      matchStats: { ...this.matchStats },
      winnerSessionId: this.winnerSessionId,
      winnerUsername: this.winnerUsername,
      winnerRole: this.winnerRole,
      chanceDeck: [...this.chanceDeck],
      communityDeck: [...this.communityDeck],
    };
    return JSON.stringify(snap);
  }

  static fromSnapshot(
    json: string,
    onStateUpdate: (state: AwaisBoardGameState) => void,
    onVictory?: BoardVictoryCallback
  ): AwaisBoardEngine {
    const snap = JSON.parse(json) as BoardEngineSnapshot;
    const engine = new AwaisBoardEngine(snap.roomId, onStateUpdate, onVictory);
    engine.status = snap.status || 'waiting';
    engine.players = new Map((snap.players || []).map((p) => [p.sessionId, { ...p }]));
    engine.turnOrder = Array.isArray(snap.turnOrder) ? [...snap.turnOrder] : [];
    engine.currentTurnIndex = Number(snap.currentTurnIndex || 0);
    engine.turnPhase = snap.turnPhase || 'roll';
    engine.turnDeadlineAt = typeof snap.turnDeadlineAt === 'number' ? snap.turnDeadlineAt : null;
    engine.extraTimeUsedThisTurn = Boolean(snap.extraTimeUsedThisTurn);
    engine.extraTimeRequest = snap.extraTimeRequest || null;
    engine.lastDice = snap.lastDice ? [...snap.lastDice] : null;
    engine.rolledDoublesThisTurn = Boolean(snap.rolledDoublesThisTurn);
    engine.properties = snap.properties || {};
    engine.auction = snap.auction || null;
    engine.activeTrades = Array.isArray(snap.activeTrades) ? snap.activeTrades : [];
    engine.pendingDebt = snap.pendingDebt || null;
    engine.lastCardDrawn = snap.lastCardDrawn || null;
    engine.activityLog = Array.isArray(snap.activityLog) ? snap.activityLog : [];
    engine.recentTransactions = Array.isArray(snap.recentTransactions) ? snap.recentTransactions : [];
    engine.matchStats = snap.matchStats || {
      turnsPlayed: 0,
      totalRolls: 0,
      propertiesBought: 0,
      startedAt: null,
    };
    engine.winnerSessionId = snap.winnerSessionId || null;
    engine.winnerUsername = snap.winnerUsername || null;
    engine.winnerRole = snap.winnerRole || null;
    if (Array.isArray(snap.chanceDeck) && snap.chanceDeck.length > 0) {
      engine.chanceDeck = snap.chanceDeck;
    }
    if (Array.isArray(snap.communityDeck) && snap.communityDeck.length > 0) {
      engine.communityDeck = snap.communityDeck;
    }
    return engine;
  }

  evaluateDeadlines(now = Date.now()): boolean {
    if (this.status !== 'playing') return false;
    let changed = false;
    let guard = 0;
    while (this.status === 'playing' && this.turnDeadlineAt && now >= this.turnDeadlineAt && guard < 4) {
      guard += 1;
      this.handleTurnTimeout();
      changed = true;
    }
    return changed;
  }

  getTurnDeadlineAt(): number | null {
    return this.turnDeadlineAt;
  }

  private clearTurnTimer(): void {}

  private resetPhaseTimer(): void {
    if (this.status !== 'playing') {
      this.turnDeadlineAt = null;
      this.extraTimeRequest = null;
      return;
    }
    this.extraTimeRequest = null;
    this.turnDeadlineAt = Date.now() + TURN_PHASE_DURATION_SEC * 1000;
  }

  private scheduleTurnTimer(): void {}

  private handleTurnTimeout(): void {
    if (this.status !== 'playing') return;
    this.extraTimeRequest = null;

    const current = this.getCurrentTurnPlayer();
    if (this.turnPhase === 'auction' && this.auction?.currentBidderSessionId) {
      const bidder = this.players.get(this.auction.currentBidderSessionId);
      if (bidder) {
        this.log(`${bidder.username} timed out in the auction and automatically passed.`);
      }
      this.handleAuctionPass(this.auction.currentBidderSessionId);
      return;
    }

    if (this.turnPhase === 'resolve_debt' && this.pendingDebt) {
      const debtor = this.players.get(this.pendingDebt.debtorSessionId);
      if (debtor) {
        if (debtor.cash >= this.pendingDebt.amount) {
          this.log(`${debtor.username}'s timer expired — pending debt paid automatically.`);
          this.handlePayDebt(debtor.sessionId);
        } else {
          this.log(`${debtor.username}'s timer expired with unpaid debt — declared bankrupt.`);
          this.handleBankruptcy(debtor.sessionId);
        }
      }
      return;
    }

    if (!current || current.bankrupt) {
      this.advanceTurn();
      this.emitState();
      return;
    }

    if (this.turnPhase === 'roll') {
      this.log(`${current.username}'s pre-roll timer expired — rolling dice automatically.`);
      this.handleRollDice(current);
      return;
    }

    if (this.turnPhase === 'await_purchase') {
      this.log(`${current.username}'s decision timer expired — declining purchase.`);
      this.handleDeclinePurchase(current);
      return;
    }

    if (this.turnPhase === 'end_turn') {
      if (this.rolledDoublesThisTurn && !current.inJail) {
        this.turnPhase = 'roll';
        this.rolledDoublesThisTurn = false;
        this.extraTimeUsedThisTurn = false;
        this.log(`${current.username}'s timer expired — advancing to doubles roll.`);
        this.resetPhaseTimer();
        this.emitState();
      } else {
        this.log(`${current.username}'s post-roll timer expired — ending turn automatically.`);
        this.advanceTurn();
        this.emitState();
      }
    }
  }

  private initProperties(): void {
    this.properties = {};
    for (const space of AWAIS_BOARD_SPACES) {
      if (space.type === 'property' || space.type === 'railway' || space.type === 'utility') {
        this.properties[space.index] = {
          ownerSessionId: null,
          houses: 0,
          mortgaged: false,
        };
      }
    }
  }

  private log(text: string): void {
    this.activityLog.unshift({
      id: crypto.randomUUID(),
      text,
      timestamp: Date.now(),
    });
    if (this.activityLog.length > 40) this.activityLog.pop();
  }

  private adjustPlayerCash(player: BoardPlayerState, delta: number, label: string): void {
    const cleanDelta = Math.trunc(delta);
    if (cleanDelta === 0) return;
    player.cash += cleanDelta;
    this.recentTransactions.push({
      id: crypto.randomUUID(),
      sessionId: player.sessionId,
      delta: cleanDelta,
      label,
      balanceAfter: player.cash,
      timestamp: Date.now(),
    });
    if (this.recentTransactions.length > 24) {
      this.recentTransactions.splice(0, this.recentTransactions.length - 24);
    }
  }

  private resolveToken(role: UserRole, index: number, requestedToken?: string): string {
    if (role === 'owner') return 'owner_silver_crown';
    if (role === 'admin') return 'admin_gold_crown';
    if (requestedToken && NORMAL_PLAYER_TOKENS.some((t) => t.id === requestedToken)) {
      return requestedToken;
    }
    return NORMAL_PLAYER_TOKENS[index % NORMAL_PLAYER_TOKENS.length].id;
  }

  syncPlayers(
    participants: Array<{ sessionId: string; username: string; role: UserRole }>
  ): void {
    const ids = new Set(participants.map((p) => p.sessionId));

    for (const sid of Array.from(this.players.keys())) {
      if (!ids.has(sid)) {
        this.removePlayer(sid);
      }
    }

    for (const p of participants) {
      if (!this.players.has(p.sessionId) && this.status === 'waiting') {
        this.players.set(p.sessionId, {
          sessionId: p.sessionId,
          username: p.username,
          role: p.role,
          tokenId: this.resolveToken(p.role, this.players.size),
          cash: STARTING_CASH,
          position: 0,
          inJail: false,
          jailTurns: 0,
          getOutOfJailCards: 0,
          bankrupt: false,
          consecutiveDoubles: 0,
        });
      }
    }
    this.emitState();
  }

  removePlayer(sessionId: string): void {
    const player = this.players.get(sessionId);
    if (!player) return;

    if (this.status === 'playing' && !player.bankrupt) {
      this.log(`${player.username} left the match. Their assets were released to the Bank.`);
      this.releaseAllAssetsToBank(sessionId);
      player.bankrupt = true;
      player.cash = 0;

      if (this.pendingDebt?.debtorSessionId === sessionId) {
        this.pendingDebt = null;
      }

      if (this.auction) {
        this.auction.eligibleSessionIds = this.auction.eligibleSessionIds.filter((id) => id !== sessionId);
        this.auction.passedSessionIds = this.auction.passedSessionIds.filter((id) => id !== sessionId);
        if (this.auction.highestBidderSessionId === sessionId) {
          this.auction.highestBidderSessionId = null;
          this.auction.highestBid = 0;
        }
        this.advanceOrConcludeAuction();
      }

      this.activeTrades = this.activeTrades.filter(
        (t) => t.fromSessionId !== sessionId && t.toSessionId !== sessionId
      );

      this.checkWinner();
      if (this.status === 'playing' && this.getCurrentTurnPlayer()?.sessionId === sessionId) {
        this.advanceTurn();
      }
    }

    if (this.status === 'waiting') {
      this.players.delete(sessionId);
    }

    this.emitState();
  }

  private getCurrentTurnPlayer(): BoardPlayerState | null {
    const sid = this.turnOrder[this.currentTurnIndex];
    return sid ? this.players.get(sid) || null : null;
  }

  private getGroupSpaces(group: PropertyGroupId) {
    return AWAIS_BOARD_SPACES.filter((s) => s.type === 'property' && s.group === group);
  }

  private ownsFullGroup(sessionId: string, group: PropertyGroupId): boolean {
    const groupSpaces = this.getGroupSpaces(group);
    return groupSpaces.every((s) => this.properties[s.index]?.ownerSessionId === sessionId);
  }

  private groupHasAnyBuildings(group: PropertyGroupId): boolean {
    return this.getGroupSpaces(group).some((s) => (this.properties[s.index]?.houses || 0) > 0);
  }

  private groupHasAnyMortgaged(group: PropertyGroupId): boolean {
    return this.getGroupSpaces(group).some((s) => Boolean(this.properties[s.index]?.mortgaged));
  }

  handleAction(
    sessionId: string,
    action: Record<string, any>,
    hostSessionId: string,
    requesterRole?: UserRole
  ): void {
    if (action.type === 'start_game') {
      if (sessionId !== hostSessionId && requesterRole !== 'owner' && requesterRole !== 'admin') {
        throw new Error('Only the room host can start the AWAIS WORLD board game.');
      }
      if (this.players.size < 2) {
        throw new Error('At least 2 players are required to start AWAIS WORLD.');
      }
      if (this.status === 'playing') return;

      this.initProperties();
      this.chanceDeck = shuffle(CHANCE_CARDS);
      this.communityDeck = shuffle(COMMUNITY_CARDS);
      this.auction = null;
      this.activeTrades = [];
      this.pendingDebt = null;
      this.lastCardDrawn = null;
      this.winnerSessionId = null;
      this.winnerUsername = null;
      this.winnerRole = null;
      this.activityLog = [];
      this.recentTransactions = [];

      this.turnOrder = Array.from(this.players.keys());
      for (const p of this.players.values()) {
        p.cash = STARTING_CASH;
        p.position = 0;
        p.inJail = false;
        p.jailTurns = 0;
        p.getOutOfJailCards = 0;
        p.bankrupt = false;
        p.consecutiveDoubles = 0;
      }
      this.currentTurnIndex = 0;
      this.turnPhase = 'roll';
      this.lastDice = null;
      this.rolledDoublesThisTurn = false;
      this.extraTimeUsedThisTurn = false;
      this.extraTimeRequest = null;
      this.matchStats = {
        turnsPlayed: 1,
        totalRolls: 0,
        propertiesBought: 0,
        startedAt: Date.now(),
      };
      this.status = 'playing';
      this.resetPhaseTimer();
      this.log(`Match started with ${this.turnOrder.length} players. Every player received $${STARTING_CASH}.`);
      this.emitState();
      return;
    }

    if (action.type === 'reset_game') {
      if (sessionId !== hostSessionId && requesterRole !== 'owner' && requesterRole !== 'admin') {
        throw new Error('Only the room host can reset the board.');
      }
      this.clearTurnTimer();
      this.status = 'waiting';
      this.turnDeadlineAt = null;
      this.extraTimeUsedThisTurn = false;
      this.extraTimeRequest = null;
      this.lastDice = null;
      this.rolledDoublesThisTurn = false;
      this.lastCardDrawn = null;
      this.initProperties();
      this.auction = null;
      this.activeTrades = [];
      this.pendingDebt = null;
      this.recentTransactions = [];
      this.winnerSessionId = null;
      this.winnerUsername = null;
      this.winnerRole = null;
      this.matchStats = {
        turnsPlayed: 0,
        totalRolls: 0,
        propertiesBought: 0,
        startedAt: null,
      };
      for (const p of this.players.values()) {
        p.cash = STARTING_CASH;
        p.position = 0;
        p.inJail = false;
        p.jailTurns = 0;
        p.getOutOfJailCards = 0;
        p.bankrupt = false;
        p.consecutiveDoubles = 0;
      }
      this.emitState();
      return;
    }

    const player = this.players.get(sessionId);
    if (!player) throw new Error('Player is not seated in this room.');

    if (action.type === 'select_token') {
      if (this.status !== 'waiting' || player.role !== 'player') return;
      if (NORMAL_PLAYER_TOKENS.some((t) => t.id === action.tokenId)) {
        player.tokenId = action.tokenId;
        this.emitState();
      }
      return;
    }

    if (this.status !== 'playing') {
      throw new Error('The match is not currently in progress.');
    }
    if (player.bankrupt) {
      throw new Error('Bankrupt players cannot perform actions.');
    }

    // Extra-time voting & turn-extension controls
    if (action.type === 'request_extra_time') {
      this.handleRequestExtraTime(sessionId);
      return;
    }
    if (action.type === 'vote_extra_time') {
      this.handleVoteExtraTime(sessionId, action.vote === 'approve' ? 'approve' : 'decline');
      return;
    }

    // Actions allowed outside own turn (auctions, trade responses, debt resolution)
    if (action.type === 'auction_bid') {
      this.handleAuctionBid(sessionId, Number(action.amount));
      return;
    }
    if (action.type === 'auction_pass') {
      this.handleAuctionPass(sessionId);
      return;
    }
    if (action.type === 'accept_trade') {
      this.handleAcceptTrade(sessionId, String(action.tradeId));
      return;
    }
    if (action.type === 'reject_trade') {
      this.handleRejectTrade(sessionId, String(action.tradeId));
      return;
    }
    if (action.type === 'cancel_trade') {
      this.activeTrades = this.activeTrades.filter(
        (t) => !(t.tradeId === action.tradeId && t.fromSessionId === sessionId)
      );
      this.emitState();
      return;
    }

    // Building, mortgaging, unmortgaging, and proposing trades allowed anytime during your turn or while resolving debt
    if (action.type === 'build_house') {
      this.handleBuildHouse(sessionId, Number(action.spaceIndex));
      return;
    }
    if (action.type === 'sell_house') {
      this.handleSellHouse(sessionId, Number(action.spaceIndex));
      return;
    }
    if (action.type === 'mortgage_property') {
      this.handleMortgage(sessionId, Number(action.spaceIndex));
      return;
    }
    if (action.type === 'unmortgage_property') {
      this.handleUnmortgage(sessionId, Number(action.spaceIndex));
      return;
    }
    if (action.type === 'propose_trade') {
      this.handleProposeTrade(sessionId, action);
      return;
    }
    if (action.type === 'pay_debt') {
      this.handlePayDebt(sessionId);
      return;
    }
    if (action.type === 'declare_bankruptcy') {
      this.handleBankruptcy(sessionId);
      return;
    }

    // Strict current-turn checks
    const current = this.getCurrentTurnPlayer();
    if (!current || current.sessionId !== sessionId) {
      throw new Error('It is not your turn.');
    }

    if (action.type === 'pay_jail_bail') {
      if (this.turnPhase !== 'roll' || !player.inJail) {
        throw new Error('You can only pay Jail bail before rolling.');
      }
      if (player.cash < JAIL_BAIL) {
        throw new Error('Insufficient funds to pay $50 Jail bail.');
      }
      this.adjustPlayerCash(player, -JAIL_BAIL, 'Jail Bail');
      player.inJail = false;
      player.jailTurns = 0;
      this.log(`${player.username} paid $${JAIL_BAIL} bail and is released from Jail.`);
      this.emitState();
      return;
    }

    if (action.type === 'use_jail_card') {
      if (this.turnPhase !== 'roll' || !player.inJail || player.getOutOfJailCards <= 0) {
        throw new Error('No Get Out of Jail Free card available.');
      }
      player.getOutOfJailCards -= 1;
      player.inJail = false;
      player.jailTurns = 0;
      this.log(`${player.username} used a Diplomatic Pass / Pardon Writ to exit Jail.`);
      this.emitState();
      return;
    }

    if (action.type === 'roll_dice') {
      this.handleRollDice(player);
      return;
    }

    if (action.type === 'buy_property') {
      this.handleBuyProperty(player);
      return;
    }

    if (action.type === 'decline_purchase') {
      this.handleDeclinePurchase(player);
      return;
    }

    if (action.type === 'end_turn') {
      if (this.turnPhase !== 'end_turn') {
        throw new Error('Complete the current turn step before ending your turn.');
      }
      if (this.rolledDoublesThisTurn && !player.inJail) {
        this.turnPhase = 'roll';
        this.rolledDoublesThisTurn = false;
        this.extraTimeUsedThisTurn = false;
        this.resetPhaseTimer();
        this.log(`${player.username} rolled doubles and takes an extra roll.`);
        this.emitState();
        return;
      }
      this.advanceTurn();
      this.emitState();
    }
  }

  private handleRequestExtraTime(sessionId: string): void {
    const activeSid =
      this.turnPhase === 'auction' && this.auction?.currentBidderSessionId
        ? this.auction.currentBidderSessionId
        : this.turnPhase === 'resolve_debt' && this.pendingDebt
        ? this.pendingDebt.debtorSessionId
        : this.getCurrentTurnPlayer()?.sessionId;
    if (!activeSid || activeSid !== sessionId) {
      throw new Error('Only the active player can request extra time.');
    }
    if (this.extraTimeUsedThisTurn) {
      throw new Error('Extra time was already granted this turn.');
    }
    if (this.extraTimeRequest) {
      throw new Error('An extra time vote is already in progress.');
    }
    if (!this.turnDeadlineAt || this.turnDeadlineAt - Date.now() > EXTRA_TIME_WINDOW_MS) {
      throw new Error('Extra time can only be requested when 20 seconds or less remain.');
    }
    const requester = this.players.get(sessionId);
    if (!requester) return;

    const eligibleVoterIds = Array.from(this.players.values())
      .filter((p) => !p.bankrupt && p.sessionId !== sessionId)
      .map((p) => p.sessionId);

    if (eligibleVoterIds.length === 0) return;

    this.extraTimeRequest = {
      requesterSessionId: sessionId,
      requesterUsername: requester.username,
      requestedSeconds: EXTRA_TIME_BONUS_SEC,
      expiresAt: this.turnDeadlineAt,
      votes: {},
      eligibleVoterIds,
    };
    this.log(`${requester.username} requested +${EXTRA_TIME_BONUS_SEC}s extra time.`);
    this.emitState();
  }

  private handleVoteExtraTime(sessionId: string, vote: 'approve' | 'decline'): void {
    if (!this.extraTimeRequest) {
      throw new Error('No extra time request is currently active.');
    }
    if (!this.extraTimeRequest.eligibleVoterIds.includes(sessionId)) {
      throw new Error('You are not eligible to vote on this extra time request.');
    }
    if (this.extraTimeRequest.votes[sessionId]) {
      return;
    }

    this.extraTimeRequest.votes[sessionId] = vote;
    const total = this.extraTimeRequest.eligibleVoterIds.length;
    const votesList = Object.values(this.extraTimeRequest.votes);
    const approves = votesList.filter((v) => v === 'approve').length;
    const declines = votesList.filter((v) => v === 'decline').length;

    const approveThreshold = Math.floor(total / 2) + 1;
    const declineThreshold = total - approveThreshold + 1;

    if (approves >= approveThreshold) {
      const base = Math.max(Date.now(), this.turnDeadlineAt || Date.now());
      this.turnDeadlineAt = base + EXTRA_TIME_BONUS_SEC * 1000;
      this.extraTimeUsedThisTurn = true;
      this.log(
        `Extra time approved (+${EXTRA_TIME_BONUS_SEC}s) for ${this.extraTimeRequest.requesterUsername}.`
      );
      this.extraTimeRequest = null;
      this.scheduleTurnTimer();
      this.emitState();
      return;
    }

    if (declines >= declineThreshold) {
      this.extraTimeUsedThisTurn = true;
      this.log(`Extra time request by ${this.extraTimeRequest.requesterUsername} was declined.`);
      this.extraTimeRequest = null;
      this.emitState();
      return;
    }

    this.emitState();
  }

  private handleRollDice(player: BoardPlayerState): void {
    if (this.turnPhase !== 'roll') {
      throw new Error('Cannot roll dice right now.');
    }

    const d1 = 1 + Math.floor(Math.random() * 6);
    const d2 = 1 + Math.floor(Math.random() * 6);
    const total = d1 + d2;
    const isDoubles = d1 === d2;
    this.lastDice = [d1, d2];
    this.matchStats.totalRolls += 1;

    if (player.inJail) {
      if (isDoubles) {
        player.inJail = false;
        player.jailTurns = 0;
        player.consecutiveDoubles = 0;
        this.rolledDoublesThisTurn = false;
        this.log(`${player.username} rolled doubles (${d1} + ${d2}) and escaped Jail!`);
        this.movePlayerBy(player, total, true);
        return;
      }

      player.jailTurns += 1;
      if (player.jailTurns >= 3) {
        this.log(`${player.username} failed 3 Jail rolls (${d1} + ${d2}) and must pay $${JAIL_BAIL} bail.`);
        if (player.cash >= JAIL_BAIL) {
          this.adjustPlayerCash(player, -JAIL_BAIL, 'Mandatory Jail Bail');
          player.inJail = false;
          player.jailTurns = 0;
          this.rolledDoublesThisTurn = false;
          this.movePlayerBy(player, total, true);
          return;
        } else {
          this.triggerDebt(player, null, JAIL_BAIL, 'Mandatory Jail Bail');
          this.emitState();
          return;
        }
      }

      this.log(`${player.username} rolled ${d1} + ${d2} in Jail (attempt ${player.jailTurns}/3).`);
      this.rolledDoublesThisTurn = false;
      this.turnPhase = 'end_turn';
      this.resetPhaseTimer();
      this.emitState();
      return;
    }

    if (isDoubles) {
      player.consecutiveDoubles += 1;
      if (player.consecutiveDoubles >= 3) {
        this.log(`${player.username} rolled 3 consecutive doubles (${d1} + ${d2}) and is sent to Jail!`);
        this.sendToJail(player);
        this.emitState();
        return;
      }
      this.rolledDoublesThisTurn = true;
    } else {
      player.consecutiveDoubles = 0;
      this.rolledDoublesThisTurn = false;
    }

    this.log(`${player.username} rolled ${d1} + ${d2} (${total})${isDoubles ? ' — Doubles!' : ''}.`);
    this.movePlayerBy(player, total, true);
  }

  private movePlayerBy(player: BoardPlayerState, steps: number, collectGo: boolean): void {
    const oldPos = player.position;
    const rawNew = oldPos + steps;
    const newPos = ((rawNew % 40) + 40) % 40;
    if (collectGo && steps > 0 && rawNew >= 40) {
      this.adjustPlayerCash(player, GO_SALARY, 'Passed GO');
      this.log(`${player.username} passed GO and collected $${GO_SALARY}.`);
    }
    player.position = newPos;
    this.resolveSpace(player, newPos, steps);
  }

  private movePlayerTo(player: BoardPlayerState, targetIndex: number, collectGo: boolean): void {
    const oldPos = player.position;
    if (collectGo && targetIndex <= oldPos) {
      this.adjustPlayerCash(player, GO_SALARY, 'Passed GO');
      this.log(`${player.username} passed GO and collected $${GO_SALARY}.`);
    }
    player.position = targetIndex;
    this.resolveSpace(player, targetIndex, 7);
  }

  private sendToJail(player: BoardPlayerState): void {
    player.position = 10;
    player.inJail = true;
    player.jailTurns = 0;
    player.consecutiveDoubles = 0;
    this.rolledDoublesThisTurn = false;
    this.turnPhase = 'end_turn';
    this.resetPhaseTimer();
  }

  private resolveSpace(player: BoardPlayerState, spaceIndex: number, diceTotal: number): void {
    const space = AWAIS_BOARD_SPACES[spaceIndex];

    if (space.type === 'go' || space.type === 'jail' || space.type === 'free_parking') {
      if (space.type === 'jail') {
        this.log(`${player.username} is Just Visiting Jail.`);
      } else if (space.type === 'free_parking') {
        this.log(`${player.username} landed on Free Parking.`);
      }
      this.turnPhase = 'end_turn';
      this.resetPhaseTimer();
      this.emitState();
      return;
    }

    if (space.type === 'go_to_jail') {
      this.log(`${player.username} landed on Go To Jail!`);
      this.sendToJail(player);
      this.emitState();
      return;
    }

    if (space.type === 'tax') {
      const tax = space.taxAmount || 100;
      if (player.cash >= tax) {
        this.adjustPlayerCash(player, -tax, space.name);
        this.log(`${player.username} paid $${tax} for ${space.name}.`);
        this.turnPhase = 'end_turn';
        this.resetPhaseTimer();
      } else {
        this.triggerDebt(player, null, tax, space.name);
      }
      this.emitState();
      return;
    }

    if (space.type === 'chance' || space.type === 'community_chest') {
      this.drawAndResolveCard(player, space.type);
      return;
    }

    // Purchasable space (property, railway, utility)
    const ownership = this.properties[spaceIndex];
    if (!ownership.ownerSessionId) {
      this.turnPhase = 'await_purchase';
      this.resetPhaseTimer();
      this.log(`${player.username} landed on unowned ${space.name} ($${space.price}).`);
      this.emitState();
      return;
    }

    if (ownership.ownerSessionId === player.sessionId) {
      this.log(`${player.username} landed on their own space (${space.name}).`);
      this.turnPhase = 'end_turn';
      this.resetPhaseTimer();
      this.emitState();
      return;
    }

    if (ownership.mortgaged) {
      this.log(`${space.name} is mortgaged — no rent owed.`);
      this.turnPhase = 'end_turn';
      this.resetPhaseTimer();
      this.emitState();
      return;
    }

    const owner = this.players.get(ownership.ownerSessionId);
    if (!owner || owner.bankrupt) {
      this.turnPhase = 'end_turn';
      this.resetPhaseTimer();
      this.emitState();
      return;
    }

    const rent = this.calculateRent(spaceIndex, diceTotal);
    if (player.cash >= rent) {
      this.adjustPlayerCash(player, -rent, `Rent: ${space.name}`);
      this.adjustPlayerCash(owner, rent, `Rent from ${player.username}`);
      this.log(`${player.username} paid $${rent} rent to ${owner.username} for ${space.name}.`);
      this.turnPhase = 'end_turn';
      this.resetPhaseTimer();
    } else {
      this.triggerDebt(player, owner.sessionId, rent, `Rent for ${space.name}`);
    }
    this.emitState();
  }

  private calculateRent(spaceIndex: number, diceTotal: number): number {
    const space = AWAIS_BOARD_SPACES[spaceIndex];
    const ownership = this.properties[spaceIndex];
    if (!ownership || !ownership.ownerSessionId || ownership.mortgaged) return 0;

    if (space.type === 'property' && space.rents && space.group) {
      if (ownership.houses > 0) {
        return space.rents[Math.min(5, ownership.houses)];
      }
      const base = space.rents[0];
      return this.ownsFullGroup(ownership.ownerSessionId, space.group) ? base * 2 : base;
    }

    if (space.type === 'railway') {
      const count = AWAIS_BOARD_SPACES.filter(
        (s) =>
          s.type === 'railway' &&
          this.properties[s.index]?.ownerSessionId === ownership.ownerSessionId &&
          !this.properties[s.index]?.mortgaged
      ).length;
      return [0, 25, 50, 100, 200][count] || 25;
    }

    if (space.type === 'utility') {
      const count = AWAIS_BOARD_SPACES.filter(
        (s) =>
          s.type === 'utility' &&
          this.properties[s.index]?.ownerSessionId === ownership.ownerSessionId &&
          !this.properties[s.index]?.mortgaged
      ).length;
      const roll = this.lastDice ? this.lastDice[0] + this.lastDice[1] : diceTotal;
      return count >= 2 ? roll * 10 : roll * 4;
    }

    return 0;
  }

  private drawAndResolveCard(player: BoardPlayerState, deckName: 'chance' | 'community_chest'): void {
    const deck = deckName === 'chance' ? this.chanceDeck : this.communityDeck;
    if (deck.length === 0) {
      if (deckName === 'chance') this.chanceDeck = shuffle(CHANCE_CARDS);
      else this.communityDeck = shuffle(COMMUNITY_CARDS);
    }
    const activeDeck = deckName === 'chance' ? this.chanceDeck : this.communityDeck;
    const card = activeDeck.shift()!;
    activeDeck.push(card);

    this.lastCardDrawn = {
      deck: deckName,
      title: card.title,
      description: card.description,
      drawnBy: player.username,
    };
    this.log(`${player.username} drew ${deckName === 'chance' ? 'Chance' : 'Community Chest'}: "${card.title}"`);

    const eff = card.effect;
    if (eff.kind === 'cash') {
      if (eff.amount >= 0) {
        this.adjustPlayerCash(player, eff.amount, card.title);
        this.turnPhase = 'end_turn';
        this.resetPhaseTimer();
      } else {
        const owed = Math.abs(eff.amount);
        if (player.cash >= owed) {
          this.adjustPlayerCash(player, -owed, card.title);
          this.turnPhase = 'end_turn';
          this.resetPhaseTimer();
        } else {
          this.triggerDebt(player, null, owed, card.title);
        }
      }
      this.emitState();
      return;
    }

    if (eff.kind === 'move_to') {
      this.movePlayerTo(player, eff.spaceIndex, eff.collectGo);
      return;
    }

    if (eff.kind === 'move_rel') {
      this.movePlayerBy(player, eff.delta, false);
      return;
    }

    if (eff.kind === 'nearest_railway') {
      const rails = [5, 15, 25, 35];
      const nextRail = rails.find((r) => r > player.position) ?? rails[0];
      this.movePlayerTo(player, nextRail, true);
      return;
    }

    if (eff.kind === 'nearest_utility') {
      const utils = [12, 28];
      const nextUtil = utils.find((u) => u > player.position) ?? utils[0];
      this.movePlayerTo(player, nextUtil, true);
      return;
    }

    if (eff.kind === 'go_to_jail') {
      this.sendToJail(player);
      this.emitState();
      return;
    }

    if (eff.kind === 'jail_card') {
      player.getOutOfJailCards += 1;
      this.turnPhase = 'end_turn';
      this.resetPhaseTimer();
      this.emitState();
      return;
    }

    if (eff.kind === 'repairs') {
      let totalFee = 0;
      for (const [idxStr, prop] of Object.entries(this.properties)) {
        if (prop.ownerSessionId === player.sessionId && prop.houses > 0) {
          if (prop.houses === 5) totalFee += eff.perHotel;
          else totalFee += prop.houses * eff.perHouse;
        }
        void idxStr;
      }
      if (player.cash >= totalFee) {
        if (totalFee > 0) this.adjustPlayerCash(player, -totalFee, card.title);
        this.log(`${player.username} paid $${totalFee} in property repairs.`);
        this.turnPhase = 'end_turn';
        this.resetPhaseTimer();
      } else {
        this.triggerDebt(player, null, totalFee, card.title);
      }
      this.emitState();
      return;
    }

    if (eff.kind === 'each_player') {
      const others = Array.from(this.players.values()).filter(
        (p) => !p.bankrupt && p.sessionId !== player.sessionId
      );
      if (eff.amount > 0) {
        let collected = 0;
        for (const o of others) {
          const pay = Math.min(o.cash, eff.amount);
          this.adjustPlayerCash(o, -pay, card.title);
          collected += pay;
        }
        this.adjustPlayerCash(player, collected, card.title);
        this.turnPhase = 'end_turn';
        this.resetPhaseTimer();
      } else {
        const perPlayer = Math.abs(eff.amount);
        const totalOwed = perPlayer * others.length;
        if (player.cash >= totalOwed) {
          this.adjustPlayerCash(player, -totalOwed, card.title);
          for (const o of others) this.adjustPlayerCash(o, perPlayer, card.title);
          this.turnPhase = 'end_turn';
          this.resetPhaseTimer();
        } else {
          this.triggerDebt(player, null, totalOwed, card.title);
        }
      }
      this.emitState();
    }
  }

  private handleBuyProperty(player: BoardPlayerState): void {
    if (this.turnPhase !== 'await_purchase') {
      throw new Error('No property available to buy right now.');
    }
    const space = AWAIS_BOARD_SPACES[player.position];
    const ownership = this.properties[player.position];
    if (!space.price || !ownership || ownership.ownerSessionId) {
      throw new Error('This space cannot be purchased.');
    }
    if (player.cash < space.price) {
      throw new Error(`Insufficient funds ($${player.cash} available, $${space.price} needed).`);
    }

    this.adjustPlayerCash(player, -space.price, `Bought ${space.name}`);
    ownership.ownerSessionId = player.sessionId;
    this.matchStats.propertiesBought += 1;
    this.log(`${player.username} purchased ${space.name} for $${space.price}.`);
    this.turnPhase = 'end_turn';
    this.resetPhaseTimer();
    this.emitState();
  }

  private handleDeclinePurchase(player: BoardPlayerState): void {
    if (this.turnPhase !== 'await_purchase') {
      throw new Error('No pending property decision.');
    }
    const space = AWAIS_BOARD_SPACES[player.position];
    const eligible = this.turnOrder.filter((sid) => {
      const p = this.players.get(sid);
      return p && !p.bankrupt;
    });

    if (eligible.length < 2) {
      this.turnPhase = 'end_turn';
      this.resetPhaseTimer();
      this.emitState();
      return;
    }

    this.auction = {
      spaceIndex: player.position,
      highestBid: 0,
      highestBidderSessionId: null,
      eligibleSessionIds: eligible,
      passedSessionIds: [],
      currentBidderSessionId: eligible[0],
    };
    this.turnPhase = 'auction';
    this.resetPhaseTimer();
    this.log(`${player.username} declined ${space.name}. Live auction started!`);
    this.emitState();
  }

  private handleAuctionBid(sessionId: string, amount: number): void {
    if (this.turnPhase !== 'auction' || !this.auction) {
      throw new Error('No active auction.');
    }
    if (this.auction.currentBidderSessionId !== sessionId) {
      throw new Error('Wait for your turn in the auction.');
    }
    const bidder = this.players.get(sessionId);
    if (!bidder || bidder.bankrupt) throw new Error('Ineligible bidder.');

    const cleanBid = Math.floor(amount);
    if (!Number.isFinite(cleanBid) || cleanBid <= this.auction.highestBid) {
      throw new Error(`Bid must exceed current highest bid ($${this.auction.highestBid}).`);
    }
    if (bidder.cash < cleanBid) {
      throw new Error('Insufficient cash for this bid.');
    }

    this.auction.highestBid = cleanBid;
    this.auction.highestBidderSessionId = sessionId;
    this.log(`${bidder.username} bid $${cleanBid} for ${AWAIS_BOARD_SPACES[this.auction.spaceIndex].name}.`);
    this.advanceOrConcludeAuction();
    this.emitState();
  }

  private handleAuctionPass(sessionId: string): void {
    if (this.turnPhase !== 'auction' || !this.auction) {
      throw new Error('No active auction.');
    }
    if (this.auction.currentBidderSessionId !== sessionId) {
      throw new Error('Wait for your turn in the auction.');
    }
    if (!this.auction.passedSessionIds.includes(sessionId)) {
      this.auction.passedSessionIds.push(sessionId);
    }
    const p = this.players.get(sessionId);
    if (p) this.log(`${p.username} passed in the auction.`);
    this.advanceOrConcludeAuction();
    this.emitState();
  }

  private advanceOrConcludeAuction(): void {
    if (!this.auction) return;
    const remaining = this.auction.eligibleSessionIds.filter(
      (sid) => !this.auction!.passedSessionIds.includes(sid)
    );

    if (
      remaining.length === 0 ||
      (remaining.length === 1 && this.auction.highestBidderSessionId === remaining[0])
    ) {
      // Conclude auction
      const space = AWAIS_BOARD_SPACES[this.auction.spaceIndex];
      if (this.auction.highestBidderSessionId && this.auction.highestBid > 0) {
        const winner = this.players.get(this.auction.highestBidderSessionId);
        if (winner && winner.cash >= this.auction.highestBid) {
          this.adjustPlayerCash(winner, -this.auction.highestBid, `Won ${space.name}`);
          this.properties[this.auction.spaceIndex].ownerSessionId = winner.sessionId;
          this.matchStats.propertiesBought += 1;
          this.log(`${winner.username} won the auction for ${space.name} at $${this.auction.highestBid}!`);
        }
      } else {
        this.log(`Auction for ${space.name} ended with no bids.`);
      }
      this.auction = null;
      this.turnPhase = 'end_turn';
      this.resetPhaseTimer();
      return;
    }

    const currIdx = remaining.indexOf(this.auction.currentBidderSessionId || '');
    const nextIdx = currIdx === -1 ? 0 : (currIdx + 1) % remaining.length;
    this.auction.currentBidderSessionId = remaining[nextIdx];
    this.resetPhaseTimer();
  }

  private handleBuildHouse(sessionId: string, spaceIndex: number): void {
    const player = this.players.get(sessionId)!;
    const space = AWAIS_BOARD_SPACES[spaceIndex];
    const prop = this.properties[spaceIndex];
    if (!space || space.type !== 'property' || !space.group || !space.houseCost || !prop) {
      throw new Error('Buildings can only be placed on city property groups.');
    }
    if (prop.ownerSessionId !== sessionId) {
      throw new Error('You do not own this property.');
    }
    if (!this.ownsFullGroup(sessionId, space.group)) {
      throw new Error('You must own the entire color group before building.');
    }
    if (this.groupHasAnyMortgaged(space.group)) {
      throw new Error('Cannot build while a property in this color group is mortgaged.');
    }
    if (prop.houses >= 5) {
      throw new Error('This property already has a Hotel.');
    }

    const groupProps = this.getGroupSpaces(space.group).map((s) => this.properties[s.index]);
    const minHouses = Math.min(...groupProps.map((gp) => gp.houses));
    if (prop.houses > minHouses) {
      throw new Error('Balanced construction rule: build evenly across the color group.');
    }
    if (player.cash < space.houseCost) {
      throw new Error(`Insufficient cash ($${space.houseCost} required).`);
    }

    this.adjustPlayerCash(player, -space.houseCost, `Built on ${space.name}`);
    prop.houses += 1;
    this.log(
      `${player.username} built a ${prop.houses === 5 ? 'Hotel' : `House (${prop.houses}/4)`} on ${space.name}.`
    );
    this.emitState();
  }

  private handleSellHouse(sessionId: string, spaceIndex: number): void {
    const player = this.players.get(sessionId)!;
    const space = AWAIS_BOARD_SPACES[spaceIndex];
    const prop = this.properties[spaceIndex];
    if (!space || space.type !== 'property' || !space.group || !space.houseCost || !prop) {
      throw new Error('Invalid property.');
    }
    if (prop.ownerSessionId !== sessionId || prop.houses <= 0) {
      throw new Error('No buildings to sell on this property.');
    }

    const groupProps = this.getGroupSpaces(space.group).map((s) => this.properties[s.index]);
    const maxHouses = Math.max(...groupProps.map((gp) => gp.houses));
    if (prop.houses < maxHouses) {
      throw new Error('Balanced construction rule: sell evenly from the most developed property.');
    }

    const refund = Math.floor(space.houseCost / 2);
    prop.houses -= 1;
    this.adjustPlayerCash(player, refund, `Sold building on ${space.name}`);
    this.log(`${player.username} sold a building on ${space.name} for $${refund}.`);
    this.emitState();
  }

  private handleMortgage(sessionId: string, spaceIndex: number): void {
    const player = this.players.get(sessionId)!;
    const space = AWAIS_BOARD_SPACES[spaceIndex];
    const prop = this.properties[spaceIndex];
    if (!space || !prop || prop.ownerSessionId !== sessionId) {
      throw new Error('You do not own this property.');
    }
    if (prop.mortgaged) throw new Error('Property is already mortgaged.');
    if (space.group && this.groupHasAnyBuildings(space.group)) {
      throw new Error('Sell all buildings in this color group before mortgaging.');
    }
    const mortgageVal = space.mortgageValue || Math.floor((space.price || 0) / 2);
    prop.mortgaged = true;
    this.adjustPlayerCash(player, mortgageVal, `Mortgaged ${space.name}`);
    this.log(`${player.username} mortgaged ${space.name} for $${mortgageVal}.`);
    this.emitState();
  }

  private handleUnmortgage(sessionId: string, spaceIndex: number): void {
    const player = this.players.get(sessionId)!;
    const space = AWAIS_BOARD_SPACES[spaceIndex];
    const prop = this.properties[spaceIndex];
    if (!space || !prop || prop.ownerSessionId !== sessionId || !prop.mortgaged) {
      throw new Error('Property is not mortgaged.');
    }
    const mortgageVal = space.mortgageValue || Math.floor((space.price || 0) / 2);
    const payoff = Math.ceil(mortgageVal * 1.1);
    if (player.cash < payoff) {
      throw new Error(`Insufficient cash ($${payoff} required to unmortgage).`);
    }
    this.adjustPlayerCash(player, -payoff, `Unmortgaged ${space.name}`);
    prop.mortgaged = false;
    this.log(`${player.username} unmortgaged ${space.name} for $${payoff}.`);
    this.emitState();
  }

  private handleProposeTrade(sessionId: string, action: Record<string, any>): void {
    const fromPlayer = this.players.get(sessionId)!;
    const toSessionId = String(action.toSessionId || '');
    const toPlayer = this.players.get(toSessionId);
    if (!toPlayer || toPlayer.bankrupt || toSessionId === sessionId) {
      throw new Error('Select a valid active player to trade with.');
    }

    const offerCash = Math.max(0, Math.floor(Number(action.offerCash || 0)));
    const requestCash = Math.max(0, Math.floor(Number(action.requestCash || 0)));
    const offerProps: number[] = Array.isArray(action.offerProperties)
      ? action.offerProperties.map(Number)
      : [];
    const requestProps: number[] = Array.isArray(action.requestProperties)
      ? action.requestProperties.map(Number)
      : [];

    if (fromPlayer.cash < offerCash) throw new Error('You do not have enough cash for that offer.');
    if (toPlayer.cash < requestCash) throw new Error('Target player does not have enough cash.');

    for (const idx of offerProps) {
      const p = this.properties[idx];
      const sp = AWAIS_BOARD_SPACES[idx];
      if (!p || p.ownerSessionId !== sessionId) throw new Error('You do not own all offered properties.');
      if (sp.group && this.groupHasAnyBuildings(sp.group)) {
        throw new Error(`Cannot trade ${sp.name} while buildings exist in its color group.`);
      }
    }
    for (const idx of requestProps) {
      const p = this.properties[idx];
      const sp = AWAIS_BOARD_SPACES[idx];
      if (!p || p.ownerSessionId !== toSessionId) throw new Error('Target player does not own all requested properties.');
      if (sp.group && this.groupHasAnyBuildings(sp.group)) {
        throw new Error(`Cannot trade ${sp.name} while buildings exist in its color group.`);
      }
    }

    if (offerCash === 0 && requestCash === 0 && offerProps.length === 0 && requestProps.length === 0) {
      throw new Error('Trade offer cannot be empty.');
    }

    const trade: PendingTradeOffer = {
      tradeId: crypto.randomUUID(),
      fromSessionId: sessionId,
      toSessionId,
      offerCash,
      offerProperties: offerProps,
      requestCash,
      requestProperties: requestProps,
      createdAt: Date.now(),
    };
    this.activeTrades.push(trade);
    this.log(`${fromPlayer.username} sent a trade offer to ${toPlayer.username}.`);
    this.emitState();
  }

  private handleAcceptTrade(sessionId: string, tradeId: string): void {
    const idx = this.activeTrades.findIndex((t) => t.tradeId === tradeId);
    if (idx === -1) throw new Error('Trade offer no longer exists.');
    const trade = this.activeTrades[idx];
    if (trade.toSessionId !== sessionId) throw new Error('You cannot accept this trade.');

    const fromPlayer = this.players.get(trade.fromSessionId);
    const toPlayer = this.players.get(trade.toSessionId);
    if (!fromPlayer || !toPlayer || fromPlayer.bankrupt || toPlayer.bankrupt) {
      this.activeTrades.splice(idx, 1);
      throw new Error('Trade participant is no longer active.');
    }

    // Re-validate atomically
    if (fromPlayer.cash < trade.offerCash || toPlayer.cash < trade.requestCash) {
      throw new Error('Insufficient cash to complete this trade.');
    }
    for (const pid of trade.offerProperties) {
      if (this.properties[pid]?.ownerSessionId !== fromPlayer.sessionId) {
        throw new Error('Offered properties changed ownership.');
      }
      const sp = AWAIS_BOARD_SPACES[pid];
      if (sp.group && this.groupHasAnyBuildings(sp.group)) {
        throw new Error('Cannot trade properties with buildings on their color group.');
      }
    }
    for (const pid of trade.requestProperties) {
      if (this.properties[pid]?.ownerSessionId !== toPlayer.sessionId) {
        throw new Error('Requested properties changed ownership.');
      }
      const sp = AWAIS_BOARD_SPACES[pid];
      if (sp.group && this.groupHasAnyBuildings(sp.group)) {
        throw new Error('Cannot trade properties with buildings on their color group.');
      }
    }

    // Atomic asset transfer
    const fromNet = trade.requestCash - trade.offerCash;
    const toNet = trade.offerCash - trade.requestCash;
    if (fromNet !== 0) {
      this.adjustPlayerCash(fromPlayer, fromNet, `Trade with ${toPlayer.username}`);
    }
    if (toNet !== 0) {
      this.adjustPlayerCash(toPlayer, toNet, `Trade with ${fromPlayer.username}`);
    }

    for (const pid of trade.offerProperties) {
      this.properties[pid].ownerSessionId = toPlayer.sessionId;
    }
    for (const pid of trade.requestProperties) {
      this.properties[pid].ownerSessionId = fromPlayer.sessionId;
    }

    this.activeTrades.splice(idx, 1);
    this.log(`Trade completed between ${fromPlayer.username} and ${toPlayer.username}.`);
    this.emitState();
  }

  private handleRejectTrade(sessionId: string, tradeId: string): void {
    const idx = this.activeTrades.findIndex((t) => t.tradeId === tradeId);
    if (idx === -1) return;
    const trade = this.activeTrades[idx];
    if (trade.toSessionId !== sessionId && trade.fromSessionId !== sessionId) return;
    this.activeTrades.splice(idx, 1);
    this.log('A property trade offer was declined.');
    this.emitState();
  }

  private triggerDebt(
    debtor: BoardPlayerState,
    creditorSessionId: string | null,
    amount: number,
    reason: string
  ): void {
    this.pendingDebt = {
      debtorSessionId: debtor.sessionId,
      creditorSessionId,
      amount,
      reason,
    };
    this.turnPhase = 'resolve_debt';
    this.resetPhaseTimer();
    this.log(`${debtor.username} owes $${amount} (${reason}) and must raise funds or declare bankruptcy.`);
  }

  private handlePayDebt(sessionId: string): void {
    if (!this.pendingDebt || this.pendingDebt.debtorSessionId !== sessionId) {
      throw new Error('No pending debt to pay.');
    }
    const debtor = this.players.get(sessionId)!;
    if (debtor.cash < this.pendingDebt.amount) {
      throw new Error(`You still need $${this.pendingDebt.amount - debtor.cash} more to settle this debt.`);
    }
    this.adjustPlayerCash(debtor, -this.pendingDebt.amount, this.pendingDebt.reason);
    if (this.pendingDebt.creditorSessionId) {
      const creditor = this.players.get(this.pendingDebt.creditorSessionId);
      if (creditor && !creditor.bankrupt) {
        this.adjustPlayerCash(
          creditor,
          this.pendingDebt.amount,
          `Debt settled by ${debtor.username}`
        );
      }
    }
    this.log(`${debtor.username} settled their $${this.pendingDebt.amount} debt (${this.pendingDebt.reason}).`);
    this.pendingDebt = null;
    this.turnPhase = 'end_turn';
    this.resetPhaseTimer();
    this.emitState();
  }

  private handleBankruptcy(sessionId: string): void {
    const debtor = this.players.get(sessionId)!;
    const isDebtor = this.pendingDebt?.debtorSessionId === sessionId;
    const current = this.getCurrentTurnPlayer();
    if (!isDebtor && current?.sessionId !== sessionId) {
      throw new Error('You can only declare bankruptcy during your turn or debt resolution.');
    }

    const creditorId = isDebtor ? this.pendingDebt!.creditorSessionId : null;
    if (creditorId) {
      const creditor = this.players.get(creditorId);
      if (creditor && !creditor.bankrupt) {
        const cashTransfer = Math.max(0, debtor.cash);
        if (cashTransfer > 0) {
          this.adjustPlayerCash(debtor, -cashTransfer, 'Bankruptcy settlement');
          this.adjustPlayerCash(
            creditor,
            cashTransfer,
            `Bankruptcy settlement from ${debtor.username}`
          );
        }
        creditor.getOutOfJailCards += debtor.getOutOfJailCards;
        for (const prop of Object.values(this.properties)) {
          if (prop.ownerSessionId === sessionId) {
            prop.ownerSessionId = creditorId;
            prop.houses = 0;
          }
        }
        this.log(`${debtor.username} declared bankruptcy! All assets transferred to ${creditor.username}.`);
      } else {
        this.releaseAllAssetsToBank(sessionId);
      }
    } else {
      this.releaseAllAssetsToBank(sessionId);
      this.log(`${debtor.username} declared bankruptcy to the Bank.`);
    }

    debtor.cash = 0;
    debtor.getOutOfJailCards = 0;
    debtor.bankrupt = true;
    if (isDebtor) this.pendingDebt = null;

    this.checkWinner();
    if (this.status === 'playing' && current?.sessionId === sessionId) {
      this.advanceTurn();
    }
    this.emitState();
  }

  private releaseAllAssetsToBank(sessionId: string): void {
    for (const prop of Object.values(this.properties)) {
      if (prop.ownerSessionId === sessionId) {
        prop.ownerSessionId = null;
        prop.houses = 0;
        prop.mortgaged = false;
      }
    }
  }

  private advanceTurn(): void {
    if (this.turnOrder.length === 0) return;
    let attempts = 0;
    do {
      this.currentTurnIndex = (this.currentTurnIndex + 1) % this.turnOrder.length;
      attempts++;
      const next = this.getCurrentTurnPlayer();
      if (next && !next.bankrupt) break;
    } while (attempts <= this.turnOrder.length);

    this.turnPhase = 'roll';
    this.rolledDoublesThisTurn = false;
    this.extraTimeUsedThisTurn = false;
    this.matchStats.turnsPlayed += 1;
    this.resetPhaseTimer();
  }

  private checkWinner(): void {
    if (this.status !== 'playing') return;
    const active = Array.from(this.players.values()).filter((p) => !p.bankrupt);
    if (active.length === 1) {
      const winner = active[0];
      this.clearTurnTimer();
      this.turnDeadlineAt = null;
      this.extraTimeRequest = null;
      this.status = 'finished';
      this.winnerSessionId = winner.sessionId;
      this.winnerUsername = winner.username;
      this.winnerRole = winner.role;
      this.log(`${winner.username} is the sole remaining tycoon and wins AWAIS WORLD!`);

      void this.onVictory({
        gameId: 'awais-world',
        winnerSessionId: winner.sessionId,
        verifiedUsername: winner.username,
        verifiedRole: winner.role,
      });
    }
  }

  getState(): AwaisBoardGameState {
    return {
      roomId: this.roomId,
      status: this.status,
      players: Array.from(this.players.values()),
      turnOrder: this.turnOrder,
      currentTurnIndex: this.currentTurnIndex,
      turnPhase: this.turnPhase,
      turnDeadlineAt: this.turnDeadlineAt,
      turnPhaseDurationSec: TURN_PHASE_DURATION_SEC,
      extraTimeUsedThisTurn: this.extraTimeUsedThisTurn,
      extraTimeRequest: this.extraTimeRequest,
      lastDice: this.lastDice,
      rolledDoublesThisTurn: this.rolledDoublesThisTurn,
      properties: this.properties,
      auction: this.auction,
      activeTrades: this.activeTrades,
      pendingDebt: this.pendingDebt,
      lastCardDrawn: this.lastCardDrawn,
      activityLog: this.activityLog,
      recentTransactions: this.recentTransactions,
      matchStats: this.matchStats,
      winnerSessionId: this.winnerSessionId,
      winnerUsername: this.winnerUsername,
      winnerRole: this.winnerRole,
    };
  }

  private emitState(): void {
    this.onStateUpdate(this.getState());
  }
}
