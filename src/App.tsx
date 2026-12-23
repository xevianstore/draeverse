import { useEffect, useState } from 'react';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InviteBanner } from './components/InviteBanner';
import { ToastProvider } from './components/Toast';
import { AuthProvider } from './context/AuthContext';
import { NavRoute } from './lib/types';
import { AdminView } from './views/AdminView';
import { ArtistsView } from './views/ArtistsView';
import { ChatView } from './views/ChatView';
import { CommunitiesView } from './views/CommunitiesView';
import { DiscoverView } from './views/DiscoverView';
import { FeedView } from './views/FeedView';
import { HomeView } from './views/HomeView';
import { LiveView } from './views/LiveView';
import { MediaView } from './views/MediaView';
import { NoticesView } from './views/NoticesView';
import { ProfileView } from './views/ProfileView';
import { ShortsView } from './views/ShortsView';

const VALID_ROUTES: NavRoute[] = [
  'home',
  'feed',
  'chat',
  'discover',
  'communities',
  'shorts',
  'live',
  'artists',
  'media',
  'notices',
  'profile',
  'admin',
];

function AppContent() {
  const [route, setRoute] = useState<NavRoute>('home');
  const [refId, setRefId] = useState<string | undefined>(undefined);
  const [prevRoute, setPrevRoute] = useState<NavRoute>('home');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const v = params.get('view') as NavRoute | null;
    const id = params.get('id') || undefined;
    if (v && VALID_ROUTES.includes(v)) {
      setRoute(v);
      setRefId(id);
    }
  }, []);

  const handleNavigate = (nextRoute: NavRoute, nextRefId?: string) => {
    if (nextRoute !== route) {
      setPrevRoute(route);
    }
    setRoute(nextRoute);
    setRefId(nextRefId);
    try {
      const url = new URL(window.location.href);
      if (nextRoute === 'home' && !nextRefId) {
        url.searchParams.delete('view');
        url.searchParams.delete('id');
      } else {
        url.searchParams.set('view', nextRoute);
        if (nextRefId) url.searchParams.set('id', nextRefId);
        else url.searchParams.delete('id');
      }
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // ignore history errors inside restricted frames
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  return (
    <AppShell route={route} onNavigate={handleNavigate}>
      <InviteBanner
        onAcceptStream={(streamId) => handleNavigate('live', streamId)}
      />
      {route === 'home' && <HomeView onNavigate={handleNavigate} />}
      {route === 'feed' && <FeedView onNavigate={handleNavigate} />}
      {route === 'chat' && <ChatView initialRoomId={refId} onNavigate={handleNavigate} />}
      {route === 'discover' && <DiscoverView onNavigate={handleNavigate} />}
      {route === 'communities' && <CommunitiesView onNavigate={handleNavigate} />}
      {route === 'shorts' && <ShortsView initialVideoId={refId} onNavigate={handleNavigate} />}
      {route === 'live' && <LiveView initialStreamId={refId} onNavigate={handleNavigate} />}
      {route === 'artists' && <ArtistsView onNavigate={handleNavigate} />}
      {route === 'media' && <MediaView onNavigate={handleNavigate} />}
      {route === 'notices' && <NoticesView />}
      {route === 'profile' && (
        <ProfileView
          targetUid={refId}
          onBack={() => handleNavigate(prevRoute === 'profile' ? 'home' : prevRoute)}
          onNavigate={handleNavigate}
        />
      )}
      {route === 'admin' && <AdminView />}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
