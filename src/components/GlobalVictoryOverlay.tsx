import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Trophy, X } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { GoldenCrownIcon, SilverCrownIcon } from './IdentityBadge';

export const GlobalVictoryOverlay: React.FC = () => {
  const { victoryQueue, dismissVictoryEvent, reducedMotion } = usePlatform();
  const active = victoryQueue[0] || null;

  useEffect(() => {
    if (!active) return;
    const duration = active.variant === 'standard_win' ? 5000 : 7500;
    const timer = setTimeout(() => {
      dismissVictoryEvent(active.eventId);
    }, duration);
    return () => clearTimeout(timer);
  }, [active, dismissVictoryEvent]);

  if (!active) return null;

  // Normal Player Victory — simple, subtle, lightweight notification (NO crown, NO royal effects)
  if (active.variant === 'standard_win') {
    return (
      <div className="fixed top-4 right-4 z-[120] pointer-events-none max-w-sm w-[calc(100%-2rem)]">
        <AnimatePresence>
          <motion.div
            key={active.eventId}
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.97 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg px-4 py-3 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                <Trophy className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                  Match Winner · {active.gameName}
                </p>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {active.winnerUsername}
                </p>
              </div>
            </div>
            <button
              onClick={() => dismissVictoryEvent(active.eventId)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Dismiss victory notification"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        </AnimatePresence>
      </div>
    );
  }

  const isKing = active.variant === 'kings_win';

  return (
    <div className="fixed inset-x-0 top-5 z-[120] pointer-events-none flex justify-center px-4">
      <AnimatePresence>
        <motion.div
          key={active.eventId}
          initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -24, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -16, scale: 0.96 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className={`pointer-events-auto relative w-full max-w-md rounded-2xl p-[2px] shadow-2xl ${
            isKing
              ? 'bg-gradient-to-br from-amber-300 via-slate-200 to-amber-500'
              : 'bg-gradient-to-br from-pink-400 via-slate-200 to-rose-500'
          }`}
        >
          <div
            className={`relative rounded-[14px] px-6 py-5 text-center overflow-hidden ${
              isKing
                ? 'bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 text-slate-100'
                : 'bg-gradient-to-b from-[#2A1023] via-[#1E1022] to-[#130B18] text-rose-50'
            }`}
          >
            {/* Subtle metallic highlight sweep */}
            <div
              className={`royal-shimmer absolute inset-0 opacity-20 pointer-events-none ${
                isKing
                  ? 'bg-gradient-to-r from-transparent via-amber-300/40 to-transparent'
                  : 'bg-gradient-to-r from-transparent via-pink-300/40 to-transparent'
              }`}
            />

            <button
              onClick={() => dismissVictoryEvent(active.eventId)}
              className="absolute top-3 right-3 p-1.5 rounded-lg text-slate-300/70 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Close royal announcement"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="relative flex flex-col items-center">
              <div
                className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-3 border shadow-lg ${
                  isKing
                    ? 'bg-gradient-to-br from-slate-300 via-slate-100 to-slate-400 border-amber-400'
                    : 'bg-gradient-to-br from-pink-200 via-rose-100 to-slate-300 border-pink-300'
                }`}
              >
                {isKing ? (
                  <GoldenCrownIcon className="w-10 h-10" />
                ) : (
                  <SilverCrownIcon className="w-10 h-10" />
                )}
              </div>

              <h2
                className={`font-display text-3xl sm:text-4xl font-extrabold tracking-tight leading-none ${
                  isKing
                    ? 'bg-gradient-to-r from-slate-100 via-amber-200 to-slate-200 bg-clip-text text-transparent'
                    : 'bg-gradient-to-r from-pink-200 via-white to-pink-300 bg-clip-text text-transparent'
                }`}
              >
                {isKing ? "KING'S WIN" : "QUEEN'S WIN"}
              </h2>

              <p
                className={`mt-2 text-lg font-semibold truncate max-w-full px-2 ${
                  isKing ? 'text-amber-300' : 'text-pink-200'
                }`}
              >
                {active.winnerUsername}
              </p>

              <p className="mt-1 text-xs text-slate-300/80">
                Champion of {active.gameName}
              </p>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
