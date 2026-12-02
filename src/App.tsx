/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { PlatformProvider, usePlatform } from './context/PlatformContext';
import { CommonEntranceScreen } from './components/CommonEntranceScreen';
import { AccessDeniedScreen } from './components/AccessDeniedScreen';
import { SidebarLayout } from './components/SidebarLayout';
import { GlobalVictoryOverlay } from './components/GlobalVictoryOverlay';
import { RoomEntryToast } from './components/RoomEntryToast';
import { HomePage } from './pages/HomePage';
import { GamesPage } from './pages/GamesPage';
import { GameDetailsPage } from './pages/GameDetailsPage';
import { FriendsPage } from './pages/FriendsPage';
import { ProfilePage } from './pages/ProfilePage';
import { LeaderboardsPage } from './pages/LeaderboardsPage';
import { SettingsPage } from './pages/SettingsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { OwnerDashboardPage } from './pages/OwnerDashboardPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';

const HubShell: React.FC = () => {
  const { session, authInitialized, currentPath, activeNav } = usePlatform();

  if (!authInitialized) {
    return (
      <div className="min-h-screen bg-[var(--awais-bg-canvas)] text-[var(--awais-text-secondary)] flex items-center justify-center p-4">
        <div className="text-center space-y-2">
          <p className="font-display text-lg font-bold tracking-tight text-[var(--awais-text-primary)]">
            AWAIS WORLD
          </p>
          <p className="text-xs text-[var(--awais-text-muted)]">Verifying session...</p>
        </div>
      </div>
    );
  }

  if (!session) {
    return <CommonEntranceScreen />;
  }

  // Strict path-level role enforcement for authenticated sessions
  if (currentPath === '/owner' && session.role !== 'owner') {
    return <AccessDeniedScreen attemptedPath="/owner" />;
  }
  if (currentPath === '/admin' && session.role === 'player') {
    return <AccessDeniedScreen attemptedPath="/admin" />;
  }

  if (activeNav === 'owner-dashboard' && session.role !== 'owner') {
    return <AccessDeniedScreen attemptedPath="/owner" />;
  }
  if (activeNav === 'admin-dashboard' && session.role === 'player') {
    return <AccessDeniedScreen attemptedPath="/admin" />;
  }

  const renderPage = () => {
    switch (activeNav) {
      case 'home':
        return <HomePage />;
      case 'games':
        return <GamesPage />;
      case 'game-details':
        return <GameDetailsPage />;
      case 'friends':
        return <FriendsPage />;
      case 'profile':
        return <ProfilePage />;
      case 'leaderboards':
        return <LeaderboardsPage />;
      case 'settings':
        return <SettingsPage />;
      case 'notifications':
        return <NotificationsPage />;
      case 'owner-dashboard':
        return <OwnerDashboardPage />;
      case 'admin-dashboard':
        return <AdminDashboardPage />;
      default:
        return <HomePage />;
    }
  };

  return <SidebarLayout>{renderPage()}</SidebarLayout>;
};

export default function App() {
  return (
    <PlatformProvider>
      <HubShell />
      <GlobalVictoryOverlay />
      <RoomEntryToast />
    </PlatformProvider>
  );
}
