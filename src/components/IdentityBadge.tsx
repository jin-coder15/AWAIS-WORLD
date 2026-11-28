import React from 'react';
import { Crown, Shield, User } from 'lucide-react';
import { UserRole } from '../shared/types';

interface IdentityBadgeProps {
  role: UserRole;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
}

export const GoldenCrownIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="goldCrownGrad" x1="2" y1="4" x2="30" y2="28" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FEF08A" />
        <stop offset="45%" stopColor="#F59E0B" />
        <stop offset="100%" stopColor="#B45309" />
      </linearGradient>
    </defs>
    <path
      d="M4 23L2.5 9.5L9.5 15L16 6L22.5 15L29.5 9.5L28 23H4Z"
      fill="url(#goldCrownGrad)"
      stroke="#78350F"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    <rect x="4" y="24.5" width="24" height="3" rx="1.2" fill="url(#goldCrownGrad)" stroke="#78350F" strokeWidth="1.2" />
    <circle cx="16" cy="5" r="2" fill="#FEF08A" stroke="#78350F" strokeWidth="1" />
    <circle cx="2.8" cy="8.5" r="1.6" fill="#FEF08A" stroke="#78350F" strokeWidth="1" />
    <circle cx="29.2" cy="8.5" r="1.6" fill="#FEF08A" stroke="#78350F" strokeWidth="1" />
  </svg>
);

export const SilverCrownIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="silverCrownGrad" x1="2" y1="4" x2="30" y2="28" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#F8FAFC" />
        <stop offset="50%" stopColor="#CBD5E1" />
        <stop offset="100%" stopColor="#64748B" />
      </linearGradient>
    </defs>
    <path
      d="M4 23L2.5 9.5L9.5 15L16 6L22.5 15L29.5 9.5L28 23H4Z"
      fill="url(#silverCrownGrad)"
      stroke="#334155"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    <rect x="4" y="24.5" width="24" height="3" rx="1.2" fill="url(#silverCrownGrad)" stroke="#334155" strokeWidth="1.2" />
    <circle cx="16" cy="5" r="2" fill="#F8FAFC" stroke="#334155" strokeWidth="1" />
  </svg>
);

export const IdentityBadge: React.FC<IdentityBadgeProps> = ({
  role,
  size = 'md',
  showLabel = false,
}) => {
  const boxSize =
    size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';

  if (role === 'owner') {
    return (
      <div className="inline-flex items-center gap-2 shrink-0">
        <div
          className={`${boxSize} relative rounded-xl bg-gradient-to-br from-slate-200 via-slate-300 to-slate-400 dark:from-slate-600 dark:via-slate-300 dark:to-slate-500 border border-amber-400 shadow-sm flex items-center justify-center`}
          title="Verified Platform Owner"
        >
          <GoldenCrownIcon className={size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-7 h-7' : 'w-5 h-5'} />
        </div>
        {showLabel && (
          <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 whitespace-nowrap">
            Owner · Golden Crown
          </span>
        )}
      </div>
    );
  }

  if (role === 'admin') {
    return (
      <div className="inline-flex items-center gap-2 shrink-0">
        <div
          className={`${boxSize} relative rounded-xl bg-gradient-to-br from-amber-300 via-amber-400 to-amber-500 border border-slate-300 shadow-sm flex items-center justify-center`}
          title="Verified Platform Admin"
        >
          <SilverCrownIcon className={size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-7 h-7' : 'w-5 h-5'} />
        </div>
        {showLabel && (
          <span className="text-xs font-semibold text-pink-600 dark:text-pink-400 whitespace-nowrap">
            Admin · Silver Crown
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-2 shrink-0">
      <div
        className={`${boxSize} rounded-xl bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300`}
        title="Temporary Player Session"
      >
        <User className={size === 'sm' ? 'w-3.5 h-3.5' : size === 'lg' ? 'w-5 h-5' : 'w-4 h-4'} />
      </div>
      {showLabel && (
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
          Guest Player
        </span>
      )}
    </div>
  );
};

export const RoleInlineTag: React.FC<{ role: UserRole }> = ({ role }) => {
  if (role === 'owner') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
        <Crown className="w-3.5 h-3.5" />
        Owner
      </span>
    );
  }
  if (role === 'admin') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-pink-600 dark:text-pink-400">
        <Shield className="w-3.5 h-3.5" />
        Admin
      </span>
    );
  }
  return <span className="text-xs text-slate-500 dark:text-slate-400">Player</span>;
};
