import { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BadgeCheck,
  Bell,
  BellRing,
  Calendar,
  ChevronRight,
  Crown,
  Film,
  Flame,
  Hash,
  Heart,
  MessageCircle,
  MessagesSquare,
  Music2,
  Play,
  Radio,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CountdownText } from '../components/CountdownText';
import { RpgArtCard } from '../components/RpgUi';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { useUploads } from '../context/UploadContext';
import { useYouTube } from '../context/YouTubeContext';
import { DRAEVERSE_LOGO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { loadStarterRealmData } from '../lib/seedData';
import {
  Artist,
  ChatRoom,
  formatCount,
  formatDuration,
  LiveStream,
  NavRoute,
  POST_TOPICS,
  Post,
  ScheduledLive,
  ShortVideo,
} from '../lib/types';
import { extractTikTokVideoId } from '../lib/tiktok';

interface HomeViewProps {
  onNavigate: (route: NavRoute, refId?: string) => void;
}

const HERO_SLIDES: {
  kicker: string;
  title: string;
  subtitle: string;
  cta: string;
  route: NavRoute;
}[] = [
  {
    kicker: 'HARI INI · DRAEVENS ENT',
    title: 'Lebih Dekat.\nSatu Komunitas.',
    subtitle: 'Ruang resmi artis dan penggemar dalam satu aplikasi bersih dan cepat.',
    cta: 'Buka Diskusi',
    route: 'feed',
  },
  {
    kicker: 'OBROLAN LANGSUNG',
    title: 'Ngobrol Real-Time.\nTanpa Ribet.',
    subtitle: 'Masuk ruang obrolan publik atau kirim pesan pribadi kapan saja.',
    cta: 'Buka Chat',
    route: 'chat',
  },
  {
    kicker: 'SIARAN & KLIP',
    title: 'Live & Shorts.\nSetiap Hari.',
    subtitle: 'Nikmati video vertikal dan siaran multi-guest bersama artis favorit.',
    cta: 'Tonton Live',
    route: 'live',
  },
];

export function HomeView({ onNavigate }: HomeViewProps) {
  const { user, profile, isStaff, signIn, followedUids, toggleFollow } = useAuth();
  const { lastCompletedShortAt } = useUploads();
  const { tiktokShorts } = useYouTube();
  const { showToast } = useToast();

  const [slideIdx, setSlideIdx] = useState(0);
  const [posts, setPosts] = useState<Post[]>([]);
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [liveStreams, setLiveStreams] = useState<LiveStream[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledLive[]>([]);
  const [shorts, setShorts] = useState<ShortVideo[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [remindedIds, setRemindedIds] = useState<Set<string>>(new Set());
  const [deleteSchedTarget, setDeleteSchedTarget] = useState<ScheduledLive | null>(null);
  const [deletingSched, setDeletingSched] = useState(false);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const results = await Promise.allSettled([
        getDocs(query(collection(db, 'posts'), where('topic', 'in', [...POST_TOPICS]), limit(6))),
        getDocs(query(collection(db, 'chatRooms'), where('kind', '==', 'public'), limit(6))),
        getDocs(query(collection(db, 'liveStreams'), where('visibility', '==', 'public'), limit(6))),
        getDocs(query(collection(db, 'scheduledLives'), where('isPublic', '==', true), limit(4))),
        getDocs(query(collection(db, 'shortVideos'), where('visibility', '==', 'public'), limit(6))),
        getDocs(query(collection(db, 'artists'), where('isPublic', '==', true), limit(6))),
      ]);

      const labels = ['posts', 'chatRooms', 'liveStreams', 'scheduledLives', 'shortVideos', 'artists'];
      results.forEach((res, idx) => {
        if (res.status === 'rejected') {
          console.error(`Home load error (${labels[idx]}):`, res.reason);
        }
      });

      const [postRes, roomRes, liveRes, schedRes, shortRes, artistRes] = results;

      if (postRes.status === 'fulfilled') {
        setPosts(
          postRes.value.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Post, 'id'>) }))
            .sort(
              (a, b) =>
                Number(b.isPinned) - Number(a.isPinned) ||
                (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
            )
        );
      }
      if (roomRes.status === 'fulfilled') {
        setRooms(
          roomRes.value.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatRoom, 'id'>) }))
            .sort((a, b) => (b.lastMessageAt?.toMillis?.() || 0) - (a.lastMessageAt?.toMillis?.() || 0))
        );
      }
      if (liveRes.status === 'fulfilled') {
        setLiveStreams(
          liveRes.value.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<LiveStream, 'id'>) }))
            .filter((s) => s.status === 'live')
        );
      }
      if (schedRes.status === 'fulfilled') {
        setScheduled(
          schedRes.value.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ScheduledLive, 'id'>) }))
            .sort((a, b) => (a.scheduledAt?.toMillis?.() || 0) - (b.scheduledAt?.toMillis?.() || 0))
        );
      }
      if (shortRes.status === 'fulfilled') {
        setShorts(
          shortRes.value.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ShortVideo, 'id'>) }))
            .sort((a, b) => b.likesCount - a.likesCount)
        );
      }
      if (artistRes.status === 'fulfilled') {
        setArtists(
          artistRes.value.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Artist, 'id'>) }))
            .sort((a, b) => b.followerCount - a.followerCount)
        );
      }

      if (user) {
        try {
          const remSnap = await getDocs(
            query(collection(db, 'scheduledReminders'), where('userId', '==', user.uid), limit(50))
          );
          setRemindedIds(new Set(remSnap.docs.map((d) => d.data().eventId as string)));
        } catch (remErr) {
          console.error('Home load error (scheduledReminders):', remErr);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [user?.uid, lastCompletedShortAt]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, []);

  const handleLoadStarter = async () => {
    if (!user) {
      await signIn();
      return;
    }
    setSeeding(true);
    try {
      const res = await loadStarterRealmData(user.uid, profile?.displayName || user.displayName || 'Admin');
      showToast(res.message, res.created ? 'success' : 'info');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data awal.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleToggleReminder = async (event: ScheduledLive) => {
    if (!user) {
      await signIn();
      return;
    }
    const id = `${event.id}_${user.uid}`;
    const ref = doc(db, 'scheduledReminders', id);
    const has = remindedIds.has(event.id);
    try {
      if (has) {
        await deleteDoc(ref);
        await updateDoc(doc(db, 'scheduledLives', event.id), { reminderCount: increment(-1) });
        setRemindedIds((prev) => {
          const next = new Set(prev);
          next.delete(event.id);
          return next;
        });
        setScheduled((prev) =>
          prev.map((e) => (e.id === event.id ? { ...e, reminderCount: Math.max(0, e.reminderCount - 1) } : e))
        );
        showToast('Pengingat dihapus.', 'info');
      } else {
        await setDoc(ref, { eventId: event.id, userId: user.uid, createdAt: serverTimestamp() });
        await updateDoc(doc(db, 'scheduledLives', event.id), { reminderCount: increment(1) });
        setRemindedIds((prev) => new Set(prev).add(event.id));
        setScheduled((prev) =>
          prev.map((e) => (e.id === event.id ? { ...e, reminderCount: e.reminderCount + 1 } : e))
        );
        showToast(`Pengingat aktif untuk ${event.title}.`, 'success');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `scheduledReminders/${id}`);
    }
  };

  const handleFollowArtist = async (artist: Artist) => {
    if (!user) {
      await signIn();
      return;
    }
    try {
      const added = await toggleFollow(artist.ownerUid, artist.stageName);
      setArtists((prev) =>
        prev.map((a) =>
          a.id === artist.id
            ? { ...a, followerCount: Math.max(0, (a.followerCount || 0) + (added ? 1 : -1)) }
            : a
        )
      );
      showToast(added ? `Mengikuti ${artist.stageName}` : `Berhenti mengikuti ${artist.stageName}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui status ikuti.', 'error');
    }
  };

  const handleDeleteScheduled = async (event: ScheduledLive) => {
    if (!user || (!isStaff && user.uid !== event.hostUid)) return;
    setDeletingSched(true);
    try {
      await deleteDoc(doc(db, 'scheduledLives', event.id));
      setScheduled((prev) => prev.filter((e) => e.id !== event.id));
      setDeleteSchedTarget(null);
      showToast('Jadwal live dihapus.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `scheduledLives/${event.id}`);
    } finally {
      setDeletingSched(false);
    }
  };

  const activeSlide = HERO_SLIDES[slideIdx];
  const needsSeed = !loading && (rooms.length === 0 || posts.length === 0);
  const firstName = (profile?.displayName || user?.displayName || '').split(' ')[0];
  const todayLabel = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  const shortcuts: { id: NavRoute; label: string; icon: typeof Flame; grad: string }[] = [
    { id: 'feed', label: 'Diskusi', icon: MessagesSquare, grad: 'from-[#1D6B50] to-[#0B3024]' },
    { id: 'chat', label: 'Chat', icon: MessageCircle, grad: 'from-[#2ED18A] to-[#13985F]' },
    { id: 'media', label: 'Video', icon: Play, grad: 'from-[#FF5A5F] to-[#D70015]' },
    { id: 'shorts', label: 'Shorts', icon: Film, grad: 'from-[#FF7A45] to-[#E64A19]' },
    { id: 'music', label: 'Musik', icon: Music2, grad: 'from-[#1DB954] to-[#0E7A38]' },
    { id: 'live', label: 'Live', icon: Radio, grad: 'from-[#FF5E57] to-[#E62920]' },
    { id: 'artists', label: 'Artis', icon: Crown, grad: 'from-[#2A8565] to-[#104634]' },
    { id: 'friends', label: 'Teman', icon: UserPlus, grad: 'from-[#4CD964] to-[#23A645]' },
  ];

  return (
    <div className="max-w-[1200px] mx-auto px-4 md:px-6 pt-3 md:pt-5 space-y-6">
      {/* iOS Large Title Header + Search Bar */}
      <section className="space-y-3">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[#8E8E93]">
              {todayLabel}
            </p>
            <h1 className="text-[30px] sm:text-[34px] font-bold text-[#111815] leading-[1.08] tracking-[-0.03em] mt-0.5">
              {firstName ? `Halo, ${firstName}` : 'Beranda'}
            </h1>
          </div>
          {user && (
            <button
              onClick={() => onNavigate('profile')}
              className="shrink-0 active:scale-95 transition-transform cursor-pointer"
              aria-label="Profil saya"
            >
              <SafeImage
                src={profile?.avatarUrl || user.photoURL}
                alt={profile?.displayName || 'Profil'}
                fallbackTitle={profile?.displayName || 'U'}
                className="w-10 h-10 rounded-full object-cover ring-1 ring-black/8 shadow-xs"
              />
            </button>
          )}
        </div>

        {/* iOS 26 Liquid Glass Search Capsule */}
        <button
          onClick={() => onNavigate('discover')}
          className="ios-search w-full h-[44px] px-4 rounded-full flex items-center gap-2.5 text-left text-[15px] text-[#6B7A73] cursor-pointer active:scale-[0.99] transition-transform"
        >
          <Search className="w-4 h-4 shrink-0 text-[#58665F]" />
          <span className="truncate">Cari orang, artis, Shorts, diskusi...</span>
        </button>
      </section>

      {/* Social Stories / Live / Artist Avatar Strip */}
      <section className="flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 md:mx-0 md:px-0">
        <button
          type="button"
          onClick={() => onNavigate('shorts')}
          className="flex flex-col items-center gap-1.5 shrink-0 w-[68px] group cursor-pointer active:scale-95 transition-transform"
        >
          <div className="relative p-[2.5px] rounded-full bg-gradient-to-tr from-[#0F3D2E] via-[#18A96A] to-[#6EE7B7]">
            <div className="p-[2px] rounded-full bg-white">
              <SafeImage
                src={profile?.avatarUrl || user?.photoURL || DRAEVERSE_LOGO}
                alt="Shorts"
                fallbackTitle={profile?.displayName || 'D'}
                className="w-[56px] h-[56px] rounded-full object-cover"
              />
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#18A96A] text-white text-xs font-bold flex items-center justify-center ring-2 ring-white shadow-xs">
              +
            </span>
          </div>
          <span className="text-[11px] font-medium text-[#111815] truncate w-full text-center">
            Upload
          </span>
        </button>

        {liveStreams.slice(0, 4).map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onNavigate('live', s.id)}
            className="flex flex-col items-center gap-1.5 shrink-0 w-[68px] cursor-pointer active:scale-95 transition-transform"
          >
            <div className="relative p-[2.5px] rounded-full bg-gradient-to-tr from-[#FF3B30] via-[#FF7A45] to-[#FFD666]">
              <div className="p-[2px] rounded-full bg-white">
                <SafeImage
                  src={s.hostAvatar || s.coverUrl}
                  alt={s.hostName}
                  fallbackTitle={s.hostName}
                  className="w-[56px] h-[56px] rounded-full object-cover"
                />
              </div>
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded-full bg-[#FF3B30] text-[8.5px] font-extrabold text-white tracking-wide ring-2 ring-white">
                LIVE
              </span>
            </div>
            <span className="text-[11px] font-semibold text-[#111815] truncate w-full text-center">
              {s.hostName}
            </span>
          </button>
        ))}

        {artists.slice(0, 6).map((artist) => (
          <button
            key={artist.id}
            type="button"
            onClick={() => onNavigate('profile', artist.ownerUid)}
            className="flex flex-col items-center gap-1.5 shrink-0 w-[68px] cursor-pointer active:scale-95 transition-transform"
          >
            <div className="p-[2.5px] rounded-full bg-gradient-to-tr from-[#18A96A]/75 via-[#2DD4BF]/70 to-[#0F3D2E]/75">
              <div className="p-[2px] rounded-full bg-white">
                <SafeImage
                  src={artist.avatarUrl}
                  alt={artist.stageName}
                  fallbackTitle={artist.stageName}
                  className="w-[56px] h-[56px] rounded-full object-cover"
                />
              </div>
            </div>
            <span className="text-[11px] font-medium text-[#111815] truncate w-full text-center">
              {artist.stageName}
            </span>
          </button>
        ))}
      </section>

      {/* iOS 26 App Store "Today" Featured Card */}
      <section className="space-y-3">
        <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#0A261C] via-[#13533D] to-[#1FAF74] p-6 sm:p-8 border border-white/25 shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.34),0_18px_44px_rgba(11,42,31,0.22)]">
          <div className="pointer-events-none absolute -right-12 -top-14 w-64 h-64 rounded-full bg-[#7DF4BE]/25 blur-3xl" />
          <div className="pointer-events-none absolute -left-10 bottom-0 w-48 h-48 rounded-full bg-white/10 blur-2xl" />

          <div className="relative z-10 flex items-center justify-between gap-6">
            <div key={slideIdx} className="space-y-2.5 max-w-lg fx-enter">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold tracking-[0.06em] text-white/80">
                  {activeSlide.kicker}
                </span>
                {liveStreams.length > 0 && (
                  <button
                    onClick={() => onNavigate('live')}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FF3B30] text-[10px] font-bold text-white shadow-sm cursor-pointer"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                    {liveStreams.length} LIVE
                  </button>
                )}
              </div>

              <h2 className="text-[28px] sm:text-[38px] font-bold text-white leading-[1.06] whitespace-pre-line tracking-[-0.03em]">
                {activeSlide.title}
              </h2>

              <p className="text-[14px] sm:text-[15px] text-white/82 max-w-sm leading-snug">
                {activeSlide.subtitle}
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  onClick={() => onNavigate(activeSlide.route)}
                  className="h-10 px-5 rounded-full bg-white/92 backdrop-blur-md text-[#0F3D2E] hover:bg-white font-bold text-[13px] shadow-[inset_0_1px_0_rgba(255,255,255,1),0_6px_18px_rgba(0,0,0,0.16)] active:scale-95 transition-all cursor-pointer"
                >
                  {activeSlide.cta}
                </button>
                {needsSeed && (
                  <button
                    onClick={() => void handleLoadStarter()}
                    disabled={seeding}
                    className="h-10 px-4 rounded-full bg-white/18 backdrop-blur-xl border border-white/30 hover:bg-white/26 text-white font-semibold text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {seeding ? 'Memuat...' : 'Muat Data Awal'}
                  </button>
                )}
              </div>
            </div>

            <div className="hidden sm:flex items-center justify-center shrink-0">
              <div className="p-2 rounded-[32px] bg-white/14 backdrop-blur-xl border border-white/28 shadow-[0_18px_42px_rgba(0,0,0,0.28)]">
                <img
                  src={DRAEVERSE_LOGO}
                  alt="DRAEVERSE"
                  className="w-28 h-28 md:w-32 md:h-32 rounded-[25px] object-cover"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Liquid Glass Page Indicator Pill */}
        <div className="flex justify-center">
          <div className="liquid-glass inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full">
            {HERO_SLIDES.map((s, idx) => (
              <button
                key={s.title}
                onClick={() => setSlideIdx(idx)}
                aria-label={`Slide ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all cursor-pointer relative z-10 ${
                  idx === slideIdx ? 'w-5 bg-[#0F3D2E]' : 'w-1.5 bg-[#0F3D2E]/25'
                }`}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Shorts Langsung di Bawah Beranda Utama */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-[20px] font-bold text-[#111815] tracking-[-0.025em]">
            Shorts
          </h2>
          <button
            onClick={() => onNavigate('shorts')}
            className="text-[14px] font-medium text-[#18A96A] inline-flex items-center hover:opacity-75 cursor-pointer"
          >
            Semua
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 md:mx-0 md:px-0 md:grid md:grid-cols-4 md:overflow-visible">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="shrink-0 w-[62vw] max-w-[230px] md:w-auto md:max-w-none aspect-[3/4] rounded-[22px] fx-shimmer"
              />
            ))
          ) : (() => {
            const seenTikTok = new Set<string>();
            const homeShorts = shorts.map((v) => {
              const tkId = extractTikTokVideoId(v.videoUrl);
              if (tkId) seenTikTok.add(tkId);
              return {
                id: v.id,
                title: v.title,
                handle: `@${v.creatorHandle}`,
                avatar: v.creatorAvatar || '',
                creatorName: v.creatorName,
                thumb: v.thumbnailUrl || '',
                durationSec: v.durationSec || 0,
                count: v.viewsCount || v.likesCount,
                isExternal: Boolean(tkId),
              };
            });
            for (const s of tiktokShorts) {
              if (seenTikTok.has(s.videoId)) continue;
              homeShorts.push({
                id: `tk_${s.videoId}`,
                title: s.title,
                handle: `@${s.authorHandle}`,
                avatar: '',
                creatorName: `@${s.authorHandle}`,
                thumb: s.coverUrl || '',
                durationSec: 0,
                count: s.playCount || 0,
                isExternal: true,
              });
            }
            if (homeShorts.length === 0) return null;
            return homeShorts.slice(0, 4).map((video) => (
              <button
                key={video.id}
                onClick={() => onNavigate('shorts', video.id)}
                className="text-left shrink-0 w-[62vw] max-w-[230px] md:w-auto md:max-w-none space-y-2 card-interactive cursor-pointer group"
              >
                <div className="relative aspect-[3/4] rounded-[22px] overflow-hidden bg-[#10261E] shadow-[0_10px_24px_rgba(0,0,0,0.1)]">
                  {video.thumb ? (
                    <img
                      src={video.thumb}
                      alt={video.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300"
                    />
                  ) : (
                    <RpgArtCard kind="short" title={video.title} subtitle="Shorts" className="w-full h-full" />
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/15" />
                  {!video.isExternal && (
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                      <SafeImage
                        src={video.avatar}
                        alt={video.creatorName}
                        fallbackTitle={video.creatorName}
                        className="w-6 h-6 rounded-full object-cover ring-1 ring-white/75"
                      />
                    </div>
                  )}
                  {video.durationSec > 0 && (
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/50 backdrop-blur-md text-[10px] font-mono tabular-nums text-white font-semibold">
                      {formatDuration(video.durationSec)}
                    </span>
                  )}
                  <div className="absolute inset-x-2.5 bottom-2.5 text-white space-y-0.5">
                    <p className="text-[13px] font-bold truncate drop-shadow">{video.title}</p>
                    <div className="flex items-center justify-between text-[11px] text-white/85 tabular-nums">
                      <span className="truncate">{video.handle}</span>
                      {video.count > 0 && (
                        <span className="inline-flex items-center gap-1 font-semibold shrink-0 ml-2">
                          <Play className="w-3 h-3 fill-current" />
                          {formatCount(video.count)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </button>
            ));
          })() || (
            (
              [
                ['short', 'Upload Short', 'Video Vertikal', 'shorts'],
                ['music', 'Pemutar Musik', 'Lagu & Playlist', 'music'],
                ['live', 'Live Studio', 'Multi-Guest', 'live'],
                ['gold', 'Video Hub', 'Video & Replay', 'media'],
              ] as const
            ).map(([kind, title, sub, target]) => (
              <button
                key={title}
                onClick={() => onNavigate(target)}
                className="text-left shrink-0 w-[62vw] max-w-[230px] md:w-auto md:max-w-none space-y-2 card-interactive cursor-pointer"
              >
                <div className="relative aspect-[3/4] rounded-[22px] overflow-hidden shadow-[0_8px_20px_rgba(0,0,0,0.08)]">
                  <RpgArtCard kind={kind} title={title} subtitle={sub} className="w-full h-full" />
                </div>
              </button>
            ))
          )}
        </div>
      </section>

      {/* Glossy iOS 26 Squircle App Shortcuts */}
      <section className="grid grid-cols-4 sm:grid-cols-8 gap-3 sm:gap-4 max-w-4xl">
        {shortcuts.map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.id}
              onClick={() => onNavigate(tile.id)}
              className="flex flex-col items-center gap-2 group cursor-pointer active:scale-92 transition-transform"
            >
              <div
                className={`ios-squircle-icon w-[56px] h-[56px] sm:w-[62px] sm:h-[62px] rounded-[17px] bg-gradient-to-b ${tile.grad} text-white flex items-center justify-center`}
              >
                <Icon className="w-[26px] h-[26px] relative z-10 drop-shadow-xs" strokeWidth={1.95} />
              </div>
              <span className="text-[11.5px] font-medium text-[#0D1612] leading-none">
                {tile.label}
              </span>
            </button>
          );
        })}
      </section>

      {/* iOS Inset Grouped Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-5">
          {/* Diskusi Terbaru */}
          <section className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-[18px] font-bold text-[#111815] tracking-[-0.02em]">Diskusi Terbaru</h2>
              <button
                onClick={() => onNavigate('feed')}
                className="text-[13px] font-medium text-[#18A96A] inline-flex items-center hover:opacity-75 cursor-pointer"
              >
                Semua
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="rpg-panel rounded-[24px] overflow-hidden">
              {loading ? (
                <div className="p-4 space-y-3">
                  <div className="h-14 rounded-2xl fx-shimmer" />
                  <div className="h-14 rounded-2xl fx-shimmer" />
                </div>
              ) : posts.length === 0 ? (
                <div className="p-7 text-center space-y-2.5">
                  <p className="text-[14px] text-[#58665F]">Belum ada diskusi terbaru.</p>
                  <button
                    onClick={() => onNavigate('feed')}
                    className="rpg-btn-primary px-5 h-9 text-[13px] cursor-pointer"
                  >
                    Tulis Postingan
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-black/7">
                  {posts.slice(0, 3).map((post) => (
                    <div
                      key={post.id}
                      onClick={() => onNavigate('feed')}
                      className="p-4 hover:bg-white/45 active:bg-white/60 transition-colors flex gap-3 cursor-pointer"
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigate('profile', post.authorUid);
                        }}
                        className="shrink-0 self-start cursor-pointer"
                      >
                        <SafeImage
                          src={post.authorAvatar}
                          alt={post.authorName}
                          fallbackTitle={post.authorName}
                          className="w-10 h-10 rounded-full object-cover"
                        />
                      </button>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 text-[13px]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigate('profile', post.authorUid);
                            }}
                            className="font-semibold text-[#111815] hover:underline truncate cursor-pointer"
                          >
                            {post.authorName}
                          </button>
                          {(post.authorRole === 'artist' || post.authorRole === 'admin' || post.authorRole === 'staff') && (
                            <BadgeCheck className="w-3.5 h-3.5 text-[#18A96A] shrink-0" />
                          )}
                          <span className="text-[#8E8E93] truncate">@{post.authorHandle}</span>
                          <span className="ml-auto text-[12px] font-medium text-[#18A96A] shrink-0">
                            {post.topic}
                          </span>
                        </div>
                        <p className="text-[14px] text-[#222926] mt-0.5 line-clamp-2 leading-snug">
                          {post.content}
                        </p>
                        <div className="mt-2 flex items-center gap-4 text-[12px] text-[#8E8E93] tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <MessageCircle className="w-3.5 h-3.5" /> {formatCount(post.repliesCount)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Heart className="w-3.5 h-3.5" /> {formatCount(post.likesCount)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Siaran Live & Jadwal */}
          <section className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-[18px] font-bold text-[#111815] tracking-[-0.02em]">Live &amp; Jadwal</h2>
              <button
                onClick={() => onNavigate('live')}
                className="text-[13px] font-medium text-[#18A96A] inline-flex items-center hover:opacity-75 cursor-pointer"
              >
                Buka
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="rpg-panel rounded-[24px] p-4 space-y-3">
              {liveStreams.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {liveStreams.slice(0, 2).map((stream) => (
                    <button
                      key={stream.id}
                      onClick={() => onNavigate('live', stream.id)}
                      className="text-left rounded-[18px] overflow-hidden border border-white/75 shadow-xs card-interactive cursor-pointer"
                    >
                      <div className="relative h-28">
                        {stream.coverUrl ? (
                          <SafeImage src={stream.coverUrl} alt={stream.title} className="w-full h-full object-cover" />
                        ) : (
                          <RpgArtCard kind="live" title={stream.hostName} subtitle="Live" className="w-full h-full" />
                        )}
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-[#FF3B30] text-white text-[10px] font-bold">
                          LIVE
                        </span>
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/50 backdrop-blur-md text-[11px] font-semibold text-white inline-flex items-center gap-1 tabular-nums">
                          <Users className="w-3 h-3" /> {formatCount(stream.viewerCount)}
                        </span>
                      </div>
                      <div className="p-2.5 bg-white/70 backdrop-blur-md">
                        <p className="text-[13px] font-semibold text-[#0D1612] truncate">{stream.title}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {scheduled.length === 0 ? (
                <p className="text-[14px] text-[#58665F]">Belum ada jadwal live mendatang.</p>
              ) : (
                <div className="divide-y divide-black/7">
                  {scheduled.slice(0, 3).map((event) => {
                    const isReminded = remindedIds.has(event.id);
                    return (
                      <div key={event.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#18A96A]">
                            <Calendar className="w-3.5 h-3.5" />
                            <CountdownText target={event.scheduledAt} />
                          </div>
                          <p className="text-[14px] font-semibold text-[#111815] truncate mt-0.5">{event.title}</p>
                          <p className="text-[12px] text-[#8E8E93] truncate">{event.hostName}</p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {user && (isStaff || user.uid === event.hostUid) && (
                            <button
                              onClick={() => setDeleteSchedTarget(event)}
                              className="p-1.5 rounded-full text-[#8E9C95] hover:text-[#D70015] hover:bg-[#FF3B30]/10 cursor-pointer"
                              aria-label="Hapus jadwal live"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => void handleToggleReminder(event)}
                            className={`px-3.5 h-8 text-[12px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                              isReminded ? 'rpg-btn-primary' : 'rpg-btn-ghost'
                            }`}
                          >
                            {isReminded ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                            {isReminded ? 'Aktif' : 'Ingatkan'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Kanan: Inset Grouped Ruang Chat & Artis */}
        <aside className="lg:col-span-5 space-y-5">
          {/* Ruang Chat */}
          <section className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-[18px] font-bold text-[#111815] tracking-[-0.02em]">Ruang Chat</h2>
              <button
                onClick={() => onNavigate('chat')}
                className="text-[13px] font-medium text-[#18A96A] inline-flex items-center hover:opacity-75 cursor-pointer"
              >
                Buka
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="rpg-panel rounded-[24px] overflow-hidden divide-y divide-black/7">
              {loading ? (
                <div className="p-4 space-y-2.5">
                  <div className="h-12 rounded-2xl fx-shimmer" />
                  <div className="h-12 rounded-2xl fx-shimmer" />
                </div>
              ) : rooms.length === 0 ? (
                <p className="p-5 text-[14px] text-[#58665F]">Belum ada ruang chat aktif.</p>
              ) : (
                rooms.slice(0, 4).map((room) => (
                  <button
                    key={room.id}
                    onClick={() => onNavigate('chat', room.id)}
                    className="w-full text-left px-4 py-3 hover:bg-white/45 active:bg-white/60 transition-colors flex items-center gap-3 cursor-pointer"
                  >
                    <div className="ios-squircle-icon w-9 h-9 rounded-[11px] bg-gradient-to-b from-[#1D6B50] to-[#0B3024] text-white flex items-center justify-center shrink-0">
                      <Hash className="w-4 h-4 relative z-10" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold text-[#0D1612] truncate">{room.name}</p>
                      <p className="text-[12px] text-[#58665F] truncate">{room.lastMessageText}</p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#8E9C95] shrink-0" />
                  </button>
                ))
              )}
            </div>
          </section>

          {/* Artis Draevens Ent */}
          <section className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-[18px] font-bold text-[#0D1612] tracking-[-0.02em]">Artis</h2>
              <button
                onClick={() => onNavigate('artists')}
                className="text-[13px] font-medium text-[#18A96A] inline-flex items-center hover:opacity-75 cursor-pointer"
              >
                Semua
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="rpg-panel rounded-[24px] overflow-hidden divide-y divide-black/7">
              {loading ? (
                <div className="p-4 space-y-2.5">
                  <div className="h-12 rounded-2xl fx-shimmer" />
                  <div className="h-12 rounded-2xl fx-shimmer" />
                </div>
              ) : artists.length === 0 ? (
                <p className="p-5 text-[14px] text-[#636B67]">Belum ada daftar artis.</p>
              ) : (
                artists.slice(0, 5).map((artist) => {
                  const following = followedUids.has(artist.ownerUid);
                  return (
                    <div
                      key={artist.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => onNavigate('profile', artist.ownerUid)}
                        className="flex items-center gap-3 min-w-0 text-left flex-1 cursor-pointer active:opacity-75"
                      >
                        <SafeImage
                          src={artist.avatarUrl}
                          alt={artist.stageName}
                          fallbackTitle={artist.stageName}
                          className="w-10 h-10 rounded-full object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-[15px] font-semibold text-[#111815] truncate inline-flex items-center gap-1 max-w-full">
                            <span className="truncate">{artist.stageName}</span>
                            {artist.isVerified && <BadgeCheck className="w-3.5 h-3.5 text-[#18A96A] shrink-0" />}
                          </p>
                          <p className="text-[12px] text-[#8E8E93] tabular-nums">
                            {formatCount(artist.followerCount)} pengikut
                          </p>
                        </div>
                      </button>
                      <button
                        onClick={() => void handleFollowArtist(artist)}
                        className={`px-4 h-7 text-[12px] font-bold cursor-pointer shrink-0 ${
                          following ? 'rpg-btn-ghost' : 'rpg-btn-primary'
                        }`}
                      >
                        {following ? 'Diikuti' : 'Ikuti'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </aside>
      </div>

      {deleteSchedTarget && (
        <ConfirmDialog
          title="Hapus Jadwal Live?"
          description={`Jadwal "${deleteSchedTarget.title}" akan dihapus permanen.`}
          confirmLabel="Hapus Jadwal"
          busy={deletingSched}
          onConfirm={() => void handleDeleteScheduled(deleteSchedTarget)}
          onCancel={() => !deletingSched && setDeleteSchedTarget(null)}
        />
      )}
    </div>
  );
}
