import {
  ChessColor,
  ChessGameState,
  ChessLegalMoveHint,
  ChessMoveRecord,
  ChessPiece,
  ChessPieceType,
  ChessPlayerSeat,
  UserRole,
} from '../src/shared/types';

interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

interface InternalMove {
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  piece: ChessPiece;
  captured?: ChessPiece;
  isCastling?: 'K' | 'Q';
  isEnPassant?: boolean;
  promotionRequired?: boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function coordsToSq(r: number, c: number): string {
  return `${FILES[c]}${RANKS[r]}`;
}

function sqToCoords(sq: string): { r: number; c: number } | null {
  if (typeof sq !== 'string' || sq.length !== 2) return null;
  const c = FILES.indexOf(sq[0].toLowerCase());
  const r = RANKS.indexOf(sq[1]);
  if (c === -1 || r === -1) return null;
  return { r, c };
}

function createInitialBoard(): Array<Array<ChessPiece | null>> {
  const backRank: ChessPieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  const board: Array<Array<ChessPiece | null>> = Array.from({ length: 8 }, () =>
    Array<ChessPiece | null>(8).fill(null)
  );
  for (let c = 0; c < 8; c++) {
    board[0][c] = { color: 'b', type: backRank[c] };
    board[1][c] = { color: 'b', type: 'p' };
    board[6][c] = { color: 'w', type: 'p' };
    board[7][c] = { color: 'w', type: backRank[c] };
  }
  return board;
}

function cloneBoard(board: Array<Array<ChessPiece | null>>): Array<Array<ChessPiece | null>> {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function findKing(board: Array<Array<ChessPiece | null>>, color: ChessColor): { r: number; c: number } | null {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.type === 'k') return { r, c };
    }
  }
  return null;
}

function isSquareAttacked(
  board: Array<Array<ChessPiece | null>>,
  targetR: number,
  targetC: number,
  byColor: ChessColor
): boolean {
  // Pawn attacks
  const pawnDir = byColor === 'w' ? 1 : -1; // Pawns of byColor sit at targetR + pawnDir
  const pr = targetR + pawnDir;
  for (const dc of [-1, 1]) {
    const pc = targetC + dc;
    if (inBounds(pr, pc)) {
      const p = board[pr][pc];
      if (p && p.color === byColor && p.type === 'p') return true;
    }
  }

  // Knight attacks
  const knightDeltas = [
    [-2, -1],
    [-2, 1],
    [-1, -2],
    [-1, 2],
    [1, -2],
    [1, 2],
    [2, -1],
    [2, 1],
  ];
  for (const [dr, dc] of knightDeltas) {
    const nr = targetR + dr;
    const nc = targetC + dc;
    if (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p && p.color === byColor && p.type === 'n') return true;
    }
  }

  // King adjacency
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const kr = targetR + dr;
      const kc = targetC + dc;
      if (inBounds(kr, kc)) {
        const p = board[kr][kc];
        if (p && p.color === byColor && p.type === 'k') return true;
      }
    }
  }

  // Orthogonal rays (Rook / Queen)
  const orthoDirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (const [dr, dc] of orthoDirs) {
    let rr = targetR + dr;
    let cc = targetC + dc;
    while (inBounds(rr, cc)) {
      const p = board[rr][cc];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      rr += dr;
      cc += dc;
    }
  }

  // Diagonal rays (Bishop / Queen)
  const diagDirs = [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ];
  for (const [dr, dc] of diagDirs) {
    let rr = targetR + dr;
    let cc = targetC + dc;
    while (inBounds(rr, cc)) {
      const p = board[rr][cc];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
      rr += dr;
      cc += dc;
    }
  }

  return false;
}

function isKingInCheck(board: Array<Array<ChessPiece | null>>, color: ChessColor): boolean {
  const king = findKing(board, color);
  if (!king) return false;
  return isSquareAttacked(board, king.r, king.c, color === 'w' ? 'b' : 'w');
}

export interface ChessEngineSnapshot {
  roomId: string;
  status: ChessGameState['status'];
  seats: ChessPlayerSeat[];
  board: Array<Array<ChessPiece | null>>;
  turn: ChessColor;
  castling: CastlingRights;
  enPassantTarget: { r: number; c: number } | null;
  halfMoveClock: number;
  positionCounts: Record<string, number>;
  inCheck: ChessColor | null;
  checkmateKingSquare: string | null;
  result: ChessGameState['result'];
  resultReason: ChessGameState['resultReason'];
  winnerSessionId: string | null;
  winnerUsername: string | null;
  winnerRole: UserRole | null;
  lastMove: { from: string; to: string } | null;
  moveHistory: ChessMoveRecord[];
  capturedByWhite: ChessPieceType[];
  capturedByBlack: ChessPieceType[];
  drawOfferBy: ChessColor | null;
  rematchVotes: string[];
}

export type VictoryCallback = (params: {
  gameId: 'chess';
  winnerSessionId: string;
  verifiedUsername: string;
  verifiedRole: UserRole;
}) => void | Promise<unknown>;

export class ChessEngine {
  public readonly roomId: string;
  private status: ChessGameState['status'] = 'waiting';
  private seats: ChessPlayerSeat[] = [];
  private board: Array<Array<ChessPiece | null>> = createInitialBoard();
  private turn: ChessColor = 'w';
  private castling: CastlingRights = { wK: true, wQ: true, bK: true, bQ: true };
  private enPassantTarget: { r: number; c: number } | null = null;
  private halfMoveClock = 0;
  private positionCounts = new Map<string, number>();
  private inCheck: ChessColor | null = null;
  private checkmateKingSquare: string | null = null;
  private result: ChessGameState['result'] = null;
  private resultReason: ChessGameState['resultReason'] = null;
  private winnerSessionId: string | null = null;
  private winnerUsername: string | null = null;
  private winnerRole: UserRole | null = null;
  private lastMove: { from: string; to: string } | null = null;
  private moveHistory: ChessMoveRecord[] = [];
  private capturedByWhite: ChessPieceType[] = [];
  private capturedByBlack: ChessPieceType[] = [];
  private drawOfferBy: ChessColor | null = null;
  private rematchVotes = new Set<string>();
  private legalMovesCache: Record<string, InternalMove[]> = {};
  private onStateUpdate: (state: ChessGameState) => void;
  private onVictory: VictoryCallback;

  constructor(
    roomId: string,
    onStateUpdate: (state: ChessGameState) => void,
    onVictory?: VictoryCallback
  ) {
    this.roomId = roomId;
    this.onStateUpdate = onStateUpdate;
    this.onVictory = onVictory || (() => {});
    this.recomputeLegalMoves();
  }

  exportSnapshot(): string {
    const snap: ChessEngineSnapshot = {
      roomId: this.roomId,
      status: this.status,
      seats: this.seats.map((s) => ({ ...s })),
      board: cloneBoard(this.board),
      turn: this.turn,
      castling: { ...this.castling },
      enPassantTarget: this.enPassantTarget ? { ...this.enPassantTarget } : null,
      halfMoveClock: this.halfMoveClock,
      positionCounts: Object.fromEntries(this.positionCounts.entries()),
      inCheck: this.inCheck,
      checkmateKingSquare: this.checkmateKingSquare,
      result: this.result,
      resultReason: this.resultReason,
      winnerSessionId: this.winnerSessionId,
      winnerUsername: this.winnerUsername,
      winnerRole: this.winnerRole,
      lastMove: this.lastMove ? { ...this.lastMove } : null,
      moveHistory: [...this.moveHistory],
      capturedByWhite: [...this.capturedByWhite],
      capturedByBlack: [...this.capturedByBlack],
      drawOfferBy: this.drawOfferBy,
      rematchVotes: Array.from(this.rematchVotes),
    };
    return JSON.stringify(snap);
  }

  static fromSnapshot(
    json: string,
    onStateUpdate: (state: ChessGameState) => void,
    onVictory?: VictoryCallback
  ): ChessEngine {
    const snap = JSON.parse(json) as ChessEngineSnapshot;
    const engine = new ChessEngine(snap.roomId, onStateUpdate, onVictory);
    engine.status = snap.status;
    engine.seats = (snap.seats || []).map((s) => ({ ...s }));
    engine.board = cloneBoard(snap.board);
    engine.turn = snap.turn;
    engine.castling = { ...snap.castling };
    engine.enPassantTarget = snap.enPassantTarget ? { ...snap.enPassantTarget } : null;
    engine.halfMoveClock = Number(snap.halfMoveClock || 0);
    engine.positionCounts = new Map(Object.entries(snap.positionCounts || {}));
    engine.inCheck = snap.inCheck || null;
    engine.checkmateKingSquare = snap.checkmateKingSquare || null;
    engine.result = snap.result || null;
    engine.resultReason = snap.resultReason || null;
    engine.winnerSessionId = snap.winnerSessionId || null;
    engine.winnerUsername = snap.winnerUsername || null;
    engine.winnerRole = snap.winnerRole || null;
    engine.lastMove = snap.lastMove ? { ...snap.lastMove } : null;
    engine.moveHistory = Array.isArray(snap.moveHistory) ? [...snap.moveHistory] : [];
    engine.capturedByWhite = Array.isArray(snap.capturedByWhite) ? [...snap.capturedByWhite] : [];
    engine.capturedByBlack = Array.isArray(snap.capturedByBlack) ? [...snap.capturedByBlack] : [];
    engine.drawOfferBy = snap.drawOfferBy || null;
    engine.rematchVotes = new Set(snap.rematchVotes || []);
    engine.recomputeLegalMoves();
    return engine;
  }

  syncPlayers(participants: Array<{ sessionId: string; username: string; role: UserRole }>): void {
    const prevById = new Map(this.seats.map((s) => [s.sessionId, s]));
    const activeIds = new Set(participants.map((p) => p.sessionId));

    // Check if an active match lost a seated player
    const removedSeated = this.seats.filter((s) => !activeIds.has(s.sessionId));
    const remainingSeated = this.seats.filter((s) => activeIds.has(s.sessionId));

    if (this.status === 'playing' && removedSeated.length > 0 && remainingSeated.length === 1) {
      const winner = remainingSeated[0];
      this.status = 'finished';
      this.result = winner.color === 'w' ? 'white_win' : 'black_win';
      this.resultReason = 'opponent_left';
      this.winnerSessionId = winner.sessionId;
      this.winnerUsername = winner.username;
      this.winnerRole = winner.role;
      this.legalMovesCache = {};
      void this.onVictory({
        gameId: 'chess',
        winnerSessionId: winner.sessionId,
        verifiedUsername: winner.username,
        verifiedRole: winner.role,
      });
    }

    // Build updated seats (max 2)
    const nextSeats: ChessPlayerSeat[] = [];
    const usedColors = new Set<ChessColor>();

    for (const p of participants.slice(0, 2)) {
      const existing = prevById.get(p.sessionId);
      if (existing) {
        usedColors.add(existing.color);
        nextSeats.push({
          sessionId: p.sessionId,
          username: p.username,
          role: p.role,
          color: existing.color,
        });
      }
    }

    for (const p of participants.slice(0, 2)) {
      if (nextSeats.some((s) => s.sessionId === p.sessionId)) continue;
      const color: ChessColor = !usedColors.has('w') ? 'w' : 'b';
      usedColors.add(color);
      nextSeats.push({
        sessionId: p.sessionId,
        username: p.username,
        role: p.role,
        color,
      });
    }

    this.seats = nextSeats;

    if (this.seats.length < 2 && this.status === 'waiting') {
      this.resetBoardState();
    } else if (this.seats.length === 2 && this.status === 'waiting') {
      this.resetBoardState();
      this.status = 'playing';
      this.recordPosition();
      this.recomputeLegalMoves();
    } else if (
      this.seats.length === 2 &&
      this.status === 'finished' &&
      this.resultReason === 'opponent_left'
    ) {
      // A replacement second player joined after previous opponent left
      this.resetBoardState();
      this.status = 'playing';
      this.recordPosition();
      this.recomputeLegalMoves();
    }

    this.emitState();
  }

  private resetBoardState(): void {
    this.board = createInitialBoard();
    this.turn = 'w';
    this.castling = { wK: true, wQ: true, bK: true, bQ: true };
    this.enPassantTarget = null;
    this.halfMoveClock = 0;
    this.positionCounts.clear();
    this.inCheck = null;
    this.checkmateKingSquare = null;
    this.result = null;
    this.resultReason = null;
    this.winnerSessionId = null;
    this.winnerUsername = null;
    this.winnerRole = null;
    this.lastMove = null;
    this.moveHistory = [];
    this.capturedByWhite = [];
    this.capturedByBlack = [];
    this.drawOfferBy = null;
    this.rematchVotes.clear();
    this.recomputeLegalMoves();
  }

  private positionKey(): string {
    const rows = this.board
      .map((row) => row.map((p) => (p ? `${p.color}${p.type}` : '.')).join(''))
      .join('/');
    const cStr = `${this.castling.wK ? 'K' : ''}${this.castling.wQ ? 'Q' : ''}${
      this.castling.bK ? 'k' : ''
    }${this.castling.bQ ? 'q' : ''}`;
    const ep = this.enPassantTarget ? coordsToSq(this.enPassantTarget.r, this.enPassantTarget.c) : '-';
    return `${rows}|${this.turn}|${cStr || '-'}|${ep}`;
  }

  private recordPosition(): number {
    const key = this.positionKey();
    const count = (this.positionCounts.get(key) || 0) + 1;
    this.positionCounts.set(key, count);
    return count;
  }

  private applyInternalMoveToBoard(
    board: Array<Array<ChessPiece | null>>,
    move: InternalMove,
    promotionType: ChessPieceType = 'q'
  ): void {
    board[move.fromR][move.fromC] = null;
    if (move.isEnPassant) {
      board[move.fromR][move.toC] = null;
    }
    if (move.isCastling === 'K') {
      board[move.toR][5] = board[move.toR][7];
      board[move.toR][7] = null;
    } else if (move.isCastling === 'Q') {
      board[move.toR][3] = board[move.toR][0];
      board[move.toR][0] = null;
    }
    board[move.toR][move.toC] = move.promotionRequired
      ? { color: move.piece.color, type: promotionType }
      : { ...move.piece };
  }

  private generateLegalMovesForColor(color: ChessColor): Record<string, InternalMove[]> {
    const map: Record<string, InternalMove[]> = {};
    const enemy: ChessColor = color === 'w' ? 'b' : 'w';

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = this.board[r][c];
        if (!piece || piece.color !== color) continue;

        const candidates: InternalMove[] = [];

        if (piece.type === 'p') {
          const dir = color === 'w' ? -1 : 1;
          const startRow = color === 'w' ? 6 : 1;
          const promoRow = color === 'w' ? 0 : 7;

          // Single step forward
          if (inBounds(r + dir, c) && !this.board[r + dir][c]) {
            candidates.push({
              fromR: r,
              fromC: c,
              toR: r + dir,
              toC: c,
              piece,
              promotionRequired: r + dir === promoRow,
            });
            // Double step from starting rank
            if (r === startRow && !this.board[r + dir * 2][c]) {
              candidates.push({
                fromR: r,
                fromC: c,
                toR: r + dir * 2,
                toC: c,
                piece,
              });
            }
          }

          // Diagonal captures + En Passant
          for (const dc of [-1, 1]) {
            const nr = r + dir;
            const nc = c + dc;
            if (!inBounds(nr, nc)) continue;
            const target = this.board[nr][nc];
            if (target && target.color === enemy) {
              candidates.push({
                fromR: r,
                fromC: c,
                toR: nr,
                toC: nc,
                piece,
                captured: target,
                promotionRequired: nr === promoRow,
              });
            } else if (
              this.enPassantTarget &&
              this.enPassantTarget.r === nr &&
              this.enPassantTarget.c === nc
            ) {
              const epPawn = this.board[r][nc];
              if (epPawn && epPawn.color === enemy && epPawn.type === 'p') {
                candidates.push({
                  fromR: r,
                  fromC: c,
                  toR: nr,
                  toC: nc,
                  piece,
                  captured: epPawn,
                  isEnPassant: true,
                });
              }
            }
          }
        } else if (piece.type === 'n') {
          const deltas = [
            [-2, -1],
            [-2, 1],
            [-1, -2],
            [-1, 2],
            [1, -2],
            [1, 2],
            [2, -1],
            [2, 1],
          ];
          for (const [dr, dc] of deltas) {
            const nr = r + dr;
            const nc = c + dc;
            if (!inBounds(nr, nc)) continue;
            const target = this.board[nr][nc];
            if (!target || target.color === enemy) {
              candidates.push({
                fromR: r,
                fromC: c,
                toR: nr,
                toC: nc,
                piece,
                captured: target || undefined,
              });
            }
          }
        } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
          const dirs: Array<[number, number]> = [];
          if (piece.type === 'b' || piece.type === 'q') {
            dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
          }
          if (piece.type === 'r' || piece.type === 'q') {
            dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
          }
          for (const [dr, dc] of dirs) {
            let nr = r + dr;
            let nc = c + dc;
            while (inBounds(nr, nc)) {
              const target = this.board[nr][nc];
              if (!target) {
                candidates.push({ fromR: r, fromC: c, toR: nr, toC: nc, piece });
              } else {
                if (target.color === enemy) {
                  candidates.push({
                    fromR: r,
                    fromC: c,
                    toR: nr,
                    toC: nc,
                    piece,
                    captured: target,
                  });
                }
                break;
              }
              nr += dr;
              nc += dc;
            }
          }
        } else if (piece.type === 'k') {
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              if (dr === 0 && dc === 0) continue;
              const nr = r + dr;
              const nc = c + dc;
              if (!inBounds(nr, nc)) continue;
              const target = this.board[nr][nc];
              if (!target || target.color === enemy) {
                candidates.push({
                  fromR: r,
                  fromC: c,
                  toR: nr,
                  toC: nc,
                  piece,
                  captured: target || undefined,
                });
              }
            }
          }

          // Castling
          const homeRow = color === 'w' ? 7 : 0;
          if (r === homeRow && c === 4 && !isKingInCheck(this.board, color)) {
            const canKingSide = color === 'w' ? this.castling.wK : this.castling.bK;
            if (
              canKingSide &&
              !this.board[homeRow][5] &&
              !this.board[homeRow][6] &&
              this.board[homeRow][7]?.color === color &&
              this.board[homeRow][7]?.type === 'r' &&
              !isSquareAttacked(this.board, homeRow, 5, enemy) &&
              !isSquareAttacked(this.board, homeRow, 6, enemy)
            ) {
              candidates.push({
                fromR: homeRow,
                fromC: 4,
                toR: homeRow,
                toC: 6,
                piece,
                isCastling: 'K',
              });
            }

            const canQueenSide = color === 'w' ? this.castling.wQ : this.castling.bQ;
            if (
              canQueenSide &&
              !this.board[homeRow][1] &&
              !this.board[homeRow][2] &&
              !this.board[homeRow][3] &&
              this.board[homeRow][0]?.color === color &&
              this.board[homeRow][0]?.type === 'r' &&
              !isSquareAttacked(this.board, homeRow, 3, enemy) &&
              !isSquareAttacked(this.board, homeRow, 2, enemy)
            ) {
              candidates.push({
                fromR: homeRow,
                fromC: 4,
                toR: homeRow,
                toC: 2,
                piece,
                isCastling: 'Q',
              });
            }
          }
        }

        // Filter out moves leaving own King in check
        const legal = candidates.filter((mv) => {
          const clone = cloneBoard(this.board);
          this.applyInternalMoveToBoard(clone, mv);
          return !isKingInCheck(clone, color);
        });

        if (legal.length > 0) {
          map[coordsToSq(r, c)] = legal;
        }
      }
    }

    return map;
  }

  private recomputeLegalMoves(): void {
    if (this.status !== 'playing' && this.status !== 'waiting') {
      this.legalMovesCache = {};
      return;
    }
    this.legalMovesCache = this.generateLegalMovesForColor(this.turn);
  }

  private isInsufficientMaterial(): boolean {
    const pieces: Array<{ color: ChessColor; type: ChessPieceType; r: number; c: number }> = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = this.board[r][c];
        if (p && p.type !== 'k') {
          pieces.push({ color: p.color, type: p.type, r, c });
        }
      }
    }
    if (pieces.length === 0) return true; // K vs K
    if (pieces.length === 1 && (pieces[0].type === 'n' || pieces[0].type === 'b')) {
      return true; // K+B vs K or K+N vs K
    }
    if (
      pieces.length === 2 &&
      pieces[0].type === 'b' &&
      pieces[1].type === 'b' &&
      pieces[0].color !== pieces[1].color
    ) {
      const colorA = (pieces[0].r + pieces[0].c) % 2;
      const colorB = (pieces[1].r + pieces[1].c) % 2;
      if (colorA === colorB) return true; // Both bishops on same color square
    }
    return false;
  }

  handleAction(
    sessionId: string,
    action: { type: string; from?: string; to?: string; promotion?: ChessPieceType; accept?: boolean }
  ): void {
    const seat = this.seats.find((s) => s.sessionId === sessionId);
    if (!seat) {
      throw new Error('You are not a seated player in this Chess match.');
    }

    if (action.type === 'make_move') {
      if (this.status !== 'playing') {
        throw new Error('The Chess match is not currently active.');
      }
      if (seat.color !== this.turn) {
        throw new Error('It is not your turn to move.');
      }
      const fromSq = String(action.from || '').toLowerCase();
      const toSq = String(action.to || '').toLowerCase();
      const fromCoords = sqToCoords(fromSq);
      const toCoords = sqToCoords(toSq);
      if (!fromCoords || !toCoords) {
        throw new Error('Invalid board square.');
      }

      const legalFromHere = this.legalMovesCache[fromSq] || [];
      const chosen = legalFromHere.find((m) => m.toR === toCoords.r && m.toC === toCoords.c);
      if (!chosen) {
        throw new Error('Illegal chess move.');
      }

      let promotionPiece: ChessPieceType | undefined;
      if (chosen.promotionRequired) {
        const req = action.promotion || 'q';
        if (!['q', 'r', 'b', 'n'].includes(req)) {
          throw new Error('Invalid pawn promotion piece.');
        }
        promotionPiece = req;
      }

      this.executeMove(chosen, promotionPiece);
      this.emitState();
      return;
    }

    if (action.type === 'offer_draw') {
      if (this.status !== 'playing') {
        throw new Error('Draw offers are only allowed during active play.');
      }
      if (this.drawOfferBy === seat.color) return;
      this.drawOfferBy = seat.color;
      this.emitState();
      return;
    }

    if (action.type === 'respond_draw') {
      if (this.status !== 'playing' || !this.drawOfferBy || this.drawOfferBy === seat.color) {
        throw new Error('No incoming draw offer to respond to.');
      }
      if (action.accept) {
        this.finishAsDraw('agreement');
      } else {
        this.drawOfferBy = null;
      }
      this.emitState();
      return;
    }

    if (action.type === 'resign') {
      if (this.status !== 'playing') {
        throw new Error('Cannot resign outside an active match.');
      }
      const opponent = this.seats.find((s) => s.sessionId !== seat.sessionId);
      if (!opponent) return;
      this.status = 'finished';
      this.result = opponent.color === 'w' ? 'white_win' : 'black_win';
      this.resultReason = 'resignation';
      this.winnerSessionId = opponent.sessionId;
      this.winnerUsername = opponent.username;
      this.winnerRole = opponent.role;
      this.legalMovesCache = {};
      void this.onVictory({
        gameId: 'chess',
        winnerSessionId: opponent.sessionId,
        verifiedUsername: opponent.username,
        verifiedRole: opponent.role,
      });
      this.emitState();
      return;
    }

    if (action.type === 'vote_rematch') {
      if (this.status !== 'finished' || this.seats.length < 2) {
        throw new Error('Rematch is available once the match finishes with 2 players.');
      }
      this.rematchVotes.add(sessionId);
      if (this.seats.every((s) => this.rematchVotes.has(s.sessionId))) {
        // Swap White and Black colors for fair rematch
        this.seats = this.seats.map((s) => ({
          ...s,
          color: s.color === 'w' ? 'b' : 'w',
        }));
        this.resetBoardState();
        this.status = 'playing';
        this.recordPosition();
        this.recomputeLegalMoves();
      }
      this.emitState();
    }
  }

  private executeMove(move: InternalMove, promotionPiece?: ChessPieceType): void {
    const movingColor = move.piece.color;
    const enemyColor: ChessColor = movingColor === 'w' ? 'b' : 'w';

    // Update castling rights if King or Rook moves or is captured
    if (move.piece.type === 'k') {
      if (movingColor === 'w') {
        this.castling.wK = false;
        this.castling.wQ = false;
      } else {
        this.castling.bK = false;
        this.castling.bQ = false;
      }
    }
    if (move.piece.type === 'r') {
      if (move.fromR === 7 && move.fromC === 0) this.castling.wQ = false;
      if (move.fromR === 7 && move.fromC === 7) this.castling.wK = false;
      if (move.fromR === 0 && move.fromC === 0) this.castling.bQ = false;
      if (move.fromR === 0 && move.fromC === 7) this.castling.bK = false;
    }
    if (move.captured?.type === 'r') {
      if (move.toR === 7 && move.toC === 0) this.castling.wQ = false;
      if (move.toR === 7 && move.toC === 7) this.castling.wK = false;
      if (move.toR === 0 && move.toC === 0) this.castling.bQ = false;
      if (move.toR === 0 && move.toC === 7) this.castling.bK = false;
    }

    // Apply move
    this.applyInternalMoveToBoard(this.board, move, promotionPiece);

    // Track captured pieces
    if (move.captured) {
      if (movingColor === 'w') this.capturedByWhite.push(move.captured.type);
      else this.capturedByBlack.push(move.captured.type);
    }

    // Update En Passant target
    if (move.piece.type === 'p' && Math.abs(move.toR - move.fromR) === 2) {
      this.enPassantTarget = { r: (move.fromR + move.toR) / 2, c: move.fromC };
    } else {
      this.enPassantTarget = null;
    }

    // Half-move clock
    if (move.piece.type === 'p' || move.captured) {
      this.halfMoveClock = 0;
    } else {
      this.halfMoveClock += 1;
    }

    // Clear draw offer on move
    this.drawOfferBy = null;

    const fromSq = coordsToSq(move.fromR, move.fromC);
    const toSq = coordsToSq(move.toR, move.toC);
    this.lastMove = { from: fromSq, to: toSq };

    // Switch turn & evaluate check / checkmate / draw
    this.turn = enemyColor;
    const enemyInCheck = isKingInCheck(this.board, enemyColor);
    this.inCheck = enemyInCheck ? enemyColor : null;
    const enemyMoves = this.generateLegalMovesForColor(enemyColor);
    const totalEnemyMoves = Object.values(enemyMoves).reduce((sum, arr) => sum + arr.length, 0);

    // Build human-readable algebraic-style notation
    let notation = '';
    if (move.isCastling === 'K') {
      notation = 'O-O';
    } else if (move.isCastling === 'Q') {
      notation = 'O-O-O';
    } else {
      const pieceLetter = move.piece.type === 'p' ? '' : move.piece.type.toUpperCase();
      const cap = move.captured ? 'x' : '';
      const pawnOrigin = move.piece.type === 'p' && move.captured ? fromSq[0] : '';
      const promo = promotionPiece ? `=${promotionPiece.toUpperCase()}` : '';
      notation = `${pieceLetter || pawnOrigin}${cap}${toSq}${promo}`;
    }

    if (totalEnemyMoves === 0 && enemyInCheck) {
      notation += '#';
    } else if (enemyInCheck) {
      notation += '+';
    }

    this.moveHistory.push({
      moveNumber: Math.floor(this.moveHistory.length / 2) + 1,
      color: movingColor,
      from: fromSq,
      to: toSq,
      piece: move.piece.type,
      captured: move.captured?.type,
      promotion: promotionPiece,
      notation,
    });

    if (totalEnemyMoves === 0) {
      if (enemyInCheck) {
        // Checkmate!
        const defeatedKing = findKing(this.board, enemyColor);
        this.checkmateKingSquare = defeatedKing ? coordsToSq(defeatedKing.r, defeatedKing.c) : null;
        this.status = 'finished';
        this.result = movingColor === 'w' ? 'white_win' : 'black_win';
        this.resultReason = 'checkmate';
        this.legalMovesCache = {};
        const winner = this.seats.find((s) => s.color === movingColor);
        if (winner) {
          this.winnerSessionId = winner.sessionId;
          this.winnerUsername = winner.username;
          this.winnerRole = winner.role;
          void this.onVictory({
            gameId: 'chess',
            winnerSessionId: winner.sessionId,
            verifiedUsername: winner.username,
            verifiedRole: winner.role,
          });
        }
        return;
      } else {
        // Stalemate!
        this.finishAsDraw('stalemate');
        return;
      }
    }

    const repCount = this.recordPosition();
    if (this.isInsufficientMaterial()) {
      this.finishAsDraw('insufficient_material');
      return;
    }
    if (this.halfMoveClock >= 100) {
      this.finishAsDraw('fifty_move_rule');
      return;
    }
    if (repCount >= 3) {
      this.finishAsDraw('threefold_repetition');
      return;
    }

    this.legalMovesCache = enemyMoves;
  }

  private finishAsDraw(reason: NonNullable<ChessGameState['resultReason']>): void {
    this.status = 'finished';
    this.result = 'draw';
    this.resultReason = reason;
    this.winnerSessionId = null;
    this.winnerUsername = null;
    this.winnerRole = null;
    this.legalMovesCache = {};
  }

  getState(): ChessGameState {
    const publicLegalMoves: Record<string, ChessLegalMoveHint[]> = {};
    if (this.status === 'playing') {
      for (const [sq, list] of Object.entries(this.legalMovesCache)) {
        publicLegalMoves[sq] = list.map((m) => ({
          to: coordsToSq(m.toR, m.toC),
          isCapture: Boolean(m.captured),
          isCastling: Boolean(m.isCastling),
          isEnPassant: Boolean(m.isEnPassant),
          promotionRequired: Boolean(m.promotionRequired),
        }));
      }
    }

    return {
      roomId: this.roomId,
      status: this.status,
      players: this.seats.map((s) => ({ ...s })),
      board: this.board.map((row) => row.map((cell) => (cell ? { ...cell } : null))),
      turn: this.turn,
      inCheck: this.inCheck,
      checkmateKingSquare: this.checkmateKingSquare,
      result: this.result,
      resultReason: this.resultReason,
      winnerSessionId: this.winnerSessionId,
      winnerUsername: this.winnerUsername,
      winnerRole: this.winnerRole,
      lastMove: this.lastMove ? { ...this.lastMove } : null,
      moveHistory: [...this.moveHistory],
      capturedByWhite: [...this.capturedByWhite],
      capturedByBlack: [...this.capturedByBlack],
      drawOfferBy: this.drawOfferBy,
      legalMoves: publicLegalMoves,
      rematchVotes: Array.from(this.rematchVotes),
    };
  }

  private emitState(): void {
    this.onStateUpdate(this.getState());
  }
}
