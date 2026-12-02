import React, { useState } from 'react';
import {
  Bell,
  Crown,
  Gamepad2,
  Home,
  LogOut,
  Menu,
  Settings,
  Shield,
  Trophy,
  User,
  Users,
  X,
} from 'lucide-react';
import { NavSection, usePlatform } from '../context/PlatformContext';
import { GoldenCrownIcon, IdentityBadge } from './IdentityBadge';

export const SidebarLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    session,
    platformStatus,
    currentRoom,
    notifications,
    wsConnected,
    activeNav,
    setActiveNav,
    logout,
  } = usePlatform();

  const [mobileOpen, setMobileOpen] = useState(false);

  if (!session) return null;

  const baseItems: Array<{ id: NavSection; label: string; icon: React.ReactNode; count?: number }> = [
    { id: 'home', label: 'Home', icon: <Home className="w-4 h-4" /> },
    { id: 'games', label: 'Games', icon: <Gamepad2 className="w-4 h-4" /> },
    { id: 'friends', label: 'Friends', icon: <Users className="w-4 h-4" /> },
    { id: 'profile', label: 'Player Profile', icon: <User className="w-4 h-4" /> },
    { id: 'leaderboards', label: 'Leaderboards', icon: <Trophy className="w-4 h-4" /> },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: <Bell className="w-4 h-4" />,
      count: notifications.length > 0 ? notifications.length : undefined,
    },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const handleSelect = (id: NavSection) => {
    setActiveNav(id);
    setMobileOpen(false);
  };

  const renderNavContent = () => (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className="px-5 py-5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center shadow-sm shrink-0">
          <GoldenCrownIcon className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <span className="font-display text-lg font-extrabold tracking-tight block truncate">
            AWAIS WORLD
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400 block truncate">
            Gaming Hub
          </span>
        </div>
      </div>

      {/* Main Nav Links */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {baseItems.map((item) => {
          const isActive =
            activeNav === item.id || (activeNav === 'game-details' && item.id === 'games');
          return (
            <button
              key={item.id}
              onClick={() => handleSelect(item.id)}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-3">
                {item.icon}
                <span>{item.label}</span>
              </span>
              {item.count !== undefined && (
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}

        {/* Strictly private staff dashboards — NEVER shown to ordinary players */}
        {session.role === 'owner' && (
          <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800 space-y-1">
            <p className="px-3.5 pb-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
              Private Authority
            </p>
            <button
              onClick={() => handleSelect('owner-dashboard')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                activeNav === 'owner-dashboard'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <Crown className="w-4 h-4 text-amber-500" />
              <span>Owner Dashboard</span>
            </button>
          </div>
        )}

        {(session.role === 'admin' || session.role === 'owner') && (
          <div className={session.role === 'admin' ? 'pt-4 mt-4 border-t border-slate-200 dark:border-slate-800 space-y-1' : 'space-y-1'}>
            {session.role === 'admin' && (
              <p className="px-3.5 pb-1 text-xs font-semibold text-pink-600 dark:text-pink-400">
                Moderation
              </p>
            )}
            <button
              onClick={() => handleSelect('admin-dashboard')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                activeNav === 'admin-dashboard'
                  ? 'bg-pink-500/15 text-pink-700 dark:text-pink-300 font-semibold'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <Shield className="w-4 h-4 text-pink-500" />
              <span>Admin Dashboard</span>
            </button>
          </div>
        )}
      </nav>

      {/* Bottom Session Card */}
      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center gap-3 min-w-0">
          <IdentityBadge role={session.role} size="md" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate">{session.username}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {session.role === 'owner'
                ? 'Verified Owner'
                : session.role === 'admin'
                ? 'Verified Admin'
                : 'Temporary Session'}
            </p>
          </div>
        </div>
        <button
          onClick={logout}
          className="w-full py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-2"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Leave Session</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[var(--awais-bg-canvas)] text-slate-900 dark:text-slate-100">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-[260px] lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-[var(--awais-surface)] border-r border-slate-200 dark:border-slate-800 z-30">
        {renderNavContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full border-r border-slate-200 dark:border-slate-800 z-10">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-4 p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close navigation menu"
            >
              <X className="w-5 h-5" />
            </button>
            {renderNavContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-[260px] flex flex-col min-w-0 max-w-full overflow-x-clip">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-14 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-display font-bold text-sm sm:text-base truncate lg:hidden">
              AWAIS WORLD
            </span>
            {currentRoom && (
              <button
                onClick={() => setActiveNav('games')}
                className="text-[11px] sm:text-xs font-mono font-semibold text-amber-600 dark:text-amber-400 hover:underline truncate max-w-[130px] sm:max-w-none"
              >
                {currentRoom.roomId} ({currentRoom.playerCount}/{currentRoom.maxPlayers})
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-4 shrink-0 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            {platformStatus && (
              <span className="font-mono whitespace-nowrap">
                {platformStatus.activeUsers}/{platformStatus.globalLimit}
                <span className="hidden xs:inline sm:inline"> Online</span>
              </span>
            )}
            <span aria-hidden="true">·</span>
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  wsConnected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <span>{wsConnected ? 'Live' : 'Syncing'}</span>
            </span>
          </div>
        </header>

        {/* Owner Announcement Banner if configured */}
        {platformStatus?.announcementBanner && (
          <div className="bg-amber-500/10 border-b border-amber-500/20 px-4 sm:px-6 py-2 text-xs font-medium text-amber-800 dark:text-amber-300 break-words">
            {platformStatus.announcementBanner}
          </div>
        )}

        {/* Active Viewport */}
        <main
          className={`flex-1 w-full min-w-0 mx-auto ${
            activeNav === 'games' && currentRoom?.gameId === 'awais-world'
              ? 'p-2.5 sm:p-4 lg:p-5 max-w-[1640px]'
              : 'p-3 sm:p-6 lg:p-8 max-w-7xl'
          }`}
        >
          {children}
        </main>
      </div>
    </div>
  );
};
