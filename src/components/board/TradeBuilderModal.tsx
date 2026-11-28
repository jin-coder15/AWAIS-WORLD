import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, AlertCircle, X } from 'lucide-react';
import { AWAIS_BOARD_SPACES, PROPERTY_GROUP_META } from '../../shared/awaisBoardData';
import { AwaisBoardGameState, BoardPlayerState } from '../../shared/types';

interface TradeBuilderModalProps {
  open: boolean;
  boardState: AwaisBoardGameState;
  myPlayer: BoardPlayerState | null;
  onClose: () => void;
  onSubmitTrade: (payload: {
    toSessionId: string;
    offerCash: number;
    offerProperties: number[];
    requestCash: number;
    requestProperties: number[];
  }) => void;
}

export const TradeBuilderModal: React.FC<TradeBuilderModalProps> = ({
  open,
  boardState,
  myPlayer,
  onClose,
  onSubmitTrade,
}) => {
  const candidates = useMemo(
    () =>
      boardState.players.filter(
        (p) => !p.bankrupt && p.sessionId !== myPlayer?.sessionId
      ),
    [boardState.players, myPlayer?.sessionId]
  );

  const [selectedTargetId, setSelectedTargetId] = useState<string>('');
  const [offerCash, setOfferCash] = useState<number>(0);
  const [requestCash, setRequestCash] = useState<number>(0);
  const [offerProps, setOfferProps] = useState<number[]>([]);
  const [requestProps, setRequestProps] = useState<number[]>([]);

  if (!open || !myPlayer) return null;

  const activeTarget =
    candidates.find((c) => c.sessionId === selectedTargetId) || candidates[0] || null;
  const activeTargetId = activeTarget?.sessionId || '';

  const groupHasBuildings = (group?: string) => {
    if (!group) return false;
    return AWAIS_BOARD_SPACES.some(
      (s) => s.group === group && (boardState.properties[s.index]?.houses || 0) > 0
    );
  };

  const myOwnedIndices = Object.entries(boardState.properties)
    .filter(([, pr]) => pr.ownerSessionId === myPlayer.sessionId)
    .map(([idx]) => Number(idx))
    .sort((a, b) => a - b);

  const targetOwnedIndices = activeTargetId
    ? Object.entries(boardState.properties)
        .filter(([, pr]) => pr.ownerSessionId === activeTargetId)
        .map(([idx]) => Number(idx))
        .sort((a, b) => a - b)
    : [];

  const safeOfferCash = Math.max(0, Math.min(myPlayer.cash, Math.floor(offerCash || 0)));
  const safeRequestCash = Math.max(
    0,
    Math.min(activeTarget?.cash || 0, Math.floor(requestCash || 0))
  );

  const isTradeEmpty =
    safeOfferCash === 0 &&
    safeRequestCash === 0 &&
    offerProps.length === 0 &&
    requestProps.length === 0;

  const handleClose = () => {
    setOfferCash(0);
    setRequestCash(0);
    setOfferProps([]);
    setRequestProps([]);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto card-reveal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <ArrowLeftRight className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-lg font-extrabold">Create Trade Offer</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Exchange properties and cash cleanly with another player
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close trade modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {candidates.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            No active trading partners available right now.
          </p>
        ) : (
          <>
            {/* Partner Selector */}
            <div>
              <label className="block text-xs font-bold mb-1.5">Trading Partner</label>
              <select
                value={activeTargetId}
                onChange={(e) => {
                  setSelectedTargetId(e.target.value);
                  setRequestProps([]);
                  setRequestCash(0);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
              >
                {candidates.map((p) => (
                  <option key={p.sessionId} value={p.sessionId}>
                    {p.username} — ${p.cash.toLocaleString()} Cash
                  </option>
                ))}
              </select>
            </div>

            {/* Dual Side Builder */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Your Side */}
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/15 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-extrabold text-emerald-800 dark:text-emerald-300">
                    You Offer
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    Max ${myPlayer.cash.toLocaleString()}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <input
                    type="number"
                    min={0}
                    max={myPlayer.cash}
                    value={safeOfferCash}
                    onChange={(e) => setOfferCash(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                  />
                  <input
                    type="range"
                    min={0}
                    max={myPlayer.cash}
                    step={10}
                    value={safeOfferCash}
                    onChange={(e) => setOfferCash(Number(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                </div>

                <p className="text-[11px] font-bold pt-1">Your Properties</p>
                <div className="max-h-36 overflow-y-auto space-y-1.5 text-xs pr-1">
                  {myOwnedIndices.length === 0 ? (
                    <p className="text-slate-400 text-[11px]">No properties owned</p>
                  ) : (
                    myOwnedIndices.map((idx) => {
                      const sp = AWAIS_BOARD_SPACES[idx];
                      const prop = boardState.properties[idx];
                      const blocked = groupHasBuildings(sp.group);
                      const hex = sp.group ? PROPERTY_GROUP_META[sp.group].hex : '#64748B';
                      return (
                        <label
                          key={idx}
                          className={`flex items-center justify-between gap-2 p-1.5 rounded-lg border ${
                            blocked
                              ? 'opacity-50 border-slate-200 dark:border-slate-800 cursor-not-allowed'
                              : 'border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 cursor-pointer'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              disabled={blocked}
                              checked={offerProps.includes(idx)}
                              onChange={(e) =>
                                setOfferProps((prev) =>
                                  e.target.checked
                                    ? [...prev, idx]
                                    : prev.filter((x) => x !== idx)
                                )
                              }
                            />
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: hex }}
                            />
                            <span className="truncate font-medium">{sp.name}</span>
                          </span>
                          {blocked ? (
                            <span className="text-[10px] text-amber-600 shrink-0">Built</span>
                          ) : prop?.mortgaged ? (
                            <span className="text-[10px] text-red-500 shrink-0">Mortgaged</span>
                          ) : null}
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Partner Side */}
              <div className="rounded-xl border border-amber-500/30 bg-amber-50/40 dark:bg-amber-950/15 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-extrabold text-amber-800 dark:text-amber-300">
                    You Request
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    Max ${(activeTarget?.cash || 0).toLocaleString()}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <input
                    type="number"
                    min={0}
                    max={activeTarget?.cash || 0}
                    value={safeRequestCash}
                    onChange={(e) => setRequestCash(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                  />
                  <input
                    type="range"
                    min={0}
                    max={activeTarget?.cash || 0}
                    step={10}
                    value={safeRequestCash}
                    onChange={(e) => setRequestCash(Number(e.target.value))}
                    className="w-full accent-amber-500"
                  />
                </div>

                <p className="text-[11px] font-bold pt-1">
                  {activeTarget?.username}&apos;s Properties
                </p>
                <div className="max-h-36 overflow-y-auto space-y-1.5 text-xs pr-1">
                  {targetOwnedIndices.length === 0 ? (
                    <p className="text-slate-400 text-[11px]">No properties owned</p>
                  ) : (
                    targetOwnedIndices.map((idx) => {
                      const sp = AWAIS_BOARD_SPACES[idx];
                      const prop = boardState.properties[idx];
                      const blocked = groupHasBuildings(sp.group);
                      const hex = sp.group ? PROPERTY_GROUP_META[sp.group].hex : '#64748B';
                      return (
                        <label
                          key={idx}
                          className={`flex items-center justify-between gap-2 p-1.5 rounded-lg border ${
                            blocked
                              ? 'opacity-50 border-slate-200 dark:border-slate-800 cursor-not-allowed'
                              : 'border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 cursor-pointer'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              disabled={blocked}
                              checked={requestProps.includes(idx)}
                              onChange={(e) =>
                                setRequestProps((prev) =>
                                  e.target.checked
                                    ? [...prev, idx]
                                    : prev.filter((x) => x !== idx)
                                )
                              }
                            />
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: hex }}
                            />
                            <span className="truncate font-medium">{sp.name}</span>
                          </span>
                          {blocked ? (
                            <span className="text-[10px] text-amber-600 shrink-0">Built</span>
                          ) : prop?.mortgaged ? (
                            <span className="text-[10px] text-red-500 shrink-0">Mortgaged</span>
                          ) : null}
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Live Trade Review Summary */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1">
              <p className="font-bold text-slate-700 dark:text-slate-200">Trade Review</p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">Give:</span>{' '}
                ${safeOfferCash.toLocaleString()}
                {offerProps.length > 0 &&
                  ` + ${offerProps.map((i) => AWAIS_BOARD_SPACES[i].name).join(', ')}`}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-amber-700 dark:text-amber-400">Receive:</span>{' '}
                ${safeRequestCash.toLocaleString()}
                {requestProps.length > 0 &&
                  ` + ${requestProps.map((i) => AWAIS_BOARD_SPACES[i].name).join(', ')}`}
              </p>
              {isTradeEmpty && (
                <p className="text-[11px] text-slate-400 flex items-center gap-1 pt-0.5">
                  <AlertCircle className="w-3 h-3" />
                  <span>Select cash or at least one property to submit an offer.</span>
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isTradeEmpty || !activeTargetId}
                onClick={() => {
                  onSubmitTrade({
                    toSessionId: activeTargetId,
                    offerCash: safeOfferCash,
                    offerProperties: offerProps,
                    requestCash: safeRequestCash,
                    requestProperties: requestProps,
                  });
                  handleClose();
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-45 text-slate-950 text-xs font-extrabold"
              >
                Send Trade Offer
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
