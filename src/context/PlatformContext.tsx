import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  AwaisBoardGameState,
  ChessGameState,
  GameId,
  GlobalVictoryEvent,
  PlatformNotification,
  PlatformPublicStatus,
  PublicPlayerSession,
  RoomChatMessage,
  RoomEntryNotice,
  RoomSummary,
  SnakeArenaState,
  TicTacToeGameState,
} from '../shared/types';
import { soundFx } from '../utils/sound';

export type EntrancePath = '/play' | '/admin' | '/owner';

export type NavSection =
  | 'home'
  | 'games'
  | 'game-details'
  | 'friends'
  | 'profile'
  | 'leaderboards'
  | 'settings'
  | 'notifications'
  | 'owner-dashboard'
  | 'admin-dashboard';

export function normalizeEntrancePath(pathname: string): EntrancePath {
  const clean = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (clean === '/admin' || clean.startsWith('/admin/')) return '/admin';
  if (clean === '/owner' || clean.startsWith('/owner/')) return '/owner';
  return '/play';
}

export type GameStateSnapshotPayload =
  | { type: 'snake:state'; state: SnakeArenaState }
  | { type: 'board:state'; state: AwaisBoardGameState }
  | { type: 'chess:state'; state: ChessGameState }
  | { type: 'ttt:state'; state: TicTacToeGameState };

export function parseInviteInput(
  rawInput: string,
  explicitInviteToken?: string
): { roomId: string; inviteToken?: string } {
  const trimmed = rawInput.trim();
  let roomId = trimmed;
  let inviteToken = explicitInviteToken?.trim() || undefined;

  if (trimmed.includes('://') || trimmed.includes('room=')) {
    try {
      const url = new URL(
        trimmed.startsWith('http') ? trimmed : `https://awais.local/?${trimmed.replace(/^\?/, '')}`
      );
      const r = url.searchParams.get('room');
      const inv = url.searchParams.get('invite');
      if (r) roomId = r.trim();
      if (!inviteToken && inv) inviteToken = inv.trim();
    } catch {
      // fall through to colon / code parsing
    }
  }

  if (roomId.includes(':')) {
    const [codePart, ...rest] = roomId.split(':');
    roomId = codePart.trim();
    const tokenPart = rest.join(':').trim();
    if (!inviteToken && tokenPart) {
      inviteToken = tokenPart;
    }
  }

  return {
    roomId: roomId.toUpperCase(),
    inviteToken,
  };
}

interface PlatformContextValue {
  session: PublicPlayerSession | null;
  token: string | null;
  authInitialized: boolean;
  currentPath: EntrancePath;
  navigateTo: (path: EntrancePath) => void;
  platformStatus: PlatformPublicStatus | null;
  statusLoaded: boolean;
  statusError: string | null;
  activePlayers: PublicPlayerSession[];
  rooms: RoomSummary[];
  currentRoom: RoomSummary | null;
  roomChatMessages: RoomChatMessage[];
  snakeState: SnakeArenaState | null;
  boardState: AwaisBoardGameState | null;
  chessState: ChessGameState | null;
  tttState: TicTacToeGameState | null;
  victoryQueue: GlobalVictoryEvent[];
  entryNotices: RoomEntryNotice[];
  notifications: PlatformNotification[];
  wsConnected: boolean;
  kickedMessage: string | null;
  pendingInviteRoomCode: string | null;
  theme: 'dark' | 'light';
  soundEnabled: boolean;
  reducedMotion: boolean;
  activeNav: NavSection;
  selectedGameId: GameId;
  setActiveNav: (nav: NavSection) => void;
  openGameDetails: (gameId: GameId) => void;
  setTheme: (theme: 'dark' | 'light') => void;
  setSoundEnabled: (enabled: boolean) => void;
  setReducedMotion: (reduced: boolean) => void;
  clearKickedMessage: () => void;
  dismissVictoryEvent: (eventId: string) => void;
  dismissEntryNotice: (eventId: string) => void;
  clearNotifications: () => void;
  refreshStatus: () => Promise<void>;
  enterAsPlayer: (username: string, avatarId?: string) => Promise<void>;
  bootstrapOwner: (username: string, password: string) => Promise<void>;
  loginStaffPortal: (
    portal: 'admin' | 'owner',
    username: string,
    password: string
  ) => Promise<PublicPlayerSession>;
  loginOwner: (username: string, password: string) => Promise<void>;
  loginAdmin: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  createRoom: (gameId: GameId, isPrivate: boolean, maxPlayers?: number) => Promise<RoomSummary>;
  joinRoom: (
    roomIdOrInvite: string,
    inviteToken?: string,
    options?: { observe?: boolean }
  ) => Promise<RoomSummary>;
  leaveRoom: () => Promise<void>;
  syncCurrentRoom: () => Promise<void>;
  revokeRoomInvite: (roomId: string) => Promise<RoomSummary>;
  regenerateRoomInvite: (roomId: string) => Promise<RoomSummary>;
  sendGameAction: (payload: Record<string, any>) => void;
  sendRoomChat: (text: string) => void;
  kickFromPlatform: (targetSessionId: string) => Promise<void>;
  kickFromRoom: (targetSessionId: string, roomId: string) => Promise<void>;
  terminateRoom: (roomId: string) => Promise<void>;
  apiFetch: <T = any>(url: string, options?: RequestInit) => Promise<T>;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

export const PlatformProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(null);
  const [session, setSession] = useState<PublicPlayerSession | null>(null);
  const [authInitialized, setAuthInitialized] = useState<boolean>(false);
  const [currentPath, setCurrentPath] = useState<EntrancePath>(() => {
    const normalized = normalizeEntrancePath(window.location.pathname);
    if (window.location.pathname !== normalized) {
      window.history.replaceState(null, '', `${normalized}${window.location.search}`);
    }
    return normalized;
  });

  const [platformStatus, setPlatformStatus] = useState<PlatformPublicStatus | null>(null);
  const [statusLoaded, setStatusLoaded] = useState<boolean>(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [activePlayers, setActivePlayers] = useState<PublicPlayerSession[]>([]);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [currentRoom, setCurrentRoom] = useState<RoomSummary | null>(null);
  const [roomChatMessages, setRoomChatMessages] = useState<RoomChatMessage[]>([]);
  const [snakeState, setSnakeState] = useState<SnakeArenaState | null>(null);
  const [boardState, setBoardState] = useState<AwaisBoardGameState | null>(null);
  const [chessState, setChessState] = useState<ChessGameState | null>(null);
  const [tttState, setTttState] = useState<TicTacToeGameState | null>(null);
  const [victoryQueue, setVictoryQueue] = useState<GlobalVictoryEvent[]>([]);
  const [entryNotices, setEntryNotices] = useState<RoomEntryNotice[]>([]);
  const [notifications, setNotifications] = useState<PlatformNotification[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [kickedMessage, setKickedMessage] = useState<string | null>(null);
  const [pendingInvite, setPendingInvite] = useState<{ roomId: string; inviteToken?: string } | null>(
    () => {
      const params = new URLSearchParams(window.location.search);
      const room = params.get('room')?.trim().toUpperCase();
      if (!room) return null;
      const invite = params.get('invite')?.trim() || undefined;
      return { roomId: room, inviteToken: invite };
    }
  );
  const pendingInviteRoomCode = pendingInvite?.roomId || null;

  const [theme, setThemeState] = useState<'dark' | 'light'>(() => {
    const saved = window.localStorage.getItem('awais_theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => {
    return window.localStorage.getItem('awais_sound') !== 'false';
  });
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [activeNav, setActiveNav] = useState<NavSection>('home');
  const [selectedGameId, setSelectedGameId] = useState<GameId>('awais-world');

  const wsRef = useRef<WebSocket | null>(null);
  const currentRoomIdRef = useRef<string | null>(null);
  const wsRoomStateCounterRef = useRef<Map<string, number>>(new Map());
  const seenVictoryIds = useRef<Set<string>>(new Set());
  const seenEntryIds = useRef<Set<string>>(new Set());
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const reconnectAttemptRef = useRef<number>(0);
  const lastPongAtRef = useRef<number>(Date.now());
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const navigateTo = useCallback((targetPath: EntrancePath) => {
    const normalized = normalizeEntrancePath(targetPath);
    if (window.location.pathname !== normalized) {
      window.history.pushState(null, '', normalized);
    }
    setCurrentPath(normalized);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const normalized = normalizeEntrancePath(window.location.pathname);
      if (window.location.pathname !== normalized) {
        window.history.replaceState(null, '', `${normalized}${window.location.search}`);
      }
      setCurrentPath(normalized);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
    } else {
      root.classList.remove('dark');
      root.classList.add('light');
    }
    root.style.colorScheme = theme;
    window.localStorage.setItem('awais_theme', theme);
  }, [theme]);

  useEffect(() => {
    soundFx.enabled = soundEnabled;
    window.localStorage.setItem('awais_sound', String(soundEnabled));
  }, [soundEnabled]);

  const addNotification = useCallback((item: Omit<PlatformNotification, 'id' | 'timestamp'>) => {
    setNotifications((prev) => [
      {
        ...item,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        timestamp: Date.now(),
      },
      ...prev.slice(0, 49),
    ]);
  }, []);

  const clearAllGameStates = useCallback(() => {
    setSnakeState(null);
    setBoardState(null);
    setChessState(null);
    setTttState(null);
  }, []);

  const applyGameStateSnapshot = useCallback((snapshot?: GameStateSnapshotPayload | null) => {
    if (!snapshot) return;
    if (snapshot.type === 'snake:state') {
      setSnakeState(snapshot.state);
      setBoardState(null);
      setChessState(null);
      setTttState(null);
    } else if (snapshot.type === 'board:state') {
      setBoardState(snapshot.state);
      setSnakeState(null);
      setChessState(null);
      setTttState(null);
    } else if (snapshot.type === 'chess:state') {
      setChessState(snapshot.state);
      setSnakeState(null);
      setBoardState(null);
      setTttState(null);
    } else if (snapshot.type === 'ttt:state') {
      setTttState(snapshot.state);
      setSnakeState(null);
      setBoardState(null);
      setChessState(null);
    }
  }, []);

  const apiFetch = useCallback(
    async <T = any>(url: string, options: RequestInit = {}): Promise<T> => {
      const headers = new Headers(options.headers || {});
      headers.set('X-Requested-With', 'XMLHttpRequest');
      if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await fetch(url, {
        ...options,
        credentials: 'include',
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [token]
  );

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/platform/status', { credentials: 'include' });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setPlatformStatus(data);
        setStatusError(null);
      } else {
        setStatusError(
          typeof data?.error === 'string' && data.error
            ? data.error
            : `Unable to verify server status (${res.status}).`
        );
      }
    } catch {
      setStatusError('Unable to reach AWAIS WORLD server.');
    } finally {
      setStatusLoaded(true);
    }
  }, []);

  useEffect(() => {
    refreshStatus();
    const id = setInterval(refreshStatus, 8000);
    return () => clearInterval(id);
  }, [refreshStatus]);

  // Restore session across page refreshes via HttpOnly cookie
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/auth/me', {
          credentials: 'include',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        if (!active) return;
        if (res.ok) {
          const data = await res.json();
          if (data?.session) {
            const restored: PublicPlayerSession = data.session;
            setSession(restored);
            if (data.currentRoom) {
              currentRoomIdRef.current = data.currentRoom.roomId;
              setCurrentRoom(data.currentRoom);
              setRoomChatMessages(data.currentRoom.chatMessages || []);
              applyGameStateSnapshot(data.gameState);
            } else {
              currentRoomIdRef.current = null;
              setRoomChatMessages([]);
            }
            const pathNow = normalizeEntrancePath(window.location.pathname);
            if (restored.role === 'owner' && (pathNow === '/owner' || pathNow === '/admin')) {
              setActiveNav('owner-dashboard');
            } else if (restored.role === 'admin' && pathNow === '/admin') {
              setActiveNav('admin-dashboard');
            } else if (data.currentRoom) {
              setActiveNav('games');
            }
          }
        }
      } catch {
        // Not signed in yet
      } finally {
        if (active) setAuthInitialized(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [applyGameStateSnapshot]);

  // Automatically direct Owner to Owner Dashboard if opening /admin while authenticated
  useEffect(() => {
    if (!session) return;
    if (session.role === 'owner' && (currentPath === '/owner' || currentPath === '/admin')) {
      setActiveNav((prev) => (prev === 'home' || prev === 'admin-dashboard' ? 'owner-dashboard' : prev));
    } else if (session.role === 'admin' && currentPath === '/admin') {
      setActiveNav((prev) => (prev === 'home' || prev === 'owner-dashboard' ? 'admin-dashboard' : prev));
    }
  }, [currentPath, session?.role]);

  // WebSocket Connection Management (uses in-memory token or HttpOnly cookie on same-origin upgrade)
  const sessionId = session?.sessionId || null;
  useEffect(() => {
    if (!sessionId) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    let cancelled = false;

    const scheduleReconnect = (connectFn: () => void) => {
      if (cancelled) return;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      const attempt = reconnectAttemptRef.current;
      reconnectAttemptRef.current = Math.min(attempt + 1, 5);
      const baseMs = Math.min(15_000, 1000 * Math.pow(2, attempt));
      const jitterMs = Math.floor(Math.random() * 400);
      reconnectTimer.current = setTimeout(connectFn, baseMs + jitterMs);
    };

    const connect = () => {
      if (cancelled) return;
      if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
        return;
      }
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const qs = token ? `?token=${encodeURIComponent(token)}` : '';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws${qs}`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        const wasReconnect = reconnectAttemptRef.current > 0;
        reconnectAttemptRef.current = 0;
        lastPongAtRef.current = Date.now();
        setWsConnected(true);
        if (wasReconnect && currentRoomIdRef.current) {
          void fetch('/api/rooms/current', {
            credentials: 'include',
            headers: {
              'X-Requested-With': 'XMLHttpRequest',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
              if (cancelled || !data) return;
              if (data.room) {
                currentRoomIdRef.current = data.room.roomId;
                setCurrentRoom(data.room);
                if (Array.isArray(data.room.chatMessages)) {
                  setRoomChatMessages(data.room.chatMessages);
                }
                applyGameStateSnapshot(data.gameState);
              }
            })
            .catch(() => {});
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          lastPongAtRef.current = Date.now();

          if (msg.type === 'pong') {
            return;
          }

          // Deduplicate non-streaming Pub/Sub events using eventId
          if (
            typeof msg.eventId === 'string' &&
            msg.type !== 'snake:state' &&
            msg.type !== 'platform:presence' &&
            msg.type !== 'platform:rooms'
          ) {
            if (seenEventIdsRef.current.has(msg.eventId)) {
              return;
            }
            seenEventIdsRef.current.add(msg.eventId);
            if (seenEventIdsRef.current.size > 500) {
              const first = seenEventIdsRef.current.values().next().value;
              if (first) seenEventIdsRef.current.delete(first);
            }
          }

          switch (msg.type) {
            case 'ws:welcome': {
              const p = msg.payload;
              setSession(p.session);
              setActivePlayers(p.players || []);
              setRooms(p.rooms || []);
              if (!p.session?.currentRoomId) {
                currentRoomIdRef.current = null;
                setCurrentRoom(null);
                setRoomChatMessages([]);
                clearAllGameStates();
              } else {
                currentRoomIdRef.current = p.session.currentRoomId;
              }
              if (p.config) {
                setPlatformStatus((prev) => ({
                  ...(prev || {}),
                  activeUsers: p.activeUsers,
                  globalLimit: p.globalLimit,
                  isFull: p.isFull,
                  ownerConfigured: p.config.ownerConfigured,
                  ownerEnvManaged: p.config.ownerEnvManaged ?? prev?.ownerEnvManaged,
                  adminConfigured: p.config.adminConfigured,
                  adminEnvManaged: p.config.adminEnvManaged ?? prev?.adminEnvManaged,
                  maintenanceMode: p.config.maintenanceMode,
                  allowPrivateRooms: p.config.allowPrivateRooms,
                  announcementBanner: p.config.announcementBanner,
                  gameAvailability: p.config.gameAvailability,
                }));
              }
              break;
            }
            case 'platform:presence': {
              const p = msg.payload;
              setActivePlayers(p.players || []);
              setPlatformStatus((prev) =>
                prev
                  ? {
                      ...prev,
                      activeUsers: p.activeUsers,
                      globalLimit: p.globalLimit,
                      isFull: p.isFull,
                    }
                  : prev
              );
              break;
            }
            case 'platform:rooms': {
              setRooms(msg.payload || []);
              break;
            }
            case 'platform:config': {
              const cfg = msg.payload;
              setPlatformStatus((prev) =>
                prev
                  ? {
                      ...prev,
                      globalLimit: cfg.globalPlayerLimit,
                      maintenanceMode: cfg.maintenanceMode,
                      allowPrivateRooms: cfg.allowPrivateRooms,
                      announcementBanner: cfg.announcementBanner,
                      gameAvailability: cfg.gameAvailability,
                    }
                  : prev
              );
              break;
            }
            case 'room:updated': {
              const room: RoomSummary = msg.payload;
              if (
                currentRoomIdRef.current &&
                room.roomId !== currentRoomIdRef.current
              ) {
                break;
              }
              currentRoomIdRef.current = room.roomId;
              setCurrentRoom(room);
              if (Array.isArray(room.chatMessages)) {
                setRoomChatMessages(room.chatMessages);
              }
              setSession((prev) =>
                prev ? { ...prev, currentRoomId: room.roomId, currentGameId: room.gameId } : prev
              );
              break;
            }
            case 'room:chat': {
              const chatMsg = msg.payload as RoomChatMessage;
              if (!chatMsg || (currentRoomIdRef.current && chatMsg.roomId !== currentRoomIdRef.current)) {
                break;
              }
              setRoomChatMessages((prev) => {
                if (prev.some((m) => m.id === chatMsg.id)) return prev;
                return [...prev.slice(-79), chatMsg];
              });
              break;
            }
            case 'snake:state': {
              const st = msg.payload as SnakeArenaState;
              if (currentRoomIdRef.current && st.roomId !== currentRoomIdRef.current) break;
              wsRoomStateCounterRef.current.set(
                st.roomId,
                (wsRoomStateCounterRef.current.get(st.roomId) || 0) + 1
              );
              setSnakeState(st);
              break;
            }
            case 'board:state': {
              const st = msg.payload as AwaisBoardGameState;
              if (currentRoomIdRef.current && st.roomId !== currentRoomIdRef.current) break;
              wsRoomStateCounterRef.current.set(
                st.roomId,
                (wsRoomStateCounterRef.current.get(st.roomId) || 0) + 1
              );
              setBoardState(st);
              break;
            }
            case 'chess:state': {
              const st = msg.payload as ChessGameState;
              if (currentRoomIdRef.current && st.roomId !== currentRoomIdRef.current) break;
              wsRoomStateCounterRef.current.set(
                st.roomId,
                (wsRoomStateCounterRef.current.get(st.roomId) || 0) + 1
              );
              setChessState(st);
              break;
            }
            case 'ttt:state': {
              const st = msg.payload as TicTacToeGameState;
              if (currentRoomIdRef.current && st.roomId !== currentRoomIdRef.current) break;
              wsRoomStateCounterRef.current.set(
                st.roomId,
                (wsRoomStateCounterRef.current.get(st.roomId) || 0) + 1
              );
              setTttState(st);
              break;
            }
            case 'room:staff_entry': {
              const notice: RoomEntryNotice = msg.payload;
              if (!seenEntryIds.current.has(notice.eventId)) {
                seenEntryIds.current.add(notice.eventId);
                setEntryNotices((prev) => [...prev, notice]);
                soundFx.playAlert();
                addNotification({
                  type: 'entry',
                  title: notice.headline,
                  message: notice.subline || `${notice.username} entered room ${notice.roomId}.`,
                });
              }
              break;
            }
            case 'platform:victory': {
              const victory: GlobalVictoryEvent = msg.payload;
              if (!seenVictoryIds.current.has(victory.eventId)) {
                seenVictoryIds.current.add(victory.eventId);
                setVictoryQueue((prev) => [...prev, victory]);
                if (victory.variant !== 'standard_win') {
                  soundFx.playRoyalVictory();
                } else {
                  soundFx.playCoin();
                }
                addNotification({
                  type: 'victory',
                  title: victory.title,
                  message: `${victory.winnerUsername} won ${victory.gameName}.`,
                });
              }
              break;
            }
            case 'room:kicked': {
              const reason = msg.payload?.reason || 'You were removed from the room.';
              currentRoomIdRef.current = null;
              setCurrentRoom(null);
              setRoomChatMessages([]);
              clearAllGameStates();
              setSession((prev) =>
                prev ? { ...prev, currentRoomId: null, currentGameId: null } : prev
              );
              addNotification({
                type: 'moderation',
                title: 'Removed From Room',
                message: reason,
              });
              setKickedMessage(reason);
              break;
            }
            case 'room:terminated': {
              const reason = msg.payload?.reason || 'This game room was terminated by staff.';
              currentRoomIdRef.current = null;
              setCurrentRoom(null);
              setRoomChatMessages([]);
              clearAllGameStates();
              setSession((prev) =>
                prev ? { ...prev, currentRoomId: null, currentGameId: null } : prev
              );
              addNotification({
                type: 'moderation',
                title: 'Room Terminated',
                message: reason,
              });
              setKickedMessage(reason);
              break;
            }
            case 'session:terminated': {
              const reason = msg.payload?.reason || 'Your session was terminated.';
              currentRoomIdRef.current = null;
              setToken(null);
              setSession(null);
              setCurrentRoom(null);
              setRoomChatMessages([]);
              clearAllGameStates();
              setKickedMessage(reason);
              break;
            }
            case 'ws:error': {
              addNotification({
                type: 'warning',
                title: 'Action Notice',
                message: msg.payload?.message || 'Action rejected by server.',
              });
              break;
            }
            default:
              break;
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = (event) => {
        setWsConnected(false);
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (cancelled || !sessionId) return;

        // Do not loop reconnecting if superseded by newer tab or rejected/terminated permanently
        if (event.code === 4000 || event.code === 4003) {
          return;
        }
        if (event.code === 4001) {
          const reason = event.reason || '';
          if (reason.includes('Superseded')) {
            addNotification({
              type: 'warning',
              title: 'Session Active Elsewhere',
              message: 'This session is now connected in a newer browser tab.',
            });
            return;
          }
          currentRoomIdRef.current = null;
          setToken(null);
          setSession(null);
          setCurrentRoom(null);
          setRoomChatMessages([]);
          clearAllGameStates();
          setKickedMessage('Your session expired. Please enter AWAIS WORLD again.');
          return;
        }

        scheduleReconnect(connect);
      };

      ws.onerror = () => {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          try {
            ws.close();
          } catch {
            // ignore
          }
        }
      };
    };

    connect();

    const pingId = setInterval(() => {
      const activeWs = wsRef.current;
      if (!activeWs) return;
      if (Date.now() - lastPongAtRef.current > 45_000) {
        try {
          activeWs.close(4002, 'Heartbeat timeout');
        } catch {
          // ignore
        }
        return;
      }
      if (activeWs.readyState === WebSocket.OPEN) {
        activeWs.send(JSON.stringify({ type: 'ping' }));
      }
    }, 20000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !cancelled && sessionId) {
        if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
          reconnectAttemptRef.current = 0;
          connect();
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      clearInterval(pingId);
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [sessionId, token, addNotification, applyGameStateSnapshot, clearAllGameStates]);

  const joinRoomWithToken = useCallback(
    async (
      authToken: string | null,
      roomId: string,
      inviteToken?: string,
      options?: { observe?: boolean }
    ) => {
      clearAllGameStates();
      currentRoomIdRef.current = roomId;
      const countBefore = wsRoomStateCounterRef.current.get(roomId) || 0;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/join`, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          inviteToken: inviteToken || undefined,
          observe: Boolean(options?.observe),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        currentRoomIdRef.current = null;
        throw new Error(data.error || 'Unable to join room.');
      }
      if (data.room) {
        currentRoomIdRef.current = data.room.roomId;
        setCurrentRoom(data.room);
        setRoomChatMessages(data.room.chatMessages || []);
        const countAfter = wsRoomStateCounterRef.current.get(data.room.roomId) || 0;
        if (countAfter === countBefore) {
          applyGameStateSnapshot(data.gameState);
        }
        setSession((prev) =>
          prev
            ? { ...prev, currentRoomId: data.room.roomId, currentGameId: data.room.gameId }
            : prev
        );
        setActiveNav('games');
      }
      return data.room as RoomSummary;
    },
    [applyGameStateSnapshot, clearAllGameStates]
  );

  const enterAsPlayer = async (username: string, avatarId?: string) => {
    const res = await fetch('/api/auth/enter-player', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ username, avatarId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Unable to join platform.');
    if (currentPath !== '/play') {
      navigateTo('/play');
    }
    setToken(data.token);
    setSession(data.session);
    setKickedMessage(null);
    setActiveNav('home');
    if (pendingInvite) {
      try {
        await joinRoomWithToken(data.token, pendingInvite.roomId, pendingInvite.inviteToken);
      } catch (err: any) {
        addNotification({
          type: 'warning',
          title: `Could Not Join Room ${pendingInvite.roomId}`,
          message: err?.message || 'Private invite is invalid, expired, or revoked.',
        });
      } finally {
        setPendingInvite(null);
        if (window.location.search) {
          window.history.replaceState(null, '', window.location.pathname);
        }
      }
    }
  };

  const bootstrapOwner = async (username: string, password: string) => {
    const res = await fetch('/api/auth/bootstrap-owner', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Owner setup failed.');
    if (currentPath !== '/owner') {
      navigateTo('/owner');
    }
    setToken(data.token);
    setSession(data.session);
    setKickedMessage(null);
    setActiveNav('owner-dashboard');
    await refreshStatus();
  };

  const loginStaffPortal = async (
    portal: 'admin' | 'owner',
    username: string,
    password: string
  ): Promise<PublicPlayerSession> => {
    const res = await fetch('/api/auth/login-staff', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ portal, username, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Invalid credentials.');

    const verifiedSession: PublicPlayerSession = data.session;
    setToken(data.token);
    setSession(verifiedSession);
    setKickedMessage(null);

    if (verifiedSession.role === 'owner') {
      if (currentPath !== '/owner' && currentPath !== '/admin') {
        navigateTo('/owner');
      }
      setActiveNav('owner-dashboard');
    } else if (verifiedSession.role === 'admin') {
      if (currentPath !== '/admin') {
        navigateTo('/admin');
      }
      setActiveNav('admin-dashboard');
    } else {
      if (currentPath !== '/play') {
        navigateTo('/play');
      }
      setActiveNav('home');
    }

    return verifiedSession;
  };

  const loginOwner = async (username: string, password: string) => {
    await loginStaffPortal('owner', username, password);
  };

  const loginAdmin = async (username: string, password: string) => {
    await loginStaffPortal('admin', username, password);
  };

  const logout = async () => {
    if (session || token) {
      const headers: Record<string, string> = {
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers,
      }).catch(() => {});
    }
    currentRoomIdRef.current = null;
    wsRoomStateCounterRef.current.clear();
    setToken(null);
    setSession(null);
    setCurrentRoom(null);
    setRoomChatMessages([]);
    clearAllGameStates();
    setActiveNav('home');
    await refreshStatus();
  };

  const createRoom = async (gameId: GameId, isPrivate: boolean, maxPlayers?: number) => {
    clearAllGameStates();
    setRoomChatMessages([]);
    currentRoomIdRef.current = null;
    const data = await apiFetch<{ room: RoomSummary; gameState?: GameStateSnapshotPayload | null }>(
      '/api/rooms',
      {
        method: 'POST',
        body: JSON.stringify({ gameId, isPrivate, maxPlayers }),
      }
    );
    currentRoomIdRef.current = data.room.roomId;
    setCurrentRoom(data.room);
    setRoomChatMessages(data.room.chatMessages || []);
    if ((wsRoomStateCounterRef.current.get(data.room.roomId) || 0) === 0) {
      applyGameStateSnapshot(data.gameState);
    }
    setSession((prev) =>
      prev ? { ...prev, currentRoomId: data.room.roomId, currentGameId: data.room.gameId } : prev
    );
    setActiveNav('games');
    return data.room;
  };

  const joinRoom = async (
    roomIdOrInvite: string,
    inviteToken?: string,
    options?: { observe?: boolean }
  ) => {
    const parsed = parseInviteInput(roomIdOrInvite, inviteToken);
    if (!parsed.roomId) {
      throw new Error('Please enter a valid room code.');
    }
    clearAllGameStates();
    setRoomChatMessages([]);
    currentRoomIdRef.current = parsed.roomId;
    const countBefore = wsRoomStateCounterRef.current.get(parsed.roomId) || 0;
    let data: { room: RoomSummary; gameState?: GameStateSnapshotPayload | null };
    try {
      data = await apiFetch<{ room: RoomSummary; gameState?: GameStateSnapshotPayload | null }>(
        `/api/rooms/${encodeURIComponent(parsed.roomId)}/join`,
        {
          method: 'POST',
          body: JSON.stringify({
            inviteToken: parsed.inviteToken || undefined,
            observe: Boolean(options?.observe),
          }),
        }
      );
    } catch (err) {
      currentRoomIdRef.current = null;
      throw err;
    }
    currentRoomIdRef.current = data.room.roomId;
    setCurrentRoom(data.room);
    setRoomChatMessages(data.room.chatMessages || []);
    const countAfter = wsRoomStateCounterRef.current.get(data.room.roomId) || 0;
    if (countAfter === countBefore) {
      applyGameStateSnapshot(data.gameState);
    }
    setSession((prev) =>
      prev ? { ...prev, currentRoomId: data.room.roomId, currentGameId: data.room.gameId } : prev
    );
    setActiveNav('games');
    return data.room;
  };

  const syncCurrentRoom = useCallback(async () => {
    const prevRoomId = currentRoomIdRef.current;
    const countBefore = prevRoomId ? wsRoomStateCounterRef.current.get(prevRoomId) || 0 : 0;
    const data = await apiFetch<{
      room: RoomSummary | null;
      gameState?: GameStateSnapshotPayload | null;
    }>('/api/rooms/current');
    if (data.room) {
      currentRoomIdRef.current = data.room.roomId;
      setCurrentRoom(data.room);
      if (Array.isArray(data.room.chatMessages)) {
        setRoomChatMessages(data.room.chatMessages);
      }
      const countAfter = wsRoomStateCounterRef.current.get(data.room.roomId) || 0;
      const baseline = prevRoomId === data.room.roomId ? countBefore : 0;
      if (countAfter === baseline) {
        applyGameStateSnapshot(data.gameState);
      }
    } else {
      currentRoomIdRef.current = null;
      setCurrentRoom(null);
      setRoomChatMessages([]);
      clearAllGameStates();
    }
  }, [apiFetch, applyGameStateSnapshot, clearAllGameStates]);

  const revokeRoomInvite = async (roomId: string) => {
    const data = await apiFetch<{ room: RoomSummary }>(
      `/api/rooms/${encodeURIComponent(roomId)}/invite/revoke`,
      { method: 'POST' }
    );
    setCurrentRoom(data.room);
    return data.room;
  };

  const regenerateRoomInvite = async (roomId: string) => {
    const data = await apiFetch<{ room: RoomSummary }>(
      `/api/rooms/${encodeURIComponent(roomId)}/invite/regenerate`,
      { method: 'POST' }
    );
    setCurrentRoom(data.room);
    return data.room;
  };

  const leaveRoom = async () => {
    const oldRoomId = currentRoomIdRef.current;
    currentRoomIdRef.current = null;
    if (oldRoomId) {
      wsRoomStateCounterRef.current.delete(oldRoomId);
    }
    await apiFetch('/api/rooms/leave', { method: 'POST' }).catch(() => {});
    setCurrentRoom(null);
    setRoomChatMessages([]);
    clearAllGameStates();
    setSession((prev) =>
      prev ? { ...prev, currentRoomId: null, currentGameId: null } : prev
    );
  };

  const sendGameAction = (payload: Record<string, any>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'game:action', payload }));
    }
  };

  const sendRoomChat = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'room:chat', payload: { text: clean } }));
    }
  };

  const kickFromPlatform = async (targetSessionId: string) => {
    await apiFetch('/api/moderation/kick-platform', {
      method: 'POST',
      body: JSON.stringify({ targetSessionId }),
    });
  };

  const kickFromRoom = async (targetSessionId: string, roomId: string) => {
    await apiFetch('/api/moderation/kick-room', {
      method: 'POST',
      body: JSON.stringify({ targetSessionId, roomId }),
    });
  };

  const terminateRoom = async (roomId: string) => {
    await apiFetch('/api/moderation/terminate-room', {
      method: 'POST',
      body: JSON.stringify({ roomId }),
    });
  };

  const openGameDetails = (gameId: GameId) => {
    setSelectedGameId(gameId);
    setActiveNav('game-details');
  };

  const dismissVictoryEvent = useCallback((eventId: string) => {
    setVictoryQueue((prev) => prev.filter((v) => v.eventId !== eventId));
  }, []);

  const dismissEntryNotice = useCallback((eventId: string) => {
    setEntryNotices((prev) => prev.filter((n) => n.eventId !== eventId));
  }, []);

  return (
    <PlatformContext.Provider
      value={{
        session,
        token,
        authInitialized,
        currentPath,
        navigateTo,
        platformStatus,
        statusLoaded,
        statusError,
        activePlayers,
        rooms,
        currentRoom,
        roomChatMessages,
        snakeState,
        boardState,
        chessState,
        tttState,
        victoryQueue,
        entryNotices,
        notifications,
        wsConnected,
        kickedMessage,
        pendingInviteRoomCode,
        theme,
        soundEnabled,
        reducedMotion,
        activeNav,
        selectedGameId,
        setActiveNav,
        openGameDetails,
        setTheme: setThemeState,
        setSoundEnabled: setSoundEnabledState,
        setReducedMotion,
        clearKickedMessage: () => setKickedMessage(null),
        dismissVictoryEvent,
        dismissEntryNotice,
        clearNotifications: () => setNotifications([]),
        refreshStatus,
        enterAsPlayer,
        bootstrapOwner,
        loginStaffPortal,
        loginOwner,
        loginAdmin,
        logout,
        createRoom,
        joinRoom,
        leaveRoom,
        syncCurrentRoom,
        revokeRoomInvite,
        regenerateRoomInvite,
        sendGameAction,
        sendRoomChat,
        kickFromPlatform,
        kickFromRoom,
        terminateRoom,
        apiFetch,
      }}
    >
      {children}
    </PlatformContext.Provider>
  );
};

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error('usePlatform must be used within PlatformProvider');
  return ctx;
}
