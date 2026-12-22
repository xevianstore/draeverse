import { useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Flag,
  Heart,
  MessageCircle,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  Share2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { ReportModal } from '../components/ReportModal';
import { RpgArtCard, RpgPanel } from '../components/RpgUi';
import { ShortUploadModal } from '../components/ShortUploadModal';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { BRAND_INFO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  formatCount,
  LIMITS,
  SHORT_CATEGORIES,
  ShortCategory,
  ShortVideo,
  VideoComment,
} from '../lib/types';

export function ShortsView({ initialVideoId }: { initialVideoId?: string }) {
  const { user, profile, signIn, followedUids, toggleFollow } = useAuth();
  const { showToast } = useToast();
  const [videos, setVideos] = useState<ShortVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<'All' | ShortCategory>('All');
  const [mode, setMode] = useState<'forYou' | 'trending'>('forYou');
  const [search, setSearch] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [pausedIds, setPausedIds] = useState<Set<string>>(new Set());
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  const [uploadOpen, setUploadOpen] = useState(false);
  const [commentTarget, setCommentTarget] = useState<ShortVideo | null>(null);
  const [comments, setComments] = useState<VideoComment[]>([]);
  const [commentDraft, setCommentDraft] = useState('');
  const [reportTarget, setReportTarget] = useState<ShortVideo | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);
  const videoRefs = useRef<Map<string, HTMLVideoElement>>(new Map());

  const loadShorts = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'shortVideos'), where('visibility', '==', 'public'), limit(30))
      );
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ShortVideo, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
      setVideos(list);

      if (user) {
        const [likeSnap, bmSnap] = await Promise.all([
          getDocs(query(collection(db, 'videoLikes'), where('userId', '==', user.uid), limit(100))),
          getDocs(query(collection(db, 'videoBookmarks'), where('userId', '==', user.uid), limit(100))),
        ]);
        const likes = new Set<string>();
        likeSnap.docs.forEach((d) => likes.add(d.data().videoId as string));
        setLikedIds(likes);
        const bms = new Set<string>();
        bmSnap.docs.forEach((d) => bms.add(d.data().videoId as string));
        setBookmarkedIds(bms);
      }
    } catch (err) {
      console.error('Shorts load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadShorts();
  }, [user?.uid]);

  const term = search.trim().toLowerCase().replace(/^#/, '');
  const filteredVideos = videos
    .filter((v) => categoryFilter === 'All' || v.category === categoryFilter)
    .filter(
      (v) =>
        !term ||
        v.title.toLowerCase().includes(term) ||
        (v.caption || '').toLowerCase().includes(term) ||
        (v.hashtags || []).some((h) => h.toLowerCase().includes(term)) ||
        v.creatorHandle.toLowerCase().includes(term)
    )
    .sort((a, b) =>
      mode === 'trending'
        ? Number(b.isTrending) - Number(a.isTrending) || b.likesCount - a.likesCount
        : (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
    );

  useEffect(() => {
    if (!initialVideoId || !filteredVideos.length) return;
    const idx = filteredVideos.findIndex((v) => v.id === initialVideoId);
    if (idx >= 0) setActiveIndex(idx);
  }, [initialVideoId, filteredVideos.length]);

  useEffect(() => {
    const activeVideo = filteredVideos[activeIndex];
    videoRefs.current.forEach((el, id) => {
      if (activeVideo && id === activeVideo.id && !pausedIds.has(id)) {
        el.play().catch(() => {});
      } else {
        el.pause();
      }
    });
  }, [activeIndex, filteredVideos, pausedIds]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName || '')) return;
      if (e.key === 'ArrowDown') scrollToIndex(activeIndex + 1);
      if (e.key === 'ArrowUp') scrollToIndex(activeIndex - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, filteredVideos.length]);

  useEffect(() => {
    if (!commentTarget) {
      setComments([]);
      return;
    }
    const q = query(
      collection(db, 'videoComments'),
      where('videoId', '==', commentTarget.id),
      limit(60)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<VideoComment, 'id'>) }))
          .sort((a, b) => (a.createdAt?.toMillis() || 0) - (b.createdAt?.toMillis() || 0));
        setComments(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'videoComments')
    );
    return unsub;
  }, [commentTarget?.id]);

  const scrollToIndex = (nextIdx: number) => {
    if (!filteredVideos.length) return;
    const clamped = Math.max(0, Math.min(filteredVideos.length - 1, nextIdx));
    setActiveIndex(clamped);
    const container = feedRef.current;
    if (container) {
      const child = container.children[clamped] as HTMLElement | undefined;
      child?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleTogglePlay = (id: string) => {
    setPausedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleLike = async (video: ShortVideo) => {
    if (!user) {
      await signIn();
      return;
    }
    const likeId = `${video.id}_${user.uid}`;
    const already = likedIds.has(video.id);
    try {
      if (already) {
        await deleteDoc(doc(db, 'videoLikes', likeId));
        await updateDoc(doc(db, 'shortVideos', video.id), { likesCount: increment(-1) });
        setLikedIds((prev) => {
          const n = new Set(prev);
          n.delete(video.id);
          return n;
        });
        setVideos((prev) =>
          prev.map((v) => (v.id === video.id ? { ...v, likesCount: Math.max(0, v.likesCount - 1) } : v))
        );
      } else {
        await setDoc(doc(db, 'videoLikes', likeId), {
          videoId: video.id,
          userId: user.uid,
          createdAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'shortVideos', video.id), { likesCount: increment(1) });
        setLikedIds((prev) => new Set(prev).add(video.id));
        setVideos((prev) =>
          prev.map((v) => (v.id === video.id ? { ...v, likesCount: v.likesCount + 1 } : v))
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `videoLikes/${likeId}`);
    }
  };

  const handleToggleBookmark = async (video: ShortVideo) => {
    if (!user) {
      await signIn();
      return;
    }
    const bmId = `${video.id}_${user.uid}`;
    const already = bookmarkedIds.has(video.id);
    try {
      if (already) {
        await deleteDoc(doc(db, 'videoBookmarks', bmId));
        await updateDoc(doc(db, 'shortVideos', video.id), { bookmarksCount: increment(-1) });
        setBookmarkedIds((prev) => {
          const n = new Set(prev);
          n.delete(video.id);
          return n;
        });
        setVideos((prev) =>
          prev.map((v) => (v.id === video.id ? { ...v, bookmarksCount: Math.max(0, v.bookmarksCount - 1) } : v))
        );
        showToast('Removed from saved favorites.', 'info');
      } else {
        await setDoc(doc(db, 'videoBookmarks', bmId), {
          videoId: video.id,
          userId: user.uid,
          createdAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'shortVideos', video.id), { bookmarksCount: increment(1) });
        setBookmarkedIds((prev) => new Set(prev).add(video.id));
        setVideos((prev) =>
          prev.map((v) => (v.id === video.id ? { ...v, bookmarksCount: v.bookmarksCount + 1 } : v))
        );
        showToast('Saved to favorites.', 'success');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `videoBookmarks/${bmId}`);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentTarget || !commentDraft.trim()) return;
    if (!user) {
      await signIn();
      return;
    }
    try {
      await addDoc(collection(db, 'videoComments'), {
        videoId: commentTarget.id,
        authorUid: user.uid,
        authorName: (profile?.displayName || user.displayName || 'Member').slice(0, 80),
        authorAvatar: profile?.avatarUrl || user.photoURL || '',
        text: commentDraft.trim().slice(0, LIMITS.COMMENT_MAX),
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'shortVideos', commentTarget.id), { commentsCount: increment(1) });
      setVideos((prev) =>
        prev.map((v) => (v.id === commentTarget.id ? { ...v, commentsCount: v.commentsCount + 1 } : v))
      );
      setCommentDraft('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'videoComments');
    }
  };

  const handleShare = async (video: ShortVideo) => {
    const shareUrl = `${window.location.origin}?view=shorts&id=${video.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Short link copied to clipboard.', 'success');
    } catch {
      showToast('Unable to copy link.', 'error');
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-0 md:px-8 md:pt-5 flex flex-col gap-4 md:h-[calc(100vh-80px)] fx-enter">
      {/* Toolbar */}
      <div className="px-4 md:px-0 pt-3 md:pt-0 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <div className="flex items-center gap-1 p-1 rounded-lg border border-[#34705B]/60 bg-[#050D0A] shrink-0">
            <button
              onClick={() => setMode('forYou')}
              className={`px-3 py-1.5 rounded text-xs font-display tracking-wider uppercase cursor-pointer ${
                mode === 'forYou'
                  ? 'bg-[#103226] text-[#67E8B8] border border-[#67E8B8]/45'
                  : 'text-[#98AFA7] border border-transparent hover:text-[#F2F7F5]'
              }`}
            >
              For You
            </button>
            <button
              onClick={() => setMode('trending')}
              className={`px-3 py-1.5 rounded text-xs font-display tracking-wider uppercase cursor-pointer ${
                mode === 'trending'
                  ? 'bg-[#2A2213] text-[#D8B66E] border border-[#D8B66E]/45'
                  : 'text-[#98AFA7] border border-transparent hover:text-[#F2F7F5]'
              }`}
            >
              Trending
            </button>
          </div>
          {(['All', ...SHORT_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              onClick={() => {
                setCategoryFilter(cat);
                setActiveIndex(0);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                categoryFilter === cat
                  ? 'border-[#67E8B8]/60 bg-[#102B22] text-[#67E8B8]'
                  : 'border-[#34705B]/45 bg-[#06120E] text-[#98AFA7] hover:border-[#D8B66E]/60 hover:text-[#F2F7F5]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#67E8B8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search videos or #tags"
              className="rpg-input w-full pl-8 pr-3 py-2 text-xs"
            />
          </div>
          <button
            onClick={() => {
              if (!user) void signIn();
              else setUploadOpen(true);
            }}
            className="rpg-btn-gold inline-flex items-center gap-1.5 px-4 py-2 text-xs font-display tracking-wider uppercase whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Upload
          </button>
        </div>
      </div>

      {/* Main Dark RPG Video Stage */}
      <div className="flex-1 min-h-0 flex items-center justify-center gap-6 relative pb-2">
        {loading ? (
          <div className="w-full max-w-[400px] aspect-[9/16] max-h-[76vh] rounded-2xl border border-[#34705B]/55 bg-[#081712] animate-pulse" />
        ) : filteredVideos.length === 0 ? (
          <RpgPanel variant="gold" className="w-full max-w-2xl p-8 md:p-10 grid grid-cols-1 md:grid-cols-2 gap-8 items-center mx-4">
            <div className="aspect-[9/16] max-h-[340px] w-full mx-auto rounded-xl overflow-hidden border border-[#67E8B8]/40">
              <RpgArtCard kind="short" title="DRAEVERSE Shorts" subtitle={BRAND_INFO.parentCompany} className="w-full h-full" />
            </div>
            <div className="space-y-4">
              <p className="text-[11px] font-display tracking-[0.22em] text-[#D8B66E] uppercase">
                Vertical Portal
              </p>
              <h2 className="font-display text-3xl font-semibold text-[#F2F7F5]">
                Share Your First Short
              </h2>
              <p className="text-sm text-[#98AFA7] leading-relaxed">
                No vertical videos match this filter yet. Upload an MP4 or WebM clip (up to 180 seconds) for {BRAND_INFO.parentCompany} fans.
              </p>
              <button
                onClick={() => {
                  if (!user) void signIn();
                  else setUploadOpen(true);
                }}
                className="rpg-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs font-display tracking-wider uppercase cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Upload Short
              </button>
            </div>
          </RpgPanel>
        ) : (
          <>
            <div
              ref={feedRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                const idx = Math.round(el.scrollTop / el.clientHeight);
                if (idx !== activeIndex && idx >= 0 && idx < filteredVideos.length) {
                  setActiveIndex(idx);
                }
              }}
              className="shorts-snap h-[calc(100vh-195px)] md:h-full w-full max-w-[440px] overflow-y-auto rounded-none md:rounded-2xl border-0 md:border md:border-[#D8B66E]/45 bg-[#040A08] shadow-[0_0_40px_rgba(16,60,44,0.45)]"
            >
              {filteredVideos.map((video) => {
                const isPaused = pausedIds.has(video.id);
                const isLiked = likedIds.has(video.id);
                const isSaved = bookmarkedIds.has(video.id);
                const isFollowing = followedUids.has(video.creatorUid);

                return (
                  <div
                    key={video.id}
                    className="shorts-snap-item relative h-full w-full flex items-center justify-center bg-[#040A08] overflow-hidden"
                  >
                    {video.videoUrl ? (
                      <video
                        ref={(el) => {
                          if (el) videoRefs.current.set(video.id, el);
                          else videoRefs.current.delete(video.id);
                        }}
                        src={video.videoUrl}
                        poster={video.thumbnailUrl || undefined}
                        loop
                        muted={muted}
                        playsInline
                        onClick={() => handleTogglePlay(video.id)}
                        className="w-full h-full object-cover cursor-pointer"
                      />
                    ) : video.thumbnailUrl ? (
                      <SafeImage
                        src={video.thumbnailUrl}
                        alt={video.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <RpgArtCard kind="short" title={video.title} subtitle={video.category} className="w-full h-full" />
                    )}

                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-[#030806]/95 via-[#030806]/45 to-transparent" />

                    <button
                      onClick={() => setMuted((m) => !m)}
                      className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-[#06140F]/70 border border-[#67E8B8]/40 backdrop-blur-md text-[#F2F7F5] flex items-center justify-center hover:border-[#D8B66E] cursor-pointer"
                      aria-label={muted ? 'Unmute video' : 'Mute video'}
                    >
                      {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>

                    {isPaused && (
                      <button
                        onClick={() => handleTogglePlay(video.id)}
                        className="absolute inset-0 flex items-center justify-center bg-[#030806]/35 cursor-pointer"
                        aria-label="Play video"
                      >
                        <div className="w-16 h-16 rounded-full bg-[#0A2018]/90 border border-[#D8B66E] flex items-center justify-center text-[#D8B66E] shadow-[0_0_28px_rgba(216,182,110,0.4)]">
                          <Play className="w-7 h-7 fill-current ml-1" />
                        </div>
                      </button>
                    )}

                    {/* Right-side interaction rail */}
                    <div className="absolute right-3 bottom-24 flex flex-col items-center gap-3.5 text-[#F2F7F5]">
                      <button
                        onClick={() => handleTogglePlay(video.id)}
                        className="w-10 h-10 rounded-full bg-[#06140F]/70 border border-[#34705B]/70 backdrop-blur-sm flex items-center justify-center hover:border-[#67E8B8] cursor-pointer"
                        aria-label={isPaused ? 'Play' : 'Pause'}
                      >
                        {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                      </button>

                      <button
                        onClick={() => void handleToggleLike(video)}
                        className="flex flex-col items-center gap-1 cursor-pointer"
                      >
                        <div
                          className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-sm border ${
                            isLiked
                              ? 'bg-[#B42318]/90 border-[#F87171]'
                              : 'bg-[#06140F]/70 border-[#34705B]/70 hover:border-[#F87171]/70'
                          }`}
                        >
                          <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
                        </div>
                        <span className="text-[11px] font-mono tabular-nums">{formatCount(video.likesCount)}</span>
                      </button>

                      <button
                        onClick={() => setCommentTarget(video)}
                        className="flex flex-col items-center gap-1 cursor-pointer"
                      >
                        <div className="w-11 h-11 rounded-full bg-[#06140F]/70 border border-[#34705B]/70 hover:border-[#67E8B8] backdrop-blur-sm flex items-center justify-center">
                          <MessageCircle className="w-5 h-5" />
                        </div>
                        <span className="text-[11px] font-mono tabular-nums">{formatCount(video.commentsCount)}</span>
                      </button>

                      <button
                        onClick={() => void handleToggleBookmark(video)}
                        className="flex flex-col items-center gap-1 cursor-pointer"
                      >
                        <div
                          className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-sm border ${
                            isSaved
                              ? 'bg-[#D8B66E] border-[#F5E0A8] text-[#050D0A]'
                              : 'bg-[#06140F]/70 border-[#34705B]/70 hover:border-[#D8B66E]'
                          }`}
                        >
                          <Bookmark className={`w-5 h-5 ${isSaved ? 'fill-current' : ''}`} />
                        </div>
                        <span className="text-[11px] font-mono tabular-nums">{formatCount(video.bookmarksCount)}</span>
                      </button>

                      <button
                        onClick={() => void handleShare(video)}
                        className="w-11 h-11 rounded-full bg-[#06140F]/70 border border-[#34705B]/70 hover:border-[#67E8B8] backdrop-blur-sm flex items-center justify-center cursor-pointer"
                        aria-label="Share video"
                      >
                        <Share2 className="w-5 h-5" />
                      </button>

                      <button
                        onClick={() => setReportTarget(video)}
                        className="w-9 h-9 rounded-full bg-[#06140F]/65 border border-[#34705B]/50 backdrop-blur-sm flex items-center justify-center opacity-80 hover:opacity-100 hover:border-[#F87171] cursor-pointer"
                        aria-label="Report video"
                      >
                        <Flag className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Bottom creator & caption info */}
                    <div className="absolute left-4 right-16 bottom-4 text-[#F2F7F5] space-y-2">
                      <div className="flex items-center gap-2.5">
                        <SafeImage
                          src={video.creatorAvatar}
                          alt={video.creatorName}
                          className="w-9 h-9 rounded-full object-cover border border-[#D8B66E]"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{video.creatorName}</p>
                          <p className="text-[11px] text-[#D8B66E] truncate">@{video.creatorHandle} · {video.category}</p>
                        </div>
                        {user?.uid !== video.creatorUid && (
                          <button
                            onClick={() => {
                              if (!user) void signIn();
                              else void toggleFollow(video.creatorUid, video.creatorName);
                            }}
                            className={`ml-1 px-3 py-1 rounded text-[11px] font-display tracking-wider uppercase cursor-pointer shrink-0 ${
                              isFollowing ? 'rpg-btn-gold' : 'rpg-btn-primary'
                            }`}
                          >
                            {isFollowing ? 'Following' : 'Follow'}
                          </button>
                        )}
                      </div>
                      <p className="text-sm font-medium leading-snug">{video.title}</p>
                      {video.caption && <p className="text-xs text-[#C7DBD3] line-clamp-2">{video.caption}</p>}
                      {video.hashtags && video.hashtags.length > 0 && (
                        <div className="flex flex-wrap gap-2 text-xs text-[#67E8B8]">
                          {video.hashtags.map((tag) => (
                            <button
                              key={tag}
                              onClick={() => setSearch(tag)}
                              className="hover:underline cursor-pointer"
                            >
                              #{tag}
                            </button>
                          ))}
                        </div>
                      )}
                      {video.musicTitle && (
                        <p className="inline-flex items-center gap-1.5 text-[11px] text-[#D8B66E]">
                          <Music className="w-3 h-3" /> {video.musicTitle}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop vertical step controls */}
            <div className="hidden md:flex flex-col gap-3">
              <button
                onClick={() => scrollToIndex(activeIndex - 1)}
                disabled={activeIndex === 0}
                className="w-11 h-11 rounded-full border border-[#34705B]/70 bg-[#081712] text-[#67E8B8] flex items-center justify-center hover:border-[#D8B66E] disabled:opacity-35 cursor-pointer"
                aria-label="Previous Short"
              >
                <ChevronUp className="w-5 h-5" />
              </button>
              <span className="text-center text-xs font-mono tabular-nums text-[#D8B66E]">
                {activeIndex + 1}/{filteredVideos.length}
              </span>
              <button
                onClick={() => scrollToIndex(activeIndex + 1)}
                disabled={activeIndex >= filteredVideos.length - 1}
                className="w-11 h-11 rounded-full border border-[#34705B]/70 bg-[#081712] text-[#67E8B8] flex items-center justify-center hover:border-[#D8B66E] disabled:opacity-35 cursor-pointer"
                aria-label="Next Short"
              >
                <ChevronDown className="w-5 h-5" />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Comments Drawer */}
      {commentTarget && (
        <div className="fixed inset-0 z-[70] bg-[#020605]/75 backdrop-blur-sm flex items-end md:items-center justify-center md:justify-end p-0 md:p-6">
          <RpgPanel variant="gold" className="w-full md:w-96 h-[70vh] md:h-[80vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#D8B66E]/35 flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold text-[#F2F7F5]">
                Comments <span className="font-mono text-sm text-[#67E8B8] tabular-nums">({formatCount(comments.length)})</span>
              </h3>
              <button
                onClick={() => setCommentTarget(null)}
                className="p-1.5 rounded-lg text-[#98AFA7] hover:text-[#F2F7F5] hover:bg-[#10261E] cursor-pointer"
                aria-label="Close comments"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {comments.length === 0 ? (
                <p className="text-sm text-[#98AFA7] text-center py-8">Be the first to leave a note.</p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="flex items-start gap-3">
                    <SafeImage
                      src={c.authorAvatar}
                      alt={c.authorName}
                      className="w-8 h-8 rounded-full object-cover border border-[#34705B]/70 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#67E8B8]">{c.authorName}</p>
                      <p className="text-sm text-[#D6E4DE] leading-snug mt-0.5 break-words">{c.text}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handlePostComment} className="p-3 border-t border-[#34705B]/45 flex items-center gap-2 bg-[#040B09]">
              <input
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
                maxLength={LIMITS.COMMENT_MAX}
                placeholder={user ? 'Write a comment...' : 'Sign in to comment'}
                className="rpg-input flex-1 px-3.5 py-2 text-sm"
              />
              <button
                type="submit"
                className="rpg-btn-primary w-10 h-10 flex items-center justify-center cursor-pointer"
                aria-label="Post comment"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </RpgPanel>
        </div>
      )}

      {uploadOpen && (
        <ShortUploadModal
          onClose={() => setUploadOpen(false)}
          onUploaded={() => void loadShorts()}
        />
      )}

      {reportTarget && (
        <ReportModal
          targetType="short"
          targetId={reportTarget.id}
          targetLabel={reportTarget.title}
          onClose={() => setReportTarget(null)}
        />
      )}
    </div>
  );
}
