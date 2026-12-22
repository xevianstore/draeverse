import { ReactNode, useState } from 'react';
import {
  Bell,
  ChevronDown,
  Film,
  Home,
  Menu,
  MessageCircle,
  MessagesSquare,
  Search,
  Shield,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DRAEVERSE_LOGO } from '../lib/assets';
import { NavRoute } from '../lib/types';
import { SafeImage } from './BrandCrest';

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
    <div className="min-h-screen bg-[#F4FAF6] text-[#0E241C] flex flex-col relative">
      {/* Header Bersih & Modern ala Aplikasi */}
      <header className="rpg-topbar sticky top-0 z-40 h-[60px] md:h-[68px]">
        <div className="max-w-[1320px] mx-auto h-full px-4 md:px-6 flex items-center justify-between gap-4">
          {/* Kiri: Menu Mobile + Logo DRAEVERSE */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={() => {
                setMenuOpen((prev) => !prev);
                setNotifOpen(false);
                setMoreOpen(false);
              }}
              className="lg:hidden w-10 h-10 flex items-center justify-center rounded-xl bg-[#F0F7F3] border border-[#DFEEE5] text-[#0F3D2E] hover:bg-[#E4F2EA] transition-colors cursor-pointer"
              aria-label="Buka menu"
            >
              {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <button
              onClick={() => handleNavClick('home')}
              className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer group"
            >
              <img
                src={DRAEVERSE_LOGO}
                alt="DRAEVERSE"
                className="w-9 h-9 rounded-xl object-cover shadow-sm"
              />
              <span className="text-lg font-extrabold tracking-tight text-[#0F3D2E]">
                DRAEVERSE
              </span>
            </button>
          </div>

          {/* Navigasi Desktop */}
          <nav className="hidden lg:flex items-center gap-1 text-[13px] font-semibold" aria-label="Navigasi utama">
            {PRIMARY_NAV.map((item) => {
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavClick(item.id)}
                  className={`px-4 py-2 rounded-full whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active
                      ? 'bg-[#0F3D2E] text-white shadow-sm'
                      : 'text-[#496358] hover:text-[#0F3D2E] hover:bg-[#E8F4ED]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}

            <div className="relative">
              <button
                onClick={() => {
                  setMoreOpen((prev) => !prev);
                  setNotifOpen(false);
                }}
                className={`px-3.5 py-2 rounded-full whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-all cursor-pointer ${
                  isSecondaryActive
                    ? 'bg-[#E3F3EA] text-[#0F3D2E]'
                    : 'text-[#496358] hover:text-[#0F3D2E] hover:bg-[#E8F4ED]'
                }`}
              >
                Lainnya
                <ChevronDown className="w-3.5 h-3.5" />
              </button>

              {moreOpen && (
                <div className="absolute right-0 mt-2 w-52 bg-white border border-[#DFEEE5] rounded-2xl shadow-[0_12px_36px_rgba(15,61,46,0.12)] overflow-hidden py-1.5 z-50">
                  {SECONDARY_NAV.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => handleNavClick(item.id)}
                      className={`w-full text-left px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                        route === item.id
                          ? 'bg-[#E6F4EC] text-[#0F3D2E]'
                          : 'text-[#3B5449] hover:bg-[#F3FAF6]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                  {isStaff && (
                    <button
                      onClick={() => handleNavClick('admin')}
                      className={`w-full text-left px-4 py-2.5 text-xs font-semibold inline-flex items-center gap-1.5 border-t border-[#E6F1EB] mt-1 pt-2.5 transition-colors cursor-pointer ${
                        route === 'admin'
                          ? 'bg-[#0F3D2E] text-white'
                          : 'text-[#0F3D2E] hover:bg-[#E6F4EC]'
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

          {/* Kanan: Pencarian, Notifikasi & Profil / Masuk */}
          <div className="flex items-center gap-2 shrink-0 relative">
            <button
              onClick={() => handleNavClick('discover')}
              className={`w-10 h-10 flex items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                route === 'discover'
                  ? 'bg-[#0F3D2E] border-[#0F3D2E] text-white'
                  : 'bg-[#F0F7F3] border-[#DFEEE5] text-[#0F3D2E] hover:bg-[#E4F2EA]'
              }`}
              aria-label="Cari"
            >
              <Search className="w-[18px] h-[18px]" />
            </button>

            {user && (
              <div className="relative">
                <button
                  onClick={() => {
                    setNotifOpen((prev) => !prev);
                    setMenuOpen(false);
                    setMoreOpen(false);
                  }}
                  className="relative w-10 h-10 flex items-center justify-center rounded-xl bg-[#F0F7F3] border border-[#DFEEE5] text-[#0F3D2E] hover:bg-[#E4F2EA] transition-colors cursor-pointer"
                  aria-label="Notifikasi"
                >
                  <Bell className="w-[18px] h-[18px]" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E5484D] text-white text-[10px] font-bold tabular-nums flex items-center justify-center ring-2 ring-white">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white border border-[#DFEEE5] rounded-2xl shadow-[0_14px_40px_rgba(15,61,46,0.14)] overflow-hidden z-50">
                    <div className="px-4 py-3 border-b border-[#E7F2EC] flex items-center justify-between">
                      <span className="text-xs font-bold text-[#0F3D2E]">Notifikasi</span>
                      {unreadCount > 0 && (
                        <button
                          onClick={() => void markAllNotificationsRead()}
                          className="text-xs font-semibold text-[#22B976] hover:underline cursor-pointer"
                        >
                          Tandai dibaca
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-[#EEF5F1]">
                      {notifications.length === 0 ? (
                        <p className="p-5 text-sm text-[#5F776D] text-center">Belum ada notifikasi.</p>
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
                            className={`w-full text-left px-4 py-3 hover:bg-[#F3FAF6] transition-colors cursor-pointer ${
                              n.isRead ? 'opacity-65' : 'bg-[#EAF6EF]'
                            }`}
                          >
                            <p className="text-xs font-bold text-[#0E241C]">{n.title}</p>
                            {n.body && <p className="text-xs text-[#5F776D] mt-0.5 line-clamp-2">{n.body}</p>}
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
                className="flex items-center gap-2 pl-1 pr-3 py-1 rounded-full bg-[#F0F7F3] border border-[#DFEEE5] hover:bg-[#E4F2EA] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <SafeImage
                  src={profile?.avatarUrl || user.photoURL}
                  alt={profile?.displayName || 'Profil'}
                  fallbackTitle={profile?.displayName || 'U'}
                  className="w-8 h-8 rounded-full object-cover"
                />
                <span className="hidden sm:inline text-xs font-semibold text-[#0F3D2E] max-w-[100px] truncate">
                  {profile?.displayName || user.displayName || 'Profil'}
                </span>
              </button>
            ) : (
              <button
                onClick={() => void signIn()}
                className="rpg-btn-primary px-5 py-2.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                Masuk
              </button>
            )}
          </div>
        </div>

        {/* Menu Drawer Mobile/Tablet */}
        {menuOpen && (
          <div className="lg:hidden bg-white border-b border-[#DFEEE5] px-4 py-4 shadow-xl">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {ALL_MOBILE_NAV.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleNavClick(item.id)}
                  className={`min-h-[44px] px-4 rounded-xl text-left text-xs font-semibold transition-colors cursor-pointer ${
                    route === item.id
                      ? 'bg-[#0F3D2E] text-white'
                      : 'bg-[#F3FAF6] text-[#0E241C] hover:bg-[#E5F2EA]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              {isStaff && (
                <button
                  onClick={() => handleNavClick('admin')}
                  className={`min-h-[44px] px-4 rounded-xl text-left text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    route === 'admin'
                      ? 'bg-[#22B976] text-white'
                      : 'bg-[#E6F4EC] text-[#0F3D2E]'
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
          isImmersive ? 'pb-24 md:pb-6' : 'pb-28 md:pb-12'
        }`}
      >
        {children}
      </main>

      {/* Footer Minimal Desktop */}
      {!isImmersive && (
        <footer className="relative z-10 hidden md:block border-t border-[#E2EFE7] bg-white">
          <div className="max-w-[1320px] mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#5F776D]">
            <div className="flex items-center gap-2.5">
              <img
                src={DRAEVERSE_LOGO}
                alt="DRAEVERSE"
                className="w-6 h-6 rounded-md object-cover"
              />
              <span className="font-bold text-[#0F3D2E]">DRAEVERSE</span>
              <span aria-hidden="true">·</span>
              <span>Komunitas Resmi Artis Draevens Ent</span>
            </div>
            <div className="flex items-center gap-5 font-medium">
              <button onClick={() => handleNavClick('feed')} className="hover:text-[#0F3D2E] cursor-pointer">
                Diskusi
              </button>
              <button onClick={() => handleNavClick('chat')} className="hover:text-[#0F3D2E] cursor-pointer">
                Chat
              </button>
              <button onClick={() => handleNavClick('shorts')} className="hover:text-[#0F3D2E] cursor-pointer">
                Shorts
              </button>
              <button onClick={() => handleNavClick('live')} className="hover:text-[#0F3D2E] cursor-pointer">
                Live
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Signature Floating Dark Forest Green Bottom Dock ala Referensi */}
      <nav
        className="md:hidden fixed bottom-3 left-3 right-3 z-40 h-[66px] rounded-[28px] bg-[#0F3D2E] shadow-[0_14px_34px_rgba(15,61,46,0.34)] grid grid-cols-5 items-center px-2"
        aria-label="Navigasi aplikasi"
      >
        <button
          onClick={() => handleNavClick('home')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
            route === 'home' ? 'text-[#4CE39F]' : 'text-white/70'
          }`}
        >
          <Home className="w-5 h-5" strokeWidth={route === 'home' ? 2.4 : 1.9} />
          <span className="text-[10px] font-medium leading-none">Beranda</span>
        </button>

        <button
          onClick={() => handleNavClick('feed')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
            route === 'feed' ? 'text-[#4CE39F]' : 'text-white/70'
          }`}
        >
          <MessagesSquare className="w-5 h-5" strokeWidth={route === 'feed' ? 2.4 : 1.9} />
          <span className="text-[10px] font-medium leading-none">Diskusi</span>
        </button>

        {/* Tombol Tengah Mengambang */}
        <div className="flex items-center justify-center">
          <button
            onClick={() => handleNavClick('shorts')}
            aria-label="Shorts"
            className={`w-[58px] h-[58px] -mt-7 rounded-full flex items-center justify-center ring-[5px] ring-[#F4FAF6] shadow-[0_10px_24px_rgba(34,185,118,0.45)] transition-transform active:scale-95 cursor-pointer ${
              route === 'shorts'
                ? 'bg-[#29D687] text-white'
                : 'bg-[#22B976] text-white hover:bg-[#1FA86B]'
            }`}
          >
            <Film className="w-6 h-6" strokeWidth={2.2} />
          </button>
        </div>

        <button
          onClick={() => handleNavClick('chat')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
            route === 'chat' ? 'text-[#4CE39F]' : 'text-white/70'
          }`}
        >
          <MessageCircle className="w-5 h-5" strokeWidth={route === 'chat' ? 2.4 : 1.9} />
          <span className="text-[10px] font-medium leading-none">Chat</span>
        </button>

        <button
          onClick={() => handleNavClick('profile')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
            route === 'profile' ? 'text-[#4CE39F]' : 'text-white/70'
          }`}
        >
          <User className="w-5 h-5" strokeWidth={route === 'profile' ? 2.4 : 1.9} />
          <span className="text-[10px] font-medium leading-none">Profil</span>
        </button>
      </nav>
    </div>
  );
}
