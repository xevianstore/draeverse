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
  ChevronRight,
  Crown,
  Film,
  Hash,
  Heart,
  MessageCircle,
  MessagesSquare,
  Radio,
  Sparkles,
  Users,
} from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { CountdownText } from '../components/CountdownText';
import { RpgArtCard, RpgPanel } from '../components/RpgUi';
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

export function HomeView({ onNavigate }: HomeViewProps) {
  const { user, profile, signIn, followedUids, toggleFollow } = useAuth();
  const { showToast } = useToast();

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
        getDocs(query(collection(db, 'shortVideos'), where('visibility', '==', 'public'), limit(4))),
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

  const needsSeed = !loading && (artists.length === 0 || rooms.length === 0 || posts.length === 0);

  return (
    <div className="max-w-[1280px] mx-auto px-4 md:px-6 pt-5 md:pt-7 space-y-6">
      {/* Hero Ringkas & Elegan ala Aplikasi */}
      <RpgPanel variant="gold" className="overflow-hidden" corners={false}>
        <div className="relative p-5 sm:p-7 flex flex-col md:flex-row items-center gap-6">
          <img
            src={DRAEVERSE_LOGO}
            alt="DRAEVERSE"
            className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border border-[#D8B66E]/55 shadow-[0_0_28px_rgba(103,232,184,0.28)] shrink-0"
          />

          <div className="flex-1 text-center md:text-left space-y-2">
            <p className="font-display text-[11px] font-semibold tracking-[0.2em] text-[#D8B66E] uppercase">
              Draevens Ent · Komunitas Resmi
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F2F7F5]">
              Selamat Datang di DRAEVERSE
            </h1>
            <p className="text-xs sm:text-sm text-[#9EB5AD] max-w-2xl">
              Ngobrol bareng penggemar, tulis diskusi ala X, tonton Shorts vertikal, dan ikuti Live artis Draevens Ent dalam satu aplikasi.
            </p>

            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5 pt-2">
              <button
                onClick={() => onNavigate('feed')}
                className="rpg-btn-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MessagesSquare className="w-3.5 h-3.5" />
                Mulai Diskusi
              </button>
              <button
                onClick={() => onNavigate('chat')}
                className="rpg-btn-gold px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Buka Chat
              </button>
              <button
                onClick={() => onNavigate('shorts')}
                className="rpg-btn-ghost px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Film className="w-3.5 h-3.5 text-[#67E8B8]" />
                Shorts
              </button>
              <button
                onClick={() => onNavigate('live')}
                className="rpg-btn-ghost px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5 text-[#E5484D]" />
                Live
              </button>
              {needsSeed && (
                <button
                  onClick={() => void handleLoadStarter()}
                  disabled={seeding}
                  className="px-3.5 py-2 rounded-lg border border-[#D8B66E]/60 bg-[#231D11] text-[#D8B66E] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#2F2717] transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {seeding ? 'Memuat...' : 'Muat Data Awal'}
                </button>
              )}
            </div>
          </div>
        </div>
      </RpgPanel>

      {/* Grid Utama 2 Kolom Ringkas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* KOLOM KIRI: Diskusi Terbaru & Siaran Live */}
        <div className="lg:col-span-8 space-y-5">
          {/* Diskusi Terbaru ala X */}
          <RpgPanel className="overflow-hidden" corners={false}>
            <div className="px-4 py-3.5 border-b border-[#1F4437]/50 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#F2F7F5] inline-flex items-center gap-2">
                <MessagesSquare className="w-4 h-4 text-[#67E8B8]" />
                Diskusi Terbaru
              </h2>
              <button
                onClick={() => onNavigate('feed')}
                className="text-xs text-[#67E8B8] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                Lihat semua <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {posts.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-xs text-[#98AFA7]">Belum ada postingan diskusi.</p>
                <button
                  onClick={() => onNavigate('feed')}
                  className="rpg-btn-primary px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Tulis Postingan Pertama
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#1F4437]/45">
                {posts.slice(0, 3).map((post) => (
                  <button
                    key={post.id}
                    onClick={() => onNavigate('feed')}
                    className="w-full text-left p-4 hover:bg-[#0B1B16]/75 transition-colors flex gap-3 cursor-pointer"
                  >
                    <SafeImage
                      src={post.authorAvatar}
                      alt={post.authorName}
                      fallbackTitle={post.authorName}
                      className="w-9 h-9 rounded-full object-cover shrink-0 border border-[#34705B]/50"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-semibold text-[#F2F7F5] truncate">{post.authorName}</span>
                        <span className="text-[#8FA89F] truncate">@{post.authorHandle}</span>
                        <span className="ml-auto text-[10px] text-[#D8B66E]">{post.topic}</span>
                      </div>
                      <p className="text-xs sm:text-sm text-[#DCECE6] mt-1 line-clamp-2 leading-relaxed">
                        {post.content}
                      </p>
                      <div className="mt-2 flex items-center gap-4 text-[11px] text-[#8FA89F] font-mono tabular-nums">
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
          </RpgPanel>

          {/* Siaran Live & Jadwal */}
          <RpgPanel className="p-4 space-y-4" corners={false}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#F2F7F5] inline-flex items-center gap-2">
                <Radio className="w-4 h-4 text-[#E5484D]" />
                Siaran Live &amp; Jadwal
              </h2>
              <button
                onClick={() => onNavigate('live')}
                className="text-xs text-[#67E8B8] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                Buka Live <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {liveStreams.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {liveStreams.slice(0, 2).map((stream) => (
                  <button
                    key={stream.id}
                    onClick={() => onNavigate('live', stream.id)}
                    className="text-left rounded-xl overflow-hidden border border-[#34705B]/55 bg-[#071410] hover:border-[#67E8B8] transition-colors cursor-pointer"
                  >
                    <div className="relative h-28">
                      <RpgArtCard kind="live" title={stream.hostName} subtitle="Sedang Live" className="w-full h-full" />
                      <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#E5484D] text-white text-[10px] font-bold">
                        LIVE
                      </span>
                      <span className="absolute bottom-2 right-2 text-[10px] font-mono tabular-nums text-[#F2F7F5] inline-flex items-center gap-1">
                        <Users className="w-3 h-3 text-[#67E8B8]" /> {formatCount(stream.viewerCount)}
                      </span>
                    </div>
                    <div className="p-3">
                      <p className="text-xs font-semibold text-[#F2F7F5] truncate">{stream.title}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {scheduled.length === 0 ? (
              <p className="text-xs text-[#98AFA7]">
                Belum ada jadwal siaran live. Klik <strong>Muat Data Awal</strong> di atas untuk melihat contoh jadwal.
              </p>
            ) : (
              <div className="divide-y divide-[#1F4437]/45">
                {scheduled.slice(0, 3).map((event) => {
                  const isReminded = remindedIds.has(event.id);
                  return (
                    <div key={event.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[11px] text-[#67E8B8]">
                          <Calendar className="w-3 h-3" />
                          <CountdownText target={event.scheduledAt} />
                        </div>
                        <p className="text-xs sm:text-sm font-semibold text-[#F2F7F5] truncate mt-0.5">
                          {event.title}
                        </p>
                        <p className="text-[11px] text-[#98AFA7] truncate">{event.hostName}</p>
                      </div>
                      <button
                        onClick={() => void handleToggleReminder(event)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                          isReminded ? 'rpg-btn-primary' : 'rpg-btn-gold'
                        }`}
                      >
                        {isReminded ? <BellRing className="w-3 h-3" /> : <Bell className="w-3 h-3" />}
                        {isReminded ? 'Aktif' : 'Ingatkan'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </RpgPanel>

          {/* Shorts Pilihan */}
          <RpgPanel className="p-4 space-y-3" corners={false}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#F2F7F5] inline-flex items-center gap-2">
                <Film className="w-4 h-4 text-[#67E8B8]" />
                Shorts Terbaru
              </h2>
              <button
                onClick={() => onNavigate('shorts')}
                className="text-xs text-[#67E8B8] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                Tonton <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {shorts.length > 0 ? (
                shorts.slice(0, 4).map((video) => (
                  <button
                    key={video.id}
                    onClick={() => onNavigate('shorts', video.id)}
                    className="group relative aspect-[9/16] rounded-xl overflow-hidden border border-[#34705B]/55 hover:border-[#D8B66E] transition-colors cursor-pointer text-left"
                  >
                    <RpgArtCard kind="short" title={video.title} subtitle={video.category} className="w-full h-full" />
                  </button>
                ))
              ) : (
                ([
                  ['music', 'Cover Vokal', 'Shorts 9:16'],
                  ['emerald', 'Dance', 'Tantangan'],
                  ['gold', 'Momen Artis', 'Draevens Ent'],
                  ['celestial', 'Balik Layar', 'Maks 180d'],
                ] as const).map(([kind, title, sub]) => (
                  <button
                    key={title}
                    onClick={() => onNavigate('shorts')}
                    className="aspect-[9/16] rounded-xl overflow-hidden border border-[#34705B]/55 hover:border-[#D8B66E] transition-colors cursor-pointer"
                  >
                    <RpgArtCard kind={kind} title={title} subtitle={sub} className="w-full h-full" />
                  </button>
                ))
              )}
            </div>
          </RpgPanel>
        </div>

        {/* KOLOM KANAN: Ruang Chat Aktif & Artis */}
        <aside className="lg:col-span-4 space-y-5">
          {/* Ruang Chat Aktif */}
          <RpgPanel variant="gold" className="p-4 space-y-3" corners={false}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold tracking-wider text-[#D8B66E] uppercase inline-flex items-center gap-1.5">
                <MessageCircle className="w-4 h-4" />
                Ruang Chat
              </h2>
              <button
                onClick={() => onNavigate('chat')}
                className="text-xs text-[#67E8B8] hover:underline cursor-pointer"
              >
                Buka
              </button>
            </div>
            {rooms.length === 0 ? (
              <p className="text-xs text-[#98AFA7]">Belum ada ruang chat aktif.</p>
            ) : (
              <div className="space-y-2">
                {rooms.slice(0, 4).map((room) => (
                  <button
                    key={room.id}
                    onClick={() => onNavigate('chat', room.id)}
                    className="w-full text-left p-2.5 rounded-lg bg-[#071410]/80 border border-[#1F4437]/50 hover:border-[#67E8B8]/55 transition-colors flex items-center gap-2.5 cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-[#10261F] flex items-center justify-center text-[#67E8B8] shrink-0">
                      <Hash className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#F2F7F5] truncate">{room.name}</p>
                      <p className="text-[11px] text-[#8FA89F] truncate">{room.lastMessageText}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </RpgPanel>

          {/* Artis Draevens Ent */}
          <RpgPanel className="p-4 space-y-3" corners={false}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold tracking-wider text-[#D8B66E] uppercase inline-flex items-center gap-1.5">
                <Crown className="w-4 h-4" />
                Artis Draevens Ent
              </h2>
              <button
                onClick={() => onNavigate('artists')}
                className="text-xs text-[#67E8B8] hover:underline cursor-pointer"
              >
                Semua
              </button>
            </div>
            {artists.length === 0 ? (
              <p className="text-xs text-[#98AFA7]">Belum ada daftar artis.</p>
            ) : (
              <div className="space-y-2">
                {artists.slice(0, 5).map((artist) => {
                  const following = followedUids.has(artist.ownerUid);
                  return (
                    <div
                      key={artist.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#071410]/70 border border-[#1F4437]/45"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <SafeImage
                          src={artist.avatarUrl}
                          alt={artist.stageName}
                          fallbackTitle={artist.stageName}
                          className="w-8 h-8 rounded-full object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#F2F7F5] truncate">{artist.stageName}</p>
                          <p className="text-[10px] text-[#98AFA7] font-mono tabular-nums">
                            {formatCount(artist.followerCount)} pengikut
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() => void handleFollowArtist(artist)}
                        className={`px-2.5 py-1 rounded text-[10px] font-semibold cursor-pointer shrink-0 ${
                          following
                            ? 'bg-[#143328] text-[#67E8B8] border border-[#67E8B8]/40'
                            : 'rpg-btn-gold'
                        }`}
                      >
                        {following ? 'Diikuti' : 'Ikuti'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </RpgPanel>
        </aside>
      </div>
    </div>
  );
}
