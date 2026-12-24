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
  Bookmark,
  Crown,
  Heart,
  MessageCircle,
  Pencil,
  Pin,
  Repeat2,
  Send,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { ConfirmDialog } from '../components/ConfirmDialog';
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

type FeedTab = 'terbaru' | 'populer' | 'mengikuti' | 'tersimpan';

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
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase()))).slice(0, 6);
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
          className="text-[#1AA266] hover:underline font-semibold cursor-pointer"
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
      <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#0F3D2E] shrink-0">
        <Crown className="w-3 h-3 text-[#22B976]" />
        Resmi
      </span>
    );
  }
  if (role === 'artist') {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#1AA266] shrink-0">
        <BadgeCheck className="w-3.5 h-3.5" />
        Artis
      </span>
    );
  }
  if (role === 'moderator') {
    return <span className="text-[11px] font-semibold text-[#5F776D] shrink-0">Mod</span>;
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

  const [content, setContent] = useState('');
  const [topic, setTopic] = useState<PostTopic>('Umum');
  const [posting, setPosting] = useState(false);

  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [repostedIds, setRepostedIds] = useState<Set<string>>(new Set());
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  const [editingPost, setEditingPost] = useState<Post | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editTopic, setEditTopic] = useState<PostTopic>('Umum');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deletePostTarget, setDeletePostTarget] = useState<Post | null>(null);
  const [deleteReplyTarget, setDeleteReplyTarget] = useState<PostReply | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [activePost, setActivePost] = useState<Post | null>(null);
  const [replies, setReplies] = useState<PostReply[]>([]);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const savedStorageKey = user ? `draeverse_saved_posts_${user.uid}` : 'draeverse_saved_posts_guest';

  useEffect(() => {
    try {
      const raw = localStorage.getItem(savedStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as string[];
        setSavedIds(new Set(Array.isArray(parsed) ? parsed : []));
      } else {
        setSavedIds(new Set());
      }
    } catch {
      setSavedIds(new Set());
    }
  }, [savedStorageKey]);

  useEffect(() => {
    setLoading(true);
    const q = query(collection(db, 'posts'), where('topic', 'in', [...POST_TOPICS]), limit(50));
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

  useEffect(() => {
    if (!activePost) {
      setReplies([]);
      return;
    }
    const q = query(collection(db, 'postReplies'), where('postId', '==', activePost.id), limit(50));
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
    } else if (tab === 'tersimpan') {
      list = list.filter((p) => savedIds.has(p.id));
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
  }, [posts, tab, topicFilter, tagFilter, followedUids, savedIds, user?.uid]);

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
    setPosting(true);
    try {
      const displayName = (profile?.displayName || user.displayName || 'Penggemar').slice(0, 80);
      const rawHandle = profile?.username || (user.email?.split('@')[0] || 'penggemar').replace(/[^a-zA-Z0-9_]/g, '');
      const authorHandle = (rawHandle.length >= 2 ? rawHandle : `${rawHandle}dv`).slice(0, 40);
      await addDoc(collection(db, 'posts'), {
        authorUid: user.uid,
        authorName: displayName,
        authorHandle,
        authorAvatar: profile?.avatarUrl || user.photoURL || '',
        authorRole: profile?.role || 'fan',
        content: clean.slice(0, LIMITS.POST_MAX),
        topic,
        hashtags: extractHashtags(clean),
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
        if (post.authorUid !== user.uid) {
          addDoc(collection(db, 'notifications'), {
            recipientUid: post.authorUid,
            actorUid: user.uid,
            type: 'like',
            title: `${(profile?.displayName || user.displayName || 'Anggota').slice(0, 40)} menyukai postinganmu`,
            body: post.content.slice(0, 90),
            refId: post.id,
            isRead: false,
            createdAt: serverTimestamp(),
          }).catch(() => {});
        }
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
        if (post.authorUid !== user.uid) {
          addDoc(collection(db, 'notifications'), {
            recipientUid: post.authorUid,
            actorUid: user.uid,
            type: 'repost',
            title: `${(profile?.displayName || user.displayName || 'Anggota').slice(0, 40)} me-repost postinganmu`,
            body: post.content.slice(0, 90),
            refId: post.id,
            isRead: false,
            createdAt: serverTimestamp(),
          }).catch(() => {});
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `postReposts/${id}`);
    }
  };

  const handleToggleSave = (post: Post) => {
    setSavedIds((prev) => {
      const next = new Set(prev);
      const added = !next.has(post.id);
      if (added) next.add(post.id);
      else next.delete(post.id);
      try {
        localStorage.setItem(savedStorageKey, JSON.stringify(Array.from(next)));
      } catch {
        // ignore storage errors
      }
      showToast(added ? 'Disimpan ke Tersimpan.' : 'Dihapus dari Tersimpan.', 'info');
      return next;
    });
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
      if (activePost.authorUid !== user.uid) {
        addDoc(collection(db, 'notifications'), {
          recipientUid: activePost.authorUid,
          actorUid: user.uid,
          type: 'comment',
          title: `${displayName.slice(0, 40)} membalas postinganmu`,
          body: clean.slice(0, 90),
          refId: activePost.id,
          isRead: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
      setReplyText('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'postReplies');
    } finally {
      setSendingReply(false);
    }
  };

  const openEditPost = (post: Post) => {
    setEditingPost(post);
    setEditContent(post.content);
    setEditTopic(post.topic);
  };

  const handleSaveEditPost = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPost || !editContent.trim()) return;
    setSavingEdit(true);
    try {
      const clean = editContent.trim().slice(0, LIMITS.POST_MAX);
      await updateDoc(doc(db, 'posts', editingPost.id), {
        content: clean,
        topic: editTopic,
        hashtags: extractHashtags(clean),
      });
      setEditingPost(null);
      showToast('Postingan diperbarui!', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `posts/${editingPost.id}`);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeletePost = async (post: Post) => {
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'posts', post.id));
      if (activePost?.id === post.id) setActivePost(null);
      setDeletePostTarget(null);
      showToast('Postingan dihapus.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `posts/${post.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteReply = async (reply: PostReply) => {
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'postReplies', reply.id));
      if (activePost && activePost.id === reply.postId) {
        await updateDoc(doc(db, 'posts', activePost.id), { repliesCount: increment(-1) }).catch(() => {});
      }
      setDeleteReplyTarget(null);
      showToast('Balasan dihapus.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `postReplies/${reply.id}`);
    } finally {
      setDeleting(false);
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
      showToast('Tautan disalin!', 'success');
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
    <div className="max-w-[1180px] mx-auto px-4 md:px-6 pt-5 md:pt-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Timeline Utama */}
      <div className="lg:col-span-8 space-y-4">
        <div className="rpg-panel rounded-[26px] overflow-hidden">
          <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-3">
            <div>
              <h1 className="text-[24px] sm:text-[26px] font-bold text-[#111815] tracking-[-0.03em]">Diskusi</h1>
              <p className="text-[12px] text-[#8E8E93]">Update &amp; obrolan komunitas Draevens Ent</p>
            </div>
            {onNavigate && (
              <button
                onClick={() => onNavigate('chat')}
                className="rpg-btn-ghost px-4 h-9 text-[13px] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Chat
              </button>
            )}
          </div>

          <div className="px-4 pb-3.5">
            <div className="grid grid-cols-4 ios-segmented">
              {(
                [
                  ['terbaru', 'Terbaru'],
                  ['populer', 'Populer'],
                  ['mengikuti', 'Mengikuti'],
                  ['tersimpan', 'Tersimpan'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={`py-1.5 text-[12px] sm:text-[13px] font-semibold transition-all cursor-pointer truncate px-1 ${
                    tab === id
                      ? 'ios-segmented-active'
                      : 'text-[#636B67] hover:text-[#111815]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Form Tulis Post */}
        <div className="rpg-panel rounded-[28px] p-5">
          <form onSubmit={(e) => void handleCreatePost(e)} className="flex gap-3.5">
            <SafeImage
              src={profile?.avatarUrl || user?.photoURL}
              alt={profile?.displayName || 'Anda'}
              fallbackTitle={profile?.displayName || 'D'}
              className="w-11 h-11 rounded-full object-cover shrink-0"
            />
            <div className="flex-1 min-w-0 space-y-3">
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                maxLength={LIMITS.POST_MAX}
                rows={3}
                placeholder={
                  user
                    ? 'Tulis sesuatu untuk penggemar... pakai #hashtag biar gampang dicari'
                    : 'Masuk dengan Google untuk mulai menulis...'
                }
                className="rpg-input w-full rounded-[18px] p-3.5 text-sm sm:text-[15px] resize-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
                  {POST_TOPICS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTopic(t)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        topic === t
                          ? 'bg-[#0F3D2E] text-white'
                          : 'bg-[#F0F7F3] text-[#4C665B] hover:bg-[#E1F1E8]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-3 ml-auto">
                  <span className="text-xs font-mono tabular-nums text-[#6F877D]">
                    {content.length}/{LIMITS.POST_MAX}
                  </span>
                  <button
                    type="submit"
                    disabled={posting || (!!user && !content.trim())}
                    className="rpg-btn-primary px-5 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {user ? (posting ? 'Mengirim...' : 'Kirim') : 'Masuk'}
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>

        {(topicFilter !== 'Semua' || tagFilter) && (
          <div className="flex flex-wrap items-center gap-2 text-xs px-1">
            <span className="text-[#5F776D] font-medium">Filter:</span>
            {topicFilter !== 'Semua' && (
              <button
                onClick={() => setTopicFilter('Semua')}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#0F3D2E] text-white font-semibold cursor-pointer"
              >
                {topicFilter} <X className="w-3 h-3" />
              </button>
            )}
            {tagFilter && (
              <button
                onClick={() => setTagFilter('')}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#22B976] text-white font-semibold cursor-pointer"
              >
                #{tagFilter} <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {/* Daftar Postingan */}
        <div className="rpg-panel rounded-[26px] overflow-hidden divide-y divide-black/7">
          {loading ? (
            <div className="p-5 space-y-4">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="flex gap-3">
                  <div className="w-10 h-10 rounded-full fx-shimmer shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-1/3 rounded-full fx-shimmer" />
                    <div className="h-4 w-full rounded-full fx-shimmer" />
                    <div className="h-4 w-2/3 rounded-full fx-shimmer" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredPosts.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-[#5F776D]">
                {posts.length === 0
                  ? 'Belum ada diskusi. Tulis postingan pertama atau muat contoh data awal.'
                  : tab === 'mengikuti'
                  ? 'Belum ada postingan dari akun yang kamu ikuti.'
                  : tab === 'tersimpan'
                  ? 'Belum ada postingan yang kamu simpan.'
                  : 'Tidak ada postingan untuk filter ini.'}
              </p>
              {posts.length === 0 && (
                <button
                  onClick={() => void handleLoadStarter()}
                  disabled={seeding}
                  className="rpg-btn-gold px-5 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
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
              const saved = savedIds.has(post.id);
              const isSelected = activePost?.id === post.id;
              const canEdit = Boolean(user && post.authorUid === user.uid);
              const canDelete = Boolean(user && (post.authorUid === user.uid || isStaff));

              return (
                <article
                  key={post.id}
                  className={`p-5 transition-colors ${isSelected ? 'bg-[#F3FAF6]' : 'hover:bg-[#FAFCFB]'}`}
                >
                  {post.isPinned && (
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#1AA266] mb-2 pl-13">
                      <Pin className="w-3 h-3" />
                      Disematkan
                    </div>
                  )}

                  <div className="flex gap-3.5">
                    <button
                      type="button"
                      onClick={() => onNavigate?.('profile', post.authorUid)}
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
                      <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-xs sm:text-sm">
                        <button
                          type="button"
                          onClick={() => onNavigate?.('profile', post.authorUid)}
                          className="font-bold text-[#0E241C] hover:underline truncate max-w-[180px] cursor-pointer"
                        >
                          {post.authorName}
                        </button>
                        <RoleBadge role={post.authorRole} />
                        <span className="text-[#6F877D] truncate">@{post.authorHandle}</span>
                        <span className="text-[#B4C8BD]">·</span>
                        <span className="text-[#6F877D] text-xs">{formatRelativeId(post.createdAt)}</span>
                        <span className="ml-auto text-[11px] font-semibold text-[#5F776D]">
                          {post.topic}
                        </span>
                      </div>

                      <p className="mt-1.5 text-sm sm:text-[15px] text-[#1D352B] whitespace-pre-wrap break-words leading-relaxed">
                        {renderContentWithTags(post.content, (tag) => setTagFilter(tag))}
                      </p>

                      <div className="mt-3 flex items-center justify-between max-w-md text-[#5F776D]">
                        <button
                          onClick={() => setActivePost(isSelected ? null : post)}
                          className={`inline-flex items-center gap-1.5 text-xs font-medium py-1.5 px-2.5 -ml-2 rounded-full hover:bg-[#E7F4ED] transition-colors cursor-pointer ${
                            isSelected ? 'text-[#0F3D2E] bg-[#E7F4ED]' : 'hover:text-[#0F3D2E]'
                          }`}
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span className="tabular-nums">{formatCount(post.repliesCount)}</span>
                        </button>

                        <button
                          onClick={() => void handleToggleRepost(post)}
                          className={`inline-flex items-center gap-1.5 text-xs font-medium py-1.5 px-2.5 rounded-full hover:bg-[#E7F4ED] transition-colors cursor-pointer ${
                            reposted ? 'text-[#1AA266]' : 'hover:text-[#1AA266]'
                          }`}
                        >
                          <Repeat2 className="w-4 h-4" />
                          <span className="tabular-nums">{formatCount(post.repostsCount)}</span>
                        </button>

                        <button
                          onClick={() => void handleToggleLike(post)}
                          className={`inline-flex items-center gap-1.5 text-xs font-medium py-1.5 px-2.5 rounded-full hover:bg-[#FDEEEF] transition-colors cursor-pointer ${
                            liked ? 'text-[#E5484D]' : 'hover:text-[#E5484D]'
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
                          <span className="tabular-nums">{formatCount(post.likesCount)}</span>
                        </button>

                        <button
                          onClick={() => handleToggleSave(post)}
                          className={`p-1.5 rounded-full hover:bg-[#E7F4ED] transition-colors cursor-pointer ${
                            saved ? 'text-[#18A96A]' : 'hover:text-[#0F3D2E]'
                          }`}
                          aria-label={saved ? 'Hapus dari tersimpan' : 'Simpan postingan'}
                        >
                          <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                        </button>

                        <button
                          onClick={() => void handleShare(post)}
                          className="p-1.5 rounded-full hover:bg-[#E7F4ED] hover:text-[#0F3D2E] transition-colors cursor-pointer"
                          aria-label="Bagikan"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>

                        <div className="flex items-center gap-0.5">
                          {canEdit && (
                            <button
                              onClick={() => openEditPost(post)}
                              className="p-1.5 rounded-full hover:bg-[#E7F4ED] hover:text-[#0F3D2E] transition-colors cursor-pointer"
                              title="Edit"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isStaff && (
                            <button
                              onClick={() => void handleTogglePin(post)}
                              className={`p-1.5 rounded-full hover:bg-[#E7F4ED] transition-colors cursor-pointer ${
                                post.isPinned ? 'text-[#1AA266]' : 'hover:text-[#0F3D2E]'
                              }`}
                              title={post.isPinned ? 'Lepas pin' : 'Sematkan'}
                            >
                              <Pin className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              onClick={() => setDeletePostTarget(post)}
                              className="p-1.5 rounded-full hover:bg-[#FDEEEF] hover:text-[#E5484D] transition-colors cursor-pointer"
                              title="Hapus"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isSelected && (
                        <div className="mt-4 pt-3.5 border-t border-[#E2EFE7] space-y-3">
                          <form onSubmit={(e) => void handleSendReply(e)} className="flex gap-2">
                            <input
                              type="text"
                              value={replyText}
                              onChange={(e) => setReplyText(e.target.value)}
                              maxLength={LIMITS.REPLY_MAX}
                              placeholder={user ? 'Tulis balasan...' : 'Masuk untuk membalas'}
                              className="rpg-input flex-1 px-4 py-2.5 text-xs sm:text-sm"
                            />
                            <button
                              type="submit"
                              disabled={sendingReply || (!!user && !replyText.trim())}
                              className="rpg-btn-primary px-4 py-2 text-xs shrink-0 disabled:opacity-50 cursor-pointer"
                            >
                              Balas
                            </button>
                          </form>

                          {replies.length === 0 ? (
                            <p className="text-xs text-[#6F877D]">Belum ada balasan. Jadilah yang pertama!</p>
                          ) : (
                            <div className="space-y-2.5 pt-1">
                              {replies.map((reply) => (
                                <div key={reply.id} className="flex gap-2.5 p-2.5 rounded-2xl bg-white border border-[#E7F2EC]">
                                  <button
                                    type="button"
                                    onClick={() => onNavigate?.('profile', reply.authorUid)}
                                    className="shrink-0 self-start cursor-pointer"
                                  >
                                    <SafeImage
                                      src={reply.authorAvatar}
                                      alt={reply.authorName}
                                      fallbackTitle={reply.authorName}
                                      className="w-7 h-7 rounded-full object-cover"
                                    />
                                  </button>
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-1.5 text-xs">
                                      <button
                                        type="button"
                                        onClick={() => onNavigate?.('profile', reply.authorUid)}
                                        className="font-bold text-[#0E241C] hover:underline cursor-pointer"
                                      >
                                        {reply.authorName}
                                      </button>
                                      <RoleBadge role={reply.authorRole} />
                                      <span className="text-[#6F877D]">@{reply.authorHandle}</span>
                                      <span className="text-[#B4C8BD]">·</span>
                                      <span className="text-[#6F877D]">{formatRelativeId(reply.createdAt)}</span>
                                      {user && (reply.authorUid === user.uid || isStaff) && (
                                        <button
                                          type="button"
                                          onClick={() => setDeleteReplyTarget(reply)}
                                          className="ml-auto p-1 rounded-full text-[#8E9C95] hover:text-[#D70015] hover:bg-[#FF3B30]/10 cursor-pointer"
                                          aria-label="Hapus balasan"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      )}
                                    </div>
                                    <p className="text-xs sm:text-sm text-[#213A30] mt-0.5 break-words">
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
        </div>
      </div>

      {/* Sidebar Kanan */}
      <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-20">
        <div className="liquid-glass-card rounded-[26px] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#0D1612]">Topik Diskusi</h2>
          <div className="flex flex-wrap gap-2">
            {(['Semua', ...POST_TOPICS] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTopicFilter(t)}
                className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  topicFilter === t
                    ? 'bg-[#0F3D2E] text-white shadow-sm'
                    : 'bg-white/55 border border-white/75 text-[#3F594E] hover:bg-white/85'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="liquid-glass-card rounded-[26px] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#0D1612]">Tagar Populer</h2>
          {trendingTags.length === 0 ? (
            <p className="text-xs text-[#6F877D]">Tambahkan #hashtag pada postinganmu agar muncul di sini.</p>
          ) : (
            <div className="space-y-1.5">
              {trendingTags.map(([tag, count]) => (
                <button
                  key={tag}
                  onClick={() => setTagFilter(tagFilter === tag ? '' : tag)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-xs transition-colors cursor-pointer ${
                    tagFilter === tag
                      ? 'bg-[#0F3D2E] text-white'
                      : 'bg-[#F4FAF6] text-[#0E241C] hover:bg-[#E6F4EC]'
                  }`}
                >
                  <span className="font-bold">#{tag}</span>
                  <span className={`tabular-nums ${tagFilter === tag ? 'text-white/80' : 'text-[#5F776D]'}`}>
                    {count} post
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>

      {/* Edit Post Modal */}
      {editingPost && (
        <div
          className="fixed inset-0 z-[90] bg-black/38 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !savingEdit && setEditingPost(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full sm:max-w-lg rounded-t-[28px] sm:rounded-[28px] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-4 fx-sheet-enter"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0D1612]">Edit Postingan</h3>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingPost(null)}
                className="liquid-glass-circle w-8 h-8 rounded-full flex items-center justify-center text-[#58665F] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEditPost(e)} className="space-y-3">
              <textarea
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                maxLength={LIMITS.POST_MAX}
                rows={4}
                required
                className="rpg-input w-full rounded-[18px] p-3.5 text-sm resize-none"
              />
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {POST_TOPICS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setEditTopic(t)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      editTopic === t ? 'bg-[#0F3D2E] text-white' : 'bg-[#F0F7F3] text-[#4C665B]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingPost(null)}
                  className="rpg-btn-ghost px-4 py-2 text-xs cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit || !editContent.trim()}
                  className="rpg-btn-primary px-5 py-2 text-xs disabled:opacity-50 cursor-pointer"
                >
                  {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deletePostTarget && (
        <ConfirmDialog
          title="Hapus Postingan?"
          description="Postingan ini akan dihapus permanen dari Diskusi."
          confirmLabel="Hapus Postingan"
          busy={deleting}
          onConfirm={() => void handleDeletePost(deletePostTarget)}
          onCancel={() => !deleting && setDeletePostTarget(null)}
        />
      )}

      {deleteReplyTarget && (
        <ConfirmDialog
          title="Hapus Balasan?"
          description="Balasan ini akan dihapus permanen."
          confirmLabel="Hapus Balasan"
          busy={deleting}
          onConfirm={() => void handleDeleteReply(deleteReplyTarget)}
          onCancel={() => !deleting && setDeleteReplyTarget(null)}
        />
      )}
    </div>
  );
}
