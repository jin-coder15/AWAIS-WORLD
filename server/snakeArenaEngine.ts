import crypto from 'node:crypto';
import {
  Direction,
  GridPoint,
  SnakeArenaState,
  SnakeFoodItem,
  SnakeOpenBoundaryPair,
  SnakePlayerState,
  UserRole,
} from '../src/shared/types';
import { NORMAL_SNAKE_SKINS } from '../src/shared/awaisBoardData';

interface InternalSnakePlayer extends SnakePlayerState {
  boostCooldown: boolean;
}

export interface SnakeEngineSnapshot {
  roomId: string;
  status: SnakeArenaState['status'];
  openBoundaryPair: SnakeOpenBoundaryPair;
  soloMode: boolean;
  countdownSeconds: number;
  countdownEndsAt: number | null;
  tickCount: number;
  lastTickAt: number;
  snakes: InternalSnakePlayer[];
  foods: SnakeFoodItem[];
  winnerSessionId: string | null;
  winnerUsername: string | null;
  winnerRole: UserRole | null;
  eliminatedLog: SnakeArenaState['eliminatedLog'];
}

export type SnakeVictoryCallback = (params: {
  gameId: 'snake-arena';
  winnerSessionId: string;
  verifiedUsername: string;
  verifiedRole: UserRole;
}) => void | Promise<unknown>;

const ARENA_WIDTH = 1200;
const ARENA_HEIGHT = 800;
const INITIAL_LENGTH = 10;
export const SNAKE_TICK_MS = 50; // 20 Hz smooth server ticks
const SEGMENT_SPACING = 9.5;
const HEAD_RADIUS = 13.5;
const BODY_RADIUS = 11.5;
const WALL_MARGIN = 15;

// Identical balanced movement constants for all roles (zero role advantage)
const NORMAL_SPEED = 7.6;
const BOOST_SPEED = 13.6;
const MAX_TURN_RATE = 0.24; // radians per tick
const BOOST_DRAIN_PER_TICK = 2.1;
const BOOST_REGEN_PER_TICK = 1.15;

const ORB_COLORS = ['#34D399', '#38BDF8', '#FB7185', '#FBBF24', '#A78BFA', '#2DD4BF'];
const BERRY_COLORS = ['#F43F5E', '#EC4899', '#FB923C', '#22C55E'];
const GEM_COLORS = ['#06B6D4', '#8B5CF6', '#F59E0B', '#10B981'];

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function directionFromAngle(rad: number): Direction {
  const a = normalizeAngle(rad);
  if (a >= -Math.PI / 4 && a < Math.PI / 4) return 'RIGHT';
  if (a >= Math.PI / 4 && a < (3 * Math.PI) / 4) return 'DOWN';
  if (a >= (-3 * Math.PI) / 4 && a < -Math.PI / 4) return 'UP';
  return 'LEFT';
}

function angleFromDirection(dir: Direction): number {
  switch (dir) {
    case 'RIGHT':
      return 0;
    case 'DOWN':
      return Math.PI / 2;
    case 'LEFT':
      return Math.PI;
    case 'UP':
      return -Math.PI / 2;
  }
}

function randomBoundaryPair(): SnakeOpenBoundaryPair {
  return Math.random() < 0.5 ? 'left_right' : 'top_bottom';
}

export class SnakeArenaEngine {
  public readonly roomId: string;
  private status: SnakeArenaState['status'] = 'waiting';
  private openBoundaryPair: SnakeOpenBoundaryPair = randomBoundaryPair();
  private soloMode = false;
  private countdownSeconds = 0;
  private countdownEndsAt: number | null = null;
  private tickCount = 0;
  private lastTickAt = Date.now();
  private snakes = new Map<string, InternalSnakePlayer>();
  private foods: SnakeFoodItem[] = [];
  private winnerSessionId: string | null = null;
  private winnerUsername: string | null = null;
  private winnerRole: UserRole | null = null;
  private eliminatedLog: SnakeArenaState['eliminatedLog'] = [];
  private onStateUpdate: (state: SnakeArenaState) => void;
  private onVictory: SnakeVictoryCallback;

  constructor(
    roomId: string,
    onStateUpdate: (state: SnakeArenaState) => void,
    onVictory?: SnakeVictoryCallback
  ) {
    this.roomId = roomId;
    this.onStateUpdate = onStateUpdate;
    this.onVictory = onVictory || (() => {});
  }

  destroy(): void {
    // External distributed ticker manages intervals; no owned timers to leak.
  }

  exportSnapshot(): string {
    const snap: SnakeEngineSnapshot = {
      roomId: this.roomId,
      status: this.status,
      openBoundaryPair: this.openBoundaryPair,
      soloMode: this.soloMode,
      countdownSeconds: this.countdownSeconds,
      countdownEndsAt: this.countdownEndsAt,
      tickCount: this.tickCount,
      lastTickAt: this.lastTickAt,
      snakes: Array.from(this.snakes.values()).map((s) => ({
        ...s,
        segments: s.segments.map((pt) => ({ ...pt })),
      })),
      foods: this.foods.map((f) => ({ ...f })),
      winnerSessionId: this.winnerSessionId,
      winnerUsername: this.winnerUsername,
      winnerRole: this.winnerRole,
      eliminatedLog: [...this.eliminatedLog],
    };
    return JSON.stringify(snap);
  }

  static fromSnapshot(
    json: string,
    onStateUpdate: (state: SnakeArenaState) => void,
    onVictory?: SnakeVictoryCallback
  ): SnakeArenaEngine {
    const snap = JSON.parse(json) as SnakeEngineSnapshot;
    const engine = new SnakeArenaEngine(snap.roomId, onStateUpdate, onVictory);
    engine.status = snap.status || 'waiting';
    engine.openBoundaryPair = snap.openBoundaryPair || randomBoundaryPair();
    engine.soloMode = Boolean(snap.soloMode);
    engine.countdownSeconds = Number(snap.countdownSeconds || 0);
    engine.countdownEndsAt = typeof snap.countdownEndsAt === 'number' ? snap.countdownEndsAt : null;
    engine.tickCount = Number(snap.tickCount || 0);
    engine.lastTickAt = Number(snap.lastTickAt || Date.now());
    engine.snakes = new Map(
      (snap.snakes || []).map((s) => [
        s.sessionId,
        { ...s, segments: (s.segments || []).map((pt) => ({ ...pt })) },
      ])
    );
    engine.foods = Array.isArray(snap.foods) ? snap.foods.map((f) => ({ ...f })) : [];
    engine.winnerSessionId = snap.winnerSessionId || null;
    engine.winnerUsername = snap.winnerUsername || null;
    engine.winnerRole = snap.winnerRole || null;
    engine.eliminatedLog = Array.isArray(snap.eliminatedLog) ? [...snap.eliminatedLog] : [];
    return engine;
  }

  getStatus(): SnakeArenaState['status'] {
    return this.status;
  }

  getCountdownEndsAt(): number | null {
    return this.countdownEndsAt;
  }

  private pickNormalSkin(excludeSessionId?: string): string {
    const usedSkins = new Set<string>();
    for (const s of this.snakes.values()) {
      if (s.sessionId !== excludeSessionId) usedSkins.add(s.skinId);
    }
    const available = NORMAL_SNAKE_SKINS.filter((skin) => !usedSkins.has(skin.id));
    const pool = available.length > 0 ? available : NORMAL_SNAKE_SKINS;
    return pool[Math.floor(Math.random() * pool.length)].id;
  }

  private resolveSkinForRole(role: UserRole, requestedSkin?: string): string {
    if (role === 'owner') return 'owner_heavy_dragon';
    if (role === 'admin') return 'admin_female_dragon';
    if (requestedSkin && NORMAL_SNAKE_SKINS.some((s) => s.id === requestedSkin)) {
      return requestedSkin;
    }
    return this.pickNormalSkin();
  }

  syncPlayers(
    participants: Array<{ sessionId: string; username: string; role: UserRole }>
  ): void {
    const participantIds = new Set(participants.map((p) => p.sessionId));

    for (const sid of Array.from(this.snakes.keys())) {
      if (!participantIds.has(sid)) {
        this.removePlayer(sid, false);
      }
    }

    let addedDuringSolo = false;
    for (const p of participants) {
      if (!this.snakes.has(p.sessionId)) {
        const spawn = this.findSafeSpawn(this.snakes.size);
        const canJoinLive =
          this.status === 'waiting' ||
          this.status === 'countdown' ||
          (this.status === 'playing' && this.soloMode);
        if ((this.status === 'countdown' || this.status === 'playing') && this.soloMode) {
          addedDuringSolo = true;
        }
        this.snakes.set(p.sessionId, {
          sessionId: p.sessionId,
          username: p.username,
          role: p.role,
          skinId: this.resolveSkinForRole(p.role),
          direction: spawn.direction,
          angle: spawn.angle,
          targetAngle: spawn.angle,
          boosting: false,
          boostEnergy: 100,
          boostCooldown: false,
          targetLength: INITIAL_LENGTH,
          segments: spawn.segments,
          alive: canJoinLive,
          score: 0,
          kills: 0,
        });
      }
    }

    if (addedDuringSolo && Array.from(this.snakes.values()).filter((s) => s.alive).length >= 2) {
      this.soloMode = false;
    }

    this.emitState();
  }

  private findSafeSpawn(index: number): {
    direction: Direction;
    angle: number;
    segments: GridPoint[];
  } {
    const spots: Array<{ x: number; y: number; angle: number }> = [
      { x: 240, y: 200, angle: 0.15 },
      { x: 960, y: 600, angle: Math.PI + 0.15 },
      { x: 960, y: 200, angle: Math.PI - 0.15 },
      { x: 240, y: 600, angle: -0.15 },
      { x: 600, y: 170, angle: Math.PI / 2 },
      { x: 600, y: 630, angle: -Math.PI / 2 },
      { x: 340, y: 400, angle: 0 },
      { x: 860, y: 400, angle: Math.PI },
      { x: 440, y: 250, angle: Math.PI / 4 },
      { x: 760, y: 550, angle: (-3 * Math.PI) / 4 },
      { x: 440, y: 550, angle: -Math.PI / 4 },
      { x: 760, y: 250, angle: (3 * Math.PI) / 4 },
    ];
    const spot = spots[index % spots.length];
    const segments: GridPoint[] = [];
    for (let i = 0; i < INITIAL_LENGTH; i++) {
      segments.push({
        x: Math.round((spot.x - Math.cos(spot.angle) * i * SEGMENT_SPACING) * 10) / 10,
        y: Math.round((spot.y - Math.sin(spot.angle) * i * SEGMENT_SPACING) * 10) / 10,
      });
    }
    return {
      direction: directionFromAngle(spot.angle),
      angle: spot.angle,
      segments,
    };
  }

  private assertHostMatchAuthority(
    requesterSessionId: string,
    hostSessionId: string,
    requesterRole?: UserRole
  ): void {
    if (
      requesterSessionId !== hostSessionId &&
      requesterRole !== 'owner' &&
      requesterRole !== 'admin'
    ) {
      throw new Error('Only the current room host can start or restart Snake IO matches.');
    }
  }

  startMatch(
    requesterSessionId: string,
    hostSessionId: string,
    requesterRole?: UserRole
  ): void {
    this.assertHostMatchAuthority(requesterSessionId, hostSessionId, requesterRole);

    if (this.snakes.size < 1) {
      throw new Error('At least 1 player is required in the arena to start Snake IO.');
    }
    if (this.status === 'playing' || this.status === 'countdown') {
      return;
    }

    this.openBoundaryPair = randomBoundaryPair();
    this.resetRoundEntities();
    this.soloMode = this.snakes.size === 1;
    this.status = 'countdown';
    this.countdownSeconds = 3;
    this.countdownEndsAt = Date.now() + 3_000;
    this.lastTickAt = Date.now();
    this.emitState();
  }

  /**
   * Evaluates countdown transitions against wall-clock time so serverless
   * instances can recover or advance countdowns deterministically.
   */
  advanceCountdown(now = Date.now()): boolean {
    if (this.status !== 'countdown' || !this.countdownEndsAt) return false;
    const msLeft = this.countdownEndsAt - now;
    if (msLeft <= 0) {
      this.countdownEndsAt = null;
      this.countdownSeconds = 0;
      if (this.snakes.size >= 1) {
        this.soloMode = this.snakes.size === 1;
        this.status = 'playing';
        this.lastTickAt = now;
        this.replenishFood();
        this.emitState();
      } else {
        this.soloMode = false;
        this.status = 'waiting';
        this.emitState();
      }
      return true;
    }
    const nextSec = Math.max(1, Math.min(3, Math.ceil(msLeft / 1000)));
    if (nextSec !== this.countdownSeconds) {
      this.countdownSeconds = nextSec;
      this.emitState();
      return true;
    }
    return false;
  }

  resetToLobby(
    requesterSessionId: string,
    hostSessionId: string,
    requesterRole?: UserRole
  ): void {
    this.assertHostMatchAuthority(requesterSessionId, hostSessionId, requesterRole);

    this.soloMode = false;
    this.countdownSeconds = 0;
    this.countdownEndsAt = null;
    this.openBoundaryPair = randomBoundaryPair();
    this.resetRoundEntities();
    this.status = 'waiting';
    this.emitState();
  }

  private resetRoundEntities(): void {
    this.tickCount = 0;
    this.winnerSessionId = null;
    this.winnerUsername = null;
    this.winnerRole = null;
    this.eliminatedLog = [];
    this.foods = [];

    let idx = 0;
    for (const snake of this.snakes.values()) {
      const spawn = this.findSafeSpawn(idx++);
      snake.direction = spawn.direction;
      snake.angle = spawn.angle;
      snake.targetAngle = spawn.angle;
      snake.boosting = false;
      snake.boostEnergy = 100;
      snake.boostCooldown = false;
      snake.targetLength = INITIAL_LENGTH;
      snake.segments = spawn.segments;
      snake.alive = true;
      snake.score = 0;
      snake.kills = 0;
      snake.eliminatedAt = undefined;
    }
  }

  handleAction(
    sessionId: string,
    action: {
      type: string;
      direction?: Direction;
      angle?: number;
      active?: boolean;
      skinId?: string;
    },
    hostSessionId: string,
    requesterRole?: UserRole
  ): boolean {
    if (action.type === 'start_match') {
      this.startMatch(sessionId, hostSessionId, requesterRole);
      return true;
    }
    if (action.type === 'reset_match') {
      this.resetToLobby(sessionId, hostSessionId, requesterRole);
      return true;
    }
    if (action.type === 'select_skin' && action.skinId) {
      const snake = this.snakes.get(sessionId);
      if (!snake || snake.role !== 'player' || this.status === 'playing') return false;
      if (NORMAL_SNAKE_SKINS.some((s) => s.id === action.skinId)) {
        snake.skinId = action.skinId;
        this.emitState();
        return true;
      }
      return false;
    }
    if (action.type === 'steer_angle' && typeof action.angle === 'number' && Number.isFinite(action.angle)) {
      const snake = this.snakes.get(sessionId);
      if (!snake || !snake.alive || this.status !== 'playing') return false;
      snake.targetAngle = normalizeAngle(action.angle);
      return true;
    }
    if (action.type === 'steer' && action.direction) {
      const snake = this.snakes.get(sessionId);
      if (!snake || !snake.alive || this.status !== 'playing') return false;
      if (!['UP', 'DOWN', 'LEFT', 'RIGHT'].includes(action.direction)) return false;
      snake.targetAngle = angleFromDirection(action.direction);
      return true;
    }
    if (action.type === 'boost') {
      const snake = this.snakes.get(sessionId);
      if (!snake || !snake.alive || this.status !== 'playing') return false;
      snake.boosting = Boolean(action.active) && !snake.boostCooldown && snake.boostEnergy >= 4;
      return true;
    }
    return false;
  }

  removePlayer(sessionId: string, emit = true): void {
    const snake = this.snakes.get(sessionId);
    if (!snake) return;
    if (this.status === 'playing' && snake.alive) {
      this.eliminateSnake(snake, 'Disconnected or removed from arena');
    }
    this.snakes.delete(sessionId);
    this.checkWinCondition();
    if (emit) this.emitState();
  }

  private wrapCoord(pt: GridPoint): GridPoint {
    let x = pt.x;
    let y = pt.y;
    if (this.openBoundaryPair === 'left_right') {
      x = ((x % ARENA_WIDTH) + ARENA_WIDTH) % ARENA_WIDTH;
    } else {
      y = ((y % ARENA_HEIGHT) + ARENA_HEIGHT) % ARENA_HEIGHT;
    }
    return { x, y };
  }

  private shortestDelta(from: GridPoint, to: GridPoint): { dx: number; dy: number } {
    let dx = to.x - from.x;
    let dy = to.y - from.y;
    if (this.openBoundaryPair === 'left_right') {
      if (dx > ARENA_WIDTH / 2) dx -= ARENA_WIDTH;
      else if (dx < -ARENA_WIDTH / 2) dx += ARENA_WIDTH;
    } else {
      if (dy > ARENA_HEIGHT / 2) dy -= ARENA_HEIGHT;
      else if (dy < -ARENA_HEIGHT / 2) dy += ARENA_HEIGHT;
    }
    return { dx, dy };
  }

  private wrappedDistSq(a: GridPoint, b: GridPoint): number {
    const { dx, dy } = this.shortestDelta(a, b);
    return dx * dx + dy * dy;
  }

  private hitsClosedWall(pt: GridPoint): string | null {
    if (this.openBoundaryPair === 'left_right') {
      if (pt.y < WALL_MARGIN || pt.y > ARENA_HEIGHT - WALL_MARGIN) {
        return 'Hit closed Top/Bottom wall';
      }
      return null;
    }
    if (pt.x < WALL_MARGIN || pt.x > ARENA_WIDTH - WALL_MARGIN) {
      return 'Hit closed Left/Right wall';
    }
    return null;
  }

  private replenishFood(): void {
    const aliveCount = Array.from(this.snakes.values()).filter((s) => s.alive).length;
    const targetFood = Math.max(46, aliveCount * 14 + 28);
    let safety = 0;

    while (this.foods.length < targetFood && safety < 240) {
      safety++;
      const x = Math.round(45 + Math.random() * (ARENA_WIDTH - 90));
      const y = Math.round(45 + Math.random() * (ARENA_HEIGHT - 90));

      const roll = Math.random();
      let kind: SnakeFoodItem['kind'] = 'orb';
      let value = 10;
      let radius = 7;
      let color = ORB_COLORS[Math.floor(Math.random() * ORB_COLORS.length)];

      if (roll > 0.86) {
        kind = 'gem';
        value = 25;
        radius = 9.5;
        color = GEM_COLORS[Math.floor(Math.random() * GEM_COLORS.length)];
      } else if (roll > 0.62) {
        kind = 'berry';
        value = 15;
        radius = 8.2;
        color = BERRY_COLORS[Math.floor(Math.random() * BERRY_COLORS.length)];
      }

      const tooCloseToSnake = Array.from(this.snakes.values()).some(
        (s) => s.alive && s.segments.length > 0 && this.wrappedDistSq(s.segments[0], { x, y }) < 42 * 42
      );
      if (tooCloseToSnake) continue;

      this.foods.push({
        id: crypto.randomUUID(),
        x,
        y,
        value,
        kind,
        color,
        radius,
      });
    }
  }

  private eliminateSnake(snake: InternalSnakePlayer, reason: string): void {
    if (!snake.alive) return;
    snake.alive = false;
    snake.boosting = false;
    snake.eliminatedAt = Date.now();
    this.eliminatedLog.unshift({
      username: snake.username,
      reason,
      timestamp: Date.now(),
    });
    if (this.eliminatedLog.length > 12) this.eliminatedLog.pop();

    for (let i = 0; i < snake.segments.length; i += 2) {
      const seg = snake.segments[i];
      if (
        seg.x >= WALL_MARGIN &&
        seg.x <= ARENA_WIDTH - WALL_MARGIN &&
        seg.y >= WALL_MARGIN &&
        seg.y <= ARENA_HEIGHT - WALL_MARGIN
      ) {
        this.foods.push({
          id: crypto.randomUUID(),
          x: Math.round(seg.x + (Math.random() - 0.5) * 10),
          y: Math.round(seg.y + (Math.random() - 0.5) * 10),
          value: 20,
          kind: 'essence',
          color: '#FBBF24',
          radius: 10,
        });
      }
    }
  }

  stepTick(now = Date.now()): boolean {
    if (this.status === 'countdown') {
      return this.advanceCountdown(now);
    }
    if (this.status !== 'playing') return false;
    this.tickCount += 1;
    this.lastTickAt = now;

    const aliveSnakes = Array.from(this.snakes.values()).filter((s) => s.alive);
    if (aliveSnakes.length === 0 || (!this.soloMode && aliveSnakes.length <= 1)) {
      this.checkWinCondition();
      this.emitState();
      return true;
    }

    const nextHeads = new Map<string, GridPoint>();

    for (const snake of aliveSnakes) {
      const diff = normalizeAngle(snake.targetAngle - snake.angle);
      const turn = Math.max(-MAX_TURN_RATE, Math.min(MAX_TURN_RATE, diff));
      snake.angle = normalizeAngle(snake.angle + turn);
      snake.direction = directionFromAngle(snake.angle);

      let isBoosting = false;
      if (snake.boosting && !snake.boostCooldown && snake.boostEnergy >= 4) {
        isBoosting = true;
        snake.boostEnergy = Math.max(0, snake.boostEnergy - BOOST_DRAIN_PER_TICK);
        if (snake.boostEnergy < 4) {
          snake.boosting = false;
          snake.boostCooldown = true;
        }
      } else {
        snake.boosting = false;
        snake.boostEnergy = Math.min(100, snake.boostEnergy + BOOST_REGEN_PER_TICK);
        if (snake.boostCooldown && snake.boostEnergy >= 14) {
          snake.boostCooldown = false;
        }
      }

      const speed = isBoosting ? BOOST_SPEED : NORMAL_SPEED;
      const head = snake.segments[0];
      const rawNext: GridPoint = {
        x: head.x + Math.cos(snake.angle) * speed,
        y: head.y + Math.sin(snake.angle) * speed,
      };
      const wrappedNext = this.wrapCoord(rawNext);
      nextHeads.set(snake.sessionId, wrappedNext);
    }

    const eliminations: Array<{
      snake: InternalSnakePlayer;
      reason: string;
      killer?: InternalSnakePlayer;
    }> = [];
    const hitBodyRadiusSq = (HEAD_RADIUS + BODY_RADIUS - 3.5) ** 2;
    const headOnRadiusSq = (HEAD_RADIUS * 1.65) ** 2;

    for (const snake of aliveSnakes) {
      const nh = nextHeads.get(snake.sessionId)!;

      const wallReason = this.hitsClosedWall(nh);
      if (wallReason) {
        eliminations.push({ snake, reason: wallReason });
        continue;
      }

      let headOn = false;
      for (const other of aliveSnakes) {
        if (other.sessionId === snake.sessionId) continue;
        const oh = nextHeads.get(other.sessionId)!;
        if (this.wrappedDistSq(nh, oh) <= headOnRadiusSq) {
          headOn = true;
          break;
        }
      }
      if (headOn) {
        eliminations.push({ snake, reason: 'Head-on collision' });
        continue;
      }

      let bodyKiller: InternalSnakePlayer | null = null;
      for (const other of aliveSnakes) {
        if (other.sessionId === snake.sessionId) continue;
        for (let i = 1; i < other.segments.length; i++) {
          if (this.wrappedDistSq(nh, other.segments[i]) <= hitBodyRadiusSq) {
            bodyKiller = other;
            break;
          }
        }
        if (bodyKiller) break;
      }

      if (bodyKiller) {
        eliminations.push({
          snake,
          reason: `Ran into ${bodyKiller.username}`,
          killer: bodyKiller,
        });
      }
    }

    const eliminatedIds = new Set(eliminations.map((e) => e.snake.sessionId));

    for (const snake of aliveSnakes) {
      if (eliminatedIds.has(snake.sessionId)) continue;
      const nh = nextHeads.get(snake.sessionId)!;

      while (snake.segments.length < snake.targetLength) {
        const last = snake.segments[snake.segments.length - 1];
        snake.segments.push({ x: last.x, y: last.y });
      }

      snake.segments[0] = {
        x: Math.round(nh.x * 10) / 10,
        y: Math.round(nh.y * 10) / 10,
      };
      for (let i = 1; i < snake.segments.length; i++) {
        const leader = snake.segments[i - 1];
        const curr = snake.segments[i];
        const { dx, dy } = this.shortestDelta(leader, curr);
        const dist = Math.hypot(dx, dy);
        if (dist > SEGMENT_SPACING) {
          const ratio = SEGMENT_SPACING / dist;
          const pulled = this.wrapCoord({
            x: leader.x + dx * ratio,
            y: leader.y + dy * ratio,
          });
          snake.segments[i] = {
            x: Math.round(pulled.x * 10) / 10,
            y: Math.round(pulled.y * 10) / 10,
          };
        }
      }

      for (let fIdx = this.foods.length - 1; fIdx >= 0; fIdx--) {
        const food = this.foods[fIdx];
        const eatDistSq = (HEAD_RADIUS + food.radius + 7) ** 2;
        if (this.wrappedDistSq(snake.segments[0], food) <= eatDistSq) {
          this.foods.splice(fIdx, 1);
          snake.score += food.value;
          snake.boostEnergy = Math.min(100, snake.boostEnergy + 6);
          const growth = food.kind === 'gem' || food.kind === 'essence' ? 2 : 1;
          snake.targetLength = Math.min(220, snake.targetLength + growth);
        }
      }
    }

    for (const item of eliminations) {
      if (item.killer && item.killer.alive) {
        item.killer.kills += 1;
        item.killer.score += 50;
      }
      this.eliminateSnake(item.snake, item.reason);
    }

    this.replenishFood();
    this.checkWinCondition();
    this.emitState();
    return true;
  }

  private checkWinCondition(): void {
    if (this.status !== 'playing') return;
    const alive = Array.from(this.snakes.values()).filter((s) => s.alive);

    if (this.soloMode) {
      if (alive.length === 0 && this.snakes.size > 0) {
        const solo = Array.from(this.snakes.values())[0];
        this.finishSoloRun(solo);
      }
      return;
    }

    if (alive.length === 1) {
      this.finishMatch(alive[0]);
    } else if (alive.length === 0 && this.snakes.size > 0) {
      const sorted = Array.from(this.snakes.values()).sort((a, b) => b.score - a.score);
      this.finishMatch(sorted[0]);
    }
  }

  private finishSoloRun(solo: InternalSnakePlayer): void {
    this.status = 'finished';
    this.winnerSessionId = solo.sessionId;
    this.winnerUsername = solo.username;
    this.winnerRole = solo.role;
  }

  private finishMatch(winner: InternalSnakePlayer): void {
    this.status = 'finished';
    this.winnerSessionId = winner.sessionId;
    this.winnerUsername = winner.username;
    this.winnerRole = winner.role;

    void this.onVictory({
      gameId: 'snake-arena',
      winnerSessionId: winner.sessionId,
      verifiedUsername: winner.username,
      verifiedRole: winner.role,
    });
  }

  getState(): SnakeArenaState {
    return {
      roomId: this.roomId,
      width: ARENA_WIDTH,
      height: ARENA_HEIGHT,
      status: this.status,
      openBoundaryPair: this.openBoundaryPair,
      soloMode: this.soloMode,
      countdownSeconds: this.countdownSeconds,
      tickCount: this.tickCount,
      snakes: Array.from(this.snakes.values()).map((s) => ({
        sessionId: s.sessionId,
        username: s.username,
        role: s.role,
        skinId: s.skinId,
        direction: s.direction,
        angle: Math.round(s.angle * 1000) / 1000,
        targetAngle: Math.round(s.targetAngle * 1000) / 1000,
        boosting: s.boosting,
        boostEnergy: Math.round(s.boostEnergy),
        targetLength: s.targetLength,
        segments: s.segments,
        alive: s.alive,
        score: s.score,
        kills: s.kills,
        eliminatedAt: s.eliminatedAt,
      })),
      foods: this.foods,
      winnerSessionId: this.winnerSessionId,
      winnerUsername: this.winnerUsername,
      winnerRole: this.winnerRole,
      eliminatedLog: this.eliminatedLog,
    };
  }

  private emitState(): void {
    this.onStateUpdate(this.getState());
  }
}
