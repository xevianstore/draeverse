import { ReactNode, useState } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronRight,
  Compass,
  Crown,
  Film,
  Home,
  Megaphone,
  Menu,
  MessageCircle,
  MessagesSquare,
  Music2,
  PlayCircle,
  Radio,
  Search,
  Shield,
  User,
  UserPlus,
  Users,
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

const PRIMARY_NAV: { id: NavRoute; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Beranda', icon: Home },
  { id: 'feed', label: 'Diskusi', icon: MessagesSquare },
  { id: 'chat', label: 'Chat', icon: MessageCircle },
  { id: 'media', label: 'Video', icon: PlayCircle },
  { id: 'shorts', label: 'Shorts', icon: Film },
  { id: 'music', label: 'Musik', icon: Music2 },
  { id: 'live', label: 'Live', icon: Radio },
  { id: 'artists', label: 'Artis', icon: Crown },
];

const SECONDARY_NAV: { id: NavRoute; label: string; icon: typeof Home; grad: string }[] = [
  { id: 'music', label: 'Pemutar Musik', icon: Music2, grad: 'from-[#1DB954] to-[#0E7A38]' },
  { id: 'friends', label: 'Teman', icon: UserPlus, grad: 'from-[#18A96A] to-[#0F3D2E]' },
  { id: 'discover', label: 'Cari & Jelajahi', icon: Compass, grad: 'from-[#29CF87] to-[#13985F]' },
  { id: 'media', label: 'Video & Replay', icon: PlayCircle, grad: 'from-[#FF4D4F] to-[#D70015]' },
  { id: 'shorts', label: 'Shorts', icon: Film, grad: 'from-[#FF7A45] to-[#E64A19]' },
  { id: 'live', label: 'Siaran Live', icon: Radio, grad: 'from-[#FF5E57] to-[#E62920]' },
  { id: 'artists', label: 'Artis & Grup', icon: Crown, grad: 'from-[#1D6B50] to-[#0B3024]' },
  { id: 'communities', label: 'Komunitas', icon: Users, grad: 'from-[#4CD964] to-[#23A645]' },
  { id: 'notices', label: 'Pengumuman', icon: Megaphone, grad: 'from-[#FFB340] to-[#F07800]' },
];

const DESKTOP_MORE_NAV: { id: NavRoute; label: string; icon: typeof Home }[] = [
  { id: 'friends', label: 'Teman', icon: UserPlus },
  { id: 'discover', label: 'Jelajah', icon: Compass },
  { id: 'communities', label: 'Komunitas', icon: Users },
  { id: 'notices', label: 'Pengumuman', icon: Megaphone },
  { id: 'profile', label: 'Profil', icon: User },
];

const TAB_BAR_ITEMS: { id: NavRoute; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Beranda', icon: Home },
  { id: 'feed', label: 'Diskusi', icon: MessagesSquare },
  { id: 'shorts', label: 'Shorts', icon: Film },
  { id: 'chat', label: 'Chat', icon: MessageCircle },
  { id: 'profile', label: 'Profil', icon: User },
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
  const isSecondaryActive =
    DESKTOP_MORE_NAV.some((item) => item.id === route) || route === 'admin';

  const handleNavClick = (id: NavRoute) => {
    onNavigate(id);
    setMenuOpen(false);
    setNotifOpen(false);
    setMoreOpen(false);
  };

  return (
    <div className="min-h-screen text-[#0D1612] flex flex-col relative">
      {/* Ambient luminous iOS 26 backdrop so Liquid Glass refracts real color */}
      <div className="ios-ambient-bg" aria-hidden="true">
        <div
          className="ios-ambient-orb w-[420px] h-[420px] -top-24 -left-24"
          style={{ background: 'radial-gradient(circle, rgba(58, 212, 148, 0.28) 0%, rgba(58, 212, 148, 0) 70%)' }}
        />
        <div
          className="ios-ambient-orb w-[380px] h-[380px] top-[28%] -right-28"
          style={{ background: 'radial-gradient(circle, rgba(84, 198, 212, 0.24) 0%, rgba(84, 198, 212, 0) 70%)' }}
        />
        <div
          className="ios-ambient-orb w-[440px] h-[440px] bottom-[-10%] left-[20%]"
          style={{ background: 'radial-gradient(circle, rgba(112, 224, 174, 0.22) 0%, rgba(112, 224, 174, 0) 70%)' }}
        />
      </div>

      {/* iOS 26 Floating Liquid Glass Navigation Bar */}
      <header className="rpg-topbar sticky top-0 z-40 pt-2.5 md:pt-3 pb-1 px-3 md:px-6">
        <div className="max-w-[1280px] mx-auto flex items-center justify-between gap-2.5">
          {/* Kiri: Menu (mobile) + Floating Brand Glass Pill */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                setMenuOpen((prev) => !prev);
                setNotifOpen(false);
                setMoreOpen(false);
              }}
              className="lg:hidden liquid-glass-circle w-10 h-10 flex items-center justify-center rounded-full text-[#0F3D2E] cursor-pointer"
              aria-label="Menu"
            >
              {menuOpen ? <X className="w-[18px] h-[18px]" /> : <Menu className="w-[18px] h-[18px]" />}
            </button>

            <button
              onClick={() => handleNavClick('home')}
              className="liquid-glass h-10 pl-1.5 pr-3.5 rounded-full flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer active:scale-96 transition-transform"
            >
              <img
                src={DRAEVERSE_LOGO}
                alt="DRAEVERSE"
                className="w-7 h-7 rounded-full object-cover shadow-xs ring-1 ring-white/70 relative z-10"
              />
              <span className="text-[15px] font-bold tracking-[-0.025em] text-[#0D1612] relative z-10">
                DRAEVERSE
              </span>
            </button>
          </div>

          {/* Tengah (Desktop): Floating Liquid Glass Capsule Tab Rail */}
          <nav
            className="hidden lg:flex items-center liquid-glass rounded-full p-1 text-[13px] font-semibold"
            aria-label="Navigasi utama"
          >
            {PRIMARY_NAV.map((item) => {
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavClick(item.id)}
                  className={`relative z-10 px-3 xl:px-3.5 py-1.5 rounded-full whitespace-nowrap shrink-0 transition-all duration-200 cursor-pointer ${
                    active
                      ? 'liquid-glass-lens text-[#0F3D2E] font-bold'
                      : 'text-[#4B5A53] hover:text-[#0D1612]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}

            <div className="relative z-10">
              <button
                onClick={() => {
                  setMoreOpen((prev) => !prev);
                  setNotifOpen(false);
                }}
                className={`px-3.5 py-1.5 rounded-full whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-all duration-200 cursor-pointer ${
                  isSecondaryActive
                    ? 'liquid-glass-lens text-[#0F3D2E] font-bold'
                    : 'text-[#4B5A53] hover:text-[#0D1612]'
                }`}
              >
                Lainnya
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
              </button>

              {moreOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setMoreOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="liquid-glass-popover absolute right-0 mt-3 w-56 rounded-[22px] overflow-hidden p-1.5 z-50 fx-enter">
                    {DESKTOP_MORE_NAV.map((item) => {
                      const Icon = item.icon;
                      const active = route === item.id;
                      return (
                        <button
                          key={item.id}
                          onClick={() => handleNavClick(item.id)}
                          className={`w-full text-left px-3 py-2.5 rounded-[14px] text-[13px] font-medium flex items-center gap-2.5 transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0F3D2E]/10 text-[#0F3D2E] font-semibold'
                              : 'text-[#0D1612] hover:bg-black/5'
                          }`}
                        >
                          <Icon className="w-4 h-4 text-[#18A96A]" />
                          {item.label}
                        </button>
                      );
                    })}
                    {isStaff && (
                      <>
                        <div className="h-[0.5px] bg-black/8 my-1 mx-2" />
                        <button
                          onClick={() => handleNavClick('admin')}
                          className={`w-full text-left px-3 py-2.5 rounded-[14px] text-[13px] font-semibold flex items-center gap-2.5 transition-colors cursor-pointer ${
                            route === 'admin'
                              ? 'bg-[#0F3D2E] text-white'
                              : 'text-[#0F3D2E] hover:bg-[#0F3D2E]/8'
                          }`}
                        >
                          <Shield className="w-4 h-4" />
                          Panel Admin
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          </nav>

          {/* Kanan: Detached Floating Glass Controls */}
          <div className="flex items-center gap-2 shrink-0 relative">
            {/* Desktop Search circle */}
            <button
              onClick={() => handleNavClick('discover')}
              className={`hidden md:flex w-10 h-10 items-center justify-center rounded-full cursor-pointer transition-transform active:scale-92 ${
                route === 'discover'
                  ? 'bg-[#0F3D2E] text-white shadow-[0_6px_18px_rgba(15,61,46,0.28)]'
                  : 'liquid-glass-circle text-[#0F3D2E]'
              }`}
              aria-label="Cari"
            >
              <Search className="w-[17px] h-[17px]" />
            </button>

            {user && (
              <div className="relative">
                <button
                  onClick={() => {
                    setNotifOpen((prev) => !prev);
                    setMenuOpen(false);
                    setMoreOpen(false);
                  }}
                  className="liquid-glass-circle relative w-10 h-10 flex items-center justify-center rounded-full text-[#0F3D2E] cursor-pointer"
                  aria-label="Notifikasi"
                >
                  <Bell className="w-[17px] h-[17px]" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF3B30] text-white text-[10px] font-bold tabular-nums flex items-center justify-center shadow-sm ring-2 ring-white/80">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setNotifOpen(false)}
                      aria-hidden="true"
                    />
                    <div className="liquid-glass-popover absolute right-0 mt-3 w-80 max-w-[calc(100vw-1.5rem)] rounded-[24px] overflow-hidden z-50 fx-enter">
                      <div className="px-4 py-3 border-b border-black/8 flex items-center justify-between">
                        <span className="text-[14px] font-bold text-[#0D1612]">Notifikasi</span>
                        {unreadCount > 0 && (
                          <button
                            onClick={() => void markAllNotificationsRead()}
                            className="text-[12px] font-semibold text-[#18A96A] hover:opacity-75 cursor-pointer"
                          >
                            Tandai dibaca
                          </button>
                        )}
                      </div>
                      <div className="max-h-80 overflow-y-auto divide-y divide-black/6">
                        {notifications.length === 0 ? (
                          <div className="p-8 text-center space-y-1.5">
                            <Bell className="w-6 h-6 mx-auto text-[#8E9C95]" />
                            <p className="text-[13px] text-[#58665F]">Tidak ada notifikasi baru.</p>
                          </div>
                        ) : (
                          notifications.map((n) => (
                            <button
                              key={n.id}
                              onClick={() => {
                                void markNotificationRead(n.id);
                                setNotifOpen(false);
                                if (n.type === 'live_start' || n.type === 'followed_live' || n.type === 'guest_invite') {
                                  handleNavClick('live');
                                } else if (n.type === 'friend_request' || n.type === 'friend_accepted') {
                                  handleNavClick('friends');
                                } else if (n.type === 'follow' && n.actorUid) {
                                  onNavigate('profile', n.actorUid);
                                } else if (n.type === 'like' || n.type === 'comment' || n.type === 'repost') {
                                  handleNavClick('feed');
                                } else if (n.type === 'scheduled_reminder') {
                                  handleNavClick('live');
                                }
                              }}
                              className={`w-full text-left px-4 py-3 hover:bg-black/4 transition-colors cursor-pointer ${
                                n.isRead ? 'opacity-60' : 'bg-[#18A96A]/10'
                              }`}
                            >
                              <p className="text-[13px] font-semibold text-[#0D1612]">{n.title}</p>
                              {n.body && <p className="text-[12px] text-[#58665F] mt-0.5 line-clamp-2">{n.body}</p>}
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {user ? (
              <button
                onClick={() => handleNavClick('profile')}
                className="liquid-glass h-10 flex items-center gap-2 pl-1 pr-1 sm:pr-3 rounded-full cursor-pointer whitespace-nowrap shrink-0 active:scale-95 transition-transform"
              >
                <SafeImage
                  src={profile?.avatarUrl || user.photoURL}
                  alt={profile?.displayName || 'Profil'}
                  fallbackTitle={profile?.displayName || 'U'}
                  className="w-8 h-8 rounded-full object-cover ring-1 ring-white/80 relative z-10"
                />
                <span className="hidden sm:inline text-[13px] font-semibold text-[#0D1612] max-w-[96px] truncate relative z-10">
                  {profile?.displayName || user.displayName || 'Profil'}
                </span>
              </button>
            ) : (
              <button
                onClick={() => void signIn()}
                className="rpg-btn-primary px-4 h-10 text-[13px] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Masuk
              </button>
            )}
          </div>
        </div>
      </header>

      {/* iOS 26 Liquid Glass Action Sheet Menu (Mobile/Tablet) */}
      {menuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[85] bg-black/28 backdrop-blur-md flex items-end p-2.5"
          onClick={() => setMenuOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full max-h-[88dvh] overflow-y-auto rounded-[34px] px-4 pt-2.5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] fx-sheet-enter space-y-4"
          >
            <div className="w-10 h-[5px] rounded-full bg-black/18 mx-auto" />
            <div className="flex items-center justify-between px-1">
              <p className="text-[20px] font-bold text-[#0D1612] tracking-tight">Menu</p>
              <button
                onClick={() => setMenuOpen(false)}
                className="liquid-glass-circle w-8 h-8 rounded-full text-[#4B5A53] flex items-center justify-center cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="liquid-glass-card rounded-[24px] overflow-hidden divide-y divide-black/7">
              {SECONDARY_NAV.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full px-4 h-[56px] flex items-center gap-3.5 text-left transition-colors active:bg-black/6 cursor-pointer ${
                      active ? 'bg-[#18A96A]/10' : ''
                    }`}
                  >
                    <span
                      className={`ios-squircle-icon w-[32px] h-[32px] rounded-[9px] bg-gradient-to-b ${item.grad} text-white flex items-center justify-center shrink-0`}
                    >
                      <Icon className="w-[17px] h-[17px] relative z-10" strokeWidth={2.1} />
                    </span>
                    <span className="flex-1 text-[16px] font-medium text-[#0D1612]">{item.label}</span>
                    <ChevronRight className="w-4 h-4 text-[#8E9C95]" />
                  </button>
                );
              })}
              {isStaff && (
                <button
                  onClick={() => handleNavClick('admin')}
                  className="w-full px-4 h-[56px] flex items-center gap-3.5 text-left transition-colors active:bg-black/6 cursor-pointer"
                >
                  <span className="ios-squircle-icon w-[32px] h-[32px] rounded-[9px] bg-gradient-to-b from-[#1E6A4F] to-[#0A2D21] text-white flex items-center justify-center shrink-0">
                    <Shield className="w-[17px] h-[17px] relative z-10" strokeWidth={2.1} />
                  </span>
                  <span className="flex-1 text-[16px] font-medium text-[#0D1612]">Panel Admin</span>
                  <ChevronRight className="w-4 h-4 text-[#8E9C95]" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Konten Utama */}
      <main
        key={route}
        className={`relative flex-1 fx-page-enter ${
          isImmersive ? 'pb-24 md:pb-6' : 'pb-28 md:pb-14'
        }`}
      >
        {children}
      </main>

      {/* Footer Bersih Desktop */}
      {!isImmersive && (
        <footer className="relative z-10 hidden md:block border-t border-white/60 bg-white/30 backdrop-blur-xl">
          <div className="max-w-[1280px] mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-[12px] text-[#58665F]">
            <div className="flex items-center gap-2">
              <img
                src={DRAEVERSE_LOGO}
                alt="DRAEVERSE"
                className="w-5 h-5 rounded-[6px] object-cover ring-1 ring-white/80"
              />
              <span className="font-semibold text-[#0D1612]">DRAEVERSE</span>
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
              <button onClick={() => handleNavClick('media')} className="hover:text-[#0F3D2E] cursor-pointer">
                Video
              </button>
              <button onClick={() => handleNavClick('shorts')} className="hover:text-[#0F3D2E] cursor-pointer">
                Shorts
              </button>
              <button onClick={() => handleNavClick('music')} className="hover:text-[#0F3D2E] cursor-pointer">
                Musik
              </button>
              <button onClick={() => handleNavClick('live')} className="hover:text-[#0F3D2E] cursor-pointer">
                Live
              </button>
              <button onClick={() => handleNavClick('discover')} className="hover:text-[#0F3D2E] cursor-pointer">
                Cari
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Signature iOS 26 Liquid Glass Floating Tab Bar + Detached Search Orb */}
      <div className="md:hidden fixed bottom-3 left-3 right-3 z-40 flex items-center gap-2.5 pointer-events-none">
        <nav
          className="ios-tabbar pointer-events-auto flex-1 h-[62px] rounded-full grid grid-cols-5 items-center px-1.5"
          aria-label="Tab bar iOS 26"
        >
          {TAB_BAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNavClick(item.id)}
                className={`relative z-10 h-[50px] mx-0.5 rounded-full flex flex-col items-center justify-center gap-0.5 transition-all duration-200 active:scale-92 cursor-pointer ${
                  active
                    ? 'liquid-glass-lens text-[#0F3D2E]'
                    : 'text-[#4B5A53] hover:text-[#0D1612]'
                }`}
              >
                <Icon className="w-[20px] h-[20px]" strokeWidth={active ? 2.4 : 1.75} />
                <span className={`text-[9.5px] leading-none tracking-[-0.01em] ${active ? 'font-bold' : 'font-medium'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>

        <button
          onClick={() => handleNavClick('discover')}
          aria-label="Cari"
          className={`pointer-events-auto w-[62px] h-[62px] rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-92 cursor-pointer ${
            route === 'discover'
              ? 'bg-[#0F3D2E] text-white shadow-[0_10px_28px_rgba(15,61,46,0.34)] border border-white/25'
              : 'liquid-glass text-[#0F3D2E]'
          }`}
        >
          <Search className="w-[23px] h-[23px] relative z-10" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
}
