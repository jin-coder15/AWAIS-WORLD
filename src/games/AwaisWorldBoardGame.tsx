import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Dices,
  LogOut,
  MessageSquare,
  RotateCcw,
  Settings,
  ShieldAlert,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { AWAIS_BOARD_SPACES } from '../shared/awaisBoardData';
import { BoardPlayerState, BoardSpaceDefinition } from '../shared/types';
import {
  buildRoomInviteLink,
  RoomStatusBanners,
  RoomSyncFallback,
} from '../components/RoomControlBanner';
import { BoardSpaceTile } from '../components/board/BoardSpaceTile';
import {
  BoardCenterArena,
  BoardMobileActionDeck,
} from '../components/board/BoardCenterArena';
import { PropertyDetailsModal } from '../components/board/PropertyDetailsModal';
import { MatchVictoryScreen } from '../components/board/MatchVictoryScreen';
import { MonopolyLeftPanel } from '../components/board/MonopolyLeftPanel';
import { MonopolyRightPanel } from '../components/board/MonopolyRightPanel';
import { TradeBuilderModal } from '../components/board/TradeBuilderModal';
import { RoomSettingsModal } from '../components/board/RoomSettingsModal';
import { soundFx } from '../utils/sound';

type BoardZoomLevel = 'fit' | '1.25x' | '1.6x';
type MobileSectionTab = 'board_panel' | 'room_chat';

export const AwaisWorldBoardGame: React.FC = () => {
  const {
    session,
    currentRoom,
    roomChatMessages,
    boardState,
    leaveRoom,
    sendGameAction,
    sendRoomChat,
    kickFromRoom,
    revokeRoomInvite,
    regenerateRoomInvite,
    terminateRoom,
  } = usePlatform();

  const [copied, setCopied] = useState(false);
  const [selectedSpace, setSelectedSpace] = useState<BoardSpaceDefinition | null>(null);
  const [boardZoom, setBoardZoom] = useState<BoardZoomLevel>('fit');
  const [showTradeModal, setShowTradeModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileSectionTab>('board_panel');

  // Owner/Admin Kick Confirmation Modal State
  const [confirmKickPlayer, setConfirmKickPlayer] = useState<BoardPlayerState | null>(null);
  const [kickBusy, setKickBusy] = useState(false);
  const [kickError, setKickError] = useState<string | null>(null);

  // Viewport width for scaling central 3D white dice crisply inside 320px+ phones
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024
  );

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // 3D Dice tumble state synced with authoritative server rolls
  const [diceRolling, setDiceRolling] = useState(false);
  const [rollNonce, setRollNonce] = useState(0);
  const prevTotalRollsRef = useRef<number>(0);
  const diceStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Step-by-step animated token positions synced with server positions
  const [displayPositions, setDisplayPositions] = useState<Record<string, number>>({});
  const [hoppingSessionId, setHoppingSessionId] = useState<string | null>(null);
  const [movementStatus, setMovementStatus] = useState<string | null>(null);
  const serverPositionsRef = useRef<Record<string, number>>({});
  const stepIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Track server rolls so all clients see the 3D dice tumble and settle on exact server values
  useEffect(() => {
    const totalRolls = boardState?.matchStats?.totalRolls ?? 0;
    if (totalRolls > prevTotalRollsRef.current) {
      prevTotalRollsRef.current = totalRolls;
      setRollNonce((n) => n + 1);
      setDiceRolling(true);
      soundFx.playDice();
      if (diceStopTimerRef.current) clearTimeout(diceStopTimerRef.current);
      diceStopTimerRef.current = setTimeout(() => {
        setDiceRolling(false);
      }, 650);
    } else if (totalRolls === 0) {
      prevTotalRollsRef.current = 0;
      setDiceRolling(false);
    }
  }, [boardState?.matchStats?.totalRolls]);

  // Animate step-by-step token hops when server positions advance
  useEffect(() => {
    if (!boardState) return;
    const players = boardState.players;

    if (boardState.status === 'waiting') {
      if (stepIntervalRef.current) {
        clearInterval(stepIntervalRef.current);
        stepIntervalRef.current = null;
      }
      const resetMap: Record<string, number> = {};
      for (const p of players) resetMap[p.sessionId] = p.position;
      serverPositionsRef.current = resetMap;
      setDisplayPositions(resetMap);
      setHoppingSessionId(null);
      setMovementStatus(null);
      return;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let movedPlayer: BoardPlayerState | null = null;
    let fromPos = 0;

    for (const p of players) {
      const prev = serverPositionsRef.current[p.sessionId];
      if (prev === undefined) {
        serverPositionsRef.current[p.sessionId] = p.position;
        setDisplayPositions((d) => ({ ...d, [p.sessionId]: p.position }));
      } else if (prev !== p.position) {
        movedPlayer = p;
        fromPos = prev;
        serverPositionsRef.current[p.sessionId] = p.position;
      }
    }

    if (!movedPlayer) return;

    const targetPos = movedPlayer.position;
    const targetSid = movedPlayer.sessionId;
    const targetName = movedPlayer.username;
    const destSpace = AWAIS_BOARD_SPACES[targetPos];
    const forwardDist = (targetPos - fromPos + 40) % 40;

    if (stepIntervalRef.current) {
      clearInterval(stepIntervalRef.current);
      stepIntervalRef.current = null;
    }

    if (reducedMotion || movedPlayer.inJail || forwardDist === 0 || forwardDist > 12) {
      setDisplayPositions((d) => ({ ...d, [targetSid]: targetPos }));
      setHoppingSessionId(null);
      setMovementStatus(
        movedPlayer.inJail
          ? `${targetName} sent to Jail`
          : `${targetName} → ${destSpace?.name || 'Space'}`
      );
      return;
    }

    let step = 0;
    setHoppingSessionId(targetSid);
    setMovementStatus(`${targetName} moving ${forwardDist} spaces → ${destSpace?.name || ''}`);

    stepIntervalRef.current = setInterval(() => {
      step += 1;
      const nextSpaceIdx = (fromPos + step) % 40;
      setDisplayPositions((d) => ({ ...d, [targetSid]: nextSpaceIdx }));
      if (step >= forwardDist) {
        if (stepIntervalRef.current) {
          clearInterval(stepIntervalRef.current);
          stepIntervalRef.current = null;
        }
        setHoppingSessionId(null);
        setMovementStatus(`${targetName} landed on ${destSpace?.name || ''}`);
      }
    }, 115);
  }, [boardState]);

  useEffect(() => {
    return () => {
      if (diceStopTimerRef.current) clearTimeout(diceStopTimerRef.current);
      if (stepIntervalRef.current) clearInterval(stepIntervalRef.current);
    };
  }, []);

  const playersById = useMemo(() => {
    const map = new Map<string, BoardPlayerState>();
    for (const p of boardState?.players || []) {
      map.set(p.sessionId, p);
    }
    return map;
  }, [boardState?.players]);

  if (!session || !currentRoom) return null;
  if (!boardState) return <RoomSyncFallback gameTitle="AWAIS WORLD" />;

  const isHost = currentRoom.hostSessionId === session.sessionId;
  const isStaff = session.role === 'owner' || session.role === 'admin';
  const myPlayer = playersById.get(session.sessionId) || null;
  const currentTurnSid = boardState.turnOrder[boardState.currentTurnIndex];
  const currentTurnPlayer = currentTurnSid ? playersById.get(currentTurnSid) || null : null;
  const isMyTurn = boardState.status === 'playing' && currentTurnSid === session.sessionId;

  const canKickMonopolyPlayer = (p: BoardPlayerState) =>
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

  const handleAction = (payload: Record<string, any>, fx?: 'coin' | 'tap') => {
    if (fx === 'coin') soundFx.playCoin();
    else if (fx === 'tap') soundFx.playTap();
    sendGameAction(payload);
  };

  const handleRollDiceClick = () => {
    if (diceRolling) return;
    setRollNonce((n) => n + 1);
    setDiceRolling(true);
    soundFx.playDice();
    sendGameAction({ type: 'roll_dice' });
    if (diceStopTimerRef.current) clearTimeout(diceStopTimerRef.current);
    diceStopTimerRef.current = setTimeout(() => {
      setDiceRolling(false);
    }, 680);
  };

  const copyInvite = () => {
    const link = buildRoomInviteLink(currentRoom);
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const selectedSpaceProp = selectedSpace ? boardState.properties[selectedSpace.index] : undefined;
  const selectedSpaceOwner = selectedSpaceProp?.ownerSessionId
    ? playersById.get(selectedSpaceProp.ownerSessionId) || null
    : null;
  const canManageSelectedSpace = Boolean(
    selectedSpace &&
      selectedSpaceProp?.ownerSessionId === session.sessionId &&
      boardState.status === 'playing'
  );

  // In 'fit' mode, all 40 spaces fit cleanly within mobile viewports (320px+) without horizontal scrolling
  const zoomWidthClass =
    boardZoom === '1.6x'
      ? 'w-[160%] min-w-[720px]'
      : boardZoom === '1.25x'
      ? 'w-[125%] min-w-[600px]'
      : 'w-full';

  const responsiveDiceSize =
    boardZoom !== 'fit'
      ? 72
      : viewportWidth < 400
      ? 36
      : viewportWidth < 640
      ? 48
      : viewportWidth < 768
      ? 58
      : 74;

  const canRollQuick =
    isMyTurn &&
    (boardState.turnPhase === 'roll' ||
      (boardState.turnPhase === 'end_turn' &&
        boardState.rolledDoublesThisTurn &&
        !myPlayer?.inJail));
  const canEndQuick = isMyTurn && boardState.turnPhase === 'end_turn';

  return (
    <div className="space-y-3.5 pb-20 lg:pb-6 min-w-0 max-w-full">
      {/* Compact Tabletop Header Bar */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0F382B] via-[#134636] to-[#0E3126] border border-[#24664F] px-3.5 py-3 sm:px-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-lg">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-white">
              AWAIS WORLD
            </h1>
            <span className="text-[11px] font-semibold text-emerald-200">
              Property Trading Tabletop
            </span>
          </div>
          <p className="text-xs text-emerald-100/80 mt-0.5 truncate">
            Room <span className="font-mono font-bold text-amber-300">{currentRoom.roomId}</span> ·{' '}
            {currentRoom.isPrivate ? 'Private Room' : 'Public Room'} ·{' '}
            {boardState.players.length}/{currentRoom.maxPlayers} Players · Host:{' '}
            <span className="font-semibold text-white">{currentRoom.hostUsername}</span>
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {/* Tablet / Mobile Board Zoom Toggle */}
          <div className="inline-flex items-center rounded-xl bg-black/25 border border-white/15 p-0.5 text-[11px] font-bold">
            <span className="px-2 text-emerald-200 flex items-center gap-1">
              <ZoomIn className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Zoom</span>
            </span>
            {(['fit', '1.25x', '1.6x'] as BoardZoomLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setBoardZoom(lvl)}
                className={`px-2 py-1 rounded-lg transition-colors whitespace-nowrap ${
                  boardZoom === lvl
                    ? 'bg-amber-400 text-slate-950 font-extrabold'
                    : 'text-emerald-100 hover:bg-white/10'
                }`}
              >
                {lvl === 'fit' ? 'Fit' : lvl}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={copyInvite}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Invite'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Settings</span>
          </button>

          {isHost && boardState.status !== 'waiting' && (
            <button
              type="button"
              onClick={() => handleAction({ type: 'reset_game' }, 'tap')}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Reset</span>
            </button>
          )}

          <button
            type="button"
            onClick={leaveRoom}
            className="px-3 py-1.5 rounded-xl bg-red-500/20 hover:bg-red-500/35 border border-red-400/30 text-red-100 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Leave</span>
          </button>
        </div>
      </div>

      <RoomStatusBanners />

      {/* Dedicated Match Completed / Victory Screen (ONLY when finished) */}
      {boardState.status === 'finished' && boardState.winnerUsername && (
        <MatchVictoryScreen
          boardState={boardState}
          isHost={isHost}
          canKickPlayer={canKickMonopolyPlayer}
          onRequestKickPlayer={(p) => {
            setKickError(null);
            setConfirmKickPlayer(p);
          }}
          onNewMatch={() => handleAction({ type: 'reset_game' }, 'tap')}
          onReturnToGames={leaveRoom}
        />
      )}

      {/* Richup-Inspired 3-Column Desktop Tabletop Workspace:
          Left (Room Info & Real-Time Chat) | Center (Dominant Square Board) | Right (Players, Trades, My Properties, Actions) */}
      <div className="grid grid-cols-1 xl:grid-cols-[260px_minmax(0,1fr)_305px] 2xl:grid-cols-[280px_minmax(0,1fr)_325px] gap-4 items-start">
        {/* Desktop Left Column */}
        <aside className="hidden xl:block min-w-0">
          <MonopolyLeftPanel
            room={currentRoom}
            mySessionId={session.sessionId}
            playerCount={boardState.players.length}
            copiedInvite={copied}
            chatMessages={roomChatMessages}
            onCopyInvite={copyInvite}
            onOpenSettings={() => setShowSettingsModal(true)}
            onSendChat={sendRoomChat}
          />
        </aside>

        {/* Center Column: Dominant 40-Space Square Game Board */}
        <section className="space-y-3 min-w-0">
          <div
            className={`w-full ${
              boardZoom === 'fit' ? 'overflow-hidden' : 'overflow-auto'
            } rounded-xl sm:rounded-2xl bg-[#0C261D] border-2 sm:border-4 border-[#1B4A38] p-1 sm:p-2.5 shadow-2xl`}
          >
            <div
              className={`${zoomWidthClass} max-w-[820px] mx-auto aspect-square grid grid-cols-[1.42fr_repeat(9,1fr)_1.42fr] grid-rows-[1.42fr_repeat(9,1fr)_1.42fr] gap-[1.5px] sm:gap-1 bg-[#143B2C] p-[3px] sm:p-1.5 rounded-lg sm:rounded-xl`}
            >
              {AWAIS_BOARD_SPACES.map((space) => {
                const propState = boardState.properties[space.index];
                const owner = propState?.ownerSessionId
                  ? playersById.get(propState.ownerSessionId) || null
                  : null;
                const seatedHere = boardState.players.filter((p) => {
                  if (p.bankrupt) return false;
                  const pos = displayPositions[p.sessionId] ?? p.position;
                  return pos === space.index;
                });
                const isHighlighted =
                  boardState.status === 'playing' &&
                  currentTurnPlayer !== null &&
                  (displayPositions[currentTurnPlayer.sessionId] ?? currentTurnPlayer.position) ===
                    space.index;

                return (
                  <BoardSpaceTile
                    key={space.index}
                    space={space}
                    ownership={propState}
                    owner={owner}
                    seatedPlayers={seatedHere}
                    hoppingSessionId={hoppingSessionId}
                    isHighlighted={isHighlighted}
                    onSelect={(sp) => {
                      soundFx.playTap();
                      setSelectedSpace(sp);
                    }}
                  />
                );
              })}

              {/* Central Interactive Arena with Realistic 3D White Dice */}
              <BoardCenterArena
                boardState={boardState}
                mySessionId={session.sessionId}
                myRole={session.role}
                isHost={isHost}
                playersById={playersById}
                diceRolling={diceRolling}
                rollNonce={rollNonce}
                diceSize={responsiveDiceSize}
                movementStatus={movementStatus}
                inviteCode={currentRoom.roomId}
                copiedInvite={copied}
                onCopyInvite={copyInvite}
                onAction={handleAction}
                onRollDiceClick={handleRollDiceClick}
              />
            </div>
          </div>

          {/* Mobile Interactive Action Deck immediately below the board */}
          <BoardMobileActionDeck
            boardState={boardState}
            mySessionId={session.sessionId}
            myRole={session.role}
            playersById={playersById}
            movementStatus={movementStatus}
            copiedInvite={copied}
            onCopyInvite={copyInvite}
            onAction={handleAction}
          />
        </section>

        {/* Desktop Right Column */}
        <aside className="hidden xl:block min-w-0">
          <MonopolyRightPanel
            boardState={boardState}
            mySessionId={session.sessionId}
            isHost={isHost}
            isStaff={isStaff}
            canKickPlayer={canKickMonopolyPlayer}
            onRequestKickPlayer={(p) => {
              setKickError(null);
              setConfirmKickPlayer(p);
            }}
            onOpenTradeModal={() => setShowTradeModal(true)}
            onSelectProperty={(sp) => {
              soundFx.playTap();
              setSelectedSpace(sp);
            }}
            onAction={handleAction}
            onRequestTerminateRoom={() => setShowSettingsModal(true)}
          />
        </aside>
      </div>

      {/* Mobile & Tablet (< xl) Clean Stacked Tabbed Panels below board */}
      <div className="xl:hidden space-y-3">
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1.5 shadow-xs">
          <button
            type="button"
            onClick={() => setMobileTab('board_panel')}
            className={`py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors ${
              mobileTab === 'board_panel'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Players, Trades &amp; Deeds</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('room_chat')}
            className={`py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors ${
              mobileTab === 'room_chat'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Room &amp; Chat ({roomChatMessages.length})</span>
          </button>
        </div>

        {mobileTab === 'board_panel' ? (
          <MonopolyRightPanel
            boardState={boardState}
            mySessionId={session.sessionId}
            isHost={isHost}
            isStaff={isStaff}
            canKickPlayer={canKickMonopolyPlayer}
            onRequestKickPlayer={(p) => {
              setKickError(null);
              setConfirmKickPlayer(p);
            }}
            onOpenTradeModal={() => setShowTradeModal(true)}
            onSelectProperty={(sp) => {
              soundFx.playTap();
              setSelectedSpace(sp);
            }}
            onAction={handleAction}
            onRequestTerminateRoom={() => setShowSettingsModal(true)}
          />
        ) : (
          <MonopolyLeftPanel
            room={currentRoom}
            mySessionId={session.sessionId}
            playerCount={boardState.players.length}
            copiedInvite={copied}
            chatMessages={roomChatMessages}
            onCopyInvite={copyInvite}
            onOpenSettings={() => setShowSettingsModal(true)}
            onSendChat={sendRoomChat}
          />
        )}
      </div>

      {/* Accessible Pinned Mobile/Tablet Turn Bar (visible below lg breakpoint during active match) */}
      {boardState.status === 'playing' && (
        <div className="lg:hidden fixed inset-x-0 bottom-0 z-40 bg-[#0F382B]/95 backdrop-blur-md border-t border-emerald-700/60 px-3 py-2.5 text-white flex items-center justify-between gap-2 shadow-2xl">
          <div className="min-w-0">
            <p className="text-xs font-extrabold truncate">
              {isMyTurn ? 'Your Turn' : `${currentTurnPlayer?.username || 'Turn'}`}
            </p>
            <p className="font-mono text-[11px] text-emerald-200 tabular-nums">
              Cash ${(myPlayer?.cash || 0).toLocaleString()}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!canRollQuick || diceRolling}
              onClick={handleRollDiceClick}
              className="px-3.5 py-2 rounded-xl bg-amber-400 disabled:bg-white/15 disabled:text-white/40 text-slate-950 text-xs font-extrabold flex items-center gap-1.5"
            >
              <Dices className="w-3.5 h-3.5" />
              <span>Roll</span>
            </button>
            <button
              type="button"
              disabled={!canEndQuick}
              onClick={() => handleAction({ type: 'end_turn' }, 'tap')}
              className="px-3.5 py-2 rounded-xl bg-white disabled:bg-white/10 disabled:text-white/40 text-[#0F382B] text-xs font-extrabold"
            >
              End
            </button>
          </div>
        </div>
      )}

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
              from this Monopoly room? They will be removed immediately and prevented from rejoining
              this match room.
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

      {/* Property Details Popup */}
      <PropertyDetailsModal
        space={selectedSpace}
        ownership={selectedSpaceProp}
        owner={selectedSpaceOwner}
        canManage={canManageSelectedSpace}
        onClose={() => setSelectedSpace(null)}
        onAction={handleAction}
      />

      {/* Interactive Property Trade Builder Modal */}
      <TradeBuilderModal
        open={showTradeModal}
        boardState={boardState}
        myPlayer={myPlayer}
        onClose={() => setShowTradeModal(false)}
        onSubmitTrade={(tradePayload) =>
          handleAction({ type: 'propose_trade', ...tradePayload }, 'tap')
        }
      />

      {/* Room Settings & Termination Modal */}
      <RoomSettingsModal
        open={showSettingsModal}
        room={currentRoom}
        mySessionId={session.sessionId}
        myRole={session.role}
        onClose={() => setShowSettingsModal(false)}
        onRevokeInvite={revokeRoomInvite}
        onRegenerateInvite={regenerateRoomInvite}
        onTerminateRoom={terminateRoom}
      />
    </div>
  );
};
