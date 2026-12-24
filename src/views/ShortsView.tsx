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
  BookmarkPlus,
  Camera,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Flag,
  Heart,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  Trash2,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ReportModal } from '../components/ReportModal';
import { RpgArtCard, RpgPanel } from '../components/RpgUi';
import { ShortUploadModal } from '../components/ShortUploadModal';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { useUploads } from '../context/UploadContext';
import { useYouTube } from '../context/YouTubeContext';
import { BRAND_INFO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  extractTikTokVideoId,
  getTikTokPlayerUrl,
  getTikTokWatchUrl,
} from '../lib/tiktok';
import {
  formatCount,
  LIMITS,
  NavRoute,
  SHORT_CATEGORIES,
  ShortCategory,
  ShortVideo,
  VideoComment,
} from '../lib/types';

type FeedShortItem = ShortVideo & {
  isExternalFeed?: boolean;
  tikTokId?: string;
};

export function ShortsView({
  initialVideoId,
  onNavigate,
}: {
  initialVideoId?: string;
  onNavigate?: (route: NavRoute, refId?: string) => void;
}) {
  const { user, profile, isStaff, signIn, followedUids, toggleFollow } = useAuth();
  const { lastCompletedShortAt } = useUploads();
  const {
    tiktokShorts,
    loadingDiscoverShorts: loadingFeedShorts,
    activeShortQuery,
    searchShorts,
  } = useYouTube();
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
  const [savingId, setSavingId] = useState<string | null>(null);
  const [commentTarget, setCommentTarget] = useState<ShortVideo | null>(null);
  const [comments, setComments] = useState<VideoComment[]>([]);
  const [commentDraft, setCommentDraft] = useState('');
  const [menuTarget, setMenuTarget] = useState<FeedShortItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ShortVideo | null>(null);
  const [deleting, setDeleting] = useState(false);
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
  }, [user?.uid, lastCompletedShortAt]);

  // Debounced tag search for live vertical Shorts
  useEffect(() => {
    const clean = search.trim().replace(/^#/, '');
    const timer = window.setTimeout(() => {
      if (clean.length >= 2) {
        void searchShorts(clean);
      } else if (clean.length === 0 && activeShortQuery) {
        void searchShorts(categoryFilter === 'All' ? '' : categoryFilter);
      }
    }, 550);
    return () => window.clearTimeout(timer);
  }, [search]);

  const term = search.trim().toLowerCase().replace(/^#/, '');
  const savedTikTokIds = new Set<string>();
  const savedFeedItems: FeedShortItem[] = videos.map((v) => {
    const tkId = extractTikTokVideoId(v.videoUrl);
    if (tkId) savedTikTokIds.add(tkId);
    return {
      ...v,
      tikTokId: tkId || undefined,
      isExternalFeed: false,
    };
  });

  const externalFeedItems: FeedShortItem[] = tiktokShorts
    .filter((s) => !savedTikTokIds.has(s.videoId))
    .map((s) => ({
      id: `tk_${s.videoId}`,
      creatorUid: '',
      creatorName: `@${s.authorHandle}`,
      creatorHandle: s.authorHandle,
      creatorAvatar: '',
      title: s.title,
      caption: '',
      category: 'Entertainment',
      hashtags: [],
      videoUrl: s.watchUrl || getTikTokWatchUrl(s.videoId, s.authorHandle),
      thumbnailUrl: s.coverUrl || '',
      durationSec: 30,
      visibility: 'public',
      isTrending: s.playCount > 1_000_000,
      isFeatured: false,
      likesCount: 0,
      commentsCount: 0,
      bookmarksCount: 0,
      viewsCount: s.playCount || 0,
      isExternalFeed: true,
      tikTokId: s.videoId,
    }));

  const combinedVideos: FeedShortItem[] = [...savedFeedItems, ...externalFeedItems];

  const filteredVideos = combinedVideos
    .filter((v) => {
      if (v.isExternalFeed) return true;
      return categoryFilter === 'All' || v.category === categoryFilter;
    })
    .filter(
      (v) =>
        !term ||
        v.isExternalFeed ||
        v.title.toLowerCase().includes(term) ||
        (v.caption || '').toLowerCase().includes(term) ||
        (v.hashtags || []).some((h) => h.toLowerCase().includes(term)) ||
        v.creatorHandle.toLowerCase().includes(term) ||
        v.creatorName.toLowerCase().includes(term)
    )
    .sort((a, b) => {
      if (mode === 'trending') {
        return (
          Number(b.isTrending) - Number(a.isTrending) ||
          (b.viewsCount || 0) - (a.viewsCount || 0) ||
          b.likesCount - a.likesCount
        );
      }
      const timeA = a.createdAt?.toMillis?.() || 0;
      const timeB = b.createdAt?.toMillis?.() || 0;
      if (timeA !== timeB) return timeB - timeA;
      return 0;
    });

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
        showToast('Dihapus dari tersimpan.', 'info');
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
        showToast('Disimpan ke favorit.', 'success');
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
        authorName: (profile?.displayName || user.displayName || 'Anggota').slice(0, 80),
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

  const handleShare = async (video: FeedShortItem) => {
    const shareUrl =
      video.isExternalFeed && video.videoUrl
        ? video.videoUrl
        : `${window.location.origin}?view=shorts&id=${video.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Tautan Short disalin.', 'success');
    } catch {
      showToast('Gagal menyalin tautan.', 'error');
    }
  };

  const handleSaveExternalShort = async (video: FeedShortItem) => {
    if (!user) {
      await signIn();
      return;
    }
    if (!video.tikTokId) return;
    setSavingId(video.tikTokId);
    try {
      await addDoc(collection(db, 'shortVideos'), {
        creatorUid: user.uid,
        creatorName: (profile?.displayName || user.displayName || 'Kreator').slice(0, 80),
        creatorHandle: (profile?.username || 'kreator').slice(0, 40),
        creatorAvatar: profile?.avatarUrl || user.photoURL || '',
        communityId: profile?.communityId || '',
        title: video.title.slice(0, LIMITS.TITLE_MAX),
        caption: `Kreator asli: @${video.creatorHandle}`.slice(0, LIMITS.CAPTION_MAX),
        category: 'Entertainment',
        hashtags: ['shorts'],
        musicTitle: '',
        videoUrl: video.videoUrl || getTikTokWatchUrl(video.tikTokId, video.creatorHandle),
        thumbnailUrl: video.thumbnailUrl || '',
        storagePath: '',
        durationSec: 30,
        visibility: 'public',
        isTrending: false,
        isFeatured: false,
        likesCount: 0,
        commentsCount: 0,
        bookmarksCount: 0,
        viewsCount: video.viewsCount || 0,
        createdAt: serverTimestamp(),
      });
      showToast('Short disimpan! Sekarang bisa disukai & dikomentari.', 'success');
      await loadShorts();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'shortVideos');
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteShort = async (video: ShortVideo) => {
    if (!user || (!isStaff && user.uid !== video.creatorUid)) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'shortVideos', video.id));
      setVideos((prev) => prev.filter((v) => v.id !== video.id));
      setActiveIndex(0);
      setDeleteTarget(null);
      setMenuTarget(null);
      showToast('Short berhasil dihapus.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `shortVideos/${video.id}`);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-0 md:px-8 md:pt-4 flex flex-col gap-3 md:h-[calc(100vh-80px)] fx-enter">
      {/* Toolbar */}
      <div className="px-4 md:px-0 pt-2 md:pt-0 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {onNavigate && (
            <div className="flex items-center gap-0.5 p-1 rounded-full bg-white/85 border border-[#E2EFE7] shadow-sm shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('media')}
                className="px-3 py-1.5 rounded-full text-xs font-semibold text-[#5F776D] hover:text-[#0E241C] cursor-pointer transition-colors"
              >
                Video
              </button>
              <button
                type="button"
                className="px-3 py-1.5 rounded-full text-xs font-bold bg-[#0F3D2E] text-white cursor-default"
              >
                Shorts
              </button>
              <button
                type="button"
                onClick={() => onNavigate('music')}
                className="px-3 py-1.5 rounded-full text-xs font-semibold text-[#5F776D] hover:text-[#0E241C] cursor-pointer transition-colors"
              >
                Musik
              </button>
            </div>
          )}
          <div className="flex items-center gap-1 p-1 rounded-full bg-white border border-[#E2EFE7] shadow-sm shrink-0">
            <button
              onClick={() => {
                setMode('forYou');
                setActiveIndex(0);
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                mode === 'forYou'
                  ? 'bg-[#0F3D2E] text-white'
                  : 'text-[#5F776D] hover:text-[#0E241C]'
              }`}
            >
              Untuk Kamu
            </button>
            <button
              onClick={() => {
                setMode('trending');
                setActiveIndex(0);
                void searchShorts('trending');
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                mode === 'trending'
                  ? 'bg-[#22B976] text-white'
                  : 'text-[#5F776D] hover:text-[#0E241C]'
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
                setSearch('');
                void searchShorts(cat === 'All' ? '' : cat);
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                categoryFilter === cat
                  ? 'border-[#0F3D2E] bg-[#E6F4EC] text-[#0F3D2E]'
                  : 'border-[#DCECE3] bg-white text-[#5F776D] hover:border-[#22B976] hover:text-[#0E241C]'
              }`}
            >
              {cat === 'All' ? 'Semua' : cat}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setActiveIndex(0);
              void searchShorts(search.trim().replace(/^#/, ''), true);
            }}
            className="relative flex-1 sm:w-52"
          >
            <Search className="w-3.5 h-3.5 text-[#5F776D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari #tag atau topik..."
              className="rpg-input w-full pl-8 pr-3 py-2 text-xs bg-white"
            />
          </form>
          <button
            onClick={() => {
              if (!user) void signIn();
              else setUploadOpen(true);
            }}
            className="rpg-btn-gold inline-flex items-center gap-1.5 px-4 py-2 text-xs whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Unggah
          </button>
        </div>
      </div>

      {/* Main Video Stage */}
      <div className="flex-1 min-h-0 flex items-center justify-center gap-5 relative pb-2">
        {(loading && filteredVideos.length === 0) || (loadingFeedShorts && filteredVideos.length === 0) ? (
          <div className="w-full max-w-[400px] aspect-[9/16] max-h-[76vh] rounded-3xl bg-[#E6F4EC] flex items-center justify-center animate-pulse">
            <Loader2 className="w-7 h-7 text-[#18A96A] animate-spin" />
          </div>
        ) : filteredVideos.length === 0 ? (
          <RpgPanel variant="gold" className="w-full max-w-2xl p-6 md:p-8 grid grid-cols-1 md:grid-cols-2 gap-6 items-center mx-4">
            <div className="aspect-[9/16] max-h-[320px] w-full mx-auto rounded-3xl overflow-hidden bg-[#E6F4EC]">
              <RpgArtCard kind="short" title="DRAEVERSE Shorts" subtitle={BRAND_INFO.parentCompany} className="w-full h-full" />
            </div>
            <div className="space-y-3.5">
              <p className="text-xs font-semibold text-[#1AA266]">Video Vertikal</p>
              <h2 className="text-2xl font-bold text-[#0E241C]">Bagikan Short Pertamamu</h2>
              <p className="text-sm text-[#5F776D] leading-relaxed">
                Belum ada video pendek yang sesuai topik ini. Coba ganti kategori atau unggah klip pertamamu.
              </p>
              <button
                onClick={() => {
                  if (!user) void signIn();
                  else setUploadOpen(true);
                }}
                className="rpg-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Unggah Short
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
              className="shorts-snap h-[calc(100dvh-250px)] md:h-full w-full max-w-[430px] overflow-y-auto rounded-none md:rounded-[28px] border-0 md:border md:border-[#DCECE3] bg-[#0B1D16] shadow-[0_18px_48px_rgba(15,61,46,0.18)]"
            >
              {filteredVideos.map((video, idx) => {
                const isActive = idx === activeIndex;
                const isPaused = pausedIds.has(video.id);
                const isLiked = likedIds.has(video.id);
                const isSaved = bookmarkedIds.has(video.id);
                const isFollowing = video.creatorUid ? followedUids.has(video.creatorUid) : false;
                const tkId = video.tikTokId || extractTikTokVideoId(video.videoUrl);

                return (
                  <div
                    key={video.id}
                    className="shorts-snap-item relative h-full w-full flex items-center justify-center bg-[#0B1D16] overflow-hidden"
                  >
                    {tkId ? (
                      isActive ? (
                        <iframe
                          key={`tk_iframe_${video.id}_${muted ? 'm' : 'u'}`}
                          src={getTikTokPlayerUrl(tkId, {
                            autoplay: !isPaused,
                            muted,
                            loop: true,
                          })}
                          title={video.title}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen"
                          allowFullScreen
                          className="w-full h-full border-0 bg-black"
                        />
                      ) : (
                        <div className="relative w-full h-full bg-black">
                          {video.thumbnailUrl ? (
                            <img
                              src={video.thumbnailUrl}
                              alt={video.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <RpgArtCard kind="short" title={video.title} subtitle="Shorts" className="w-full h-full" />
                          )}
                          <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                            <div className="w-14 h-14 rounded-full bg-white/90 text-[#0D1612] flex items-center justify-center shadow-xl">
                              <Play className="w-6 h-6 fill-current ml-0.5" />
                            </div>
                          </div>
                        </div>
                      )
                    ) : video.videoUrl ? (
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

                    <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/55 to-transparent" />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/78 via-black/22 to-transparent" />

                    {/* Top Floating Controls */}
                    <div className="absolute top-3.5 inset-x-3.5 flex items-center justify-between gap-2 z-20 pointer-events-none">
                      <button
                        type="button"
                        onClick={() => setMuted((m) => !m)}
                        className="pointer-events-auto w-10 h-10 rounded-full bg-white/25 backdrop-blur-xl border border-white/30 text-white flex items-center justify-center hover:bg-white/35 cursor-pointer transition-colors"
                        aria-label={muted ? 'Aktifkan suara' : 'Bisukan video'}
                      >
                        {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (!user) void signIn();
                          else setUploadOpen(true);
                        }}
                        className="pointer-events-auto w-10 h-10 rounded-full bg-white/25 backdrop-blur-xl border border-white/30 text-white flex items-center justify-center hover:bg-white/35 cursor-pointer transition-colors"
                        aria-label="Buat Short baru"
                      >
                        <Camera className="w-4 h-4" />
                      </button>
                    </div>

                    {!tkId && isPaused && (
                      <button
                        onClick={() => handleTogglePlay(video.id)}
                        className="absolute inset-0 flex items-center justify-center bg-black/20 cursor-pointer z-10"
                        aria-label="Putar video"
                      >
                        <div className="w-16 h-16 rounded-full bg-white/92 backdrop-blur-md text-[#0D1612] flex items-center justify-center shadow-2xl">
                          <Play className="w-7 h-7 fill-current ml-1" />
                        </div>
                      </button>
                    )}

                    {/* Frosted Right Action Dock */}
                    <div className="absolute right-3 bottom-20 z-20 flex flex-col items-center gap-3.5 px-2 py-3.5 rounded-[26px] bg-white/78 backdrop-blur-2xl border border-white/60 shadow-[0_12px_32px_rgba(0,0,0,0.22)] text-[#0D1612]">
                      <button
                        onClick={() => setMenuTarget(video)}
                        className="w-8 h-8 rounded-full hover:bg-black/8 flex items-center justify-center text-[#0D1612]/80 cursor-pointer"
                        aria-label="Opsi Short"
                      >
                        <MoreHorizontal className="w-5 h-5" />
                      </button>

                      {video.isExternalFeed ? (
                        <>
                          <button
                            type="button"
                            disabled={savingId === video.tikTokId}
                            onClick={() => void handleSaveExternalShort(video)}
                            className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform disabled:opacity-50"
                            aria-label="Simpan Short"
                          >
                            <BookmarkPlus className="w-6 h-6 text-[#0F3D2E]" />
                            <span className="text-[10px] font-bold">Simpan</span>
                          </button>

                          <button
                            onClick={() => void handleShare(video)}
                            className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                            aria-label="Bagikan video"
                          >
                            <Send className="w-[22px] h-[22px] text-[#0D1612]" />
                            <span className="text-[10px] font-bold">Bagikan</span>
                          </button>

                          {video.videoUrl && (
                            <a
                              href={video.videoUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                              aria-label="Buka sumber asli"
                            >
                              <ExternalLink className="w-5 h-5 text-[#0D1612]" />
                              <span className="text-[10px] font-bold">Asli</span>
                            </a>
                          )}
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => void handleToggleLike(video)}
                            className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                          >
                            <Heart
                              className={`w-6 h-6 transition-colors ${
                                isLiked ? 'fill-[#FF3B30] text-[#FF3B30]' : 'text-[#0D1612]'
                              }`}
                            />
                            <span className="text-[10.5px] font-bold tabular-nums">
                              {formatCount(video.likesCount)}
                            </span>
                          </button>

                          <button
                            onClick={() => setCommentTarget(video)}
                            className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                          >
                            <MessageCircle className="w-6 h-6 text-[#0D1612]" />
                            <span className="text-[10.5px] font-bold tabular-nums">
                              {formatCount(video.commentsCount)}
                            </span>
                          </button>

                          <button
                            onClick={() => void handleShare(video)}
                            className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                            aria-label="Bagikan video"
                          >
                            <Send className="w-[22px] h-[22px] text-[#0D1612]" />
                            <span className="text-[10px] font-bold">Bagikan</span>
                          </button>

                          <button
                            onClick={() => void handleToggleBookmark(video)}
                            className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                          >
                            <Bookmark
                              className={`w-6 h-6 transition-colors ${
                                isSaved ? 'fill-[#18A96A] text-[#18A96A]' : 'text-[#0D1612]'
                              }`}
                            />
                            <span className="text-[10.5px] font-bold tabular-nums">
                              {formatCount(video.bookmarksCount)}
                            </span>
                          </button>

                          {!tkId && (
                            <button
                              onClick={() => handleTogglePlay(video.id)}
                              className="w-8 h-8 rounded-full bg-[#0D1612] text-white flex items-center justify-center shadow-sm cursor-pointer"
                              aria-label={isPaused ? 'Putar' : 'Jeda'}
                            >
                              {isPaused ? <Play className="w-3.5 h-3.5 fill-current ml-0.5" /> : <Pause className="w-3.5 h-3.5" />}
                            </button>
                          )}
                        </>
                      )}
                    </div>

                    {/* Bottom Creator & Caption Overlay */}
                    <div className="pointer-events-none absolute left-3.5 right-[76px] bottom-20 z-20 text-white space-y-1.5">
                      <div className="flex items-center gap-2.5 pointer-events-auto">
                        {video.creatorUid ? (
                          <button
                            type="button"
                            onClick={() => onNavigate?.('profile', video.creatorUid)}
                            className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                          >
                            <SafeImage
                              src={video.creatorAvatar}
                              alt={video.creatorName}
                              fallbackTitle={video.creatorName}
                              className="w-10 h-10 rounded-full object-cover ring-2 ring-white/85 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-[14px] font-bold truncate drop-shadow hover:underline">
                                {video.creatorName}
                              </p>
                              <p className="text-[11px] text-white/85 truncate">
                                @{video.creatorHandle}
                              </p>
                            </div>
                          </button>
                        ) : (
                          <div className="min-w-0">
                            <p className="text-[14px] font-bold truncate drop-shadow">
                              @{video.creatorHandle}
                            </p>
                            {video.viewsCount > 0 && (
                              <p className="text-[11px] text-white/85 tabular-nums">
                                {formatCount(video.viewsCount)} tayangan
                              </p>
                            )}
                          </div>
                        )}
                        {video.creatorUid && user?.uid !== video.creatorUid && (
                          <button
                            onClick={() => {
                              if (!user) void signIn();
                              else void toggleFollow(video.creatorUid, video.creatorName);
                            }}
                            className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer shrink-0 transition-colors ${
                              isFollowing ? 'bg-white/25 text-white backdrop-blur-md' : 'bg-white text-[#0D1612]'
                            }`}
                          >
                            {isFollowing ? 'Diikuti' : 'Ikuti'}
                          </button>
                        )}
                      </div>
                      <p className="text-[13.5px] font-semibold leading-snug drop-shadow line-clamp-2">
                        {video.title}
                      </p>
                      {video.caption && !tkId && (
                        <p className="text-[12px] text-white/85 line-clamp-2">{video.caption}</p>
                      )}
                      {video.hashtags && video.hashtags.length > 0 && (
                        <div className="pointer-events-auto flex flex-wrap gap-1.5 text-[11.5px] text-[#7BE4B2] font-medium">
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
                        <p className="inline-flex items-center gap-1.5 text-[11px] text-white/85">
                          <Music className="w-3 h-3" /> {video.musicTitle}
                        </p>
                      )}
                    </div>

                    {/* Bottom Quick Action Bar */}
                    <div className="absolute inset-x-3 bottom-3 z-20 flex items-center gap-2">
                      {video.isExternalFeed ? (
                        <button
                          type="button"
                          disabled={savingId === video.tikTokId}
                          onClick={() => void handleSaveExternalShort(video)}
                          className="flex-1 h-11 px-4 rounded-full bg-white/92 backdrop-blur-xl text-[#0D1612] text-[13px] font-bold flex items-center justify-between shadow-[0_8px_22px_rgba(0,0,0,0.18)] cursor-pointer hover:bg-white transition-colors"
                        >
                          <span className="inline-flex items-center gap-2 truncate">
                            <BookmarkPlus className="w-4 h-4 text-[#18A96A]" />
                            {savingId === video.tikTokId
                              ? 'Menyimpan...'
                              : 'Simpan untuk suka & komentar'}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setCommentTarget(video)}
                          className="flex-1 h-11 px-4 rounded-full bg-white/92 backdrop-blur-xl text-[#4B5A53] text-[13px] font-medium flex items-center justify-between shadow-[0_8px_22px_rgba(0,0,0,0.18)] cursor-pointer hover:bg-white transition-colors"
                        >
                          <span className="inline-flex items-center gap-2 truncate">
                            <MessageCircle className="w-4 h-4 text-[#0D1612]" />
                            Tulis komentar...
                          </span>
                          <Send className="w-4 h-4 text-[#0D1612] shrink-0" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop vertical step controls */}
            <div className="hidden md:flex flex-col gap-2.5">
              <button
                onClick={() => scrollToIndex(activeIndex - 1)}
                disabled={activeIndex === 0}
                className="w-11 h-11 rounded-full border border-[#DCECE3] bg-white text-[#0F3D2E] shadow-sm flex items-center justify-center hover:border-[#22B976] disabled:opacity-35 cursor-pointer"
                aria-label="Short sebelumnya"
              >
                <ChevronUp className="w-5 h-5" />
              </button>
              <span className="text-center text-xs font-mono font-semibold tabular-nums text-[#0F3D2E]">
                {activeIndex + 1}/{filteredVideos.length}
              </span>
              <button
                onClick={() => scrollToIndex(activeIndex + 1)}
                disabled={activeIndex >= filteredVideos.length - 1}
                className="w-11 h-11 rounded-full border border-[#DCECE3] bg-white text-[#0F3D2E] shadow-sm flex items-center justify-center hover:border-[#22B976] disabled:opacity-35 cursor-pointer"
                aria-label="Short berikutnya"
              >
                <ChevronDown className="w-5 h-5" />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Comments Drawer */}
      {commentTarget && (
        <div
          className="fixed inset-0 z-[90] bg-[#0F3D2E]/40 backdrop-blur-sm flex items-end md:items-center justify-center md:justify-end p-0 md:p-6"
          onClick={() => setCommentTarget(null)}
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full md:w-96">
            <RpgPanel
              variant="gold"
              className="w-full h-[72dvh] md:h-[80vh] flex flex-col overflow-hidden shadow-2xl rounded-b-none rounded-t-[28px] md:rounded-3xl"
            >
              <div className="px-5 py-4 border-b border-[#E2EFE7] flex items-center justify-between">
                <h3 className="text-lg font-bold text-[#0E241C]">
                  Komentar <span className="font-mono text-sm text-[#1AA266] tabular-nums">({formatCount(comments.length)})</span>
                </h3>
                <button
                  onClick={() => setCommentTarget(null)}
                  className="p-1.5 rounded-full text-[#5F776D] hover:text-[#0E241C] hover:bg-[#EFF7F2] cursor-pointer"
                  aria-label="Tutup komentar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {comments.length === 0 ? (
                  <p className="text-sm text-[#5F776D] text-center py-8">Jadilah yang pertama berkomentar.</p>
                ) : (
                  comments.map((c) => (
                    <div key={c.id} className="flex items-start gap-3">
                      <SafeImage
                        src={c.authorAvatar}
                        alt={c.authorName}
                        className="w-8 h-8 rounded-full object-cover border border-[#E2EFE7] shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0F3D2E]">{c.authorName}</p>
                        <p className="text-sm text-[#2A4238] leading-snug mt-0.5 break-words">{c.text}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={handlePostComment}
                className="p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-[#E2EFE7] flex items-center gap-2 bg-white"
              >
                <input
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  maxLength={LIMITS.COMMENT_MAX}
                  placeholder={user ? 'Tulis komentar...' : 'Masuk untuk berkomentar'}
                  className="rpg-input flex-1 px-3.5 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="rpg-btn-primary w-10 h-10 flex items-center justify-center cursor-pointer"
                  aria-label="Kirim komentar"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </RpgPanel>
          </div>
        </div>
      )}

      {/* Action Sheet Options Menu */}
      {menuTarget && (
        <div
          className="fixed inset-0 z-[90] bg-black/38 backdrop-blur-sm flex items-end sm:items-center justify-center p-2.5 sm:p-4"
          onClick={() => setMenuTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full sm:max-w-sm rounded-[28px] p-3 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-2 fx-sheet-enter"
          >
            <div className="w-10 h-[4px] rounded-full bg-black/15 mx-auto mb-1" />
            <div className="px-2 pb-1">
              <p className="text-sm font-bold text-[#0D1612] truncate">{menuTarget.title}</p>
              <p className="text-[11.5px] text-[#58665F] truncate">@{menuTarget.creatorHandle}</p>
            </div>
            <div className="liquid-glass-card rounded-[20px] overflow-hidden divide-y divide-black/7">
              <button
                onClick={() => {
                  void handleShare(menuTarget);
                  setMenuTarget(null);
                }}
                className="w-full px-4 h-12 flex items-center gap-3 text-sm font-medium text-[#0D1612] hover:bg-black/5 cursor-pointer"
              >
                <Copy className="w-4 h-4 text-[#18A96A]" />
                Salin Tautan
              </button>
              {menuTarget.videoUrl && (
                <a
                  href={menuTarget.videoUrl}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setMenuTarget(null)}
                  className="w-full px-4 h-12 flex items-center gap-3 text-sm font-medium text-[#0D1612] hover:bg-black/5 cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4 text-[#0F3D2E]" />
                  Buka Sumber Asli
                </a>
              )}
              {menuTarget.isExternalFeed && (
                <button
                  onClick={() => {
                    void handleSaveExternalShort(menuTarget);
                    setMenuTarget(null);
                  }}
                  className="w-full px-4 h-12 flex items-center gap-3 text-sm font-semibold text-[#0F3D2E] hover:bg-black/5 cursor-pointer"
                >
                  <BookmarkPlus className="w-4 h-4 text-[#18A96A]" />
                  Simpan ke DRAEVERSE
                </button>
              )}
              {!menuTarget.isExternalFeed && menuTarget.creatorUid && (
                <button
                  onClick={() => {
                    onNavigate?.('profile', menuTarget.creatorUid);
                    setMenuTarget(null);
                  }}
                  className="w-full px-4 h-12 flex items-center gap-3 text-sm font-medium text-[#0D1612] hover:bg-black/5 cursor-pointer"
                >
                  <User className="w-4 h-4 text-[#18A96A]" />
                  Lihat Profil Kreator
                </button>
              )}
              {!menuTarget.isExternalFeed && (
                <button
                  onClick={() => {
                    setReportTarget(menuTarget);
                    setMenuTarget(null);
                  }}
                  className="w-full px-4 h-12 flex items-center gap-3 text-sm font-medium text-[#0D1612] hover:bg-black/5 cursor-pointer"
                >
                  <Flag className="w-4 h-4 text-[#FF9500]" />
                  Laporkan Short
                </button>
              )}
              {!menuTarget.isExternalFeed && user && (isStaff || user.uid === menuTarget.creatorUid) && (
                <button
                  onClick={() => {
                    setDeleteTarget(menuTarget);
                    setMenuTarget(null);
                  }}
                  className="w-full px-4 h-12 flex items-center gap-3 text-sm font-semibold text-[#D70015] hover:bg-[#FF3B30]/8 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Hapus Short
                </button>
              )}
            </div>
            <button
              onClick={() => setMenuTarget(null)}
              className="w-full h-12 rounded-[20px] bg-white/85 text-sm font-bold text-[#0D1612] cursor-pointer hover:bg-white"
            >
              Batal
            </button>
          </div>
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

      {deleteTarget && (
        <ConfirmDialog
          title="Hapus Short?"
          description={`"${deleteTarget.title}" akan dihapus permanen dari DRAEVERSE.`}
          confirmLabel="Hapus Short"
          busy={deleting}
          onConfirm={() => void handleDeleteShort(deleteTarget)}
          onCancel={() => !deleting && setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
