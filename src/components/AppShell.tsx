import { ReactNode, useState } from 'react';
import {
  Bell,
  ChevronDown,
  Film,
  Home,
  Menu,
  MessageCircle,
  MessagesSquare,
  Radio,
  Shield,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DRAEVERSE_LOGO } from '../lib/assets';
import { NavRoute } from '../lib/types';
import { SafeImage } from './BrandCrest';
import { RpgAmbientFx } from './RpgUi';

interface AppShellProps {
  route: NavRoute;
  onNavigate: (route: NavRoute, refId?: string) => void;
  children: ReactNode;
}

const PRIMARY_NAV: { id: NavRoute; label: string }[] = [
  { id: 'home', label: 'Beranda' },
  { id: 'feed', label: 'Diskusi' },
  { id: 'chat', label: 'Chat' },
  { id: 'shorts', label: 'Shorts' },
  { id: 'live', label: 'Live' },
  { id: 'artists', label: 'Artis' },
];

const SECONDARY_NAV: { id: NavRoute; label: string }[] = [
  { id: 'discover', label: 'Jelajah' },
  { id: 'communities', label: 'Komunitas' },
  { id: 'media', label: 'Media' },
  { id: 'notices', label: 'Info' },
  { id: 'profile', label: 'Profil' },
];

const ALL_MOBILE_NAV: { id: NavRoute; label: string }[] = [
  ...PRIMARY_NAV,
  ...SECONDARY_NAV,
];

const MOBILE_TABS: { id: NavRoute; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Beranda', icon: Home },
  { id: 'feed', label: 'Diskusi', icon: MessagesSquare },
  { id: 'chat', label: 'Chat', icon: MessageCircle },
  { id: 'shorts', label: 'Shorts', icon: Film },
  { id: 'live', label: 'Live', icon: Radio },
];

export function AppShell({ route, onNavigate, children }: AppShellProps) {
  const {
    user,
    profile,
    isStaff,
    notifications,
    unreadCount,
    signIn,
    markNotificationRead,
    markAllNotificationsRead,
  } = useAuth();
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const isImmersive = route === 'shorts' || route === 'chat';
  const isSecondaryActive = SECONDARY_NAV.some((item) => item.id === route) || route === 'admin';

  const handleNavClick = (id: NavRoute) => {
    onNavigate(id);
    setMenuOpen(false);
    setNotifOpen(false);
    setMoreOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#040A08] text-[#F2F7F5] flex flex-col relative">
      {/* Efek atmosfer dark emerald ringan */}
      <RpgAmbientFx />

      {/* Header Ringkas ala Aplikasi */}
      <header className="rpg-topbar sticky top-0 z-40 h-[56px] md:h-[64px]">
        <div className="max-w-[1360px] mx-auto h-full px-4 md:px-6 flex items-center justify-between gap-4">
          {/* Logo Resmi DRAEVERSE */}
          <button
            onClick={() => handleNavClick('home')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer group"
          >
            <img
              src={DRAEVERSE_LOGO}
              alt="DRAEVERSE"
              className="w-8 h-8 md:w-9 md:h-9 rounded-lg object-cover ring-1 ring-[#67E8B8]/40 shadow-[0_0_12px_rgba(103,232,184,0.2)] transition-transform group-hover:scale-105"
            />
            <span className="font-display text-base md:text-lg font-bold tracking-[0.12em] bg-gradient-to-r from-[#67E8B8] via-[#E8FBF3] to-[#D8B66E] bg-clip-text text-transparent">
              DRAEVERSE
            </span>
          </button>

          {/* Navigasi Desktop Sederhana */}
          <nav className="hidden lg:flex items-center gap-1 text-[13px] font-medium" aria-label="Navigasi utama">
            {PRIMARY_NAV.map((item) => {
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavClick(item.id)}
                  className={`px-3.5 py-2 rounded-lg whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active
                      ? 'text-[#67E8B8] bg-[#143026]/90 border border-[#67E8B8]/40 font-semibold'
                      : 'text-[#A8BDB5] hover:text-[#F2F7F5] border border-transparent hover:bg-[#10241D]/70'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}

            {/* Menu Lainnya */}
            <div className="relative">
              <button
                onClick={() => {
                  setMoreOpen((prev) => !prev);
                  setNotifOpen(false);
                }}
                className={`px-3 py-2 rounded-lg whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-all cursor-pointer ${
                  isSecondaryActive
                    ? 'text-[#D8B66E] bg-[#221D11]/85 border border-[#D8B66E]/45 font-semibold'
                    : 'text-[#A8BDB5] hover:text-[#F2F7F5] border border-transparent hover:bg-[#10241D]/70'
                }`}
              >
                Lainnya
                <ChevronDown className="w-3.5 h-3.5" />
              </button>

              {moreOpen && (
                <div className="absolute right-0 mt-2 w-48 rpg-panel-gold rounded-xl overflow-hidden py-1.5 z-50">
                  {SECONDARY_NAV.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => handleNavClick(item.id)}
                      className={`w-full text-left px-4 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        route === item.id
                          ? 'bg-[#143026] text-[#67E8B8]'
                          : 'text-[#DCECE6] hover:bg-[#0E221B]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                  {isStaff && (
                    <button
                      onClick={() => handleNavClick('admin')}
                      className={`w-full text-left px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 border-t border-[#1F4437]/50 mt-1 pt-2.5 transition-colors cursor-pointer ${
                        route === 'admin'
                          ? 'bg-[#2A2213] text-[#D8B66E]'
                          : 'text-[#D8B66E] hover:bg-[#1C180F]'
                      }`}
                    >
                      <Shield className="w-3.5 h-3.5" />
                      Panel Admin
                    </button>
                  )}
                </div>
              )}
            </div>
          </nav>

          {/* Zona Aksi Kanan */}
          <div className="flex items-center gap-2 shrink-0 relative">
            {user && (
              <div className="relative">
                <button
                  onClick={() => {
                    setNotifOpen((prev) => !prev);
                    setMenuOpen(false);
                    setMoreOpen(false);
                  }}
                  className="relative min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border border-[#34705B]/45 bg-[#0C1E18] text-[#98AFA7] hover:text-[#67E8B8] hover:border-[#67E8B8]/60 transition-colors cursor-pointer"
                  aria-label="Notifikasi"
                >
                  <Bell className="w-[17px] h-[17px]" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#E5484D] text-white text-[10px] font-mono tabular-nums flex items-center justify-center ring-2 ring-[#07130F]">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rpg-panel-gold rounded-xl overflow-hidden z-50">
                    <div className="px-4 py-3 border-b border-[#34705B]/40 flex items-center justify-between">
                      <span className="font-display text-xs font-semibold tracking-wider text-[#D8B66E] uppercase">
                        Notifikasi
                      </span>
                      {unreadCount > 0 && (
                        <button
                          onClick={() => void markAllNotificationsRead()}
                          className="text-xs font-medium text-[#67E8B8] hover:underline cursor-pointer"
                        >
                          Tandai dibaca
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-[#1F4437]/40">
                      {notifications.length === 0 ? (
                        <p className="p-5 text-sm text-[#98AFA7] text-center">Belum ada notifikasi.</p>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            onClick={() => {
                              void markNotificationRead(n.id);
                              if (n.type === 'live_start' || n.type === 'followed_live' || n.type === 'guest_invite') {
                                handleNavClick('live');
                              }
                            }}
                            className={`w-full text-left px-4 py-3 hover:bg-[#142D24] transition-colors cursor-pointer ${
                              n.isRead ? 'opacity-65' : 'bg-[#133026]/65'
                            }`}
                          >
                            <p className="text-xs font-semibold text-[#F2F7F5]">{n.title}</p>
                            {n.body && <p className="text-xs text-[#98AFA7] mt-0.5 line-clamp-2">{n.body}</p>}
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {user ? (
              <button
                onClick={() => handleNavClick('profile')}
                className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg border border-[#D8B66E]/40 bg-[#0D211A] hover:border-[#67E8B8]/65 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <SafeImage
                  src={profile?.avatarUrl || user.photoURL}
                  alt={profile?.displayName || 'Profil'}
                  fallbackTitle={profile?.displayName || 'U'}
                  className="w-6 h-6 rounded-full object-cover"
                />
                <span className="hidden sm:inline text-xs font-medium text-[#F2F7F5] max-w-[100px] truncate">
                  {profile?.displayName || user.displayName || 'Profil'}
                </span>
              </button>
            ) : (
              <button
                onClick={() => void signIn()}
                className="rpg-btn-gold px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Masuk
              </button>
            )}

            <button
              onClick={() => {
                setMenuOpen((prev) => !prev);
                setNotifOpen(false);
                setMoreOpen(false);
              }}
              className="lg:hidden min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border border-[#34705B]/45 bg-[#0C1E18] text-[#F2F7F5] cursor-pointer"
              aria-label="Buka menu"
            >
              {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Drawer Menu Mobile/Tablet */}
        {menuOpen && (
          <div className="lg:hidden bg-[#081511]/98 border-b border-[#D8B66E]/35 px-4 py-4 shadow-2xl">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {ALL_MOBILE_NAV.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleNavClick(item.id)}
                  className={`min-h-[42px] px-3 rounded-lg text-left text-xs font-semibold transition-colors cursor-pointer ${
                    route === item.id
                      ? 'bg-[#143328] text-[#67E8B8] border border-[#67E8B8]/45'
                      : 'text-[#C6DBD3] border border-[#1F4437]/40 hover:bg-[#10241D]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              {isStaff && (
                <button
                  onClick={() => handleNavClick('admin')}
                  className={`min-h-[42px] px-3 rounded-lg text-left text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    route === 'admin'
                      ? 'bg-[#2A2213] text-[#D8B66E] border border-[#D8B66E]/55'
                      : 'text-[#D8B66E] border border-[#D8B66E]/25'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  Panel Admin
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Konten Utama */}
      <main
        key={route}
        className={`relative z-10 flex-1 fx-page-enter ${
          isImmersive ? 'pb-16 md:pb-4' : 'pb-20 md:pb-10'
        }`}
      >
        {children}
      </main>

      {/* Footer Ringkas */}
      {!isImmersive && (
        <footer className="relative z-10 hidden md:block border-t border-[#D8B66E]/20 bg-[#06100C]/90">
          <div className="max-w-[1360px] mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#98AFA7]">
            <div className="flex items-center gap-2.5">
              <img
                src={DRAEVERSE_LOGO}
                alt="DRAEVERSE"
                className="w-6 h-6 rounded-md object-cover ring-1 ring-[#67E8B8]/30"
              />
              <span className="font-display text-xs font-semibold tracking-[0.12em] text-[#67E8B8]">
                DRAEVERSE
              </span>
              <span aria-hidden="true">·</span>
              <span>Platform Resmi Artis &amp; Penggemar Draevens Ent</span>
            </div>
            <div className="flex items-center gap-4 text-[11px]">
              <button onClick={() => handleNavClick('feed')} className="hover:text-[#67E8B8] cursor-pointer">
                Diskusi
              </button>
              <button onClick={() => handleNavClick('chat')} className="hover:text-[#67E8B8] cursor-pointer">
                Chat
              </button>
              <button onClick={() => handleNavClick('shorts')} className="hover:text-[#67E8B8] cursor-pointer">
                Shorts
              </button>
              <button onClick={() => handleNavClick('live')} className="hover:text-[#67E8B8] cursor-pointer">
                Live
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Navigasi Bawah ala Aplikasi Mobile */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#07130F]/95 backdrop-blur-md border-t border-[#D8B66E]/35 grid grid-cols-5 items-center shadow-[0_-8px_24px_rgba(0,0,0,0.5)]"
        aria-label="Navigasi mobile"
      >
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = route === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => handleNavClick(tab.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                active ? 'text-[#67E8B8]' : 'text-[#8FA89F]'
              }`}
            >
              <Icon className="w-[20px] h-[20px]" strokeWidth={active ? 2.2 : 1.8} />
              <span className="text-[10px] font-medium leading-none">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
