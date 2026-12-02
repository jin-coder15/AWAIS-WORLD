export type UserRole = 'owner' | 'admin' | 'player';

export type GameId = 'chess' | 'tic-tac-toe' | 'snake-arena' | 'awais-world';

export interface GameDefinition {
  id: GameId;
  title: string;
  category: string;
  description: string;
  capacityLabel: string;
  minPlayers: number;
  maxPlayers: number;
  status: 'playable';
  featured?: boolean;
  artworkUrl: string;
  rulesSummary: string[];
}

export interface PublicPlayerSession {
  sessionId: string;
  username: string;
  role: UserRole;
  avatarId: string;
  connectedAt: number;
  wsConnected: boolean;
  currentRoomId: string | null;
  currentGameId: GameId | null;
}

export interface PrivateInviteInfo {
  token: string;
  expiresAt: number;
  revoked: boolean;
}

export interface RoomChatMessage {
  id: string;
  roomId: string;
  sessionId: string;
  username: string;
  role: UserRole;
  text: string;
  timestamp: number;
}

export interface RoomSummary {
  roomId: string;
  gameId: GameId;
  hostSessionId: string;
  hostUsername: string;
  isPrivate: boolean;
  maxPlayers: number;
  playerCount: number;
  status: 'waiting' | 'in_progress' | 'finished';
  players: Array<{
    sessionId: string;
    username: string;
    role: UserRole;
    avatarId: string;
  }>;
  observers?: Array<{
    sessionId: string;
    username: string;
    role: UserRole;
  }>;
  chatMessages?: RoomChatMessage[];
  privateInvite?: PrivateInviteInfo;
  createdAt: number;
}

export interface GlobalVictoryEvent {
  eventId: string;
  gameId: GameId;
  gameName: string;
  winnerSessionId: string;
  winnerUsername: string;
  winnerRole: UserRole;
  variant: 'kings_win' | 'queens_win' | 'standard_win';
  title: string;
  timestamp: number;
}

export interface RoomEntryNotice {
  eventId: string;
  roomId: string;
  gameId: GameId;
  role: 'owner' | 'admin';
  username: string;
  headline: string;
  subline?: string;
  timestamp: number;
}

export interface PlatformNotification {
  id: string;
  type: 'info' | 'warning' | 'victory' | 'entry' | 'moderation';
  title: string;
  message: string;
  timestamp: number;
}

export interface PlatformPublicStatus {
  activeUsers: number;
  globalLimit: number;
  isFull: boolean;
  normalPlayerCount?: number;
  maxNormalPlayers?: number;
  ownerConfigured: boolean;
  adminConfigured: boolean;
  ownerEnvManaged?: boolean;
  adminEnvManaged?: boolean;
  maintenanceMode: boolean;
  allowPrivateRooms?: boolean;
  announcementBanner: string;
  gameAvailability: Record<GameId, boolean>;
}

// ==========================================
// CHESS WITH AWAIS TYPES
// ==========================================
export type ChessColor = 'w' | 'b';
export type ChessPieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface ChessPiece {
  color: ChessColor;
  type: ChessPieceType;
}

export interface ChessLegalMoveHint {
  to: string; // e.g. 'e4'
  isCapture: boolean;
  isCastling?: boolean;
  isEnPassant?: boolean;
  promotionRequired?: boolean;
}

export interface ChessMoveRecord {
  moveNumber: number;
  color: ChessColor;
  from: string;
  to: string;
  piece: ChessPieceType;
  captured?: ChessPieceType;
  promotion?: ChessPieceType;
  notation: string;
}

export interface ChessPlayerSeat {
  sessionId: string;
  username: string;
  role: UserRole;
  color: ChessColor;
}

export interface ChessGameState {
  roomId: string;
  status: 'waiting' | 'playing' | 'finished';
  players: ChessPlayerSeat[];
  board: Array<Array<ChessPiece | null>>; // 8 rows (row 0 = rank 8, row 7 = rank 1), 8 cols (col 0 = a, col 7 = h)
  turn: ChessColor;
  inCheck: ChessColor | null;
  checkmateKingSquare: string | null; // e.g. 'e1' highlighted RED on checkmate
  result: 'white_win' | 'black_win' | 'draw' | null;
  resultReason:
    | 'checkmate'
    | 'stalemate'
    | 'insufficient_material'
    | 'fifty_move_rule'
    | 'threefold_repetition'
    | 'resignation'
    | 'agreement'
    | 'opponent_left'
    | null;
  winnerSessionId: string | null;
  winnerUsername: string | null;
  winnerRole: UserRole | null;
  lastMove: { from: string; to: string } | null;
  moveHistory: ChessMoveRecord[];
  capturedByWhite: ChessPieceType[];
  capturedByBlack: ChessPieceType[];
  drawOfferBy: ChessColor | null;
  legalMoves: Record<string, ChessLegalMoveHint[]>; // keyed by 'e2', only for active turn
  rematchVotes: string[];
}

// ==========================================
// TIC TAC TOE WITH AWAIS TYPES
// ==========================================
export type TicTacToeMark = 'X' | 'O';

export interface TicTacToePlayerSeat {
  sessionId: string;
  username: string;
  role: UserRole;
  mark: TicTacToeMark;
}

export interface TicTacToeGameState {
  roomId: string;
  status: 'waiting' | 'playing' | 'finished';
  players: TicTacToePlayerSeat[];
  board: Array<TicTacToeMark | null>; // 9 cells (0..8)
  turn: TicTacToeMark;
  winningLine: [number, number, number] | null;
  isDraw: boolean;
  winnerSessionId: string | null;
  winnerUsername: string | null;
  winnerRole: UserRole | null;
  winnerMark: TicTacToeMark | null;
  moveCount: number;
  rematchVotes: string[];
}

// ==========================================
// SNAKE IO TYPES
// ==========================================
export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export type SnakeOpenBoundaryPair = 'left_right' | 'top_bottom';

export interface GridPoint {
  x: number;
  y: number;
}

export interface SnakeFoodItem {
  id: string;
  x: number;
  y: number;
  value: number;
  kind: 'orb' | 'essence' | 'berry' | 'gem';
  color: string;
  radius: number;
}

export interface SnakePlayerState {
  sessionId: string;
  username: string;
  role: UserRole;
  skinId: string;
  direction: Direction;
  angle: number;
  targetAngle: number;
  boosting: boolean;
  boostEnergy: number;
  targetLength: number;
  segments: GridPoint[];
  alive: boolean;
  score: number;
  kills: number;
  eliminatedAt?: number;
}

export interface SnakeArenaState {
  roomId: string;
  width: number;
  height: number;
  status: 'waiting' | 'countdown' | 'playing' | 'finished';
  openBoundaryPair: SnakeOpenBoundaryPair;
  soloMode?: boolean;
  countdownSeconds: number;
  tickCount: number;
  snakes: SnakePlayerState[];
  foods: SnakeFoodItem[];
  winnerSessionId: string | null;
  winnerUsername: string | null;
  winnerRole: UserRole | null;
  eliminatedLog: Array<{
    username: string;
    reason: string;
    timestamp: number;
  }>;
}

// ==========================================
// AWAIS WORLD PROPERTY TRADING BOARD TYPES
// ==========================================
export type PropertyGroupId =
  | 'golden'
  | 'light_blue'
  | 'pink'
  | 'orange'
  | 'red'
  | 'yellow'
  | 'green'
  | 'dark_blue';

export type BoardSpaceType =
  | 'go'
  | 'property'
  | 'railway'
  | 'utility'
  | 'chance'
  | 'community_chest'
  | 'tax'
  | 'jail'
  | 'free_parking'
  | 'go_to_jail';

export interface BoardSpaceDefinition {
  index: number;
  name: string;
  type: BoardSpaceType;
  group?: PropertyGroupId;
  price?: number;
  mortgageValue?: number;
  houseCost?: number;
  rents?: number[]; // [base, 1h, 2h, 3h, 4h, hotel]
  taxAmount?: number;
  specialCategory?: 'favourite' | 'best_linked';
}

export interface BoardPlayerState {
  sessionId: string;
  username: string;
  role: UserRole;
  tokenId: string;
  cash: number;
  position: number;
  inJail: boolean;
  jailTurns: number;
  getOutOfJailCards: number;
  bankrupt: boolean;
  consecutiveDoubles: number;
}

export interface PropertyOwnershipState {
  ownerSessionId: string | null;
  houses: number; // 0..4 houses, 5 = hotel
  mortgaged: boolean;
}

export interface PendingAuctionState {
  spaceIndex: number;
  highestBid: number;
  highestBidderSessionId: string | null;
  eligibleSessionIds: string[];
  passedSessionIds: string[];
  currentBidderSessionId: string | null;
}

export interface PendingTradeOffer {
  tradeId: string;
  fromSessionId: string;
  toSessionId: string;
  offerCash: number;
  offerProperties: number[];
  requestCash: number;
  requestProperties: number[];
  createdAt: number;
}

export interface BoardDebtState {
  debtorSessionId: string;
  creditorSessionId: string | null; // null means Bank
  amount: number;
  reason: string;
}

export interface ExtraTimeRequestState {
  requesterSessionId: string;
  requesterUsername: string;
  requestedSeconds: number;
  expiresAt: number;
  votes: Record<string, 'approve' | 'decline'>;
  eligibleVoterIds: string[];
}

export interface BoardMatchStats {
  turnsPlayed: number;
  totalRolls: number;
  propertiesBought: number;
  startedAt: number | null;
}

export interface BoardTransactionEvent {
  id: string;
  sessionId: string;
  delta: number;
  label: string;
  balanceAfter: number;
  timestamp: number;
}

export interface AwaisBoardGameState {
  roomId: string;
  status: 'waiting' | 'playing' | 'finished';
  players: BoardPlayerState[];
  turnOrder: string[];
  currentTurnIndex: number;
  turnPhase:
    | 'roll'
    | 'await_purchase'
    | 'auction'
    | 'resolve_debt'
    | 'end_turn';
  turnDeadlineAt: number | null;
  turnPhaseDurationSec: number;
  extraTimeUsedThisTurn: boolean;
  extraTimeRequest: ExtraTimeRequestState | null;
  lastDice: [number, number] | null;
  rolledDoublesThisTurn: boolean;
  properties: Record<number, PropertyOwnershipState>;
  auction: PendingAuctionState | null;
  activeTrades: PendingTradeOffer[];
  pendingDebt: BoardDebtState | null;
  lastCardDrawn: {
    deck: 'chance' | 'community_chest';
    title: string;
    description: string;
    drawnBy: string;
  } | null;
  activityLog: Array<{
    id: string;
    text: string;
    timestamp: number;
  }>;
  recentTransactions: BoardTransactionEvent[];
  matchStats: BoardMatchStats;
  winnerSessionId: string | null;
  winnerUsername: string | null;
  winnerRole: UserRole | null;
}
