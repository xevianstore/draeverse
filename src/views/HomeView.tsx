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
  Bell,
  BellRing,
  Calendar,
  Crown,
  Flame,
  Hash,
  Heart,
  MessageCircle,
  MessagesSquare,
  Play,
  Plus,
  Radio,
  Sparkles,
  Users,
} from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { CountdownText } from '../components/CountdownText';
import { RpgArtCard } from '../components/RpgUi';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { DRAEVERSE_LOGO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { loadStarterRealmData } from '../lib/seedData';
import {
  Artist,
  ChatRoom,
  formatCount,
  LiveStream,
  NavRoute,
  Post,
  ScheduledLive,
  ShortVideo,
} from '../lib/types';

interface HomeViewProps {
  onNavigate: (route: NavRoute, refId?: string) => void;
}

const HERO_SLIDES: {
  title: string;
  subtitle: string;
  cta: string;
  route: NavRoute;
}[] = [
  {
    title: 'Lebih Dekat.\nSatu Komunitas.',
    subtitle: 'Rumah resmi artis & penggemar Draevens Ent.',
    cta: 'Mulai Diskusi',
    route: 'feed',
  },
  {
    title: 'Ngobrol Langsung.\nTanpa Ribet.',
    subtitle: 'Masuk ke ruang chat publik atau kirim DM pribadi.',
    cta: 'Buka Chat',
    route: 'chat',
  },
  {
    title: 'Live & Shorts.\nSetiap Hari.',
    subtitle: 'Tonton video vertikal dan siaran multi-guest real-time.',
    cta: 'Tonton Live',
    route: 'live',
  },
];

export function HomeView({ onNavigate }: HomeViewProps) {
  const { user, profile, signIn, followedUids, toggleFollow } = useAuth();
  const { showToast } = useToast();

  const [slideIdx, setSlideIdx] = useState(0);
  const [activeTile, setActiveTile] = useState<'popular' | NavRoute>('popular');

  const [posts, setPosts] = useState<Post[]>([]);
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [liveStreams, setLiveStreams] = useState<LiveStream[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledLive[]>([]);
  const [shorts, setShorts] = useState<ShortVideo[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [remindedIds, setRemindedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [postSnap, roomSnap, liveSnap, schedSnap, shortSnap, artistSnap] = await Promise.all([
        getDocs(query(collection(db, 'posts'), limit(6))),
        getDocs(query(collection(db, 'chatRooms'), where('kind', '==', 'public'), limit(6))),
        getDocs(query(collection(db, 'liveStreams'), where('visibility', '==', 'public'), limit(6))),
        getDocs(query(collection(db, 'scheduledLives'), where('isPublic', '==', true), limit(4))),
        getDocs(query(collection(db, 'shortVideos'), where('visibility', '==', 'public'), limit(6))),
        getDocs(query(collection(db, 'artists'), where('isPublic', '==', true), limit(6))),
      ]);

      setPosts(
        postSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Post, 'id'>) }))
          .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      );
      setRooms(
        roomSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatRoom, 'id'>) }))
          .sort((a, b) => (b.lastMessageAt?.toMillis?.() || 0) - (a.lastMessageAt?.toMillis?.() || 0))
      );
      setLiveStreams(
        liveSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<LiveStream, 'id'>) }))
          .filter((s) => s.status === 'live')
      );
      setScheduled(
        schedSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ScheduledLive, 'id'>) }))
          .sort((a, b) => (a.scheduledAt?.toMillis?.() || 0) - (b.scheduledAt?.toMillis?.() || 0))
      );
      setShorts(
        shortSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ShortVideo, 'id'>) }))
          .sort((a, b) => b.likesCount - a.likesCount)
      );
      setArtists(
        artistSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Artist, 'id'>) }))
          .sort((a, b) => b.followerCount - a.followerCount)
      );

      if (user) {
        const remSnap = await getDocs(
          query(collection(db, 'scheduledReminders'), where('userId', '==', user.uid), limit(50))
        );
        setRemindedIds(new Set(remSnap.docs.map((d) => d.data().eventId as string)));
      }
    } catch (err) {
      console.error('Home load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [user?.uid]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5500);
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
      showToast(added ? `Mengikuti ${artist.stageName}` : `Berhenti mengikuti ${artist.stageName}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui status ikuti.', 'error');
    }
  };

  const activeSlide = HERO_SLIDES[slideIdx];
  const needsSeed = !loading && (artists.length === 0 || rooms.length === 0 || posts.length === 0);

  const categoryTiles: { id: 'popular' | NavRoute; label: string; icon: typeof Flame }[] = [
    { id: 'popular', label: 'Populer', icon: Flame },
    { id: 'feed', label: 'Diskusi', icon: MessagesSquare },
    { id: 'chat', label: 'Chat', icon: MessageCircle },
    { id: 'live', label: 'Live', icon: Radio },
    { id: 'artists', label: 'Artis', icon: Crown },
  ];

  return (
    <div className="max-w-[1280px] mx-auto px-4 md:px-6 pt-4 md:pt-6 space-y-6">
      {/* Hero Banner Carousel ala Aplikasi Modern */}
      <section className="space-y-2.5">
        <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#0F3D2E] via-[#176449] to-[#2DD48D] p-6 sm:p-9 lg:p-10 shadow-[0_14px_34px_rgba(15,61,46,0.18)]">
          {/* Soft geometric highlights */}
          <div className="pointer-events-none absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/12 blur-2xl" />
          <div className="pointer-events-none absolute left-1/3 -bottom-20 w-72 h-72 rounded-full bg-[#4DF0A6]/20 blur-3xl" />

          <div className="relative z-10 flex items-center justify-between gap-6">
            <div className="space-y-3 max-w-lg">
              <h1 className="text-[28px] sm:text-[38px] lg:text-[42px] font-extrabold text-white leading-[1.08] whitespace-pre-line tracking-tight">
                {activeSlide.title}
              </h1>
              <p className="text-sm sm:text-base text-white/85 font-medium max-w-sm">
                {activeSlide.subtitle}
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  onClick={() => onNavigate(activeSlide.route)}
                  className="bg-white text-[#0F3D2E] hover:bg-[#EFFAF4] font-bold text-xs sm:text-sm px-6 py-2.5 rounded-full shadow-md transition-all active:scale-95 cursor-pointer"
                >
                  {activeSlide.cta}
                </button>
                {needsSeed && (
                  <button
                    onClick={() => void handleLoadStarter()}
                    disabled={seeding}
                    className="bg-white/18 hover:bg-white/25 text-white border border-white/30 font-semibold text-xs px-4 py-2.5 rounded-full backdrop-blur-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {seeding ? 'Memuat...' : 'Muat Data Awal'}
                  </button>
                )}
              </div>
            </div>

            <div className="hidden sm:flex items-center justify-center shrink-0">
              <div className="w-32 h-32 md:w-40 md:h-40 rounded-[28px] bg-white/12 backdrop-blur-sm p-3 ring-1 ring-white/25 shadow-2xl">
                <img
                  src={DRAEVERSE_LOGO}
                  alt="DRAEVERSE"
                  className="w-full h-full rounded-[20px] object-cover"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Dot Indicators */}
        <div className="flex items-center justify-center gap-1.5">
          {HERO_SLIDES.map((s, idx) => (
            <button
              key={s.title}
              onClick={() => setSlideIdx(idx)}
              aria-label={`Slide ${idx + 1}`}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                idx === slideIdx ? 'w-6 bg-[#0F3D2E]' : 'w-1.5 bg-[#C5DDD0]'
              }`}
            />
          ))}
        </div>
      </section>

      {/* Strip 5 Ikon Kategori ala Referensi */}
      <section className="grid grid-cols-5 gap-2.5 sm:gap-4 max-w-2xl">
        {categoryTiles.map((tile) => {
          const Icon = tile.icon;
          const active = activeTile === tile.id;
          return (
            <button
              key={tile.id}
              onClick={() => {
                setActiveTile(tile.id);
                if (tile.id !== 'popular') onNavigate(tile.id);
              }}
              className="flex flex-col items-center gap-1.5 group cursor-pointer"
            >
              <div
                className={`w-full max-w-[74px] aspect-square rounded-2xl flex flex-col items-center justify-center gap-1 transition-all ${
                  active
                    ? 'bg-[#0F3D2E] text-white shadow-[0_10px_22px_rgba(15,61,46,0.22)]'
                    : 'bg-white text-[#0F3D2E] border border-[#E2EFE7] hover:border-[#B6DEC9] shadow-[0_4px_14px_rgba(15,61,46,0.04)]'
                }`}
              >
                <Icon className="w-5 h-5 sm:w-6 sm:h-6" strokeWidth={active ? 2.2 : 1.8} />
                <span className="hidden sm:block text-[11px] font-semibold leading-none">{tile.label}</span>
              </div>
              <span
                className={`sm:hidden text-[11px] font-semibold leading-none ${
                  active ? 'text-[#0F3D2E]' : 'text-[#5F776D]'
                }`}
              >
                {tile.label}
              </span>
            </button>
          );
        })}
      </section>

      {/* Pilihan Utama: Shorts & Sorotan (Horizontal Scroll Mobile / Grid Desktop) */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg sm:text-xl font-extrabold text-[#0E241C]">Pilihan Utama</h2>
          <button
            onClick={() => onNavigate('shorts')}
            className="text-xs sm:text-sm font-semibold text-[#0F3D2E] hover:text-[#22B976] transition-colors cursor-pointer"
          >
            Lihat Semua
          </button>
        </div>

        <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-2 -mx-4 px-4 md:mx-0 md:px-0 md:grid md:grid-cols-4 md:overflow-visible">
          {shorts.length > 0 ? (
            shorts.slice(0, 4).map((video) => (
              <div
                key={video.id}
                onClick={() => onNavigate('shorts', video.id)}
                className="shrink-0 w-[68vw] max-w-[260px] md:w-auto md:max-w-none bg-white rounded-[26px] p-2.5 border border-[#E2EFE7] shadow-[0_6px_22px_rgba(15,61,46,0.05)] hover:shadow-[0_12px_28px_rgba(15,61,46,0.09)] transition-all cursor-pointer flex flex-col"
              >
                <div className="relative h-44 rounded-[20px] overflow-hidden bg-[#E6F4EC]">
                  {video.thumbnailUrl ? (
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <RpgArtCard kind="short" title={video.title} subtitle={video.category} className="w-full h-full" />
                  )}
                  <span className="absolute top-2.5 left-2.5 w-8 h-8 rounded-full bg-white/90 text-[#0F3D2E] flex items-center justify-center shadow-sm">
                    <Heart className="w-4 h-4" />
                  </span>
                </div>

                <div className="pt-3 px-1.5 pb-1 flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[#0E241C] truncate">{video.title}</h3>
                    <p className="text-xs text-[#5F776D] truncate">{video.creatorName}</p>
                    <p className="text-sm font-extrabold text-[#22B976] mt-1 tabular-nums">
                      {formatCount(video.likesCount)} suka
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onNavigate('shorts', video.id);
                    }}
                    aria-label="Putar video"
                    className="w-9 h-9 rounded-full bg-[#0F3D2E] text-white flex items-center justify-center shrink-0 hover:bg-[#175540] transition-colors cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                </div>
              </div>
            ))
          ) : (
            ([
              ['short', 'Cover Vokal', 'Shorts 9:16', 'Musik', 'shorts'],
              ['live', 'Live Studio', 'Multi-Guest', 'Real-time', 'live'],
              ['gold', 'Diskusi Fans', 'Update ala X', 'Populer', 'feed'],
              ['botanical', 'Ruang Chat', 'Publik & DM', 'Aktif', 'chat'],
            ] as const).map(([kind, title, sub, tag, target]) => (
              <div
                key={title}
                onClick={() => onNavigate(target)}
                className="shrink-0 w-[68vw] max-w-[260px] md:w-auto md:max-w-none bg-white rounded-[26px] p-2.5 border border-[#E2EFE7] shadow-[0_6px_22px_rgba(15,61,46,0.05)] hover:shadow-[0_12px_28px_rgba(15,61,46,0.09)] transition-all cursor-pointer"
              >
                <div className="relative h-40 rounded-[20px] overflow-hidden">
                  <RpgArtCard kind={kind} title={title} subtitle={sub} className="w-full h-full" />
                </div>
                <div className="pt-3 px-1.5 pb-1 flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[#0E241C] truncate">{title}</h3>
                    <p className="text-xs text-[#5F776D] truncate">{sub}</p>
                    <p className="text-xs font-bold text-[#22B976] mt-1">{tag}</p>
                  </div>
                  <span className="w-9 h-9 rounded-full bg-[#0F3D2E] text-white flex items-center justify-center shrink-0">
                    <Plus className="w-4 h-4" />
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Grid 2 Kolom: Diskusi Terbaru & Ruang Chat Aktif */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Kiri: Diskusi & Live Schedule */}
        <div className="lg:col-span-7 space-y-5">
          {/* Diskusi Terbaru */}
          <section className="bg-white rounded-[28px] border border-[#E2EFE7] shadow-[0_6px_22px_rgba(15,61,46,0.05)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EEF5F1] flex items-center justify-between">
              <h2 className="text-base sm:text-lg font-extrabold text-[#0E241C]">Diskusi Terbaru</h2>
              <button
                onClick={() => onNavigate('feed')}
                className="text-xs font-semibold text-[#22B976] hover:underline cursor-pointer"
              >
                Lihat Semua
              </button>
            </div>

            {posts.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-sm text-[#5F776D]">Belum ada diskusi. Tulis update pertamamu!</p>
                <button
                  onClick={() => onNavigate('feed')}
                  className="rpg-btn-primary px-5 py-2.5 text-xs cursor-pointer"
                >
                  Tulis Postingan
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#EEF5F1]">
                {posts.slice(0, 3).map((post) => (
                  <button
                    key={post.id}
                    onClick={() => onNavigate('feed')}
                    className="w-full text-left p-5 hover:bg-[#F7FCF9] transition-colors flex gap-3.5 cursor-pointer"
                  >
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onNavigate('profile', post.authorUid);
                      }}
                      className="shrink-0 cursor-pointer"
                    >
                      <SafeImage
                        src={post.authorAvatar}
                        alt={post.authorName}
                        fallbackTitle={post.authorName}
                        className="w-10 h-10 rounded-full object-cover"
                      />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigate('profile', post.authorUid);
                          }}
                          className="font-bold text-[#0E241C] hover:underline truncate cursor-pointer"
                        >
                          {post.authorName}
                        </span>
                        <span className="text-[#6F877D] truncate">@{post.authorHandle}</span>
                        <span className="ml-auto text-[11px] font-semibold text-[#22B976]">{post.topic}</span>
                      </div>
                      <p className="text-sm text-[#2A4238] mt-1 line-clamp-2 leading-relaxed">
                        {post.content}
                      </p>
                      <div className="mt-2 flex items-center gap-4 text-xs text-[#6F877D] tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <MessageCircle className="w-3.5 h-3.5" /> {formatCount(post.repliesCount)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Heart className="w-3.5 h-3.5" /> {formatCount(post.likesCount)}
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Siaran Live & Jadwal */}
          <section className="bg-white rounded-[28px] border border-[#E2EFE7] shadow-[0_6px_22px_rgba(15,61,46,0.05)] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base sm:text-lg font-extrabold text-[#0E241C]">Siaran Live &amp; Jadwal</h2>
              <button
                onClick={() => onNavigate('live')}
                className="text-xs font-semibold text-[#22B976] hover:underline cursor-pointer"
              >
                Buka Live
              </button>
            </div>

            {liveStreams.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {liveStreams.slice(0, 2).map((stream) => (
                  <button
                    key={stream.id}
                    onClick={() => onNavigate('live', stream.id)}
                    className="text-left rounded-2xl overflow-hidden border border-[#DCECE3] hover:border-[#22B976] transition-colors cursor-pointer"
                  >
                    <div className="relative h-28">
                      <RpgArtCard kind="live" title={stream.hostName} subtitle="Sedang Live" className="w-full h-full" />
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-[#E5484D] text-white text-[10px] font-bold">
                        LIVE
                      </span>
                      <span className="absolute bottom-2 right-2.5 text-[11px] font-semibold text-white inline-flex items-center gap-1">
                        <Users className="w-3 h-3" /> {formatCount(stream.viewerCount)}
                      </span>
                    </div>
                    <div className="p-3 bg-white">
                      <p className="text-xs font-bold text-[#0E241C] truncate">{stream.title}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {scheduled.length === 0 ? (
              <p className="text-sm text-[#5F776D]">
                Belum ada jadwal live. Klik <strong>Muat Data Awal</strong> di atas untuk mengisi contoh jadwal.
              </p>
            ) : (
              <div className="divide-y divide-[#EEF5F1]">
                {scheduled.slice(0, 3).map((event) => {
                  const isReminded = remindedIds.has(event.id);
                  return (
                    <div key={event.id} className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#22B976]">
                          <Calendar className="w-3.5 h-3.5" />
                          <CountdownText target={event.scheduledAt} />
                        </div>
                        <p className="text-sm font-bold text-[#0E241C] truncate mt-0.5">{event.title}</p>
                        <p className="text-xs text-[#5F776D] truncate">{event.hostName}</p>
                      </div>
                      <button
                        onClick={() => void handleToggleReminder(event)}
                        className={`px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                          isReminded ? 'rpg-btn-primary' : 'rpg-btn-ghost'
                        }`}
                      >
                        {isReminded ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                        {isReminded ? 'Aktif' : 'Ingatkan'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Kanan: Ruang Chat & Artis Draevens Ent */}
        <aside className="lg:col-span-5 space-y-5">
          {/* Ruang Chat Aktif */}
          <section className="bg-white rounded-[28px] border border-[#E2EFE7] shadow-[0_6px_22px_rgba(15,61,46,0.05)] p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-base sm:text-lg font-extrabold text-[#0E241C]">Ruang Chat</h2>
              <button
                onClick={() => onNavigate('chat')}
                className="text-xs font-semibold text-[#22B976] hover:underline cursor-pointer"
              >
                Buka
              </button>
            </div>
            {rooms.length === 0 ? (
              <p className="text-sm text-[#5F776D]">Belum ada ruang chat aktif.</p>
            ) : (
              <div className="space-y-2">
                {rooms.slice(0, 4).map((room) => (
                  <button
                    key={room.id}
                    onClick={() => onNavigate('chat', room.id)}
                    className="w-full text-left p-3 rounded-2xl bg-[#F4FAF6] hover:bg-[#E7F4ED] transition-colors flex items-center gap-3 cursor-pointer"
                  >
                    <div className="w-10 h-10 rounded-xl bg-[#0F3D2E] text-white flex items-center justify-center shrink-0">
                      <Hash className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#0E241C] truncate">{room.name}</p>
                      <p className="text-xs text-[#5F776D] truncate">{room.lastMessageText}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Artis Draevens Ent */}
          <section className="bg-white rounded-[28px] border border-[#E2EFE7] shadow-[0_6px_22px_rgba(15,61,46,0.05)] p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-base sm:text-lg font-extrabold text-[#0E241C]">Artis Draevens Ent</h2>
              <button
                onClick={() => onNavigate('artists')}
                className="text-xs font-semibold text-[#22B976] hover:underline cursor-pointer"
              >
                Semua
              </button>
            </div>
            {artists.length === 0 ? (
              <p className="text-sm text-[#5F776D]">Belum ada daftar artis.</p>
            ) : (
              <div className="space-y-2.5">
                {artists.slice(0, 5).map((artist) => {
                  const following = followedUids.has(artist.ownerUid);
                  return (
                    <div
                      key={artist.id}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-[#F4FAF6]"
                    >
                      <button
                        type="button"
                        onClick={() => onNavigate('profile', artist.ownerUid)}
                        className="flex items-center gap-3 min-w-0 text-left flex-1 cursor-pointer"
                      >
                        <SafeImage
                          src={artist.avatarUrl}
                          alt={artist.stageName}
                          fallbackTitle={artist.stageName}
                          className="w-10 h-10 rounded-full object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#0E241C] hover:underline truncate">{artist.stageName}</p>
                          <p className="text-xs text-[#5F776D] tabular-nums">
                            {formatCount(artist.followerCount)} pengikut
                          </p>
                        </div>
                      </button>
                      <button
                        onClick={() => void handleFollowArtist(artist)}
                        className={`px-4 py-1.5 text-xs font-semibold cursor-pointer shrink-0 ${
                          following ? 'rpg-btn-ghost' : 'rpg-btn-primary'
                        }`}
                      >
                        {following ? 'Diikuti' : 'Ikuti'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
