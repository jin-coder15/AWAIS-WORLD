import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { GoldenCrownIcon, SilverCrownIcon } from './IdentityBadge';

export const RoomEntryToast: React.FC = () => {
  const { entryNotices, dismissEntryNotice, reducedMotion } = usePlatform();
  const active = entryNotices[0] || null;

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => {
      dismissEntryNotice(active.eventId);
    }, 5500);
    return () => clearTimeout(timer);
  }, [active, dismissEntryNotice]);

  if (!active) return null;

  const isOwner = active.role === 'owner';

  return (
    <div className="fixed bottom-5 right-5 z-[110] pointer-events-none max-w-sm w-[calc(100%-2.5rem)]">
      <AnimatePresence>
        <motion.div
          key={active.eventId}
          initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
          transition={{ duration: 0.22 }}
          className={`pointer-events-auto rounded-2xl p-[1.5px] shadow-xl ${
            isOwner
              ? 'bg-gradient-to-r from-amber-400 via-slate-300 to-amber-500'
              : 'bg-gradient-to-r from-amber-300 via-slate-200 to-slate-400'
          }`}
        >
          <div className="rounded-[14px] bg-slate-950 text-slate-100 px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  isOwner
                    ? 'bg-slate-200 border-amber-400'
                    : 'bg-amber-400 border-slate-200'
                }`}
              >
                {isOwner ? (
                  <GoldenCrownIcon className="w-6 h-6" />
                ) : (
                  <SilverCrownIcon className="w-6 h-6" />
                )}
              </div>
              <div className="min-w-0">
                <p
                  className={`font-display text-sm font-bold tracking-wide truncate ${
                    isOwner ? 'text-amber-300' : 'text-slate-100'
                  }`}
                >
                  {active.headline}
                </p>
                {active.subline && (
                  <p className="text-xs font-medium text-slate-300 truncate mt-0.5">
                    {active.subline}
                  </p>
                )}
              </div>
            </div>
            <button
              onClick={() => dismissEntryNotice(active.eventId)}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Dismiss entry notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
