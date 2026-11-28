import React, { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Dices,
  Gavel,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import {
  AWAIS_BOARD_SPACES,
  NORMAL_PLAYER_TOKENS,
  PROPERTY_GROUP_META,
} from '../../shared/awaisBoardData';
import { AwaisBoardGameState, BoardPlayerState } from '../../shared/types';
import { RoleInlineTag } from '../IdentityBadge';
import {
  BoardTokenPiece,
  SurpriseQuestionIllustration,
  TreasureChestIllustration,
} from './BoardIllustrations';
import { Dice3DPair } from './Dice3D';

interface BoardCenterArenaProps {
  boardState: AwaisBoardGameState;
  mySessionId: string;
  myRole: 'owner' | 'admin' | 'player';
  isHost: boolean;
  playersById: Map<string, BoardPlayerState>;
  diceRolling: boolean;
  rollNonce: number;
  diceSize?: number;
  movementStatus: string | null;
  inviteCode: string;
  copiedInvite: boolean;
  onCopyInvite: () => void;
  onAction: (payload: Record<string, any>, fx?: 'coin' | 'tap') => void;
  onRollDiceClick: () => void;
}

export const BoardCenterArena: React.FC<BoardCenterArenaProps> = ({
  boardState,
  mySessionId,
  myRole,
  isHost,
  playersById,
  diceRolling,
  rollNonce,
  diceSize = 78,
  movementStatus,
  inviteCode,
  copiedInvite,
  onCopyInvite,
  onAction,
  onRollDiceClick,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [customBid, setCustomBid] = useState<string>('');

  useEffect(() => {
    if (boardState.status !== 'playing' || !boardState.turnDeadlineAt) return;
    setNowMs(Date.now());
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => clearInterval(id);
  }, [boardState.status, boardState.turnDeadlineAt]);

  const myPlayer = playersById.get(mySessionId) || null;
  const currentTurnSid = boardState.turnOrder[boardState.currentTurnIndex];
  const currentTurnPlayer = currentTurnSid ? playersById.get(currentTurnSid) || null : null;
  const isMyTurn = boardState.status === 'playing' && currentTurnSid === mySessionId;

  const remainingSec =
    boardState.status === 'playing' && boardState.turnDeadlineAt
      ? Math.max(0, Math.ceil((boardState.turnDeadlineAt - nowMs) / 1000))
      : null;

  const canRequestExtraTime = (() => {
    if (boardState.status !== 'playing') return false;
    if (remainingSec === null || remainingSec > 20 || remainingSec <= 0) return false;
    if (boardState.extraTimeUsedThisTurn || boardState.extraTimeRequest) return false;
    if (boardState.turnPhase === 'auction') {
      return boardState.auction?.currentBidderSessionId === mySessionId;
    }
    if (boardState.turnPhase === 'resolve_debt') {
      return boardState.pendingDebt?.debtorSessionId === mySessionId;
    }
    return isMyTurn;
  })();

  const extraReq = boardState.extraTimeRequest;
  const amEligibleVoter = Boolean(extraReq && extraReq.eligibleVoterIds.includes(mySessionId));
  const myExtraVote = extraReq?.votes[mySessionId] || null;
  const approveCount = extraReq
    ? Object.values(extraReq.votes).filter((v) => v === 'approve').length
    : 0;
  const declineCount = extraReq
    ? Object.values(extraReq.votes).filter((v) => v === 'decline').length
    : 0;

  const myStandingSpace = myPlayer ? AWAIS_BOARD_SPACES[myPlayer.position] : null;
  const turnStandingSpace = currentTurnPlayer ? AWAIS_BOARD_SPACES[currentTurnPlayer.position] : null;

  const auctionSpace = boardState.auction ? AWAIS_BOARD_SPACES[boardState.auction.spaceIndex] : null;
  const isMyAuctionTurn =
    boardState.turnPhase === 'auction' &&
    boardState.auction?.currentBidderSessionId === mySessionId;
  const auctionBidderPlayer = boardState.auction?.currentBidderSessionId
    ? playersById.get(boardState.auction.currentBidderSessionId) || null
    : null;
  const highestBidderPlayer = boardState.auction?.highestBidderSessionId
    ? playersById.get(boardState.auction.highestBidderSessionId) || null
    : null;

  const debtCreditor = boardState.pendingDebt?.creditorSessionId
    ? playersById.get(boardState.pendingDebt.creditorSessionId) || null
    : null;
  const isMyDebt =
    boardState.turnPhase === 'resolve_debt' &&
    boardState.pendingDebt?.debtorSessionId === mySessionId;

  const diceSum = boardState.lastDice ? boardState.lastDice[0] + boardState.lastDice[1] : null;
  const isDoubles =
    boardState.lastDice !== null && boardState.lastDice[0] === boardState.lastDice[1];

  const canRollNow =
    isMyTurn &&
    (boardState.turnPhase === 'roll' ||
      (boardState.turnPhase === 'end_turn' &&
        boardState.rolledDoublesThisTurn &&
        !myPlayer?.inJail));

  const canEndTurnNow = isMyTurn && boardState.turnPhase === 'end_turn';

  return (
    <div className="col-start-2 col-end-11 row-start-2 row-end-11 rounded-lg sm:rounded-2xl bg-gradient-to-br from-[#EAF3EB] via-[#F3F8F2] to-[#E1ECE3] border border-[#C3D3C5] text-[#17212B] p-1.5 sm:p-3 md:p-5 flex flex-col justify-between gap-1.5 sm:gap-2.5 overflow-hidden md:overflow-y-auto shadow-[inset_0_2px_20px_rgba(16,64,40,0.08)]">
      {/* WAITING STATE */}
      {boardState.status === 'waiting' && (
        <div className="my-auto mx-auto w-full max-w-md space-y-1.5 sm:space-y-3 md:space-y-4 text-center py-1">
          <div className="space-y-0.5 sm:space-y-1">
            <p className="hidden sm:block text-[10px] md:text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-800">
              Property Trading Tabletop
            </p>
            <h2 className="font-display text-sm sm:text-xl md:text-3xl font-extrabold tracking-tight text-[#111C24] leading-tight">
              AWAIS WORLD
            </h2>
            <p className="text-[9px] sm:text-xs text-slate-600 leading-tight">
              {boardState.players.length}/6 Ready ·{' '}
              <span className="font-mono font-bold text-slate-900">{inviteCode}</span>
            </p>
          </div>

          <div className="flex justify-center py-0.5 sm:py-1">
            <Dice3DPair dice={[3, 5]} rolling={false} rollCount={0} sizePx={Math.min(70, diceSize)} />
          </div>

          {myRole === 'player' && (
            <div className="hidden md:block rounded-xl bg-white/80 border border-[#CBD8CD] p-3 text-left space-y-2">
              <p className="text-[11px] font-bold text-slate-700">Choose Your Board Token</p>
              <div className="flex flex-wrap gap-1.5">
                {NORMAL_PLAYER_TOKENS.map((tok) => {
                  const selected = myPlayer?.tokenId === tok.id;
                  return (
                    <button
                      key={tok.id}
                      type="button"
                      onClick={() => onAction({ type: 'select_token', tokenId: tok.id }, 'tap')}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border flex items-center gap-1.5 transition-colors ${
                        selected
                          ? 'bg-emerald-700 text-white border-emerald-800'
                          : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: tok.color }}
                      />
                      <span>{tok.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={onCopyInvite}
              className="hidden sm:flex px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold items-center gap-1.5 shadow-xs"
            >
              {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedInvite ? 'Copied' : 'Copy Invite'}</span>
            </button>

            {isHost ? (
              <button
                type="button"
                disabled={boardState.players.length < 2}
                onClick={() => onAction({ type: 'start_game' }, 'tap')}
                className="px-2.5 py-1.5 sm:px-5 sm:py-2.5 rounded-lg sm:rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 disabled:cursor-not-allowed text-white text-[10px] sm:text-xs font-extrabold flex items-center gap-1 sm:gap-1.5 shadow-md transition-colors"
              >
                <Play className="w-3 h-3 sm:w-4 sm:h-4" />
                <span>
                  {boardState.players.length < 2 ? 'Need 2+' : 'Start Match'}
                </span>
              </button>
            ) : (
              <p className="text-[9px] sm:text-xs font-semibold text-slate-600 px-1">
                Waiting for host…
              </p>
            )}
          </div>
        </div>
      )}

      {/* PLAYING STATE */}
      {boardState.status === 'playing' && (
        <>
          {/* Turn Banner + Server Countdown */}
          <div className="flex items-center justify-between gap-1.5 rounded-lg sm:rounded-xl bg-white/85 border border-[#C9D8CC] px-2 py-1 sm:px-3 sm:py-2 shadow-xs">
            <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
              {currentTurnPlayer && (
                <div className="hidden sm:block shrink-0">
                  <BoardTokenPiece player={currentTurnPlayer} compact />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-[10px] sm:text-sm font-extrabold text-[#111C24] truncate leading-tight">
                  {isMyTurn ? 'Your Turn' : `${currentTurnPlayer?.username || 'Player'}`}
                  {currentTurnPlayer && (
                    <span className="hidden md:inline ml-1.5 font-normal text-slate-600">
                      <RoleInlineTag role={currentTurnPlayer.role} />
                    </span>
                  )}
                </p>
                <p className="hidden sm:block text-[11px] text-slate-600 truncate">
                  {movementStatus
                    ? movementStatus
                    : turnStandingSpace
                    ? `On ${turnStandingSpace.name} · $${(currentTurnPlayer?.cash || 0).toLocaleString()}`
                    : 'Active match'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {remainingSec !== null && (
                <div
                  className={`px-1.5 py-0.5 sm:px-2.5 sm:py-1 rounded sm:rounded-lg border font-mono text-[9px] sm:text-xs font-extrabold flex items-center gap-1 tabular-nums ${
                    remainingSec <= 15
                      ? 'bg-red-50 border-red-300 text-red-700'
                      : remainingSec <= 20
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                  title="Authoritative server turn countdown"
                >
                  <Clock className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5" />
                  <span>{remainingSec}s</span>
                </div>
              )}

              {canRequestExtraTime && (
                <button
                  type="button"
                  onClick={() => onAction({ type: 'request_extra_time' }, 'tap')}
                  className="hidden md:inline-flex px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-[11px] font-extrabold whitespace-nowrap shadow-xs transition-colors"
                >
                  Request +60s
                </button>
              )}
            </div>
          </div>

          {/* Interactive Extra Time Vote Popup (md+ inline; mobile rendered below board) */}
          {extraReq && (
            <div className="hidden md:flex rounded-xl bg-amber-50 border-2 border-amber-400 px-3.5 py-2.5 shadow-md flex-row items-center justify-between gap-2 card-reveal-in">
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-amber-950">
                  {extraReq.requesterUsername} requests +{extraReq.requestedSeconds}s extra time
                </p>
                <p className="text-[11px] text-amber-800">
                  Votes: {approveCount} Approve · {declineCount} Decline (
                  {extraReq.eligibleVoterIds.length} eligible)
                </p>
              </div>
              {amEligibleVoter ? (
                myExtraVote ? (
                  <span className="text-[11px] font-bold text-amber-900 shrink-0">
                    Voted: {myExtraVote === 'approve' ? 'Approved' : 'Declined'}
                  </span>
                ) : (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onAction({ type: 'vote_extra_time', vote: 'approve' }, 'tap')
                      }
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-extrabold flex items-center gap-1"
                    >
                      <ThumbsUp className="w-3 h-3" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAction({ type: 'vote_extra_time', vote: 'decline' }, 'tap')
                      }
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-red-50 border border-red-300 text-red-700 text-[11px] font-bold flex items-center gap-1"
                    >
                      <ThumbsDown className="w-3 h-3" />
                      <span>Decline</span>
                    </button>
                  </div>
                )
              ) : (
                <span className="text-[11px] font-semibold text-amber-900 shrink-0">
                  Waiting for table vote…
                </span>
              )}
            </div>
          )}

          {/* Central Focal Stage: Realistic 3D White Dice + Action Buttons */}
          <div className="my-auto rounded-xl sm:rounded-2xl bg-gradient-to-b from-[#1A5D41] to-[#124530] border border-[#2C7A58] px-2 py-2 sm:px-4 sm:py-3.5 text-white shadow-inner flex flex-col items-center justify-center gap-1.5 sm:gap-2.5">
            <Dice3DPair
              dice={boardState.lastDice}
              rolling={diceRolling}
              rollCount={rollNonce}
              sizePx={diceSize}
            />

            {/* Dice Sum & Movement Readout */}
            <div className="text-center min-h-[14px] sm:min-h-[20px]">
              {diceRolling ? (
                <p className="text-[9px] sm:text-xs font-bold tracking-wide text-emerald-100">
                  Rolling…
                </p>
              ) : boardState.lastDice ? (
                <p className="text-[10px] sm:text-sm font-bold text-emerald-50 leading-tight">
                  <span className="hidden sm:inline">Rolled </span>
                  <span className="font-mono font-extrabold text-amber-300">
                    {boardState.lastDice[0]} + {boardState.lastDice[1]} = {diceSum}
                  </span>
                  {isDoubles && (
                    <span className="ml-1 sm:ml-2 text-amber-300 font-extrabold">· 2x!</span>
                  )}
                </p>
              ) : (
                <p className="text-[9px] sm:text-xs text-emerald-100/85 truncate max-w-[160px] sm:max-w-none">
                  {isMyTurn ? 'Tap Roll Dice' : `${currentTurnPlayer?.username || 'Player'} to roll`}
                </p>
              )}
            </div>

            {/* Jail Bail / Pass quick actions before roll (md+ inline; mobile below board too) */}
            {isMyTurn && boardState.turnPhase === 'roll' && myPlayer?.inJail && (
              <div className="hidden sm:flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={(myPlayer.cash || 0) < 50}
                  onClick={() => onAction({ type: 'pay_jail_bail' }, 'coin')}
                  className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 text-[11px] font-extrabold"
                >
                  Pay $50 Bail
                </button>
                {myPlayer.getOutOfJailCards > 0 && (
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'use_jail_card' }, 'tap')}
                    className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-bold"
                  >
                    Use Pardon Pass ({myPlayer.getOutOfJailCards})
                  </button>
                )}
              </div>
            )}

            {/* Distinct Separated Turn Buttons: ROLL DICE & END TURN */}
            <div className="flex items-center justify-center gap-1.5 sm:gap-3 w-full">
              <button
                type="button"
                disabled={!canRollNow || diceRolling}
                onClick={onRollDiceClick}
                className="px-2 py-1 sm:px-4 sm:py-2 rounded-lg sm:rounded-xl bg-amber-400 hover:bg-amber-300 disabled:bg-white/15 disabled:text-white/45 disabled:cursor-not-allowed text-slate-950 text-[9px] sm:text-xs md:text-sm font-extrabold flex items-center gap-1 sm:gap-2 shadow-lg transition-all whitespace-nowrap shrink-0"
              >
                <Dices className="w-3 h-3 sm:w-4 sm:h-4" />
                <span>
                  {boardState.turnPhase === 'end_turn' &&
                  boardState.rolledDoublesThisTurn &&
                  !myPlayer?.inJail
                    ? 'AGAIN'
                    : 'ROLL'}
                </span>
              </button>

              <button
                type="button"
                disabled={!canEndTurnNow}
                onClick={() => onAction({ type: 'end_turn' }, 'tap')}
                className="px-2 py-1 sm:px-4 sm:py-2 rounded-lg sm:rounded-xl bg-white hover:bg-emerald-50 disabled:bg-white/10 disabled:text-white/40 disabled:cursor-not-allowed text-[#103828] text-[9px] sm:text-xs md:text-sm font-extrabold shadow-md transition-all whitespace-nowrap shrink-0"
              >
                END
              </button>
            </div>
          </div>

          {/* Mobile compact status cue when an interactive decision awaits below board */}
          {(boardState.turnPhase === 'await_purchase' ||
            boardState.turnPhase === 'auction' ||
            boardState.turnPhase === 'resolve_debt') && (
            <div className="md:hidden rounded-lg bg-amber-100 border border-amber-400 px-2 py-1 text-center text-[9px] font-extrabold text-amber-950 truncate">
              {boardState.turnPhase === 'await_purchase'
                ? isMyTurn
                  ? `Action below: Buy ${myStandingSpace?.name}`
                  : `${currentTurnPlayer?.username} deciding…`
                : boardState.turnPhase === 'auction'
                ? `Auction below: ${auctionSpace?.name} ($${boardState.auction?.highestBid || 0})`
                : `Debt action below: $${boardState.pendingDebt?.amount || 0}`}
            </div>
          )}

          {/* Desktop/Tablet Interactive Decision Area inside spacious center */}
          <div className="hidden md:block space-y-2.5">
            {boardState.turnPhase === 'await_purchase' &&
              (isMyTurn && myStandingSpace ? (
                <div className="rounded-xl bg-white border-2 border-amber-400 p-3 shadow-md space-y-2.5 card-reveal-in">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {myStandingSpace.group && (
                        <span
                          className="w-3 h-7 rounded-sm shrink-0"
                          style={{
                            backgroundColor: PROPERTY_GROUP_META[myStandingSpace.group].hex,
                          }}
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-900 truncate">
                          Buy {myStandingSpace.name}?
                        </p>
                        <p className="text-[11px] text-slate-600">
                          Price <span className="font-mono font-bold">${myStandingSpace.price}</span> ·
                          Base Rent{' '}
                          <span className="font-mono font-bold">
                            ${myStandingSpace.rents?.[0] || 25}
                          </span>
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={(myPlayer?.cash || 0) < (myStandingSpace.price || 0)}
                      onClick={() => onAction({ type: 'buy_property' }, 'coin')}
                      className="flex-1 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 text-white text-xs font-extrabold"
                    >
                      Buy for ${myStandingSpace.price}
                    </button>
                    <button
                      type="button"
                      onClick={() => onAction({ type: 'decline_purchase' }, 'tap')}
                      className="px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold"
                    >
                      Send to Auction
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-white/80 border border-[#C9D8CC] px-3.5 py-2.5 text-xs text-slate-700">
                  Waiting for <span className="font-bold">{currentTurnPlayer?.username}</span> to buy or
                  auction <span className="font-bold">{turnStandingSpace?.name}</span>…
                </div>
              ))}

            {boardState.turnPhase === 'auction' && boardState.auction && auctionSpace && (
              <div className="rounded-xl bg-white border-2 border-amber-500 p-3 shadow-md space-y-2.5 card-reveal-in">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Gavel className="w-4 h-4 text-amber-600 shrink-0" />
                    <p className="text-xs font-extrabold text-slate-900 truncate">
                      Live Auction: {auctionSpace.name}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-extrabold text-emerald-700 shrink-0">
                    High: ${boardState.auction.highestBid}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Leader: <span className="font-bold">{highestBidderPlayer?.username || 'None'}</span> ·
                  Next Bidder:{' '}
                  <span className="font-bold">{auctionBidderPlayer?.username || '—'}</span>
                </p>

                {isMyAuctionTurn && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onAction(
                          { type: 'auction_bid', amount: boardState.auction!.highestBid + 10 },
                          'coin'
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold"
                    >
                      +${10} (${boardState.auction.highestBid + 10})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAction(
                          { type: 'auction_bid', amount: boardState.auction!.highestBid + 50 },
                          'coin'
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold"
                    >
                      +${50} (${boardState.auction.highestBid + 50})
                    </button>
                    <input
                      type="number"
                      min={boardState.auction.highestBid + 1}
                      placeholder="Bid $"
                      value={customBid}
                      onChange={(e) => setCustomBid(e.target.value)}
                      className="w-20 px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const amt = Number(customBid);
                        if (amt > boardState.auction!.highestBid) {
                          onAction({ type: 'auction_bid', amount: amt }, 'coin');
                          setCustomBid('');
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-[11px] font-extrabold"
                    >
                      Bid
                    </button>
                    <button
                      type="button"
                      onClick={() => onAction({ type: 'auction_pass' }, 'tap')}
                      className="px-2.5 py-1.5 rounded-lg border border-red-300 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold"
                    >
                      Pass
                    </button>
                  </div>
                )}
              </div>
            )}

            {boardState.turnPhase === 'resolve_debt' && boardState.pendingDebt && (
              <div className="rounded-xl bg-red-50 border-2 border-red-400 p-3 shadow-md space-y-2 card-reveal-in">
                <div className="flex items-center gap-2 text-red-800">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <p className="text-xs font-extrabold">
                    Debt Owed: ${boardState.pendingDebt.amount} to{' '}
                    {debtCreditor ? debtCreditor.username : 'Bank Treasury'}
                  </p>
                </div>
                <p className="text-[11px] text-red-700">{boardState.pendingDebt.reason}</p>
                {isMyDebt && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={(myPlayer?.cash || 0) < boardState.pendingDebt.amount}
                      onClick={() => onAction({ type: 'pay_debt' }, 'coin')}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 text-white text-xs font-bold"
                    >
                      Pay ${boardState.pendingDebt.amount}
                    </button>
                    <button
                      type="button"
                      onClick={() => onAction({ type: 'declare_bankruptcy' }, 'tap')}
                      className="px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-bold"
                    >
                      Declare Bankruptcy
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Illustrated Event Card (Treasure Chest / Surprise Question Mark) */}
            {boardState.lastCardDrawn && (
              <div
                className={`rounded-xl border px-3 py-2.5 flex items-center gap-3 shadow-xs ${
                  boardState.lastCardDrawn.deck === 'community_chest'
                    ? 'bg-amber-50/95 border-amber-300'
                    : 'bg-purple-50/95 border-purple-300'
                }`}
              >
                <div className="shrink-0">
                  {boardState.lastCardDrawn.deck === 'community_chest' ? (
                    <TreasureChestIllustration className="w-9 h-9" open />
                  ) : (
                    <SurpriseQuestionIllustration className="w-9 h-9" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold text-slate-900 flex items-center gap-1.5 truncate">
                    <Sparkles className="w-3 h-3 text-amber-600 shrink-0" />
                    <span>
                      {boardState.lastCardDrawn.deck === 'community_chest'
                        ? 'Treasure Card'
                        : 'Surprise Card'}{' '}
                      · {boardState.lastCardDrawn.title}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-700 leading-snug line-clamp-2">
                    {boardState.lastCardDrawn.description}
                  </p>
                </div>
              </div>
            )}

            {/* Compact Recent Table Log */}
            {boardState.activityLog.length > 0 && (
              <div className="rounded-xl bg-white/70 border border-[#CBD8CD] px-3 py-2 space-y-0.5 text-[11px] text-slate-700">
                {boardState.activityLog.slice(0, 2).map((entry) => (
                  <p key={entry.id} className="truncate">
                    • {entry.text}
                  </p>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* FINISHED STATE */}
      {boardState.status === 'finished' && (
        <div className="my-auto text-center space-y-1.5 sm:space-y-3 py-1 sm:py-3">
          <p className="text-[9px] sm:text-xs font-bold uppercase tracking-widest text-emerald-800">
            Match Completed
          </p>
          <h3 className="font-display text-sm sm:text-2xl font-extrabold text-slate-900 truncate px-1">
            {boardState.winnerUsername} Wins!
          </h3>
          <div className="flex justify-center">
            <Dice3DPair dice={boardState.lastDice} rolling={false} rollCount={rollNonce} sizePx={Math.min(68, diceSize)} />
          </div>
          {isHost && (
            <div className="pt-0.5 flex justify-center">
              <button
                type="button"
                onClick={() => onAction({ type: 'reset_game' }, 'tap')}
                className="px-2.5 py-1 sm:px-4 sm:py-2 rounded-lg sm:rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[10px] sm:text-xs font-extrabold flex items-center gap-1.5"
              >
                <RotateCcw className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                <span>New Match</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// Below-board interactive mobile deck (visible on < md screens so 320px board center stays crisp and uncluttered)
export const BoardMobileActionDeck: React.FC<{
  boardState: AwaisBoardGameState;
  mySessionId: string;
  myRole: 'owner' | 'admin' | 'player';
  playersById: Map<string, BoardPlayerState>;
  movementStatus: string | null;
  copiedInvite: boolean;
  onCopyInvite: () => void;
  onAction: (payload: Record<string, any>, fx?: 'coin' | 'tap') => void;
}> = ({
  boardState,
  mySessionId,
  myRole,
  playersById,
  movementStatus,
  copiedInvite,
  onCopyInvite,
  onAction,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [customBid, setCustomBid] = useState<string>('');

  useEffect(() => {
    if (boardState.status !== 'playing' || !boardState.turnDeadlineAt) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, [boardState.status, boardState.turnDeadlineAt]);

  const myPlayer = playersById.get(mySessionId) || null;
  const currentTurnSid = boardState.turnOrder[boardState.currentTurnIndex];
  const currentTurnPlayer = currentTurnSid ? playersById.get(currentTurnSid) || null : null;
  const isMyTurn = boardState.status === 'playing' && currentTurnSid === mySessionId;
  const remainingSec =
    boardState.status === 'playing' && boardState.turnDeadlineAt
      ? Math.max(0, Math.ceil((boardState.turnDeadlineAt - nowMs) / 1000))
      : null;

  const canRequestExtraTime = (() => {
    if (boardState.status !== 'playing') return false;
    if (remainingSec === null || remainingSec > 20 || remainingSec <= 0) return false;
    if (boardState.extraTimeUsedThisTurn || boardState.extraTimeRequest) return false;
    if (boardState.turnPhase === 'auction') {
      return boardState.auction?.currentBidderSessionId === mySessionId;
    }
    if (boardState.turnPhase === 'resolve_debt') {
      return boardState.pendingDebt?.debtorSessionId === mySessionId;
    }
    return isMyTurn;
  })();

  const extraReq = boardState.extraTimeRequest;
  const amEligibleVoter = Boolean(extraReq && extraReq.eligibleVoterIds.includes(mySessionId));
  const myExtraVote = extraReq?.votes[mySessionId] || null;
  const approveCount = extraReq
    ? Object.values(extraReq.votes).filter((v) => v === 'approve').length
    : 0;
  const declineCount = extraReq
    ? Object.values(extraReq.votes).filter((v) => v === 'decline').length
    : 0;

  const myStandingSpace = myPlayer ? AWAIS_BOARD_SPACES[myPlayer.position] : null;
  const turnStandingSpace = currentTurnPlayer ? AWAIS_BOARD_SPACES[currentTurnPlayer.position] : null;
  const auctionSpace = boardState.auction ? AWAIS_BOARD_SPACES[boardState.auction.spaceIndex] : null;
  const isMyAuctionTurn =
    boardState.turnPhase === 'auction' &&
    boardState.auction?.currentBidderSessionId === mySessionId;
  const auctionBidderPlayer = boardState.auction?.currentBidderSessionId
    ? playersById.get(boardState.auction.currentBidderSessionId) || null
    : null;
  const highestBidderPlayer = boardState.auction?.highestBidderSessionId
    ? playersById.get(boardState.auction.highestBidderSessionId) || null
    : null;
  const debtCreditor = boardState.pendingDebt?.creditorSessionId
    ? playersById.get(boardState.pendingDebt.creditorSessionId) || null
    : null;
  const isMyDebt =
    boardState.turnPhase === 'resolve_debt' &&
    boardState.pendingDebt?.debtorSessionId === mySessionId;

  if (boardState.status === 'waiting') {
    return (
      <div className="md:hidden rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-sm">
        {myRole === 'player' && (
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Choose Your Board Token
            </p>
            <div className="flex flex-wrap gap-1.5">
              {NORMAL_PLAYER_TOKENS.map((tok) => {
                const selected = myPlayer?.tokenId === tok.id;
                return (
                  <button
                    key={tok.id}
                    type="button"
                    onClick={() => onAction({ type: 'select_token', tokenId: tok.id }, 'tap')}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border flex items-center gap-1.5 transition-colors ${
                      selected
                        ? 'bg-emerald-700 text-white border-emerald-800'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: tok.color }}
                    />
                    <span>{tok.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={onCopyInvite}
          className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center justify-center gap-1.5"
        >
          {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedInvite ? 'Room Invite Copied' : 'Copy Room Invite Link'}</span>
        </button>
      </div>
    );
  }

  if (boardState.status !== 'playing') return null;

  return (
    <div className="md:hidden space-y-3">
      {/* Live Movement / Extra Time Request Bar */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
        <span className="text-slate-600 dark:text-slate-300 truncate">
          {movementStatus ||
            (turnStandingSpace
              ? `${currentTurnPlayer?.username} on ${turnStandingSpace.name}`
              : 'Tap any board tile for deed & build controls')}
        </span>
        {canRequestExtraTime && (
          <button
            type="button"
            onClick={() => onAction({ type: 'request_extra_time' }, 'tap')}
            className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-extrabold shrink-0"
          >
            +60s
          </button>
        )}
      </div>

      {/* Extra Time Vote */}
      {extraReq && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-400 p-3 space-y-2">
          <p className="text-xs font-extrabold text-amber-950 dark:text-amber-200">
            {extraReq.requesterUsername} requests +{extraReq.requestedSeconds}s ({approveCount} Yes /{' '}
            {declineCount} No)
          </p>
          {amEligibleVoter && !myExtraVote && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onAction({ type: 'vote_extra_time', vote: 'approve' }, 'tap')}
                className="flex-1 py-2 rounded-lg bg-emerald-700 text-white text-xs font-extrabold"
              >
                Approve
              </button>
              <button
                type="button"
                onClick={() => onAction({ type: 'vote_extra_time', vote: 'decline' }, 'tap')}
                className="flex-1 py-2 rounded-lg border border-red-300 bg-white text-red-700 text-xs font-bold"
              >
                Decline
              </button>
            </div>
          )}
        </div>
      )}

      {/* Jail Controls */}
      {isMyTurn && boardState.turnPhase === 'roll' && myPlayer?.inJail && (
        <div className="rounded-xl bg-orange-50 dark:bg-orange-950/40 border border-orange-300 dark:border-orange-800 p-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={(myPlayer.cash || 0) < 50}
            onClick={() => onAction({ type: 'pay_jail_bail' }, 'coin')}
            className="flex-1 py-2 px-3 rounded-lg bg-amber-400 disabled:opacity-45 text-slate-950 text-xs font-extrabold"
          >
            Pay $50 Jail Bail
          </button>
          {myPlayer.getOutOfJailCards > 0 && (
            <button
              type="button"
              onClick={() => onAction({ type: 'use_jail_card' }, 'tap')}
              className="flex-1 py-2 px-3 rounded-lg bg-slate-900 text-white text-xs font-bold"
            >
              Use Pardon Pass ({myPlayer.getOutOfJailCards})
            </button>
          )}
        </div>
      )}

      {/* Buy Property */}
      {boardState.turnPhase === 'await_purchase' && isMyTurn && myStandingSpace && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-amber-400 p-4 space-y-3 shadow-md">
          <div className="flex items-center gap-2.5">
            {myStandingSpace.group && (
              <span
                className="w-3 h-8 rounded-sm shrink-0"
                style={{ backgroundColor: PROPERTY_GROUP_META[myStandingSpace.group].hex }}
              />
            )}
            <div className="min-w-0">
              <p className="text-sm font-extrabold">Buy {myStandingSpace.name}?</p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Price ${myStandingSpace.price} · Base Rent ${myStandingSpace.rents?.[0] || 25}
              </p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              disabled={(myPlayer?.cash || 0) < (myStandingSpace.price || 0)}
              onClick={() => onAction({ type: 'buy_property' }, 'coin')}
              className="w-full py-2.5 rounded-xl bg-emerald-700 disabled:opacity-45 text-white text-xs font-extrabold"
            >
              Buy for ${myStandingSpace.price}
            </button>
            <button
              type="button"
              onClick={() => onAction({ type: 'decline_purchase' }, 'tap')}
              className="w-full py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold"
            >
              Send to Auction
            </button>
          </div>
        </div>
      )}

      {/* Live Auction */}
      {boardState.turnPhase === 'auction' && boardState.auction && auctionSpace && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-amber-500 p-4 space-y-3 shadow-md">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-extrabold flex items-center gap-1.5 truncate">
              <Gavel className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="truncate">Auction: {auctionSpace.name}</span>
            </p>
            <span className="font-mono text-xs font-extrabold text-emerald-600 shrink-0">
              ${boardState.auction.highestBid}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Leader: <strong>{highestBidderPlayer?.username || 'None'}</strong> · Turn:{' '}
            <strong>{auctionBidderPlayer?.username || '—'}</strong>
          </p>
          {isMyAuctionTurn && (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onAction(
                      { type: 'auction_bid', amount: boardState.auction!.highestBid + 10 },
                      'coin'
                    )
                  }
                  className="py-2 rounded-lg bg-emerald-700 text-white text-xs font-bold"
                >
                  +$10
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onAction(
                      { type: 'auction_bid', amount: boardState.auction!.highestBid + 50 },
                      'coin'
                    )
                  }
                  className="py-2 rounded-lg bg-emerald-700 text-white text-xs font-bold"
                >
                  +$50
                </button>
                <button
                  type="button"
                  onClick={() => onAction({ type: 'auction_pass' }, 'tap')}
                  className="py-2 rounded-lg border border-red-300 text-red-600 text-xs font-bold"
                >
                  Pass
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={boardState.auction.highestBid + 1}
                  placeholder="Custom $"
                  value={customBid}
                  onChange={(e) => setCustomBid(e.target.value)}
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    const amt = Number(customBid);
                    if (amt > boardState.auction!.highestBid) {
                      onAction({ type: 'auction_bid', amount: amt }, 'coin');
                      setCustomBid('');
                    }
                  }}
                  className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-extrabold shrink-0"
                >
                  Bid
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Resolve Debt */}
      {boardState.turnPhase === 'resolve_debt' && boardState.pendingDebt && (
        <div className="rounded-2xl bg-red-50 dark:bg-red-950/40 border-2 border-red-400 p-4 space-y-2.5">
          <p className="text-xs font-extrabold text-red-800 dark:text-red-200 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              Debt Owed: ${boardState.pendingDebt.amount} to{' '}
              {debtCreditor ? debtCreditor.username : 'Bank Treasury'}
            </span>
          </p>
          <p className="text-xs text-red-700 dark:text-red-300">{boardState.pendingDebt.reason}</p>
          {isMyDebt && (
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={(myPlayer?.cash || 0) < boardState.pendingDebt.amount}
                onClick={() => onAction({ type: 'pay_debt' }, 'coin')}
                className="w-full py-2 rounded-xl bg-emerald-700 disabled:opacity-45 text-white text-xs font-bold"
              >
                Pay ${boardState.pendingDebt.amount}
              </button>
              <button
                type="button"
                onClick={() => onAction({ type: 'declare_bankruptcy' }, 'tap')}
                className="w-full py-2 rounded-xl bg-red-700 text-white text-xs font-bold"
              >
                Declare Bankruptcy
              </button>
            </div>
          )}
        </div>
      )}

      {/* Last Drawn Card */}
      {boardState.lastCardDrawn && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 flex items-center gap-3 text-slate-900 ${
            boardState.lastCardDrawn.deck === 'community_chest'
              ? 'bg-amber-50 border-amber-300'
              : 'bg-purple-50 border-purple-300'
          }`}
        >
          <div className="shrink-0">
            {boardState.lastCardDrawn.deck === 'community_chest' ? (
              <TreasureChestIllustration className="w-8 h-8" open />
            ) : (
              <SurpriseQuestionIllustration className="w-8 h-8" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold truncate">{boardState.lastCardDrawn.title}</p>
            <p className="text-[11px] text-slate-700 leading-snug">
              {boardState.lastCardDrawn.description}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
