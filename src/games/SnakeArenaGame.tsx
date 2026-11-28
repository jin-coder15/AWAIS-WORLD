import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Flame,
  LogOut,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { NORMAL_SNAKE_SKINS, SnakeSkinOption } from '../shared/awaisBoardData';
import { GridPoint, SnakeFoodItem, SnakePlayerState } from '../shared/types';
import { RoleInlineTag } from '../components/IdentityBadge';
import {
  buildRoomInviteLink,
  RoomStatusBanners,
  RoomSyncFallback,
} from '../components/RoomControlBanner';
import { soundFx } from '../utils/sound';

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
}

function drawCrownOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  variant: 'gold' | 'silver'
) {
  ctx.save();
  ctx.translate(cx, cy);
  const w = size;
  const h = size * 0.72;
  ctx.beginPath();
  ctx.moveTo(-w / 2, h / 2);
  ctx.lineTo(-w / 2 - 2.5, -h / 3);
  ctx.lineTo(-w / 4, h / 10);
  ctx.lineTo(0, -h / 1.9);
  ctx.lineTo(w / 4, h / 10);
  ctx.lineTo(w / 2 + 2.5, -h / 3);
  ctx.lineTo(w / 2, h / 2);
  ctx.closePath();

  const grad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  if (variant === 'gold') {
    grad.addColorStop(0, '#FEF08A');
    grad.addColorStop(0.5, '#F59E0B');
    grad.addColorStop(1, '#B45309');
    ctx.strokeStyle = '#78350F';
  } else {
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.5, '#CBD5E1');
    grad.addColorStop(1, '#64748B');
    ctx.strokeStyle = '#334155';
  }
  ctx.fillStyle = grad;
  ctx.lineWidth = 1.6;
  ctx.fill();
  ctx.stroke();

  // Jewel dot
  ctx.fillStyle = variant === 'gold' ? '#EF4444' : '#38BDF8';
  ctx.beginPath();
  ctx.arc(0, h * 0.12, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function splitWrappedRuns(
  points: GridPoint[],
  worldW: number,
  worldH: number
): GridPoint[][] {
  if (points.length === 0) return [];
  const runs: GridPoint[][] = [[points[0]]];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    if (
      Math.abs(curr.x - prev.x) > worldW * 0.45 ||
      Math.abs(curr.y - prev.y) > worldH * 0.45
    ) {
      runs.push([curr]);
    } else {
      runs[runs.length - 1].push(curr);
    }
  }
  return runs;
}

export const SnakeArenaGame: React.FC = () => {
  const {
    session,
    currentRoom,
    snakeState,
    leaveRoom,
    sendGameAction,
    kickFromRoom,
    theme,
  } = usePlatform();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const joystickRef = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [joyActive, setJoyActive] = useState(false);
  const [boostHeld, setBoostHeld] = useState(false);

  // Owner/Admin Kick Confirmation Modal
  const [confirmKickPlayer, setConfirmKickPlayer] = useState<SnakePlayerState | null>(null);
  const [kickBusy, setKickBusy] = useState(false);
  const [kickError, setKickError] = useState<string | null>(null);

  // Refs for smooth 60fps animation & throttled steering
  const latestStateRef = useRef(snakeState);
  latestStateRef.current = snakeState;
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const sessionIdRef = useRef(session?.sessionId || '');
  sessionIdRef.current = session?.sessionId || '';

  const interpSnakesRef = useRef<
    Map<string, { segments: GridPoint[]; angle: number; blinkPhase: number }>
  >(new Map());
  const prevFoodsMapRef = useRef<Map<string, SnakeFoodItem>>(new Map());
  const particlesRef = useRef<BurstParticle[]>([]);
  const lastSteerSentAtRef = useRef<number>(0);
  const lastSentAngleRef = useRef<number | null>(null);
  const prevTotalScoreRef = useRef<number>(0);
  const pressedKeysRef = useRef<Set<string>>(new Set());

  const sendSteerAngle = useCallback(
    (angle: number, force = false) => {
      if (!latestStateRef.current || latestStateRef.current.status !== 'playing') return;
      const now = performance.now();
      if (!force && now - lastSteerSentAtRef.current < 42) return;
      if (
        !force &&
        lastSentAngleRef.current !== null &&
        Math.abs(Math.atan2(Math.sin(angle - lastSentAngleRef.current), Math.cos(angle - lastSentAngleRef.current))) <
          0.05
      ) {
        return;
      }
      lastSteerSentAtRef.current = now;
      lastSentAngleRef.current = angle;
      sendGameAction({ type: 'steer_angle', angle });
    },
    [sendGameAction]
  );

  const setBoostState = useCallback(
    (active: boolean) => {
      setBoostHeld((prev) => {
        if (prev !== active && latestStateRef.current?.status === 'playing') {
          sendGameAction({ type: 'boost', active });
        }
        return active;
      });
    },
    [sendGameAction]
  );

  // Track food pickup bursts + audio cue
  useEffect(() => {
    if (!snakeState) return;
    const totalScore = snakeState.snakes.reduce((acc, s) => acc + s.score, 0);
    if (totalScore > prevTotalScoreRef.current && prevTotalScoreRef.current > 0) {
      soundFx.playTap();
    }
    prevTotalScoreRef.current = totalScore;

    const currentFoodIds = new Set(snakeState.foods.map((f) => f.id));
    for (const [id, oldFood] of prevFoodsMapRef.current.entries()) {
      if (!currentFoodIds.has(id) && snakeState.status === 'playing') {
        const count = oldFood.kind === 'essence' || oldFood.kind === 'gem' ? 10 : 6;
        for (let i = 0; i < count; i++) {
          const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 1.4 + Math.random() * 2.8;
          particlesRef.current.push({
            x: oldFood.x,
            y: oldFood.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            radius: 2.2 + Math.random() * 2.6,
            color: oldFood.color,
            alpha: 1,
            life: 0,
            maxLife: 18 + Math.random() * 10,
          });
        }
      }
    }

    const nextMap = new Map<string, SnakeFoodItem>();
    for (const f of snakeState.foods) nextMap.set(f.id, f);
    prevFoodsMapRef.current = nextMap;

    // Emit subtle boost trail sparkle on boosting snakes
    if (snakeState.status === 'playing') {
      for (const s of snakeState.snakes) {
        if (s.alive && s.boosting && s.segments.length > 0 && Math.random() < 0.7) {
          const tail = s.segments[s.segments.length - 1];
          particlesRef.current.push({
            x: tail.x + (Math.random() - 0.5) * 8,
            y: tail.y + (Math.random() - 0.5) * 8,
            vx: (Math.random() - 0.5) * 0.8,
            vy: (Math.random() - 0.5) * 0.8,
            radius: 3 + Math.random() * 2,
            color: '#FDE047',
            alpha: 0.85,
            life: 0,
            maxLife: 14,
          });
        }
      }
    }
  }, [snakeState]);

  // Keyboard controls: WASD / Arrows for 8-way steering + Space/Shift for Boost
  useEffect(() => {
    const computeKeyAngle = () => {
      const keys = pressedKeysRef.current;
      let dx = 0;
      let dy = 0;
      if (keys.has('arrowup') || keys.has('w')) dy -= 1;
      if (keys.has('arrowdown') || keys.has('s')) dy += 1;
      if (keys.has('arrowleft') || keys.has('a')) dx -= 1;
      if (keys.has('arrowright') || keys.has('d')) dx += 1;
      if (dx !== 0 || dy !== 0) {
        sendSteerAngle(Math.atan2(dy, dx), true);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const st = latestStateRef.current;
      if (!st || st.status !== 'playing') return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) {
        e.preventDefault();
        pressedKeysRef.current.add(k);
        computeKeyAngle();
      } else if (e.code === 'Space' || k === 'shift') {
        e.preventDefault();
        setBoostState(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) {
        pressedKeysRef.current.delete(k);
        computeKeyAngle();
      } else if (e.code === 'Space' || k === 'shift') {
        setBoostState(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [sendSteerAngle, setBoostState]);

  // Pointer steering directly on the arena canvas
  const steerTowardCanvasPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const st = latestStateRef.current;
    if (!canvas || !st || st.status !== 'playing') return;
    const me = st.snakes.find((s) => s.sessionId === sessionIdRef.current);
    if (!me || !me.alive || me.segments.length === 0) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const wx = ((clientX - rect.left) / rect.width) * st.width;
    const wy = ((clientY - rect.top) / rect.height) * st.height;
    const head = me.segments[0];
    const dx = wx - head.x;
    const dy = wy - head.y;
    if (dx * dx + dy * dy < 36) return;
    sendSteerAngle(Math.atan2(dy, dx));
  };

  // Virtual Joystick touch handlers (Mobile)
  const updateJoystickFromPointer = (clientX: number, clientY: number) => {
    const el = joystickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setJoyKnob({ x: dx, y: dy });
    if (dist > 6) {
      sendSteerAngle(Math.atan2(dy, dx));
    }
  };

  // Smooth 60fps requestAnimationFrame Canvas Renderer (NO grid, NO dot patterns!)
  useEffect(() => {
    let rafId = 0;

    const renderFrame = (timeMs: number) => {
      const canvas = canvasRef.current;
      const st = latestStateRef.current;
      if (canvas && st) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const W = st.width;
          const H = st.height;
          if (canvas.width !== W || canvas.height !== H) {
            canvas.width = W;
            canvas.height = H;
          }

          const isDark = themeRef.current === 'dark';
          const tSec = timeMs * 0.001;

          // 1. Lush Soft Organic Arena Backdrop (Zero grid lines, Zero dot patterns!)
          const bgGrad = ctx.createRadialGradient(
            W * 0.5,
            H * 0.45,
            60,
            W * 0.5,
            H * 0.5,
            W * 0.72
          );
          if (isDark) {
            bgGrad.addColorStop(0, '#102A36');
            bgGrad.addColorStop(0.55, '#0B1F2A');
            bgGrad.addColorStop(1, '#07131B');
          } else {
            bgGrad.addColorStop(0, '#ECFDF5');
            bgGrad.addColorStop(0.55, '#D1FAE5');
            bgGrad.addColorStop(1, '#A7F3D0');
          }
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, W, H);

          // Soft atmospheric light clouds for natural depth without clutter
          const drawGlowPatch = (gx: number, gy: number, gr: number, color: string) => {
            const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
            g.addColorStop(0, color);
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(gx, gy, gr, 0, Math.PI * 2);
            ctx.fill();
          };
          drawGlowPatch(
            W * 0.22,
            H * 0.28,
            240,
            isDark ? 'rgba(56,189,248,0.06)' : 'rgba(255,255,255,0.42)'
          );
          drawGlowPatch(
            W * 0.78,
            H * 0.72,
            260,
            isDark ? 'rgba(16,185,129,0.06)' : 'rgba(52,211,153,0.16)'
          );

          // 2. Open Portal vs Closed Danger Wall Boundaries
          const lrOpen = st.openBoundaryPair === 'left_right';
          const drawClosedWall = (x1: number, y1: number, x2: number, y2: number) => {
            ctx.save();
            ctx.strokeStyle = isDark ? 'rgba(244,63,94,0.35)' : 'rgba(225,29,72,0.28)';
            ctx.lineWidth = 14;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();

            ctx.strokeStyle = '#F43F5E';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.restore();
          };

          const drawOpenPortal = (x1: number, y1: number, x2: number, y2: number) => {
            ctx.save();
            ctx.strokeStyle = isDark ? 'rgba(34,211,238,0.32)' : 'rgba(14,165,233,0.28)';
            ctx.lineWidth = 14;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();

            ctx.strokeStyle = '#06B6D4';
            ctx.lineWidth = 4;
            ctx.setLineDash([18, 12]);
            ctx.lineDashOffset = -tSec * 42;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.restore();
          };

          if (lrOpen) {
            drawClosedWall(0, 3, W, 3);
            drawClosedWall(0, H - 3, W, H - 3);
            drawOpenPortal(3, 8, 3, H - 8);
            drawOpenPortal(W - 3, 8, W - 3, H - 8);
          } else {
            drawOpenPortal(8, 3, W - 8, 3);
            drawOpenPortal(8, H - 3, W - 8, H - 3);
            drawClosedWall(3, 0, 3, H);
            drawClosedWall(W - 3, 0, W - 3, H);
          }

          // Subtle edge badges directly on arena border
          ctx.save();
          ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const badgeFill = isDark ? 'rgba(15,23,42,0.82)' : 'rgba(255,255,255,0.88)';
          const drawEdgePill = (tx: number, ty: number, label: string, open: boolean) => {
            const tw = ctx.measureText(label).width + 16;
            ctx.fillStyle = badgeFill;
            ctx.beginPath();
            ctx.roundRect(tx - tw / 2, ty - 10, tw, 20, 10);
            ctx.fill();
            ctx.fillStyle = open
              ? isDark
                ? '#22D3EE'
                : '#0284C7'
              : isDark
              ? '#FB7185'
              : '#E11D48';
            ctx.fillText(label, tx, ty);
          };
          drawEdgePill(W / 2, 18, lrOpen ? 'CLOSED WALL' : 'OPEN PORTAL ↕', !lrOpen);
          drawEdgePill(W / 2, H - 18, lrOpen ? 'CLOSED WALL' : 'OPEN PORTAL ↕', !lrOpen);
          drawEdgePill(66, H / 2, lrOpen ? 'OPEN PORTAL ↔' : 'CLOSED', lrOpen);
          drawEdgePill(W - 66, H / 2, lrOpen ? 'OPEN PORTAL ↔' : 'CLOSED', lrOpen);
          ctx.restore();

          // 3. Draw Vibrant Collectible Foods
          for (let i = 0; i < st.foods.length; i++) {
            const f = st.foods[i];
            const bob = Math.sin(tSec * 4.2 + i * 0.9) * 2.2;
            const pulse = 1 + Math.sin(tSec * 5 + i) * 0.08;
            const fx = f.x;
            const fy = f.y + bob;
            const r = (f.radius || 7.5) * pulse;

            ctx.save();
            ctx.translate(fx, fy);
            ctx.shadowColor = f.color;
            ctx.shadowBlur = f.kind === 'essence' || f.kind === 'gem' ? 14 : 8;

            if (f.kind === 'gem') {
              ctx.rotate(tSec * 1.4 + i);
              ctx.fillStyle = f.color;
              ctx.beginPath();
              ctx.moveTo(0, -r * 1.15);
              ctx.lineTo(r * 0.95, 0);
              ctx.lineTo(0, r * 1.15);
              ctx.lineTo(-r * 0.95, 0);
              ctx.closePath();
              ctx.fill();
              ctx.fillStyle = 'rgba(255,255,255,0.6)';
              ctx.beginPath();
              ctx.moveTo(0, -r * 0.7);
              ctx.lineTo(r * 0.45, -r * 0.1);
              ctx.lineTo(0, r * 0.25);
              ctx.lineTo(-r * 0.45, -r * 0.1);
              ctx.closePath();
              ctx.fill();
            } else if (f.kind === 'berry') {
              ctx.fillStyle = f.color;
              ctx.beginPath();
              ctx.arc(0, 0, r, 0, Math.PI * 2);
              ctx.fill();
              // Cute glossy highlight & mini leaf
              ctx.fillStyle = 'rgba(255,255,255,0.55)';
              ctx.beginPath();
              ctx.arc(-r * 0.28, -r * 0.28, r * 0.28, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = '#16A34A';
              ctx.beginPath();
              ctx.ellipse(2, -r * 0.95, 4, 2.2, -0.4, 0, Math.PI * 2);
              ctx.fill();
            } else {
              // Orb & Golden Essence
              ctx.fillStyle = f.color;
              ctx.beginPath();
              ctx.arc(0, 0, r, 0, Math.PI * 2);
              ctx.fill();
              if (f.kind === 'essence') {
                ctx.strokeStyle = '#FEF08A';
                ctx.lineWidth = 2;
                ctx.stroke();
              }
              ctx.fillStyle = 'rgba(255,255,255,0.65)';
              ctx.beginPath();
              ctx.arc(-r * 0.3, -r * 0.3, r * 0.3, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }

          // 4. Interpolate Snake Positions & Draw Cute Smooth Worm-like Snakes
          const seenIds = new Set<string>();
          for (let idx = 0; idx < st.snakes.length; idx++) {
            const s = st.snakes[idx];
            seenIds.add(s.sessionId);
            if (!s.alive || s.segments.length === 0) continue;

            let cached = interpSnakesRef.current.get(s.sessionId);
            if (!cached || cached.segments.length !== s.segments.length) {
              cached = {
                segments: s.segments.map((pt) => ({ x: pt.x, y: pt.y })),
                angle: s.angle,
                blinkPhase: idx * 1.7,
              };
              interpSnakesRef.current.set(s.sessionId, cached);
            } else {
              cached.angle = lerpAngle(cached.angle, s.angle, 0.36);
              for (let j = 0; j < s.segments.length; j++) {
                const target = s.segments[j];
                const cur = cached.segments[j];
                // Snap cleanly if segment wrapped across a portal boundary
                if (
                  Math.abs(target.x - cur.x) > W * 0.4 ||
                  Math.abs(target.y - cur.y) > H * 0.4
                ) {
                  cur.x = target.x;
                  cur.y = target.y;
                } else {
                  cur.x += (target.x - cur.x) * 0.42;
                  cur.y += (target.y - cur.y) * 0.42;
                }
              }
            }

            const isOwner = s.role === 'owner';
            const isAdmin = s.role === 'admin';
            const skin: SnakeSkinOption =
              NORMAL_SNAKE_SKINS.find((sk) => sk.id === s.skinId) || NORMAL_SNAKE_SKINS[0];

            const baseRadius = 15.2;
            const segCount = cached.segments.length;

            // Boost aura glow
            if (s.boosting) {
              const runs = splitWrappedRuns(cached.segments, W, H);
              ctx.save();
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              ctx.strokeStyle = isDark
                ? 'rgba(253,224,71,0.28)'
                : 'rgba(245,158,11,0.34)';
              ctx.lineWidth = baseRadius * 2.55;
              for (const run of runs) {
                if (run.length < 2) continue;
                ctx.beginPath();
                ctx.moveTo(run[0].x, run[0].y);
                for (let rIdx = 1; rIdx < run.length; rIdx++) {
                  ctx.lineTo(run[rIdx].x, run[rIdx].y);
                }
                ctx.stroke();
              }
              ctx.restore();
            }

            // Draw cute plump overlapping body discs from tail -> head with tapered tail
            for (let i = segCount - 1; i >= 1; i--) {
              const pt = cached.segments[i];
              const tailFactor = i >= segCount - 5 ? (segCount - i) / 5.5 : 1;
              const radius = Math.max(7.2, baseRadius * (0.72 + 0.28 * tailFactor));

              ctx.save();
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);

              if (isOwner) {
                // Cosmetic Silver Heavy Dragon Body
                ctx.fillStyle = i % 2 === 0 ? '#E2E8F0' : '#94A3B8';
                ctx.fill();
                ctx.strokeStyle = '#F59E0B';
                ctx.lineWidth = 1.6;
                ctx.stroke();
              } else if (isAdmin) {
                // Cosmetic Gold Female Dragon Body
                ctx.fillStyle = i % 2 === 0 ? '#FDE047' : '#F59E0B';
                ctx.fill();
                ctx.strokeStyle = i % 3 === 0 ? '#F472B6' : '#E2E8F0';
                ctx.lineWidth = 1.5;
                ctx.stroke();
              } else {
                if (skin.pattern === 'striped') {
                  ctx.fillStyle = i % 3 === 0 ? skin.secondary : skin.primary;
                } else if (skin.pattern === 'banded') {
                  ctx.fillStyle = Math.floor(i / 2) % 2 === 0 ? skin.primary : skin.secondary;
                } else {
                  ctx.fillStyle = skin.primary;
                }
                ctx.fill();
                ctx.strokeStyle = skin.secondary;
                ctx.lineWidth = 1.2;
                ctx.stroke();

                if (skin.pattern === 'spotted' && i % 2 === 1) {
                  ctx.fillStyle = skin.belly;
                  ctx.beginPath();
                  ctx.arc(pt.x, pt.y, radius * 0.42, 0, Math.PI * 2);
                  ctx.fill();
                } else if (skin.pattern === 'gradient') {
                  ctx.fillStyle = skin.belly;
                  ctx.globalAlpha = 0.25 + 0.25 * Math.sin(i * 0.5);
                  ctx.beginPath();
                  ctx.arc(pt.x, pt.y - radius * 0.2, radius * 0.52, 0, Math.PI * 2);
                  ctx.fill();
                  ctx.globalAlpha = 1;
                }
              }

              // Soft glossy shine along upper ridge
              ctx.fillStyle = 'rgba(255,255,255,0.22)';
              ctx.beginPath();
              ctx.arc(pt.x - radius * 0.2, pt.y - radius * 0.3, radius * 0.35, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }

            // Draw Plump Expressive Cartoon Head
            const head = cached.segments[0];
            const isBlinking = Math.sin(tSec * 2.1 + cached.blinkPhase) > 0.965;

            ctx.save();
            ctx.translate(head.x, head.y);
            ctx.rotate(cached.angle);

            const headR = baseRadius * 1.15;
            if (isOwner) {
              // Heavy Dragon Silver Head + Horns
              ctx.fillStyle = '#F1F5F9';
              ctx.strokeStyle = '#D97706';
              ctx.lineWidth = 2.2;
              ctx.beginPath();
              ctx.ellipse(2, 0, headR * 1.12, headR * 0.96, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();

              // Horns
              ctx.fillStyle = '#94A3B8';
              ctx.beginPath();
              ctx.moveTo(-6, -11);
              ctx.lineTo(-17, -18);
              ctx.lineTo(-11, -6);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(-6, 11);
              ctx.lineTo(-17, 18);
              ctx.lineTo(-11, 6);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
            } else if (isAdmin) {
              // Cute Female Dragon Gold Head + Curved Pearl Crests + Rosy Cheeks
              ctx.fillStyle = '#FDE047';
              ctx.strokeStyle = '#94A3B8';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.ellipse(2, 0, headR * 1.08, headR * 0.96, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();

              ctx.strokeStyle = '#E2E8F0';
              ctx.lineWidth = 2.4;
              ctx.beginPath();
              ctx.moveTo(-5, -10);
              ctx.quadraticCurveTo(-15, -17, -19, -10);
              ctx.moveTo(-5, 10);
              ctx.quadraticCurveTo(-15, 17, -19, 10);
              ctx.stroke();

              ctx.fillStyle = 'rgba(244,114,182,0.75)';
              ctx.beginPath();
              ctx.arc(2, -10, 3.2, 0, Math.PI * 2);
              ctx.arc(2, 10, 3.2, 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.fillStyle = skin.primary;
              ctx.strokeStyle = skin.secondary;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.ellipse(2, 0, headR * 1.08, headR * 0.96, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();

              // Cute blush spots
              ctx.fillStyle = 'rgba(255,255,255,0.32)';
              ctx.beginPath();
              ctx.arc(1, -10.5, 3, 0, Math.PI * 2);
              ctx.arc(1, 10.5, 3, 0, Math.PI * 2);
              ctx.fill();
            }

            // Expressive Cartoon Eyes (with natural blinking)
            if (isBlinking) {
              ctx.strokeStyle = '#0F172A';
              ctx.lineWidth = 2.2;
              ctx.beginPath();
              ctx.moveTo(4, -8.5);
              ctx.lineTo(9, -6.5);
              ctx.moveTo(4, 8.5);
              ctx.lineTo(9, 6.5);
              ctx.stroke();
            } else {
              const eyeOffsets = [-6.8, 6.8];
              for (const ey of eyeOffsets) {
                ctx.fillStyle = '#FFFFFF';
                ctx.beginPath();
                ctx.arc(7, ey, 4.9, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = 'rgba(15,23,42,0.22)';
                ctx.lineWidth = 1;
                ctx.stroke();

                // Pupil looking forward/target
                ctx.fillStyle = isOwner ? '#B45309' : '#0F172A';
                ctx.beginPath();
                ctx.arc(8.6, ey, 2.6, 0, Math.PI * 2);
                ctx.fill();

                // Tiny sparkle glint
                ctx.fillStyle = '#FFFFFF';
                ctx.beginPath();
                ctx.arc(9.4, ey - 0.9, 1, 0, Math.PI * 2);
                ctx.fill();
              }
            }
            ctx.restore();

            // Owner / Admin Cosmetic Crown floating above head
            if (isOwner) {
              drawCrownOnCanvas(ctx, head.x, head.y - 24, 19, 'gold');
            } else if (isAdmin) {
              drawCrownOnCanvas(ctx, head.x, head.y - 24, 18, 'silver');
            }

            // Rounded Nameplate Pill
            ctx.save();
            ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const labelY = isOwner || isAdmin ? head.y - 38 : head.y - 26;
            const tw = ctx.measureText(s.username).width + 14;
            ctx.fillStyle = isDark ? 'rgba(15,23,42,0.8)' : 'rgba(255,255,255,0.88)';
            ctx.beginPath();
            ctx.roundRect(head.x - tw / 2, labelY - 9, tw, 18, 9);
            ctx.fill();
            ctx.fillStyle = isOwner
              ? '#F59E0B'
              : isAdmin
              ? '#EC4899'
              : isDark
              ? '#F8FAFC'
              : '#0F172A';
            ctx.fillText(s.username, head.x, labelY);
            ctx.restore();
          }

          // Prune disconnected snakes
          for (const key of interpSnakesRef.current.keys()) {
            if (!seenIds.has(key)) interpSnakesRef.current.delete(key);
          }

          // 5. Render Food Burst & Boost Sparkle Particles
          const parts = particlesRef.current;
          for (let i = parts.length - 1; i >= 0; i--) {
            const p = parts[i];
            p.x += p.vx;
            p.y += p.vy;
            p.life += 1;
            const progress = p.life / p.maxLife;
            if (progress >= 1) {
              parts.splice(i, 1);
              continue;
            }
            ctx.save();
            ctx.globalAlpha = Math.max(0, p.alpha * (1 - progress));
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius * (1 - progress * 0.4), 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  if (!session || !currentRoom) return null;
  if (!snakeState) return <RoomSyncFallback gameTitle="Snake IO" />;

  const isStaff = session.role === 'owner' || session.role === 'admin';
  const isHost = currentRoom.hostSessionId === session.sessionId;
  const canControlMatch = isHost || isStaff;
  const mySnake = snakeState.snakes.find((s) => s.sessionId === session.sessionId) || null;
  const isSeatedPlayer = Boolean(mySnake);

  const canKickSnakePlayer = (p: SnakePlayerState) =>
    isStaff && p.role === 'player' && p.sessionId !== session.sessionId;

  const confirmKickAction = async () => {
    if (!confirmKickPlayer || kickBusy) return;
    setKickBusy(true);
    setKickError(null);
    try {
      await kickFromRoom(confirmKickPlayer.sessionId, currentRoom.roomId);
      setConfirmKickPlayer(null);
    } catch (err: any) {
      setKickError(err?.message || 'Unable to kick player right now.');
    } finally {
      setKickBusy(false);
    }
  };

  const copyInvite = () => {
    const link = buildRoomInviteLink(currentRoom);
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const sortedLeaderboard = useMemo(
    () =>
      [...snakeState.snakes].sort((a, b) => {
        if (a.alive !== b.alive) return a.alive ? -1 : 1;
        if (b.score !== a.score) return b.score - a.score;
        return b.segments.length - a.segments.length;
      }),
    [snakeState.snakes]
  );

  const openBoundaryLabel =
    snakeState.openBoundaryPair === 'left_right'
      ? 'Open Edges: Left ↔ Right'
      : 'Open Edges: Top ↕ Bottom';

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      {/* Arena Header Bar */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0F2F28] via-[#133D35] to-[#0E262C] border border-emerald-700/50 p-3.5 sm:p-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="font-display text-lg sm:text-2xl font-extrabold tracking-tight">
              Snake IO
            </h1>
            <span className="font-mono text-xs font-bold text-amber-300">
              Room {currentRoom.roomId}
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[11px] font-bold">
              {openBoundaryLabel}
            </span>
          </div>
          <p className="text-xs text-emerald-100/80 mt-0.5">
            {snakeState.snakes.filter((s) => s.alive).length}/{snakeState.snakes.length} Alive ·
            Desktop: Mouse / WASD + Click or Space to Boost · Mobile: Drag or Virtual Stick
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={copyInvite}
            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Invite'}</span>
          </button>

          {canControlMatch && snakeState.status === 'waiting' && (
            <button
              type="button"
              onClick={() => sendGameAction({ type: 'start_match' })}
              disabled={snakeState.snakes.length < 1}
              className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{snakeState.snakes.length < 2 ? 'Start Solo Match' : 'Start Arena'}</span>
            </button>
          )}

          {canControlMatch && snakeState.status === 'finished' && (
            <button
              type="button"
              onClick={() => sendGameAction({ type: 'reset_match' })}
              className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Play Again</span>
            </button>
          )}

          <button
            type="button"
            onClick={leaveRoom}
            className="px-3 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/35 border border-red-400/30 text-red-100 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Leave</span>
          </button>
        </div>
      </div>

      <RoomStatusBanners />

      {/* Live Player Stats Strip */}
      {isSeatedPlayer && mySnake && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Your Length</p>
            <p className="font-mono text-base font-extrabold text-emerald-600 dark:text-emerald-400">
              {mySnake.segments.length}
            </p>
          </div>
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Arena Score</p>
            <p className="font-mono text-base font-extrabold text-amber-600 dark:text-amber-400">
              {mySnake.score} pts
            </p>
          </div>
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Eliminations</p>
            <p className="font-mono text-base font-extrabold text-rose-600 dark:text-rose-400 flex items-center gap-1">
              <Flame className="w-3.5 h-3.5" />
              <span>{mySnake.kills}</span>
            </p>
          </div>
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              <span className="flex items-center gap-1">
                <Zap className="w-3 h-3 text-amber-500" />
                Boost Energy
              </span>
              <span className="font-mono">{mySnake.boostEnergy}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-100"
                style={{ width: `${mySnake.boostEnergy}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Main Arena Canvas + Side Roster / Leaderboard */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-5 items-start">
        <div className="space-y-4 min-w-0">
          <div className="relative rounded-2xl overflow-hidden border-2 border-emerald-500/30 dark:border-emerald-700/50 bg-slate-950 shadow-xl select-none">
            <canvas
              ref={canvasRef}
              onPointerMove={(e) => steerTowardCanvasPointer(e.clientX, e.clientY)}
              onPointerDown={(e) => {
                steerTowardCanvasPointer(e.clientX, e.clientY);
                if (e.pointerType === 'mouse' && e.button === 0) {
                  setBoostState(true);
                }
              }}
              onPointerUp={() => setBoostState(false)}
              onPointerCancel={() => setBoostState(false)}
              onPointerLeave={() => setBoostState(false)}
              className="w-full h-auto block aspect-[3/2] touch-none cursor-crosshair"
            />

            {/* Lobby Overlay */}
            {snakeState.status === 'waiting' && (
              <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs flex flex-col items-center justify-center p-4 sm:p-6 text-center text-white overflow-y-auto">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold mb-2">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Snake IO Battle Arena</span>
                </div>
                <h2 className="font-display text-xl sm:text-3xl font-extrabold">
                  Arena Lobby
                </h2>
                <p className="text-xs text-slate-200 mt-1.5 max-w-md leading-relaxed">
                  {canControlMatch
                    ? 'You can start the match whenever fighters are ready. Each round randomly opens either Left ↔ Right OR Top ↕ Bottom portals!'
                    : `Waiting for room host (${currentRoom.hostUsername}) to start the Snake IO match.`}
                </p>

                {canControlMatch && (
                  <button
                    type="button"
                    onClick={() => sendGameAction({ type: 'start_match' })}
                    disabled={snakeState.snakes.length < 1}
                    className="mt-4 px-6 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs sm:text-sm font-extrabold flex items-center gap-2 shadow-lg"
                  >
                    <Play className="w-4 h-4" />
                    <span>
                      {snakeState.snakes.length < 2 ? 'Start Solo Match' : 'Start Arena Match'}
                    </span>
                  </button>
                )}

                {mySnake && mySnake.role === 'player' && (
                  <div className="mt-5 space-y-2 max-w-lg">
                    <p className="text-xs font-semibold text-slate-200">
                      Pick Your Snake Character Style
                    </p>
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {NORMAL_SNAKE_SKINS.map((sk) => (
                        <button
                          key={sk.id}
                          type="button"
                          onClick={() => sendGameAction({ type: 'select_skin', skinId: sk.id })}
                          className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 transition-colors ${
                            mySnake.skinId === sk.id
                              ? 'border-amber-400 bg-amber-500/25 text-white'
                              : 'border-white/20 bg-white/10 text-slate-200 hover:bg-white/20'
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-full shrink-0 border border-white/40"
                            style={{ backgroundColor: sk.primary }}
                          />
                          <span>{sk.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Countdown Overlay */}
            {snakeState.status === 'countdown' && (
              <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px] flex flex-col items-center justify-center text-white p-4 text-center">
                <p className="text-xs uppercase tracking-widest text-cyan-300 font-bold mb-1">
                  {openBoundaryLabel}
                </p>
                <p className="text-xs uppercase tracking-widest text-amber-300 font-semibold">
                  Arena Launching
                </p>
                <p className="font-display text-6xl sm:text-7xl font-extrabold mt-1">
                  {snakeState.countdownSeconds}
                </p>
              </div>
            )}

            {/* KING OF THE ARENA Victory Overlay */}
            {snakeState.status === 'finished' && (
              <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-xs flex flex-col items-center justify-center p-5 text-center text-white overflow-y-auto">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-300 via-amber-400 to-amber-600 text-slate-950 flex items-center justify-center shadow-lg mb-2.5">
                  <Crown className="w-8 h-8" />
                </div>
                <p className="text-[11px] font-extrabold text-amber-300 uppercase tracking-widest">
                  {snakeState.soloMode ? 'Solo Run Complete' : 'KING OF THE ARENA'}
                </p>
                <h2 className="font-display text-2xl sm:text-4xl font-extrabold mt-1">
                  {snakeState.winnerUsername || 'Champion'}
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  {snakeState.soloMode
                    ? `Practice run finished in Room ${currentRoom.roomId}`
                    : `Last surviving snake in Room ${currentRoom.roomId}`}
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  {canControlMatch ? (
                    <button
                      type="button"
                      onClick={() => sendGameAction({ type: 'reset_match' })}
                      className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-extrabold flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Play Again</span>
                    </button>
                  ) : (
                    <span className="text-xs text-amber-200/90 font-semibold">
                      Waiting for {currentRoom.hostUsername} to restart match
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Mobile / Tablet Ergonomic Controls (Virtual Joystick + Hold-to-Boost, placed cleanly below arena) */}
          {isSeatedPlayer && (
            <div className="flex xl:hidden items-center justify-between gap-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-5 py-4 shadow-sm">
              <div className="flex items-center gap-3">
                <div
                  ref={joystickRef}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setJoyActive(true);
                    updateJoystickFromPointer(e.clientX, e.clientY);
                  }}
                  onPointerMove={(e) => {
                    if (joyActive) updateJoystickFromPointer(e.clientX, e.clientY);
                  }}
                  onPointerUp={() => {
                    setJoyActive(false);
                    setJoyKnob({ x: 0, y: 0 });
                  }}
                  onPointerCancel={() => {
                    setJoyActive(false);
                    setJoyKnob({ x: 0, y: 0 });
                  }}
                  className="relative w-28 h-28 rounded-full bg-slate-100 dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-700 touch-none flex items-center justify-center"
                >
                  <div
                    className="w-12 h-12 rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 shadow-lg border-2 border-white/70 pointer-events-none transition-transform duration-75"
                    style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
                  />
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  <p className="font-bold text-slate-800 dark:text-slate-200">Steer Stick</p>
                  <p className="text-[11px]">Drag to steer smoothly</p>
                </div>
              </div>

              <button
                type="button"
                onPointerDown={() => setBoostState(true)}
                onPointerUp={() => setBoostState(false)}
                onPointerCancel={() => setBoostState(false)}
                onPointerLeave={() => setBoostState(false)}
                className={`px-5 py-4 rounded-2xl font-extrabold text-xs flex flex-col items-center gap-1 border-2 touch-none select-none transition-all ${
                  boostHeld
                    ? 'bg-amber-400 border-amber-500 text-slate-950 scale-95 shadow-inner'
                    : 'bg-gradient-to-br from-amber-400 to-orange-500 border-amber-300 text-slate-950 shadow-md'
                }`}
              >
                <Zap className="w-5 h-5" />
                <span>HOLD BOOST</span>
              </button>
            </div>
          )}
        </div>

        {/* Side Leaderboard, Arena Fighters & Elimination Log */}
        <aside className="space-y-4 min-w-0">
          {/* Live Compact Leaderboard */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-extrabold flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" />
                <span>Live Leaderboard</span>
              </h2>
              <span className="text-[11px] font-mono text-slate-500">
                {snakeState.snakes.filter((s) => s.alive).length} alive
              </span>
            </div>

            <div className="space-y-2">
              {sortedLeaderboard.map((s, idx) => {
                const showKick = canKickSnakePlayer(s);
                return (
                  <div
                    key={s.sessionId}
                    className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                      s.alive
                        ? 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60'
                        : 'border-slate-100 dark:border-slate-800/50 opacity-60'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] font-bold text-amber-600 dark:text-amber-400 w-4 shrink-0">
                        #{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-bold truncate">
                          {s.username}
                          {s.sessionId === session.sessionId && (
                            <span className="ml-1 text-[10px] text-emerald-600 dark:text-emerald-400">
                              (You)
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono truncate">
                          <RoleInlineTag role={s.role} /> · Len {s.segments.length} · {s.score} pts
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!s.alive && (
                        <span className="text-[10px] font-semibold text-red-500">Out</span>
                      )}
                      {showKick && (
                        <button
                          type="button"
                          onClick={() => {
                            setKickError(null);
                            setConfirmKickPlayer(s);
                          }}
                          className="px-2 py-1 rounded-md bg-red-50 hover:bg-red-100 dark:bg-red-950/50 dark:hover:bg-red-900/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/70 text-[11px] font-semibold transition-colors"
                        >
                          Kick
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Boundary Rule & Eliminations */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-sm">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="font-display text-sm font-extrabold">Arena Boundaries &amp; Log</h3>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1">
              <p className="font-bold text-cyan-600 dark:text-cyan-400">{openBoundaryLabel}</p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                {snakeState.openBoundaryPair === 'left_right'
                  ? 'Slither through the Left & Right portals to wrap across the arena. Hitting Top or Bottom red barriers eliminates your snake.'
                  : 'Slither through the Top & Bottom portals to wrap across the arena. Hitting Left or Right red barriers eliminates your snake.'}
              </p>
            </div>

            {snakeState.eliminatedLog.length === 0 ? (
              <p className="text-xs text-slate-400">No eliminations yet this round.</p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs pr-1">
                {snakeState.eliminatedLog.map((item, idx) => (
                  <p key={idx} className="text-slate-600 dark:text-slate-300">
                    <span className="font-semibold">{item.username}</span>: {item.reason}
                  </p>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Owner/Admin Kick Player Confirmation Modal */}
      {confirmKickPlayer && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!kickBusy) setConfirmKickPlayer(null);
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800/70 flex items-center justify-center text-red-600 dark:text-red-400 shrink-0">
                  <ShieldAlert className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-base font-extrabold">Remove Player</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Room {currentRoom.roomId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={kickBusy}
                onClick={() => setConfirmKickPlayer(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Kick{' '}
              <span className="font-bold text-slate-900 dark:text-white">
                {confirmKickPlayer.username}
              </span>{' '}
              from this Snake IO room?
            </p>

            {kickError && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">
                {kickError}
              </p>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                disabled={kickBusy}
                onClick={() => setConfirmKickPlayer(null)}
                className="w-full sm:w-auto px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={kickBusy}
                onClick={confirmKickAction}
                className="w-full sm:w-auto px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold"
              >
                {kickBusy ? 'Removing...' : 'Confirm Kick'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
