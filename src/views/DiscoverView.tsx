import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import {
  BadgeCheck,
  Clock,
  Film,
  Hash,
  MessageSquareText,
  Play,
  Radio,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { RpgArtCard } from '../components/RpgUi';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { BRAND_INFO } from '../lib/assets';
import { db } from '../lib/firebase';
import {
  Artist,
  Community,
  formatCount,
  LiveStream,
  NavRoute,
  Post,
  ShortVideo,
  UserProfile,
} from '../lib/types';

type SearchTab = 'all' | 'users' | 'artists' | 'shorts' | 'posts' | 'communities';

const RECENT_KEY = 'draeverse_recent_searches';

function readRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function DiscoverView({ onNavigate }: { onNavigate: (route: NavRoute, refId?: string) => void }) {
  const { user, signIn, followedUids, toggleFollow } = useAuth();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<SearchTab>('all');
  const [recent, setRecent] = useState<string[]>(() => readRecentSearches());
  const [loading, setLoading] = useState(true);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [shorts, setShorts] = useState<ShortVideo[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [lives, setLives] = useState<LiveStream[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [uSnap, arSnap, shSnap, pSnap, lvSnap, cmSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'users'),
              where('role', 'in', ['fan', 'artist', 'moderator', 'staff', 'admin']),
              limit(40)
            )
          ),
          getDocs(query(collection(db, 'artists'), where('isPublic', '==', true), limit(24))),
          getDocs(query(collection(db, 'shortVideos'), where('visibility', '==', 'public'), limit(30))),
          getDocs(query(collection(db, 'posts'), limit(30))),
          getDocs(query(collection(db, 'liveStreams'), where('visibility', '==', 'public'), limit(12))),
          getDocs(query(collection(db, 'communities'), where('isPublic', '==', true), limit(16))),
        ]);
        if (cancelled) return;
        setUsers(uSnap.docs.map((d) => d.data() as UserProfile));
        setArtists(arSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Artist, 'id'>) })));
        setShorts(
          shSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ShortVideo, 'id'>) }))
            .sort((a, b) => (b.likesCount || 0) - (a.likesCount || 0))
        );
        setPosts(
          pSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Post, 'id'>) }))
            .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
        );
        setLives(
          lvSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<LiveStream, 'id'>) }))
            .filter((x) => x.status === 'live')
        );
        setCommunities(cmSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Community, 'id'>) })));
      } catch (err) {
        console.error('Search load error:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const saveRecent = (term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    const next = [clean, ...recent.filter((r) => r.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveRecent(search);
    inputRef.current?.blur();
  };

  const handleClearRecent = () => {
    setRecent([]);
    try {
      localStorage.removeItem(RECENT_KEY);
    } catch {
      // ignore
    }
  };

  const handleFollow = async (targetUid: string, targetName: string) => {
    if (!user) {
      await signIn();
      return;
    }
    try {
      const added = await toggleFollow(targetUid, targetName);
      setUsers((prev) =>
        prev.map((u) =>
          u.uid === targetUid
            ? { ...u, followerCount: Math.max(0, (u.followerCount || 0) + (added ? 1 : -1)) }
            : u
        )
      );
      showToast(added ? `Mengikuti ${targetName}` : `Berhenti mengikuti ${targetName}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui status ikuti.', 'error');
    }
  };

  const term = search.trim().toLowerCase().replace(/^[@#]/, '');

  const matchUsers = useMemo(
    () =>
      users.filter(
        (u) =>
          !term ||
          (u.displayName || '').toLowerCase().includes(term) ||
          (u.username || '').toLowerCase().includes(term) ||
          (u.bio || '').toLowerCase().includes(term) ||
          (u.role || '').toLowerCase().includes(term)
      ),
    [users, term]
  );

  const matchArtists = useMemo(
    () =>
      artists.filter(
        (a) =>
          !term ||
          a.stageName.toLowerCase().includes(term) ||
          a.handle.toLowerCase().includes(term) ||
          (a.bio || '').toLowerCase().includes(term)
      ),
    [artists, term]
  );

  const matchShorts = useMemo(
    () =>
      shorts.filter(
        (s) =>
          !term ||
          s.title.toLowerCase().includes(term) ||
          (s.caption || '').toLowerCase().includes(term) ||
          s.creatorName.toLowerCase().includes(term) ||
          s.creatorHandle.toLowerCase().includes(term) ||
          s.category.toLowerCase().includes(term) ||
          (s.hashtags || []).some((h) => h.toLowerCase().includes(term))
      ),
    [shorts, term]
  );

  const matchPosts = useMemo(
    () =>
      posts.filter(
        (p) =>
          !term ||
          p.content.toLowerCase().includes(term) ||
          p.authorName.toLowerCase().includes(term) ||
          p.authorHandle.toLowerCase().includes(term) ||
          p.topic.toLowerCase().includes(term) ||
          (p.hashtags || []).some((h) => h.toLowerCase().includes(term))
      ),
    [posts, term]
  );

  const matchLives = useMemo(
    () =>
      lives.filter(
        (l) => !term || l.title.toLowerCase().includes(term) || l.hostName.toLowerCase().includes(term)
      ),
    [lives, term]
  );

  const matchCommunities = useMemo(
    () =>
      communities.filter(
        (c) => !term || c.name.toLowerCase().includes(term) || c.description.toLowerCase().includes(term)
      ),
    [communities, term]
  );

  const trendingTags = useMemo(() => {
    const counts = new Map<string, number>();
    posts.forEach((p) => (p.hashtags || []).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
    shorts.forEach((s) => (s.hashtags || []).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
  }, [posts, shorts]);

  const totalMatches =
    matchUsers.length +
    matchArtists.length +
    matchShorts.length +
    matchPosts.length +
    matchLives.length +
    matchCommunities.length;

  const tabs: { id: SearchTab; label: string; count: number }[] = [
    { id: 'all', label: 'Semua', count: totalMatches },
    { id: 'users', label: 'Orang', count: matchUsers.length },
    { id: 'artists', label: 'Artis', count: matchArtists.length },
    { id: 'shorts', label: 'Shorts', count: matchShorts.length },
    { id: 'posts', label: 'Diskusi', count: matchPosts.length },
    { id: 'communities', label: 'Komunitas', count: matchCommunities.length },
  ];

  const showSection = (id: SearchTab) => tab === 'all' || tab === id;

  return (
    <div className="max-w-5xl mx-auto px-4 md:px-6 pt-5 pb-10 space-y-5 fx-enter">
      {/* Search Header */}
      <section className="bg-white rounded-[28px] border border-[#E2EFE7] shadow-[0_6px_22px_rgba(15,61,46,0.05)] p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#0E241C]">Cari &amp; Jelajahi</h1>
          <p className="text-xs sm:text-sm text-[#5F776D]">
            Temukan kreator, artis, video Shorts, diskusi, dan komunitas {BRAND_INFO.parentCompany}.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="relative flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#5F776D] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, @username, #tagar, video, atau diskusi..."
              className="w-full h-12 pl-11 pr-10 rounded-full bg-[#F4FAF6] border border-[#DCECE3] text-sm text-[#0E241C] placeholder-[#7C958B] focus:outline-none focus:bg-white focus:border-[#22B976]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Hapus pencarian"
                className="w-8 h-8 rounded-full hover:bg-[#E4F2EA] flex items-center justify-center text-[#5F776D] absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="h-12 px-5 rounded-full bg-[#0F3D2E] hover:bg-[#175540] text-white text-xs sm:text-sm font-bold shrink-0 cursor-pointer"
          >
            Cari
          </button>
        </form>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0F3D2E] text-white'
                    : 'bg-[#F0F7F3] text-[#4C665B] hover:bg-[#E1F1E8]'
                }`}
              >
                {item.label} <span className={`tabular-nums ${active ? 'text-white/75' : 'text-[#6F877D]'}`}>({item.count})</span>
              </button>
            );
          })}
        </div>

        {/* Recent Searches & Trending Tags when input empty */}
        {!term && (recent.length > 0 || trendingTags.length > 0) && (
          <div className="space-y-3 pt-1">
            {recent.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#5F776D]">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> Pencarian Terakhir
                  </span>
                  <button onClick={handleClearRecent} className="text-[#1AA266] hover:underline cursor-pointer">
                    Hapus
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recent.map((r) => (
                    <button
                      key={r}
                      onClick={() => setSearch(r)}
                      className="px-3 py-1.5 rounded-full bg-[#F4FAF6] hover:bg-[#E6F4EC] text-xs font-medium text-[#0E241C] cursor-pointer"
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {trendingTags.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-[#5F776D] inline-flex items-center gap-1">
                  <Hash className="w-3.5 h-3.5 text-[#22B976]" /> Tagar Populer
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {trendingTags.map(([tag, count]) => (
                    <button
                      key={tag}
                      onClick={() => {
                        setSearch(`#${tag}`);
                        saveRecent(`#${tag}`);
                      }}
                      className="px-3 py-1.5 rounded-full bg-[#E6F4EC] hover:bg-[#D5ECDF] text-xs font-semibold text-[#0F3D2E] cursor-pointer"
                    >
                      #{tag} <span className="text-[#5F776D] font-normal tabular-nums">{count}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 rounded-[24px] bg-[#E6F4EC] animate-pulse" />
          ))}
        </div>
      ) : term && totalMatches === 0 ? (
        <div className="bg-white rounded-[28px] border border-[#E2EFE7] p-10 text-center space-y-2">
          <Search className="w-8 h-8 mx-auto text-[#9AB9A8]" />
          <p className="text-base font-bold text-[#0E241C]">Tidak ada hasil untuk &ldquo;{search}&rdquo;</p>
          <p className="text-xs text-[#5F776D]">Coba kata kunci lain, nama artis, atau #tagar yang berbeda.</p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Live Streams */}
          {tab === 'all' && matchLives.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-base font-extrabold text-[#0E241C] inline-flex items-center gap-2 px-1">
                <Radio className="w-4 h-4 text-[#DC2626]" /> Sedang Live
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {matchLives.map((live) => (
                  <button
                    key={live.id}
                    onClick={() => onNavigate('live', live.id)}
                    className="text-left bg-white rounded-[24px] border border-[#E2EFE7] overflow-hidden hover:border-[#22B976] transition-colors cursor-pointer shadow-xs"
                  >
                    <div className="relative h-32 bg-[#0F3D2E]">
                      {live.coverUrl ? (
                        <SafeImage src={live.coverUrl} alt={live.title} className="w-full h-full object-cover" />
                      ) : (
                        <RpgArtCard kind="live" title={live.title} subtitle="Live" compact className="w-full h-full" />
                      )}
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-[#DC2626] text-[10px] font-bold text-white">
                        LIVE
                      </span>
                    </div>
                    <div className="p-3.5">
                      <p className="text-sm font-bold text-[#0E241C] truncate">{live.title}</p>
                      <p className="text-xs text-[#5F776D] mt-0.5 tabular-nums">
                        {live.hostName} · {formatCount(live.viewerCount)} penonton
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* People / Public Profiles */}
          {showSection('users') && matchUsers.length > 0 && (
            <section className="bg-white rounded-[28px] border border-[#E2EFE7] shadow-[0_6px_22px_rgba(15,61,46,0.05)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-[#0E241C] inline-flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#1AA266]" /> Orang &amp; Anggota
                </h2>
                {tab === 'all' && matchUsers.length > 6 && (
                  <button onClick={() => setTab('users')} className="text-xs font-semibold text-[#1AA266] hover:underline cursor-pointer">
                    Lihat semua
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(tab === 'all' ? matchUsers.slice(0, 6) : matchUsers).map((u) => {
                  const isMe = user?.uid === u.uid;
                  const following = followedUids.has(u.uid);
                  const verified = u.isVerified || u.role === 'artist' || u.role === 'admin' || u.role === 'staff';
                  return (
                    <div
                      key={u.uid}
                      onClick={() => {
                        if (search.trim()) saveRecent(search);
                        onNavigate('profile', u.uid);
                      }}
                      className="flex items-center gap-3 p-3 rounded-2xl bg-[#F4FAF6] hover:bg-[#E7F4ED] transition-colors cursor-pointer"
                    >
                      <SafeImage
                        src={u.avatarUrl}
                        alt={u.displayName}
                        fallbackTitle={u.displayName}
                        className="w-12 h-12 rounded-full object-cover shrink-0 ring-2 ring-white"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-[#0E241C] truncate inline-flex items-center gap-1 max-w-full">
                          <span className="truncate">{u.displayName}</span>
                          {verified && <BadgeCheck className="w-3.5 h-3.5 text-[#22B976] shrink-0" />}
                        </p>
                        <p className="text-xs text-[#5F776D] truncate tabular-nums">
                          @{u.username} · {formatCount(u.followerCount || 0)} pengikut
                        </p>
                      </div>
                      {!isMe && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleFollow(u.uid, u.displayName);
                          }}
                          className={`px-3.5 py-1.5 text-xs font-semibold shrink-0 cursor-pointer ${
                            following ? 'rpg-btn-ghost' : 'rpg-btn-primary'
                          }`}
                        >
                          {following ? 'Diikuti' : 'Ikuti'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Artists */}
          {showSection('artists') && matchArtists.length > 0 && (
            <section className="bg-white rounded-[28px] border border-[#E2EFE7] shadow-[0_6px_22px_rgba(15,61,46,0.05)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-[#0E241C]">Artis Resmi</h2>
                {tab === 'all' && matchArtists.length > 4 && (
                  <button onClick={() => setTab('artists')} className="text-xs font-semibold text-[#1AA266] hover:underline cursor-pointer">
                    Lihat semua
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(tab === 'all' ? matchArtists.slice(0, 4) : matchArtists).map((a) => (
                  <button
                    key={a.id}
                    onClick={() => onNavigate('profile', a.ownerUid)}
                    className="text-left flex items-center gap-3 p-3 rounded-2xl bg-[#F4FAF6] hover:bg-[#E7F4ED] transition-colors cursor-pointer"
                  >
                    <SafeImage
                      src={a.avatarUrl}
                      alt={a.stageName}
                      fallbackTitle={a.stageName}
                      className="w-12 h-12 rounded-full object-cover shrink-0 ring-2 ring-white"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#0E241C] truncate inline-flex items-center gap-1">
                        {a.stageName}
                        {a.isVerified && <BadgeCheck className="w-3.5 h-3.5 text-[#22B976]" />}
                      </p>
                      <p className="text-xs text-[#5F776D] truncate tabular-nums">
                        @{a.handle} · {formatCount(a.followerCount || 0)} pengikut
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Shorts Grid (TikTok-style) */}
          {showSection('shorts') && matchShorts.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-base font-extrabold text-[#0E241C] inline-flex items-center gap-2">
                  <Film className="w-4 h-4 text-[#1AA266]" /> Shorts
                </h2>
                {tab === 'all' && matchShorts.length > 6 && (
                  <button onClick={() => setTab('shorts')} className="text-xs font-semibold text-[#1AA266] hover:underline cursor-pointer">
                    Lihat semua
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-3">
                {(tab === 'all' ? matchShorts.slice(0, 6) : matchShorts).map((v) => (
                  <button
                    key={v.id}
                    onClick={() => onNavigate('shorts', v.id)}
                    className="text-left relative aspect-[9/16] rounded-2xl overflow-hidden bg-[#0F3D2E] group cursor-pointer shadow-xs"
                  >
                    {v.thumbnailUrl ? (
                      <img
                        src={v.thumbnailUrl}
                        alt={v.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform"
                      />
                    ) : (
                      <RpgArtCard kind="short" title={v.title} subtitle={v.category} compact className="w-full h-full" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />
                    <div className="absolute bottom-2 left-2 right-2 text-white">
                      <p className="text-[11px] font-bold line-clamp-1">{v.title}</p>
                      <p className="text-[10px] text-white/80 inline-flex items-center gap-1 tabular-nums">
                        <Play className="w-2.5 h-2.5 fill-current" /> {formatCount(v.likesCount || 0)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Diskusi / Posts */}
          {showSection('posts') && matchPosts.length > 0 && (
            <section className="bg-white rounded-[28px] border border-[#E2EFE7] shadow-[0_6px_22px_rgba(15,61,46,0.05)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-[#0E241C] inline-flex items-center gap-2">
                  <MessageSquareText className="w-4 h-4 text-[#1AA266]" /> Diskusi
                </h2>
                {tab === 'all' && matchPosts.length > 5 && (
                  <button onClick={() => setTab('posts')} className="text-xs font-semibold text-[#1AA266] hover:underline cursor-pointer">
                    Lihat semua
                  </button>
                )}
              </div>
              <div className="divide-y divide-[#EEF5F1]">
                {(tab === 'all' ? matchPosts.slice(0, 5) : matchPosts).map((p) => (
                  <div
                    key={p.id}
                    onClick={() => onNavigate('feed')}
                    className="py-3.5 first:pt-1 last:pb-1 flex gap-3 hover:bg-[#F7FCF9] px-2 -mx-2 rounded-2xl transition-colors cursor-pointer"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onNavigate('profile', p.authorUid);
                      }}
                      className="shrink-0 cursor-pointer"
                    >
                      <SafeImage
                        src={p.authorAvatar}
                        alt={p.authorName}
                        fallbackTitle={p.authorName}
                        className="w-9 h-9 rounded-full object-cover"
                      />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigate('profile', p.authorUid);
                          }}
                          className="font-bold text-[#0E241C] hover:underline truncate cursor-pointer"
                        >
                          {p.authorName}
                        </button>
                        <span className="text-[#6F877D] truncate">@{p.authorHandle}</span>
                        <span className="ml-auto text-[11px] font-semibold text-[#1AA266]">{p.topic}</span>
                      </div>
                      <p className="text-sm text-[#2A4238] mt-1 line-clamp-2">{p.content}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Communities */}
          {showSection('communities') && matchCommunities.length > 0 && (
            <section className="bg-white rounded-[28px] border border-[#E2EFE7] shadow-[0_6px_22px_rgba(15,61,46,0.05)] p-5 space-y-3">
              <h2 className="text-base font-extrabold text-[#0E241C] inline-flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#1AA266]" /> Komunitas
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {matchCommunities.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => onNavigate('communities')}
                    className="text-left p-4 rounded-2xl bg-[#F4FAF6] hover:bg-[#E7F4ED] transition-colors cursor-pointer"
                  >
                    <p className="text-sm font-bold text-[#0E241C]">{c.name}</p>
                    <p className="text-xs text-[#5F776D] mt-1 line-clamp-2">{c.description}</p>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
