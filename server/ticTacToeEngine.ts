import {
  TicTacToeGameState,
  TicTacToeMark,
  TicTacToePlayerSeat,
  UserRole,
} from '../src/shared/types';

const WIN_LINES: Array<[number, number, number]> = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export interface TicTacToeEngineSnapshot {
  roomId: string;
  status: TicTacToeGameState['status'];
  seats: TicTacToePlayerSeat[];
  board: Array<TicTacToeMark | null>;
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

export type TicTacToeVictoryCallback = (params: {
  gameId: 'tic-tac-toe';
  winnerSessionId: string;
  verifiedUsername: string;
  verifiedRole: UserRole;
}) => void | Promise<unknown>;

export class TicTacToeEngine {
  public readonly roomId: string;
  private status: TicTacToeGameState['status'] = 'waiting';
  private seats: TicTacToePlayerSeat[] = [];
  private board: Array<TicTacToeMark | null> = Array(9).fill(null);
  private turn: TicTacToeMark = 'X';
  private winningLine: [number, number, number] | null = null;
  private isDraw = false;
  private winnerSessionId: string | null = null;
  private winnerUsername: string | null = null;
  private winnerRole: UserRole | null = null;
  private winnerMark: TicTacToeMark | null = null;
  private moveCount = 0;
  private rematchVotes = new Set<string>();
  private onStateUpdate: (state: TicTacToeGameState) => void;
  private onVictory: TicTacToeVictoryCallback;

  constructor(
    roomId: string,
    onStateUpdate: (state: TicTacToeGameState) => void,
    onVictory?: TicTacToeVictoryCallback
  ) {
    this.roomId = roomId;
    this.onStateUpdate = onStateUpdate;
    this.onVictory = onVictory || (() => {});
  }

  exportSnapshot(): string {
    const snap: TicTacToeEngineSnapshot = {
      roomId: this.roomId,
      status: this.status,
      seats: this.seats.map((s) => ({ ...s })),
      board: [...this.board],
      turn: this.turn,
      winningLine: this.winningLine ? [...this.winningLine] : null,
      isDraw: this.isDraw,
      winnerSessionId: this.winnerSessionId,
      winnerUsername: this.winnerUsername,
      winnerRole: this.winnerRole,
      winnerMark: this.winnerMark,
      moveCount: this.moveCount,
      rematchVotes: Array.from(this.rematchVotes),
    };
    return JSON.stringify(snap);
  }

  static fromSnapshot(
    json: string,
    onStateUpdate: (state: TicTacToeGameState) => void,
    onVictory?: TicTacToeVictoryCallback
  ): TicTacToeEngine {
    const snap = JSON.parse(json) as TicTacToeEngineSnapshot;
    const engine = new TicTacToeEngine(snap.roomId, onStateUpdate, onVictory);
    engine.status = snap.status;
    engine.seats = (snap.seats || []).map((s) => ({ ...s }));
    engine.board = Array.isArray(snap.board) ? [...snap.board] : Array(9).fill(null);
    engine.turn = snap.turn || 'X';
    engine.winningLine = snap.winningLine ? [...snap.winningLine] : null;
    engine.isDraw = Boolean(snap.isDraw);
    engine.winnerSessionId = snap.winnerSessionId || null;
    engine.winnerUsername = snap.winnerUsername || null;
    engine.winnerRole = snap.winnerRole || null;
    engine.winnerMark = snap.winnerMark || null;
    engine.moveCount = Number(snap.moveCount || 0);
    engine.rematchVotes = new Set(snap.rematchVotes || []);
    return engine;
  }

  syncPlayers(participants: Array<{ sessionId: string; username: string; role: UserRole }>): void {
    const prevById = new Map(this.seats.map((s) => [s.sessionId, s]));
    const activeIds = new Set(participants.map((p) => p.sessionId));

    const removed = this.seats.filter((s) => !activeIds.has(s.sessionId));
    const remaining = this.seats.filter((s) => activeIds.has(s.sessionId));

    if (this.status === 'playing' && removed.length > 0 && remaining.length === 1) {
      const winner = remaining[0];
      this.status = 'finished';
      this.winnerSessionId = winner.sessionId;
      this.winnerUsername = winner.username;
      this.winnerRole = winner.role;
      this.winnerMark = winner.mark;
      void this.onVictory({
        gameId: 'tic-tac-toe',
        winnerSessionId: winner.sessionId,
        verifiedUsername: winner.username,
        verifiedRole: winner.role,
      });
    }

    const nextSeats: TicTacToePlayerSeat[] = [];
    const usedMarks = new Set<TicTacToeMark>();

    for (const p of participants.slice(0, 2)) {
      const existing = prevById.get(p.sessionId);
      if (existing) {
        usedMarks.add(existing.mark);
        nextSeats.push({
          sessionId: p.sessionId,
          username: p.username,
          role: p.role,
          mark: existing.mark,
        });
      }
    }

    for (const p of participants.slice(0, 2)) {
      if (nextSeats.some((s) => s.sessionId === p.sessionId)) continue;
      const mark: TicTacToeMark = !usedMarks.has('X') ? 'X' : 'O';
      usedMarks.add(mark);
      nextSeats.push({
        sessionId: p.sessionId,
        username: p.username,
        role: p.role,
        mark,
      });
    }

    this.seats = nextSeats;

    if (this.seats.length < 2) {
      if (this.status === 'waiting') {
        this.resetRound();
      }
    } else if (
      this.seats.length === 2 &&
      (this.status === 'waiting' ||
        (this.status === 'finished' && removed.length === 0 && !this.winnerSessionId && !this.isDraw))
    ) {
      this.resetRound();
      this.status = 'playing';
    } else if (this.seats.length === 2 && this.status === 'finished' && removed.length === 0 && this.moveCount === 0) {
      this.resetRound();
      this.status = 'playing';
    }

    if (
      this.seats.length === 2 &&
      this.status === 'finished' &&
      prevById.size < 2 &&
      this.seats.some((s) => !prevById.has(s.sessionId))
    ) {
      this.resetRound();
      this.status = 'playing';
    }

    this.emitState();
  }

  private resetRound(): void {
    this.board = Array(9).fill(null);
    this.turn = 'X';
    this.winningLine = null;
    this.isDraw = false;
    this.winnerSessionId = null;
    this.winnerUsername = null;
    this.winnerRole = null;
    this.winnerMark = null;
    this.moveCount = 0;
    this.rematchVotes.clear();
  }

  handleAction(sessionId: string, action: { type: string; index?: number }): void {
    const seat = this.seats.find((s) => s.sessionId === sessionId);
    if (!seat) {
      throw new Error('You are not seated in this Tic Tac Toe match.');
    }

    if (action.type === 'make_move') {
      if (this.status !== 'playing') {
        throw new Error('Waiting for both players to begin.');
      }
      if (seat.mark !== this.turn) {
        throw new Error('It is not your turn.');
      }
      const idx = Number(action.index);
      if (!Number.isInteger(idx) || idx < 0 || idx > 8) {
        throw new Error('Invalid cell index.');
      }
      if (this.board[idx] !== null) {
        throw new Error('That square is already occupied.');
      }

      this.board[idx] = seat.mark;
      this.moveCount += 1;

      for (const line of WIN_LINES) {
        const [a, b, c] = line;
        if (this.board[a] && this.board[a] === this.board[b] && this.board[a] === this.board[c]) {
          this.status = 'finished';
          this.winningLine = line;
          this.winnerSessionId = seat.sessionId;
          this.winnerUsername = seat.username;
          this.winnerRole = seat.role;
          this.winnerMark = seat.mark;
          void this.onVictory({
            gameId: 'tic-tac-toe',
            winnerSessionId: seat.sessionId,
            verifiedUsername: seat.username,
            verifiedRole: seat.role,
          });
          this.emitState();
          return;
        }
      }

      if (this.moveCount >= 9) {
        this.status = 'finished';
        this.isDraw = true;
        this.emitState();
        return;
      }

      this.turn = this.turn === 'X' ? 'O' : 'X';
      this.emitState();
      return;
    }

    if (action.type === 'vote_rematch') {
      if (this.status !== 'finished' || this.seats.length < 2) {
        throw new Error('Rematch is available once the round ends with 2 players.');
      }
      this.rematchVotes.add(sessionId);
      if (this.seats.every((s) => this.rematchVotes.has(s.sessionId))) {
        this.seats = this.seats.map((s) => ({
          ...s,
          mark: s.mark === 'X' ? 'O' : 'X',
        }));
        this.resetRound();
        this.status = 'playing';
      }
      this.emitState();
    }
  }

  getState(): TicTacToeGameState {
    return {
      roomId: this.roomId,
      status: this.status,
      players: this.seats.map((s) => ({ ...s })),
      board: [...this.board],
      turn: this.turn,
      winningLine: this.winningLine ? [...this.winningLine] : null,
      isDraw: this.isDraw,
      winnerSessionId: this.winnerSessionId,
      winnerUsername: this.winnerUsername,
      winnerRole: this.winnerRole,
      winnerMark: this.winnerMark,
      moveCount: this.moveCount,
      rematchVotes: Array.from(this.rematchVotes),
    };
  }

  private emitState(): void {
    this.onStateUpdate(this.getState());
  }
}
