import React from 'react';
import { NORMAL_PLAYER_TOKENS } from '../../shared/awaisBoardData';
import { BoardPlayerState } from '../../shared/types';
import { GoldenCrownIcon, SilverCrownIcon } from '../IdentityBadge';

export const TreasureChestIllustration: React.FC<{ className?: string; open?: boolean }> = ({
  className = 'w-10 h-10',
  open = false,
}) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    {/* Warm gold ambient glow */}
    <circle cx="32" cy="34" r="24" fill="#FBBF24" fillOpacity="0.18" />
    {/* Chest Lid */}
    <path
      d={
        open
          ? 'M10 22 C12 10, 52 10, 54 22 L51 28 L13 28 Z'
          : 'M11 26 C13 15, 51 15, 53 26 L53 32 L11 32 Z'
      }
      fill="#7C3F17"
      stroke="#D97706"
      strokeWidth="2.5"
    />
    {/* Lid Gold Trim Bands */}
    <path
      d={open ? 'M21 15 L21 28 M43 15 L43 28' : 'M21 18 L21 32 M43 18 L43 32'}
      stroke="#FCD34D"
      strokeWidth="3"
      strokeLinecap="round"
    />
    {/* Overflowing Coins when open or cracked */}
    <circle cx="24" cy="31" r="4" fill="#FDE047" stroke="#B45309" strokeWidth="1.2" />
    <circle cx="32" cy="29" r="4.5" fill="#FACC15" stroke="#B45309" strokeWidth="1.2" />
    <circle cx="40" cy="31" r="4" fill="#FDE047" stroke="#B45309" strokeWidth="1.2" />
    {/* Chest Base */}
    <rect x="11" y="31" width="42" height="22" rx="4" fill="#92400E" stroke="#F59E0B" strokeWidth="2.5" />
    {/* Base Wood Planks */}
    <line x1="12" y1="42" x2="52" y2="42" stroke="#5C280B" strokeWidth="1.8" />
    {/* Vertical Gold Straps */}
    <rect x="19" y="31" width="4" height="22" fill="#FBBF24" />
    <rect x="41" y="31" width="4" height="22" fill="#FBBF24" />
    {/* Center Lock Plate */}
    <rect x="27" y="29" width="10" height="11" rx="2" fill="#FDE047" stroke="#92400E" strokeWidth="1.5" />
    <circle cx="32" cy="34.5" r="1.8" fill="#451A03" />
  </svg>
);

export const SurpriseQuestionIllustration: React.FC<{ className?: string }> = ({
  className = 'w-10 h-10',
}) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="surpriseGrad" x1="12" y1="8" x2="52" y2="56" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#EC4899" />
        <stop offset="100%" stopColor="#7C3AED" />
      </linearGradient>
    </defs>
    <circle cx="32" cy="32" r="24" fill="url(#surpriseGrad)" fillOpacity="0.16" />
    {/* Sparkle Stars */}
    <path d="M14 18 L16 14 L18 18 L22 20 L18 22 L16 26 L14 22 L10 20 Z" fill="#EC4899" />
    <path d="M48 40 L49.5 37 L51 40 L54 41.5 L51 43 L49.5 46 L48 43 L45 41.5 Z" fill="#8B5CF6" />
    {/* Bold Question Mark */}
    <path
      d="M23 23 C23 16, 27.5 12, 33 12 C39.5 12, 43.5 16, 43.5 21.5 C43.5 26.5, 38.5 28.5, 35 31 C33 32.5, 32 34.5, 32 38"
      stroke="url(#surpriseGrad)"
      strokeWidth="7.5"
      strokeLinecap="round"
    />
    <circle cx="32" cy="49" r="4.5" fill="url(#surpriseGrad)" />
  </svg>
);

export const JailIllustration: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    {/* Cell Frame */}
    <rect x="10" y="10" width="44" height="44" rx="6" fill="#EA580C" fillOpacity="0.18" stroke="#9A3412" strokeWidth="2.5" />
    {/* Steel Bars */}
    <line x1="20" y1="11" x2="20" y2="53" stroke="#334155" strokeWidth="3.5" />
    <line x1="32" y1="11" x2="32" y2="53" stroke="#334155" strokeWidth="3.5" />
    <line x1="44" y1="11" x2="44" y2="53" stroke="#334155" strokeWidth="3.5" />
    {/* Crossbar */}
    <line x1="11" y1="26" x2="53" y2="26" stroke="#475569" strokeWidth="2.5" />
    <line x1="11" y1="40" x2="53" y2="40" stroke="#475569" strokeWidth="2.5" />
    {/* Padlock Emblem */}
    <rect x="26" y="29" width="12" height="10" rx="2" fill="#F59E0B" stroke="#78350F" strokeWidth="1.5" />
    <path d="M29 29 V25.5 C29 23.8, 35 23.8, 35 25.5 V29" stroke="#78350F" strokeWidth="2" />
  </svg>
);

export const GoIllustration: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <circle cx="32" cy="32" r="26" fill="#DC2626" fillOpacity="0.12" />
    {/* Bold Forward Arrow */}
    <path
      d="M50 44 H22 L28 38 M22 44 L28 50"
      stroke="#DC2626"
      strokeWidth="4.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <text
      x="32"
      y="30"
      textAnchor="middle"
      fill="#B91C1C"
      fontSize="22"
      fontWeight="900"
      fontFamily="Outfit, sans-serif"
    >
      GO
    </text>
  </svg>
);

export const FreeParkingIllustration: React.FC<{ className?: string }> = ({
  className = 'w-12 h-12',
}) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <circle cx="32" cy="32" r="25" fill="#0D9488" fillOpacity="0.14" />
    {/* Classic Car Silhouette */}
    <path
      d="M15 36 L19 25 C20 22, 23 20, 27 20 H37 C41 20, 44 22, 45 25 L49 36 Z"
      fill="#EF4444"
      stroke="#991B1B"
      strokeWidth="2"
    />
    <rect x="12" y="34" width="40" height="10" rx="4" fill="#DC2626" stroke="#991B1B" strokeWidth="2" />
    <rect x="21" y="23" width="22" height="8" rx="2" fill="#E0F2FE" />
    <circle cx="21" cy="45" r="5" fill="#1E293B" stroke="#CBD5E1" strokeWidth="2" />
    <circle cx="43" cy="45" r="5" fill="#1E293B" stroke="#CBD5E1" strokeWidth="2" />
  </svg>
);

export const GoToJailIllustration: React.FC<{ className?: string }> = ({
  className = 'w-12 h-12',
}) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <circle cx="32" cy="32" r="25" fill="#B91C1C" fillOpacity="0.14" />
    {/* Police / Arrest Siren & Badge */}
    <path d="M22 36 C22 25, 42 25, 42 36 Z" fill="#EF4444" stroke="#7F1D1D" strokeWidth="2.2" />
    <rect x="18" y="36" width="28" height="7" rx="2.5" fill="#1E293B" />
    <path d="M32 14 V20 M19 19 L23 23 M45 19 L41 23" stroke="#F59E0B" strokeWidth="3" strokeLinecap="round" />
    {/* Diagonal Arrest Arrow */}
    <path d="M20 50 L44 50 M38 45 L44 50 L38 55" stroke="#B91C1C" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const RailwayIllustration: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect x="11" y="8" width="26" height="25" rx="5" fill="#1E293B" stroke="#0F172A" strokeWidth="2" />
    <rect x="15" y="13" width="18" height="9" rx="2" fill="#BAE6FD" />
    <circle cx="17" cy="28" r="2.2" fill="#FBBF24" />
    <circle cx="31" cy="28" r="2.2" fill="#FBBF24" />
    <path d="M15 33 L10 41 M33 33 L38 41 M13 38 H35" stroke="#334155" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

export const UtilityIllustration: React.FC<{ kind: 'solar' | 'water'; className?: string }> = ({
  kind,
  className = 'w-8 h-8',
}) => {
  if (kind === 'solar') {
    return (
      <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
        <circle cx="24" cy="24" r="16" fill="#F59E0B" fillOpacity="0.18" />
        <path
          d="M26 8 L14 26 H24 L22 40 L34 22 H24 Z"
          fill="#F59E0B"
          stroke="#B45309"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="16" fill="#0EA5E9" fillOpacity="0.18" />
      <path
        d="M24 9 C24 9, 13 22, 13 29 C13 35.5, 18 40, 24 40 C30 40, 35 35.5, 35 29 C35 22, 24 9, 24 9 Z"
        fill="#0EA5E9"
        stroke="#0369A1"
        strokeWidth="2"
      />
      <path d="M19 30 C19 33, 21 35, 24 35" stroke="#E0F2FE" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
};

export const TaxIllustration: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <circle cx="24" cy="24" r="16" fill="#DC2626" fillOpacity="0.14" />
    <circle cx="24" cy="24" r="12" fill="#FDE047" stroke="#B45309" strokeWidth="2.2" />
    <text
      x="24"
      y="29"
      textAnchor="middle"
      fill="#78350F"
      fontSize="15"
      fontWeight="800"
      fontFamily="Outfit, sans-serif"
    >
      $
    </text>
  </svg>
);

export const BoardTokenPiece: React.FC<{
  player: BoardPlayerState;
  compact?: boolean;
  boardTile?: boolean;
  hopping?: boolean;
}> = ({ player, compact = false, boardTile = false, hopping = false }) => {
  const size = boardTile
    ? 'w-3 h-3 sm:w-5 sm:h-5'
    : compact
    ? 'w-5 h-5'
    : 'w-8 h-8';
  const crownSize = boardTile
    ? 'w-2 h-2 sm:w-3.5 sm:h-3.5 -mt-0.5'
    : compact
    ? 'w-3.5 h-3.5 -mt-0.5'
    : 'w-4.5 h-4.5 -mt-0.5';
  const hopClass = hopping ? 'token-hopping' : '';

  if (player.role === 'owner') {
    return (
      <div
        className={`${size} ${hopClass} relative rounded-full bg-gradient-to-br from-slate-50 via-slate-200 to-slate-400 border sm:border-2 border-amber-500 shadow-[0_2px_4px_rgba(0,0,0,0.45)] flex items-center justify-center shrink-0`}
        title={`${player.username} (Owner)`}
      >
        <GoldenCrownIcon className={crownSize} />
      </div>
    );
  }

  if (player.role === 'admin') {
    return (
      <div
        className={`${size} ${hopClass} relative rounded-full bg-gradient-to-br from-amber-300 via-amber-400 to-amber-600 border sm:border-2 border-white shadow-[0_2px_4px_rgba(0,0,0,0.45)] flex items-center justify-center shrink-0`}
        title={`${player.username} (Admin)`}
      >
        <SilverCrownIcon className={crownSize} />
      </div>
    );
  }

  const tok = NORMAL_PLAYER_TOKENS.find((t) => t.id === player.tokenId) || NORMAL_PLAYER_TOKENS[0];
  return (
    <div
      className={`${size} ${hopClass} rounded-full border sm:border-2 border-white shadow-[0_2px_4px_rgba(0,0,0,0.4)] flex items-center justify-center ${
        boardTile ? 'text-[6px] sm:text-[10px]' : 'text-[10px]'
      } font-extrabold text-white shrink-0 leading-none`}
      style={{
        background: `radial-gradient(circle at 32% 28%, rgba(255,255,255,0.42), transparent 55%), ${tok.color}`,
      }}
      title={`${player.username} (${tok.label})`}
    >
      {player.username.slice(0, 1).toUpperCase()}
    </div>
  );
};
