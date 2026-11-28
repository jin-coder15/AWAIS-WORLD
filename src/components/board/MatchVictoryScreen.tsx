import React, { useMemo } from 'react';
import { ArrowLeft, Crown, RotateCcw, Trophy } from 'lucide-react';
import { AWAIS_BOARD_SPACES } from '../../shared/awaisBoardData';
import { AwaisBoardGameState } from '../../shared/types';
import { BoardTokenPiece } from './BoardIllustrations';
import { RoleInlineTag } from '../IdentityBadge';

interface MatchVictoryScreenProps {
  boardState: AwaisBoardGameState;
  isHost: boolean;
  canKickPlayer?: (p: AwaisBoardGameState['players'][number]) => boolean;
  onRequestKickPlayer?: (p: AwaisBoardGameState['players'][number]) => void;
  onNewMatch: () => void;
  onReturnToGames: () => void;
}

export const MatchVictoryScreen: React.FC<MatchVictoryScreenProps> = ({
  boardState,
  isHost,
  canKickPlayer,
  onRequestKickPlayer,
  onNewMatch,
  onReturnToGames,
}) => {
  const rankings = useMemo(() => {
    return [...boardState.players]
      .map((p) => {
        const ownedSpaces = Object.entries(boardState.properties).filter(
          ([, pr]) => pr.ownerSessionId === p.sessionId
        );
        const assetValue = ownedSpaces.reduce((sum, [idxStr, pr]) => {
          const sp = AWAIS_BOARD_SPACES[Number(idxStr)];
          const propVal = pr.mortgaged ? (sp.mortgageValue || 0) : (sp.price || 0);
          const buildVal = (pr.houses || 0) * (sp.houseCost || 0);
          return sum + propVal + buildVal;
        }, 0);
        return {
          player: p,
          ownedCount: ownedSpaces.length,
          netWorth: p.bankrupt ? 0 : p.cash + assetValue,
          isWinner: p.sessionId === boardState.winnerSessionId,
        };
      })
      .sort((a, b) => {
        if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
        if (a.player.bankrupt !== b.player.bankrupt) return a.player.bankrupt ? 1 : -1;
        return b.netWorth - a.netWorth;
      });
  }, [boardState.players, boardState.properties, boardState.winnerSessionId]);

  const durationLabel = useMemo(() => {
    if (!boardState.matchStats?.startedAt) return 'Completed';
    const sec = Math.max(1, Math.round((Date.now() - boardState.matchStats.startedAt) / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  }, [boardState.matchStats?.startedAt]);

  return (
    <div className="rounded-3xl bg-gradient-to-br from-[#0F3D30] via-[#0B2D24] to-[#081F19] border-2 border-amber-400/50 p-5 sm:p-8 text-white shadow-2xl card-reveal-in space-y-6">
      {/* Winner Hero */}
      <div className="text-center space-y-3">
        <div className="w-14 h-14 sm:w-16 sm:h-16 mx-auto rounded-2xl bg-gradient-to-br from-amber-300 via-amber-400 to-amber-600 text-slate-950 flex items-center justify-center shadow-lg shadow-amber-500/25">
          <Crown className="w-8 h-8 sm:w-9 sm:h-9" />
        </div>
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
            Match Completed · AWAIS WORLD Champion
          </p>
          <h2 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
            {boardState.winnerUsername} Wins!
          </h2>
          {boardState.winnerRole && (
            <p className="text-xs text-emerald-200">
              <RoleInlineTag role={boardState.winnerRole} /> · Sole Remaining Property Tycoon
            </p>
          )}
        </div>
      </div>

      {/* Match Statistics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl bg-white/10 border border-white/10 p-3 text-center">
          <p className="text-[11px] text-emerald-200">Turns Played</p>
          <p className="font-mono text-lg font-extrabold text-white">
            {boardState.matchStats?.turnsPlayed ?? 0}
          </p>
        </div>
        <div className="rounded-xl bg-white/10 border border-white/10 p-3 text-center">
          <p className="text-[11px] text-emerald-200">Dice Rolls</p>
          <p className="font-mono text-lg font-extrabold text-white">
            {boardState.matchStats?.totalRolls ?? 0}
          </p>
        </div>
        <div className="rounded-xl bg-white/10 border border-white/10 p-3 text-center">
          <p className="text-[11px] text-emerald-200">Properties Sold</p>
          <p className="font-mono text-lg font-extrabold text-white">
            {boardState.matchStats?.propertiesBought ?? 0}
          </p>
        </div>
        <div className="rounded-xl bg-white/10 border border-white/10 p-3 text-center">
          <p className="text-[11px] text-emerald-200">Match Duration</p>
          <p className="font-mono text-lg font-extrabold text-white">{durationLabel}</p>
        </div>
      </div>

      {/* Final Player Rankings */}
      <div className="rounded-2xl bg-black/25 border border-white/10 overflow-hidden">
        <div className="px-4 py-3 border-b border-white/10 flex items-center gap-2 text-xs font-bold text-amber-200">
          <Trophy className="w-4 h-4 text-amber-400" />
          <span>Final Player Standings &amp; Balances</span>
        </div>
        <div className="divide-y divide-white/10">
          {rankings.map((r, idx) => {
            const showKick = Boolean(canKickPlayer?.(r.player) && onRequestKickPlayer);
            return (
              <div
                key={r.player.sessionId}
                className={`px-3 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 ${
                  r.isWinner ? 'bg-amber-400/10' : ''
                }`}
              >
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <span className="font-mono text-sm font-extrabold text-amber-300 w-5 shrink-0">
                    #{idx + 1}
                  </span>
                  <BoardTokenPiece player={r.player} />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white truncate">{r.player.username}</p>
                    <p className="text-[11px] text-emerald-200/80">
                      {r.isWinner ? 'Champion' : r.player.bankrupt ? 'Bankrupt' : 'Active'} ·{' '}
                      {r.ownedCount} Deeds
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="text-right">
                    <p className="font-mono text-xs sm:text-sm font-extrabold text-emerald-300">
                      ${r.player.cash.toLocaleString()} Cash
                    </p>
                    <p className="font-mono text-[11px] text-slate-300">
                      Net Worth: ${r.netWorth.toLocaleString()}
                    </p>
                  </div>
                  {showKick && (
                    <button
                      type="button"
                      onClick={() => onRequestKickPlayer!(r.player)}
                      className="px-2.5 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/35 text-red-200 border border-red-400/40 text-[11px] font-semibold transition-colors"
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

      {/* Victory Controls */}
      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
        {isHost && (
          <button
            type="button"
            onClick={onNewMatch}
            className="px-5 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-extrabold flex items-center gap-2 shadow-lg transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>New Match</span>
          </button>
        )}
        <button
          type="button"
          onClick={onReturnToGames}
          className="px-5 py-3 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 text-sm font-bold flex items-center gap-2 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to Games</span>
        </button>
      </div>
    </div>
  );
};
