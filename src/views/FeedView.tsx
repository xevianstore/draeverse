import { FormEvent, useEffect, useMemo, useState } from 'react';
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
  BadgeCheck,
  Crown,
  Heart,
  MessageCircle,
  Pin,
  Repeat2,
  Send,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { RpgPanel } from '../components/RpgUi';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { loadStarterRealmData } from '../lib/seedData';
import {
  formatCount,
  LIMITS,
  NavRoute,
  POST_TOPICS,
  Post,
  PostReply,
  PostTopic,
} from '../lib/types';

interface FeedViewProps {
  onNavigate?: (route: NavRoute, refId?: string) => void;
}

type FeedTab = 'terbaru' | 'populer' | 'mengikuti';

function formatRelativeId(ts?: { toMillis?: () => number }): string {
  const ms = ts?.toMillis?.();
  if (!ms) return 'Baru saja';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}j`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}h`;
  return new Date(ms).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

function extractHashtags(text: string): string[] {
  const matches = text.match(/#([a-zA-Z0-9_]+)/g) || [];
  const unique = Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase())));
  return unique.slice(0, 6);
}

function renderContentWithTags(text: string, onTagClick: (tag: string) => void) {
  const parts = text.split(/(#[a-zA-Z0-9_]+)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('#') && part.length > 1) {
      return (
        <button
          key={idx}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onTagClick(part.slice(1).toLowerCase());
          }}
          className="text-[#67E8B8] hover:underline font-medium cursor-pointer"
        >
          {part}
        </button>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function RoleBadge({ role }: { role: Post['authorRole'] }) {
  if (role === 'admin' || role === 'staff') {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#D8B66E] shrink-0">
        <Crown className="w-3 h-3" />
        Resmi
      </span>
    );
  }
  if (role === 'artist') {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#67E8B8] shrink-0">
        <BadgeCheck className="w-3 h-3" />
        Artis
      </span>
    );
  }
  if (role === 'moderator') {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#98AFA7] shrink-0">
        Mod
      </span>
    );
  }
  return null;
}

export function FeedView({ onNavigate }: FeedViewProps) {
  const { user, profile, isStaff, followedUids, signIn } = useAuth();
  const { showToast } = useToast();

  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const [tab, setTab] = useState<FeedTab>('terbaru');
  const [topicFilter, setTopicFilter] = useState<PostTopic | 'Semua'>('Semua');
  const [tagFilter, setTagFilter] = useState<string>('');

  // Composer
  const [content, setContent] = useState('');
  const [topic, setTopic] = useState<PostTopic>('Umum');
  const [posting, setPosting] = useState(false);

  // Reactions
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [repostedIds, setRepostedIds] = useState<Set<string>>(new Set());

  // Replies drawer/inline
  const [activePost, setActivePost] = useState<Post | null>(null);
  const [replies, setReplies] = useState<PostReply[]>([]);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  // Real-time posts stream
  useEffect(() => {
    setLoading(true);
    const q = query(collection(db, 'posts'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Post, 'id'>) }));
        setPosts(list);
        setLoading(false);
        setActivePost((curr) => (curr ? list.find((p) => p.id === curr.id) || curr : null));
      },
      (err) => {
        console.error('Posts listener error:', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  // Load current user's likes & reposts
  useEffect(() => {
    if (!user) {
      setLikedIds(new Set());
      setRepostedIds(new Set());
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const [likeSnap, repostSnap] = await Promise.all([
          getDocs(query(collection(db, 'postLikes'), where('userId', '==', user.uid), limit(100))),
          getDocs(query(collection(db, 'postReposts'), where('userId', '==', user.uid), limit(100))),
        ]);
        if (cancelled) return;
        setLikedIds(new Set(likeSnap.docs.map((d) => d.data().postId as string)));
        setRepostedIds(new Set(repostSnap.docs.map((d) => d.data().postId as string)));
      } catch (err) {
        console.error('Reactions load error:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  // Real-time replies for active post
  useEffect(() => {
    if (!activePost) {
      setReplies([]);
      return;
    }
    const q = query(
      collection(db, 'postReplies'),
      where('postId', '==', activePost.id),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PostReply, 'id'>) }))
          .sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
        setReplies(list);
      },
      (err) => console.error('Replies listener error:', err)
    );
    return () => unsub();
  }, [activePost?.id]);

  const filteredPosts = useMemo(() => {
    let list = [...posts];
    if (tab === 'mengikuti') {
      list = list.filter((p) => followedUids.has(p.authorUid) || p.authorUid === user?.uid);
    }
    if (topicFilter !== 'Semua') {
      list = list.filter((p) => p.topic === topicFilter);
    }
    if (tagFilter) {
      list = list.filter((p) => (p.hashtags || []).includes(tagFilter));
    }
    list.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return Number(b.isPinned) - Number(a.isPinned);
      if (tab === 'populer') {
        const scoreA = a.likesCount + a.repostsCount * 2 + a.repliesCount;
        const scoreB = b.likesCount + b.repostsCount * 2 + b.repliesCount;
        if (scoreB !== scoreA) return scoreB - scoreA;
      }
      return (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0);
    });
    return list;
  }, [posts, tab, topicFilter, tagFilter, followedUids, user?.uid]);

  const trendingTags = useMemo(() => {
    const counts = new Map<string, number>();
    posts.forEach((p) => {
      (p.hashtags || []).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1));
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [posts]);

  const handleCreatePost = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signIn();
      return;
    }
    const clean = content.trim();
    if (!clean) return;
    if (clean.length > LIMITS.POST_MAX) {
      showToast(`Maksimal ${LIMITS.POST_MAX} karakter.`, 'error');
      return;
    }
    setPosting(true);
    try {
      const displayName = (profile?.displayName || user.displayName || 'Penggemar').slice(0, 80);
      const rawHandle = profile?.username || (user.email?.split('@')[0] || 'penggemar').replace(/[^a-zA-Z0-9_]/g, '');
      const authorHandle = (rawHandle.length >= 2 ? rawHandle : `${rawHandle}dv`).slice(0, 40);
      const hashtags = extractHashtags(clean);

      await addDoc(collection(db, 'posts'), {
        authorUid: user.uid,
        authorName: displayName,
        authorHandle,
        authorAvatar: profile?.avatarUrl || user.photoURL || '',
        authorRole: profile?.role || 'fan',
        content: clean,
        topic,
        hashtags,
        likesCount: 0,
        repliesCount: 0,
        repostsCount: 0,
        isPinned: false,
        createdAt: serverTimestamp(),
      });
      setContent('');
      showToast('Postingan terkirim!', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'posts');
    } finally {
      setPosting(false);
    }
  };

  const handleToggleLike = async (post: Post) => {
    if (!user) {
      await signIn();
      return;
    }
    const id = `${post.id}_${user.uid}`;
    const ref = doc(db, 'postLikes', id);
    const has = likedIds.has(post.id);
    try {
      if (has) {
        await deleteDoc(ref);
        await updateDoc(doc(db, 'posts', post.id), { likesCount: increment(-1) });
        setLikedIds((prev) => {
          const next = new Set(prev);
          next.delete(post.id);
          return next;
        });
      } else {
        await setDoc(ref, { postId: post.id, userId: user.uid, createdAt: serverTimestamp() });
        await updateDoc(doc(db, 'posts', post.id), { likesCount: increment(1) });
        setLikedIds((prev) => new Set(prev).add(post.id));
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `postLikes/${id}`);
    }
  };

  const handleToggleRepost = async (post: Post) => {
    if (!user) {
      await signIn();
      return;
    }
    const id = `${post.id}_${user.uid}`;
    const ref = doc(db, 'postReposts', id);
    const has = repostedIds.has(post.id);
    try {
      if (has) {
        await deleteDoc(ref);
        await updateDoc(doc(db, 'posts', post.id), { repostsCount: increment(-1) });
        setRepostedIds((prev) => {
          const next = new Set(prev);
          next.delete(post.id);
          return next;
        });
        showToast('Repost dibatalkan.', 'info');
      } else {
        await setDoc(ref, { postId: post.id, userId: user.uid, createdAt: serverTimestamp() });
        await updateDoc(doc(db, 'posts', post.id), { repostsCount: increment(1) });
        setRepostedIds((prev) => new Set(prev).add(post.id));
        showToast('Berhasil di-repost!', 'success');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `postReposts/${id}`);
    }
  };

  const handleSendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!activePost) return;
    if (!user) {
      await signIn();
      return;
    }
    const clean = replyText.trim();
    if (!clean) return;
    setSendingReply(true);
    try {
      const displayName = (profile?.displayName || user.displayName || 'Penggemar').slice(0, 80);
      const rawHandle = profile?.username || (user.email?.split('@')[0] || 'penggemar').replace(/[^a-zA-Z0-9_]/g, '');
      const authorHandle = (rawHandle.length >= 2 ? rawHandle : `${rawHandle}dv`).slice(0, 40);

      await addDoc(collection(db, 'postReplies'), {
        postId: activePost.id,
        authorUid: user.uid,
        authorName: displayName,
        authorHandle,
        authorAvatar: profile?.avatarUrl || user.photoURL || '',
        authorRole: profile?.role || 'fan',
        text: clean.slice(0, LIMITS.REPLY_MAX),
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'posts', activePost.id), { repliesCount: increment(1) });
      setReplyText('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'postReplies');
    } finally {
      setSendingReply(false);
    }
  };

  const handleDeletePost = async (post: Post) => {
    try {
      await deleteDoc(doc(db, 'posts', post.id));
      if (activePost?.id === post.id) setActivePost(null);
      showToast('Postingan dihapus.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `posts/${post.id}`);
    }
  };

  const handleTogglePin = async (post: Post) => {
    try {
      await updateDoc(doc(db, 'posts', post.id), { isPinned: !post.isPinned });
      showToast(post.isPinned ? 'Pin dilepas.' : 'Postingan disematkan.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `posts/${post.id}`);
    }
  };

  const handleShare = async (post: Post) => {
    const url = `${window.location.origin}/?view=feed&id=${post.id}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Tautan postingan disalin!', 'success');
    } catch {
      showToast('Tautan siap dibagikan.', 'info');
    }
  };

  const handleLoadStarter = async () => {
    if (!user) {
      await signIn();
      return;
    }
    setSeeding(true);
    try {
      const res = await loadStarterRealmData(user.uid, profile?.displayName || user.displayName || 'Admin');
      showToast(res.message, res.created ? 'success' : 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data awal.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 md:px-6 pt-5 md:pt-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main X-Style Timeline */}
      <div className="lg:col-span-8 space-y-4">
        {/* Clean App Header + Tabs */}
        <RpgPanel className="overflow-hidden" corners={false}>
          <div className="px-4 pt-4 pb-2 flex items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#F2F7F5]">Diskusi</h1>
              <p className="text-xs text-[#98AFA7]">Ruang obrolan &amp; update terbaru ala X untuk penggemar Draevens Ent</p>
            </div>
            {onNavigate && (
              <button
                onClick={() => onNavigate('chat')}
                className="rpg-btn-ghost px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#67E8B8]" />
                Buka Chat
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 border-t border-[#1F4437]/50 mt-2">
            {(
              [
                ['terbaru', 'Terbaru'],
                ['populer', 'Populer'],
                ['mengikuti', 'Mengikuti'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`py-3 text-xs sm:text-sm font-semibold transition-colors relative cursor-pointer ${
                  tab === id ? 'text-[#67E8B8]' : 'text-[#98AFA7] hover:text-[#F2F7F5]'
                }`}
              >
                {label}
                {tab === id && (
                  <span className="absolute bottom-0 left-1/4 right-1/4 h-[2.5px] rounded-full bg-[#67E8B8]" />
                )}
              </button>
            ))}
          </div>
        </RpgPanel>

        {/* Simple App-Like Composer */}
        <RpgPanel variant="gold" className="p-4" corners={false}>
          <form onSubmit={(e) => void handleCreatePost(e)} className="flex gap-3">
            <SafeImage
              src={profile?.avatarUrl || user?.photoURL}
              alt={profile?.displayName || 'Anda'}
              fallbackTitle={profile?.displayName || 'D'}
              className="w-10 h-10 rounded-full object-cover shrink-0 border border-[#67E8B8]/40"
            />
            <div className="flex-1 min-w-0 space-y-3">
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                maxLength={LIMITS.POST_MAX}
                rows={3}
                placeholder={
                  user
                    ? 'Apa yang sedang kamu pikirkan? Pakai #hashtag biar mudah dicari...'
                    : 'Masuk dengan Google untuk mulai menulis diskusi...'
                }
                className="w-full bg-transparent text-sm sm:text-[15px] text-[#F2F7F5] placeholder-[#6F887F] resize-none focus:outline-none leading-relaxed"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1F4437]/50">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 max-w-full">
                  {POST_TOPICS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTopic(t)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        topic === t
                          ? 'bg-[#173A2E] text-[#67E8B8] border border-[#67E8B8]/45'
                          : 'text-[#98AFA7] border border-[#1F4437]/50 hover:text-[#F2F7F5]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-3 ml-auto">
                  <span className="text-[11px] font-mono tabular-nums text-[#8FA89F]">
                    {content.length}/{LIMITS.POST_MAX}
                  </span>
                  <button
                    type="submit"
                    disabled={posting || (!!user && !content.trim())}
                    className="rpg-btn-primary px-4 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {user ? (posting ? 'Mengirim...' : 'Kirim') : 'Masuk'}
                  </button>
                </div>
              </div>
            </div>
          </form>
        </RpgPanel>

        {/* Active filter bar */}
        {(topicFilter !== 'Semua' || tagFilter) && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[#98AFA7]">Filter aktif:</span>
            {topicFilter !== 'Semua' && (
              <button
                onClick={() => setTopicFilter('Semua')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#143026] text-[#67E8B8] border border-[#67E8B8]/35 cursor-pointer"
              >
                {topicFilter} <X className="w-3 h-3" />
              </button>
            )}
            {tagFilter && (
              <button
                onClick={() => setTagFilter('')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#231D11] text-[#D8B66E] border border-[#D8B66E]/35 cursor-pointer"
              >
                #{tagFilter} <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {/* Timeline Stream */}
        <RpgPanel className="overflow-hidden divide-y divide-[#1F4437]/50" corners={false}>
          {loading ? (
            <div className="p-8 text-center text-sm text-[#98AFA7]">Memuat diskusi...</div>
          ) : filteredPosts.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-[#98AFA7]">
                {posts.length === 0
                  ? 'Belum ada diskusi. Tulis postingan pertama atau muat contoh data awal.'
                  : tab === 'mengikuti'
                  ? 'Belum ada postingan dari akun yang kamu ikuti.'
                  : 'Tidak ada postingan yang cocok dengan filter ini.'}
              </p>
              {posts.length === 0 && (
                <button
                  onClick={() => void handleLoadStarter()}
                  disabled={seeding}
                  className="rpg-btn-gold px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {seeding ? 'Memuat...' : 'Muat Data Awal'}
                </button>
              )}
            </div>
          ) : (
            filteredPosts.map((post) => {
              const liked = likedIds.has(post.id);
              const reposted = repostedIds.has(post.id);
              const isSelected = activePost?.id === post.id;
              const canDelete = user && (post.authorUid === user.uid || isStaff);

              return (
                <article
                  key={post.id}
                  className={`p-4 transition-colors ${isSelected ? 'bg-[#0F261E]/75' : 'hover:bg-[#0B1B16]/75'}`}
                >
                  {post.isPinned && (
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#D8B66E] mb-2 pl-12">
                      <Pin className="w-3 h-3" />
                      Disematkan
                    </div>
                  )}

                  <div className="flex gap-3">
                    <SafeImage
                      src={post.authorAvatar}
                      alt={post.authorName}
                      fallbackTitle={post.authorName}
                      className="w-10 h-10 rounded-full object-cover shrink-0 border border-[#34705B]/60"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-xs sm:text-sm">
                        <span className="font-semibold text-[#F2F7F5] truncate max-w-[180px]">
                          {post.authorName}
                        </span>
                        <RoleBadge role={post.authorRole} />
                        <span className="text-[#8FA89F] truncate">@{post.authorHandle}</span>
                        <span className="text-[#4E7567]">·</span>
                        <span className="text-[#8FA89F] text-xs">{formatRelativeId(post.createdAt)}</span>
                        <span className="ml-auto text-[10px] px-2 py-0.5 rounded bg-[#10251E] text-[#9EB5AD] border border-[#1F4437]/50">
                          {post.topic}
                        </span>
                      </div>

                      <p className="mt-1.5 text-sm sm:text-[15px] text-[#E6F1ED] whitespace-pre-wrap break-words leading-relaxed">
                        {renderContentWithTags(post.content, (tag) => setTagFilter(tag))}
                      </p>

                      {/* Action Bar ala X */}
                      <div className="mt-3 flex items-center justify-between max-w-md text-[#8FA89F]">
                        <button
                          onClick={() => setActivePost(isSelected ? null : post)}
                          className={`inline-flex items-center gap-1.5 text-xs py-1 px-1.5 -ml-1.5 rounded hover:bg-[#143026] transition-colors cursor-pointer ${
                            isSelected ? 'text-[#67E8B8]' : 'hover:text-[#67E8B8]'
                          }`}
                          aria-label="Balas"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span className="font-mono tabular-nums">{formatCount(post.repliesCount)}</span>
                        </button>

                        <button
                          onClick={() => void handleToggleRepost(post)}
                          className={`inline-flex items-center gap-1.5 text-xs py-1 px-1.5 rounded hover:bg-[#143026] transition-colors cursor-pointer ${
                            reposted ? 'text-[#67E8B8]' : 'hover:text-[#67E8B8]'
                          }`}
                          aria-label="Repost"
                        >
                          <Repeat2 className="w-4 h-4" />
                          <span className="font-mono tabular-nums">{formatCount(post.repostsCount)}</span>
                        </button>

                        <button
                          onClick={() => void handleToggleLike(post)}
                          className={`inline-flex items-center gap-1.5 text-xs py-1 px-1.5 rounded hover:bg-[#2A1518] transition-colors cursor-pointer ${
                            liked ? 'text-[#E5484D]' : 'hover:text-[#E5484D]'
                          }`}
                          aria-label="Suka"
                        >
                          <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
                          <span className="font-mono tabular-nums">{formatCount(post.likesCount)}</span>
                        </button>

                        <button
                          onClick={() => void handleShare(post)}
                          className="inline-flex items-center gap-1 text-xs py-1 px-1.5 rounded hover:bg-[#143026] hover:text-[#D8B66E] transition-colors cursor-pointer"
                          aria-label="Bagikan"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </button>

                        <div className="flex items-center gap-1">
                          {isStaff && (
                            <button
                              onClick={() => void handleTogglePin(post)}
                              className={`p-1 rounded hover:bg-[#241E11] transition-colors cursor-pointer ${
                                post.isPinned ? 'text-[#D8B66E]' : 'hover:text-[#D8B66E]'
                              }`}
                              title={post.isPinned ? 'Lepas pin' : 'Sematkan'}
                            >
                              <Pin className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              onClick={() => void handleDeletePost(post)}
                              className="p-1 rounded hover:bg-[#2A1518] hover:text-[#E5484D] transition-colors cursor-pointer"
                              title="Hapus"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Inline Threaded Replies */}
                      {isSelected && (
                        <div className="mt-3 pt-3 border-t border-[#1F4437]/50 space-y-3">
                          <form onSubmit={(e) => void handleSendReply(e)} className="flex gap-2">
                            <input
                              type="text"
                              value={replyText}
                              onChange={(e) => setReplyText(e.target.value)}
                              maxLength={LIMITS.REPLY_MAX}
                              placeholder={user ? 'Tulis balasan...' : 'Masuk untuk membalas'}
                              className="rpg-input flex-1 px-3 py-2 rounded-lg text-xs sm:text-sm"
                            />
                            <button
                              type="submit"
                              disabled={sendingReply || (!!user && !replyText.trim())}
                              className="rpg-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold shrink-0 disabled:opacity-50 cursor-pointer"
                            >
                              Balas
                            </button>
                          </form>

                          {replies.length === 0 ? (
                            <p className="text-xs text-[#8FA89F]">Belum ada balasan. Jadilah yang pertama!</p>
                          ) : (
                            <div className="space-y-2.5 pl-2 border-l-2 border-[#34705B]/45">
                              {replies.map((reply) => (
                                <div key={reply.id} className="flex gap-2.5">
                                  <SafeImage
                                    src={reply.authorAvatar}
                                    alt={reply.authorName}
                                    fallbackTitle={reply.authorName}
                                    className="w-7 h-7 rounded-full object-cover shrink-0"
                                  />
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-1.5 text-xs">
                                      <span className="font-semibold text-[#F2F7F5]">{reply.authorName}</span>
                                      <RoleBadge role={reply.authorRole} />
                                      <span className="text-[#8FA89F]">@{reply.authorHandle}</span>
                                      <span className="text-[#4E7567]">·</span>
                                      <span className="text-[#8FA89F]">{formatRelativeId(reply.createdAt)}</span>
                                    </div>
                                    <p className="text-xs sm:text-sm text-[#DCECE6] mt-0.5 break-words">
                                      {reply.text}
                                    </p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </RpgPanel>
      </div>

      {/* Compact Right Sidebar: Topics & Trending Tags */}
      <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-20">
        <RpgPanel className="p-4 space-y-3" corners={false}>
          <h2 className="font-display text-sm font-semibold tracking-wider text-[#D8B66E] uppercase">
            Topik Diskusi
          </h2>
          <div className="flex flex-wrap gap-2">
            {(['Semua', ...POST_TOPICS] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTopicFilter(t)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  topicFilter === t
                    ? 'bg-[#173A2E] text-[#67E8B8] border border-[#67E8B8]/45'
                    : 'bg-[#081511] text-[#A8BDB5] border border-[#1F4437]/50 hover:text-[#F2F7F5]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </RpgPanel>

        <RpgPanel className="p-4 space-y-3" corners={false}>
          <h2 className="font-display text-sm font-semibold tracking-wider text-[#D8B66E] uppercase">
            Tagar Populer
          </h2>
          {trendingTags.length === 0 ? (
            <p className="text-xs text-[#8FA89F]">Tambahkan #hashtag pada postinganmu agar muncul di sini.</p>
          ) : (
            <div className="space-y-1.5">
              {trendingTags.map(([tag, count]) => (
                <button
                  key={tag}
                  onClick={() => setTagFilter(tagFilter === tag ? '' : tag)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                    tagFilter === tag
                      ? 'bg-[#143328] text-[#67E8B8] border border-[#67E8B8]/40'
                      : 'hover:bg-[#0E221B] text-[#DCECE6]'
                  }`}
                >
                  <span className="font-semibold">#{tag}</span>
                  <span className="font-mono tabular-nums text-[#8FA89F]">{count} post</span>
                </button>
              ))}
            </div>
          )}
        </RpgPanel>
      </aside>
    </div>
  );
}
