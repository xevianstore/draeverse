import { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  BookmarkPlus,
  ChevronLeft,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  Tv,
  Upload,
  X,
} from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ConnectYouTubeModal } from '../components/ConnectYouTubeModal';
import { RpgArtCard, RpgPanel } from '../components/RpgUi';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { useUploads } from '../context/UploadContext';
import { useYouTube } from '../context/YouTubeContext';
import { fetchYouTubeOEmbed } from '../lib/api';
import { BRAND_INFO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  getCloudinarySettings,
  isValidHttpUrl,
} from '../lib/mediaUpload';
import {
  formatDuration,
  LIMITS,
  LiveRecording,
  MediaItem,
  NavRoute,
  YouTubeChannel,
} from '../lib/types';
import {
  extractYouTubeChannelRef,
  extractYouTubeId,
  getYouTubeEmbedUrl,
  getYouTubeThumb,
} from '../lib/youtube';

function getPreviewThumbnail(mediaUrl?: string, thumbnailUrl?: string): string {
  if (thumbnailUrl && thumbnailUrl.trim()) return thumbnailUrl.trim();
  const ytId = extractYouTubeId(mediaUrl);
  if (ytId) return getYouTubeThumb(ytId);
  return mediaUrl?.trim() || '';
}

interface UnifiedVideoEntry {
  id: string;
  source: 'media' | 'recording' | 'youtube';
  title: string;
  description: string;
  creatorUid: string;
  creatorName: string;
  mediaType: 'video' | 'replay' | 'image';
  mediaUrl: string;
  thumbnailUrl: string;
  durationSec?: number;
  durationText?: string;
  viewsText?: string;
  publishedText?: string;
  createdAtMs: number;
  youtubeId?: string;
  rawMedia?: MediaItem;
  rawRecording?: LiveRecording;
}

const YT_TOPICS: { key: string; label: string; query: string }[] = [
  { key: 'all', label: 'Semua', query: '' },
  { key: 'music', label: 'Musik', query: 'musik indonesia terbaru' },
  { key: 'entertainment', label: 'Hiburan', query: 'hiburan trending indonesia' },
  { key: 'gaming', label: 'Gaming', query: 'gaming indonesia terbaru' },
  { key: 'vlog', label: 'Vlog', query: 'vlog indonesia terbaru' },
];

export function MediaView({
  onNavigate,
}: {
  onNavigate?: (route: NavRoute, refId?: string) => void;
}) {
  const { user, profile, isStaff, platformConfig, signIn } = useAuth();
  const { enqueueMediaUpload, lastCompletedMediaAt } = useUploads();
  const {
    channels: ytChannels,
    syncedVideos: ytSyncedVideos,
    loadingFeeds: ytLoadingFeeds,
    loadingDiscoverVideos: ytLoadingDiscover,
    activeVideoQuery: ytActiveQuery,
    refreshFeeds: refreshYtFeeds,
    searchVideos: searchYtVideos,
    removeChannel: removeYtChannel,
  } = useYouTube();
  const { showToast } = useToast();

  const [recordings, setRecordings] = useState<LiveRecording[]>([]);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'music' | 'entertainment' | 'gaming' | 'vlog' | 'youtube' | 'video' | 'replay' | 'image'>('all');
  const [activeEntry, setActiveEntry] = useState<UnifiedVideoEntry | null>(null);

  // YouTube Connect Modal State
  const [ytModalOpen, setYtModalOpen] = useState(false);
  const [ytModalInitial, setYtModalInitial] = useState('');
  const [deleteChannelTarget, setDeleteChannelTarget] = useState<YouTubeChannel | null>(null);
  const [deletingChannel, setDeletingChannel] = useState(false);
  const [savingYtId, setSavingYtId] = useState<string | null>(null);
  const [fetchingOEmbed, setFetchingOEmbed] = useState(false);
  const lastFetchedYtIdRef = useRef<string>('');

  // Upload / Add Video Modal State
  const [uploadOpen, setUploadOpen] = useState(false);
  const [inputMode, setInputMode] = useState<'link' | 'file'>('link');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [mediaType, setMediaType] = useState<'video' | 'replay' | 'image'>('video');
  const [mediaUrl, setMediaUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedFilePreview, setSelectedFilePreview] = useState('');
  const [selectedThumbFile, setSelectedThumbFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MediaItem | null>(null);
  const watchTopRef = useRef<HTMLDivElement | null>(null);
  const mediaFileInputRef = useRef<HTMLInputElement | null>(null);

  const cloudSettings = getCloudinarySettings(platformConfig);

  useEffect(() => {
    if (!selectedFile) {
      setSelectedFilePreview('');
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setSelectedFilePreview(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  const load = async () => {
    setLoading(true);
    try {
      const recQ = isStaff
        ? query(collection(db, 'liveRecordings'), limit(40))
        : query(
            collection(db, 'liveRecordings'),
            where('status', '==', 'published'),
            where('replayEnabled', '==', true),
            limit(40)
          );
      const mediaQ = isStaff
        ? query(collection(db, 'mediaItems'), limit(60))
        : query(collection(db, 'mediaItems'), where('isPublic', '==', true), limit(60));
      const ownMediaQ =
        user && !isStaff
          ? query(collection(db, 'mediaItems'), where('artistUid', '==', user.uid), limit(40))
          : null;

      const [recRes, mediaRes, ownRes] = await Promise.allSettled([
        getDocs(recQ),
        getDocs(mediaQ),
        ownMediaQ ? getDocs(ownMediaQ) : Promise.resolve(null),
      ]);
      if (recRes.status === 'fulfilled') {
        setRecordings(
          recRes.value.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<LiveRecording, 'id'>),
          }))
        );
      }
      const mediaMap = new Map<string, MediaItem>();
      if (mediaRes.status === 'fulfilled') {
        mediaRes.value.docs.forEach((d) => {
          mediaMap.set(d.id, { id: d.id, ...(d.data() as Omit<MediaItem, 'id'>) });
        });
      }
      if (ownRes.status === 'fulfilled' && ownRes.value) {
        ownRes.value.docs.forEach((d) => {
          mediaMap.set(d.id, { id: d.id, ...(d.data() as Omit<MediaItem, 'id'>) });
        });
      }
      setItems(Array.from(mediaMap.values()));
    } catch (err) {
      console.error('Media load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [isStaff, user?.uid, lastCompletedMediaAt]);

  // Live debounced YouTube search when user types in search bar
  useEffect(() => {
    const clean = search.trim();
    const timer = window.setTimeout(() => {
      if (clean.length >= 2) {
        void searchYtVideos(clean);
      } else if (clean.length === 0 && ytActiveQuery) {
        const topic = YT_TOPICS.find((t) => t.key === filter);
        void searchYtVideos(topic?.query || '');
      }
    }, 550);
    return () => window.clearTimeout(timer);
  }, [search]);

  // Auto-fetch YouTube video title & thumbnail when pasting a YouTube link in Upload modal
  useEffect(() => {
    if (!uploadOpen || inputMode !== 'link') return;
    const ytId = extractYouTubeId(mediaUrl);
    if (!ytId || ytId === lastFetchedYtIdRef.current) return;
    lastFetchedYtIdRef.current = ytId;
    let cancelled = false;
    setFetchingOEmbed(true);
    fetchYouTubeOEmbed(mediaUrl)
      .then((info) => {
        if (cancelled) return;
        if (!title.trim() && info.title) setTitle(info.title);
        if (!thumbnailUrl.trim() && info.thumbnailUrl) setThumbnailUrl(info.thumbnailUrl);
        if (!description.trim() && info.authorName) {
          setDescription(`Kreator: ${info.authorName}`);
        }
      })
      .catch(() => {
        if (!cancelled && !thumbnailUrl.trim()) {
          setThumbnailUrl(getYouTubeThumb(ytId));
        }
      })
      .finally(() => {
        if (!cancelled) setFetchingOEmbed(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mediaUrl, uploadOpen, inputMode]);

  const allEntries = useMemo<UnifiedVideoEntry[]>(() => {
    const savedYtIds = new Set<string>();
    const fromMedia: UnifiedVideoEntry[] = items.map((m) => {
      const ytId = extractYouTubeId(m.mediaUrl);
      if (ytId) savedYtIds.add(ytId);
      return {
        id: `media_${m.id}`,
        source: 'media',
        title: m.title,
        description: m.description || '',
        creatorUid: m.artistUid,
        creatorName: m.artistName,
        mediaType: m.mediaType,
        mediaUrl: m.mediaUrl || '',
        thumbnailUrl: getPreviewThumbnail(m.mediaUrl, m.thumbnailUrl),
        createdAtMs: m.createdAt?.toMillis?.() || 0,
        youtubeId: ytId || undefined,
        rawMedia: m,
      };
    });

    const fromRecs: UnifiedVideoEntry[] = recordings.map((r) => {
      const ytId = extractYouTubeId(r.videoUrl);
      if (ytId) savedYtIds.add(ytId);
      return {
        id: `rec_${r.id}`,
        source: 'recording',
        title: r.title,
        description: r.description || '',
        creatorUid: r.hostUid,
        creatorName: r.hostName,
        mediaType: 'replay',
        mediaUrl: r.videoUrl || '',
        thumbnailUrl: getPreviewThumbnail(r.videoUrl, r.coverUrl),
        durationSec: r.durationSec,
        createdAtMs: r.createdAt?.toMillis?.() || 0,
        youtubeId: ytId || undefined,
        rawRecording: r,
      };
    });

    const fromYoutube: UnifiedVideoEntry[] = ytSyncedVideos
      .filter((v) => !savedYtIds.has(v.videoId))
      .map((v, idx) => ({
        id: `yt_${v.videoId}`,
        source: 'youtube',
        title: v.title,
        description: v.description || '',
        creatorUid: '',
        creatorName: v.channelTitle || 'Kreator',
        mediaType: 'video',
        mediaUrl: v.watchUrl,
        thumbnailUrl: v.thumbnailUrl || getYouTubeThumb(v.videoId),
        durationText: v.durationText,
        viewsText: v.viewsText,
        publishedText: v.publishedText,
        // Preserve YouTube relevance order cleanly below freshly uploaded local media
        createdAtMs: Date.now() - 86_400_000 - idx * 1000,
        youtubeId: v.videoId,
      }));

    if (ytActiveQuery.trim() && ['music', 'entertainment', 'gaming', 'vlog'].includes(filter)) {
      return [...fromYoutube, ...fromMedia, ...fromRecs];
    }
    if (search.trim().length >= 2) {
      return [...fromYoutube, ...fromMedia, ...fromRecs];
    }

    return [...fromMedia, ...fromRecs, ...fromYoutube].sort(
      (a, b) => b.createdAtMs - a.createdAtMs
    );
  }, [items, recordings, ytSyncedVideos, ytActiveQuery, filter, search]);

  const term = search.trim().toLowerCase();
  const filtered = useMemo(() => {
    return allEntries
      .filter((e) => {
        if (filter === 'all') return true;
        if (['music', 'entertainment', 'gaming', 'vlog'].includes(filter)) {
          return e.source === 'youtube' || Boolean(e.youtubeId);
        }
        if (filter === 'youtube') return Boolean(e.youtubeId || extractYouTubeId(e.mediaUrl));
        return e.mediaType === filter;
      })
      .filter(
        (e) =>
          !term ||
          e.source === 'youtube' ||
          e.title.toLowerCase().includes(term) ||
          e.creatorName.toLowerCase().includes(term) ||
          e.description.toLowerCase().includes(term)
      );
  }, [allEntries, filter, term]);

  const relatedEntries = useMemo(() => {
    if (!activeEntry) return [];
    return allEntries.filter((e) => e.id !== activeEntry.id).slice(0, 12);
  }, [allEntries, activeEntry]);

  const openWatch = (entry: UnifiedVideoEntry) => {
    setActiveEntry(entry);
    window.setTimeout(() => {
      watchTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  };

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setMediaType('video');
    setMediaUrl('');
    setThumbnailUrl('');
    setIsPublic(true);
    setSelectedFile(null);
    setSelectedThumbFile(null);
    setInputMode('link');
    lastFetchedYtIdRef.current = '';
  };

  const handleSaveYouTubeToLibrary = async (entry: UnifiedVideoEntry) => {
    if (!user) {
      await signIn();
      return;
    }
    if (!entry.youtubeId) return;
    setSavingYtId(entry.youtubeId);
    try {
      await addDoc(collection(db, 'mediaItems'), {
        artistUid: user.uid,
        artistName: (profile?.displayName || entry.creatorName || 'Creator').slice(0, 80),
        title: entry.title.slice(0, LIMITS.TITLE_MAX),
        description: (entry.description || `Kreator: ${entry.creatorName}`).slice(0, 500),
        mediaType: 'video',
        mediaUrl: entry.mediaUrl.slice(0, 1000),
        thumbnailUrl: (entry.thumbnailUrl || getYouTubeThumb(entry.youtubeId)).slice(0, 1000),
        isPublic: true,
        createdAt: serverTimestamp(),
      });
      showToast('Video disimpan ke Library DRAEVERSE!', 'success');
      await load();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'mediaItems');
    } finally {
      setSavingYtId(null);
    }
  };

  const handleDeleteYouTubeChannel = async (ch: YouTubeChannel) => {
    setDeletingChannel(true);
    try {
      await removeYtChannel(ch);
      setDeleteChannelTarget(null);
      showToast(`Channel "${ch.channelTitle}" dilepas.`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus channel.', 'error');
    } finally {
      setDeletingChannel(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signIn();
      return;
    }
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      showToast('Judul wajib diisi.', 'error');
      return;
    }

    if (inputMode === 'file') {
      if (!selectedFile) {
        showToast('Pilih file video atau gambar terlebih dahulu.', 'error');
        return;
      }
      if (!cloudSettings.configured) {
        showToast('Cloudinary belum diatur. Atur di Panel Admin atau gunakan tab Link.', 'error');
        return;
      }
    } else {
      if (!mediaUrl.trim() || !isValidHttpUrl(mediaUrl.trim())) {
        showToast('Masukkan link URL video, MP4, atau gambar yang valid (https://...).', 'error');
        return;
      }
    }

    setSubmitting(true);
    enqueueMediaUpload({
      inputMode,
      selectedFile,
      mediaUrl: mediaUrl.trim(),
      selectedThumbFile,
      thumbnailUrl: thumbnailUrl.trim(),
      mediaType,
      title: cleanTitle,
      description: description.trim(),
      isPublic,
    });

    showToast('Mengunggah video di latar belakang — kamu bebas pindah menu.', 'info');
    setSubmitting(false);
    setUploadOpen(false);
    resetForm();
  };

  const handleDeleteMedia = async (item: MediaItem) => {
    if (!user) return;
    if (!isStaff && user.uid !== item.artistUid) return;
    setDeletingId(item.id);
    try {
      await deleteDoc(doc(db, 'mediaItems', item.id));
      if (activeEntry?.id === `media_${item.id}`) setActiveEntry(null);
      showToast('Video berhasil dihapus.', 'info');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `mediaItems/${item.id}`);
    } finally {
      setDeletingId(null);
    }
  };

  const handlePublishReplay = async (rec: LiveRecording) => {
    if (!user || !isStaff) return;
    try {
      await updateDoc(doc(db, 'liveRecordings', rec.id), {
        status: rec.status === 'published' ? 'draft' : 'published',
        publishedByUid: user.uid,
      });
      showToast(
        rec.status === 'published' ? 'Replay dipindahkan ke draf.' : 'Replay dipublikasikan.',
        'success'
      );
      await load();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `liveRecordings/${rec.id}`);
    }
  };

  const handleToggleAvailability = async (rec: LiveRecording) => {
    try {
      await updateDoc(doc(db, 'liveRecordings', rec.id), {
        replayEnabled: !rec.replayEnabled,
      });
      showToast(!rec.replayEnabled ? 'Replay diaktifkan.' : 'Replay dinonaktifkan.', 'info');
      await load();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `liveRecordings/${rec.id}`);
    }
  };

  const activeYtId = activeEntry ? extractYouTubeId(activeEntry.mediaUrl) : null;
  const canDeleteActive =
    activeEntry?.source === 'media' &&
    activeEntry.rawMedia &&
    user &&
    (isStaff || user.uid === activeEntry.rawMedia.artistUid);

  return (
    <div ref={watchTopRef} className="max-w-7xl mx-auto px-4 md:px-6 pt-4 md:pt-6 pb-12 space-y-6 fx-enter">
      {/* Header Toolbar */}
      <div className="liquid-glass-card rounded-[26px] p-5 md:p-6 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#18A96A]">
              {BRAND_INFO.parentCompany} · Video Hub
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0D1612] tracking-[-0.025em] mt-0.5">
              Video &amp; Replay
            </h1>
            <p className="text-xs sm:text-sm text-[#58665F] mt-0.5">
              Tonton video panjang, MV, hiburan, musik, dan replay live resmi.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onNavigate && (
              <div className="ios-segmented flex items-center p-1">
                <button
                  type="button"
                  className="ios-segmented-active px-3.5 py-1.5 text-[12px] font-bold cursor-default"
                >
                  Video
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('shorts')}
                  className="px-3.5 py-1.5 text-[12px] font-semibold text-[#636B67] hover:text-[#0D1612] cursor-pointer"
                >
                  Shorts
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('music')}
                  className="px-3.5 py-1.5 text-[12px] font-semibold text-[#636B67] hover:text-[#0D1612] cursor-pointer"
                >
                  Musik
                </button>
              </div>
            )}
            {isStaff && (
              <button
                type="button"
                onClick={() => {
                  setYtModalInitial('');
                  setYtModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/80 hover:bg-white border border-black/10 text-[#0D1612] text-[12.5px] font-bold shadow-xs cursor-pointer transition-colors"
              >
                <Tv className="w-4 h-4 text-[#18A96A]" />
                Channel Resmi
              </button>
            )}
            <button
              onClick={() => {
                if (!user) void signIn();
                else setUploadOpen(true);
              }}
              className="rpg-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Upload Video
            </button>
          </div>
        </div>

        {/* Connected Official Channels Strip (when pinned by staff) */}
        {ytChannels.length > 0 && (
          <div className="pt-2 border-t border-black/6 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11.5px] font-bold text-[#58665F] inline-flex items-center gap-1.5">
                <Tv className="w-3.5 h-3.5 text-[#18A96A]" />
                Channel Resmi ({ytChannels.length})
              </p>
              <button
                type="button"
                disabled={ytLoadingFeeds || ytLoadingDiscover}
                onClick={() => void refreshYtFeeds(true)}
                className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#18A96A] hover:underline cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${ytLoadingFeeds || ytLoadingDiscover ? 'animate-spin' : ''}`} />
                Segarkan
              </button>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {ytChannels.map((ch) => {
                const canRemove = Boolean(user && (isStaff || user.uid === ch.addedByUid));
                return (
                  <div
                    key={ch.id}
                    className="inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1.5 rounded-full bg-white/80 border border-black/8 shadow-xs shrink-0"
                  >
                    <SafeImage
                      src={ch.avatarUrl}
                      alt={ch.channelTitle}
                      fallbackTitle={ch.channelTitle}
                      className="w-6 h-6 rounded-full object-cover shrink-0"
                    />
                    <a
                      href={ch.channelUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[12px] font-bold text-[#0D1612] hover:text-[#18A96A] truncate max-w-[150px]"
                    >
                      {ch.channelTitle}
                    </a>
                    {canRemove && (
                      <button
                        type="button"
                        onClick={() => setDeleteChannelTarget(ch)}
                        className="p-0.5 rounded-full text-[#8E9C95] hover:text-[#D70015] hover:bg-[#FF3B30]/10 cursor-pointer"
                        aria-label={`Lepas channel ${ch.channelTitle}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {([
              ['all', 'Semua'],
              ['music', 'Musik'],
              ['entertainment', 'Hiburan'],
              ['gaming', 'Gaming'],
              ['vlog', 'Vlog'],
              ['replay', 'Replay Live'],
              ['image', 'Arsip Foto'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => {
                  setFilter(key);
                  const topic = YT_TOPICS.find((t) => t.key === key);
                  if (topic) {
                    setSearch('');
                    void searchYtVideos(topic.query);
                  }
                }}
                className={`px-4 py-1.5 rounded-full text-[12.5px] font-semibold whitespace-nowrap cursor-pointer transition-all inline-flex items-center gap-1.5 ${
                  filter === key
                    ? 'bg-[#0F3D2E] text-white shadow-sm'
                    : 'bg-white/65 border border-black/8 text-[#4B5A53] hover:text-[#0D1612]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void searchYtVideos(search.trim(), true);
            }}
            className="relative w-full md:w-72"
          >
            <Search className="w-4 h-4 text-[#58665F] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari video, musik, kreator..."
              className="ios-search w-full h-10 pl-10 pr-4 rounded-full text-[13px] text-[#0D1612] outline-none"
            />
          </form>
        </div>
      </div>

      {/* YouTube-Style Inline Watch View */}
      {activeEntry && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start fx-enter">
          <div className="lg:col-span-8 space-y-3.5">
            <div className="flex items-center justify-between">
              <button
                onClick={() => setActiveEntry(null)}
                className="liquid-glass inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-[#0F3D2E] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Tutup Pemutar
              </button>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#18A96A]">
                Sedang Diputar
              </span>
            </div>

            <div className="rounded-[26px] overflow-hidden bg-black aspect-video shadow-[0_18px_46px_rgba(11,42,31,0.26)] border border-white/20">
              {activeEntry.mediaType === 'image' ? (
                <SafeImage
                  src={activeEntry.mediaUrl || activeEntry.thumbnailUrl}
                  alt={activeEntry.title}
                  className="w-full h-full object-contain bg-black"
                />
              ) : activeYtId ? (
                <iframe
                  src={getYouTubeEmbedUrl(activeYtId, { autoplay: true })}
                  title={activeEntry.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              ) : activeEntry.mediaUrl ? (
                <video
                  key={activeEntry.id}
                  src={activeEntry.mediaUrl}
                  controls
                  autoPlay
                  playsInline
                  poster={activeEntry.thumbnailUrl || undefined}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-white/75 p-6 text-center">
                  <Film className="w-8 h-8 mb-2 opacity-60" />
                  <p className="text-sm font-semibold">File video belum tersedia.</p>
                </div>
              )}
            </div>

            <div className="liquid-glass-card rounded-[24px] p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0F3D2E]/10 text-[#0F3D2E] text-[10.5px] font-bold uppercase tracking-wide">
                      {activeEntry.mediaType === 'replay'
                        ? 'Replay Live'
                        : activeEntry.mediaType === 'image'
                        ? 'Arsip Foto'
                        : 'Video'}
                    </span>
                    {activeEntry.source === 'youtube' && (activeEntry.viewsText || activeEntry.publishedText) && (
                      <span className="text-[11px] font-semibold text-[#58665F]">
                        {[activeEntry.viewsText, activeEntry.publishedText].filter(Boolean).join(' · ')}
                      </span>
                    )}
                    {activeEntry.rawRecording && (
                      <span className="text-[11px] font-semibold text-[#58665F] capitalize">
                        {activeEntry.rawRecording.status}
                      </span>
                    )}
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold text-[#0D1612] leading-snug">
                    {activeEntry.title}
                  </h2>
                  {activeEntry.creatorUid ? (
                    <button
                      type="button"
                      onClick={() => onNavigate?.('profile', activeEntry.creatorUid)}
                      className="inline-flex items-center gap-2 text-sm font-semibold text-[#18A96A] hover:underline cursor-pointer pt-0.5"
                    >
                      <SafeImage
                        src=""
                        alt={activeEntry.creatorName}
                        fallbackTitle={activeEntry.creatorName}
                        className="w-6 h-6 rounded-full object-cover"
                      />
                      {activeEntry.creatorName}
                    </button>
                  ) : (
                    <p className="inline-flex items-center gap-2 text-sm font-semibold text-[#0F3D2E] pt-0.5">
                      <Play className="w-3.5 h-3.5 text-[#18A96A] fill-current" />
                      {activeEntry.creatorName}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {activeYtId && (
                    <a
                      href={`https://www.youtube.com/watch?v=${activeYtId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="rpg-btn-ghost inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Asli
                    </a>
                  )}
                  {activeEntry.source === 'youtube' && activeEntry.youtubeId && (
                    <button
                      type="button"
                      disabled={savingYtId === activeEntry.youtubeId}
                      onClick={() => void handleSaveYouTubeToLibrary(activeEntry)}
                      className="rpg-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs cursor-pointer disabled:opacity-60"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      {savingYtId === activeEntry.youtubeId ? 'Menyimpan...' : 'Simpan'}
                    </button>
                  )}
                  <button
                    onClick={() => {
                      const shareLink = activeEntry.mediaUrl || window.location.href;
                      navigator.clipboard.writeText(shareLink).catch(() => {});
                      showToast('Link video disalin.', 'success');
                    }}
                    className="rpg-btn-ghost inline-flex items-center gap-1.5 px-3.5 py-2 text-xs cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Bagikan
                  </button>
                  {canDeleteActive && activeEntry.rawMedia && (
                    <button
                      onClick={() => setDeleteTarget(activeEntry.rawMedia!)}
                      disabled={deletingId === activeEntry.rawMedia.id}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#FF3B30]/12 text-[#D70015] hover:bg-[#FF3B30]/20 text-xs font-semibold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus
                    </button>
                  )}
                </div>
              </div>

              {activeEntry.description && (
                <div className="rounded-2xl bg-black/[0.035] p-3.5 text-sm text-[#2A4238] leading-relaxed whitespace-pre-line">
                  {activeEntry.description}
                </div>
              )}

              {activeEntry.rawRecording && (isStaff || user?.uid === activeEntry.rawRecording.hostUid) && (
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-black/8">
                  {isStaff && (
                    <button
                      onClick={() => void handlePublishReplay(activeEntry.rawRecording!)}
                      className="rpg-btn-primary px-4 py-1.5 text-xs cursor-pointer"
                    >
                      {activeEntry.rawRecording.status === 'published' ? 'Tarik ke Draf' : 'Publikasikan'}
                    </button>
                  )}
                  <button
                    onClick={() => void handleToggleAvailability(activeEntry.rawRecording!)}
                    className="rpg-btn-ghost inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs cursor-pointer"
                  >
                    {activeEntry.rawRecording.replayEnabled ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                    {activeEntry.rawRecording.replayEnabled ? 'Nonaktifkan Replay' : 'Aktifkan Replay'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right Sidebar: Related / Up Next */}
          <aside className="lg:col-span-4 space-y-3">
            <h3 className="text-[15px] font-bold text-[#0D1612] px-1">Video Lainnya</h3>
            <div className="space-y-2.5 max-h-[640px] overflow-y-auto pr-1">
              {relatedEntries.length === 0 ? (
                <div className="liquid-glass-card rounded-2xl p-5 text-xs text-[#58665F] text-center">
                  Belum ada video lain.
                </div>
              ) : (
                relatedEntries.map((entry) => {
                  const isYt = Boolean(extractYouTubeId(entry.mediaUrl));
                  return (
                    <button
                      key={entry.id}
                      onClick={() => openWatch(entry)}
                      className="w-full liquid-glass-card rounded-2xl p-2 flex items-start gap-3 text-left hover:scale-[1.01] transition-transform cursor-pointer"
                    >
                      <div className="relative w-32 aspect-video rounded-xl overflow-hidden bg-[#E6F4EC] shrink-0">
                        {entry.thumbnailUrl ? (
                          <SafeImage
                            src={entry.thumbnailUrl}
                            alt={entry.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <RpgArtCard kind="live" compact className="w-full h-full" />
                        )}
                        {entry.durationSec ? (
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-white">
                            {formatDuration(entry.durationSec)}
                          </span>
                        ) : entry.durationText ? (
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-white">
                            {entry.durationText}
                          </span>
                        ) : isYt ? (
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/65 text-[9px] font-bold text-white">
                            HD
                          </span>
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1 py-0.5">
                        <p className="text-[13px] font-bold text-[#0D1612] line-clamp-2 leading-snug">
                          {entry.title}
                        </p>
                        <p className="text-[11.5px] text-[#58665F] truncate mt-1">
                          {entry.creatorName}
                        </p>
                        <p className="text-[10.5px] text-[#18A96A] font-semibold capitalize mt-0.5">
                          {entry.mediaType === 'replay' ? 'Replay Live' : entry.mediaType}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>
        </section>
      )}

      {/* Video Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-lg sm:text-xl font-bold text-[#0D1612] inline-flex items-center gap-2">
            {search.trim()
              ? `Hasil untuk "${search.trim()}"`
              : filter === 'all'
              ? 'Jelajahi Video'
              : filter === 'music'
              ? 'Musik'
              : filter === 'entertainment'
              ? 'Hiburan'
              : filter === 'gaming'
              ? 'Gaming'
              : filter === 'vlog'
              ? 'Vlog'
              : filter === 'youtube'
              ? 'Koleksi Video'
              : filter === 'video'
              ? 'Video Unggahan'
              : filter === 'replay'
              ? 'Replay Siaran Live'
              : 'Arsip Foto'}
            {ytLoadingDiscover && (
              <Loader2 className="w-4 h-4 animate-spin text-[#18A96A]" />
            )}
          </h2>
          <span className="text-xs font-semibold text-[#58665F] tabular-nums">
            {filtered.length} video
          </span>
        </div>

        {(loading && filtered.length === 0) || (ytLoadingDiscover && filtered.length === 0) ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="rounded-[24px] bg-white/50 h-64 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <RpgPanel className="p-10 text-center space-y-3">
            <Film className="w-10 h-10 mx-auto text-[#18A96A]/65" />
            <h3 className="text-lg font-bold text-[#0D1612]">Belum ada video di kategori ini</h3>
            <p className="text-sm text-[#58665F] max-w-md mx-auto">
              Unggah video MP4 atau tempel link video agar komunitas dapat menonton bersama.
            </p>
            <button
              onClick={() => {
                if (!user) void signIn();
                else setUploadOpen(true);
              }}
              className="rpg-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 text-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tambah Video Pertama
            </button>
          </RpgPanel>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((entry) => {
              const isYt = Boolean(extractYouTubeId(entry.mediaUrl));
              const isOwnerOrStaff =
                entry.source === 'media' &&
                entry.rawMedia &&
                user &&
                (isStaff || user.uid === entry.rawMedia.artistUid);

              return (
                <RpgPanel key={entry.id} className="overflow-hidden flex flex-col group">
                  <button
                    type="button"
                    onClick={() => openWatch(entry)}
                    className="relative aspect-video bg-[#0B1D16] w-full overflow-hidden cursor-pointer text-left"
                  >
                    {entry.thumbnailUrl ? (
                      <SafeImage
                        src={entry.thumbnailUrl}
                        alt={entry.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <RpgArtCard
                        kind={entry.mediaType === 'replay' ? 'live' : 'music'}
                        compact
                        className="w-full h-full"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                    {entry.mediaType !== 'image' && (
                      <div className="absolute inset-0 flex items-center justify-center opacity-90 group-hover:opacity-100">
                        <div className="w-12 h-12 rounded-full bg-white/92 text-[#0F3D2E] flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        </div>
                      </div>
                    )}
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                      {entry.mediaType === 'replay' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide shadow-sm bg-[#0F3D2E]/90 text-white">
                          Replay
                        </span>
                      )}
                      {entry.mediaType === 'image' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide shadow-sm bg-white/90 text-[#0F3D2E]">
                          <ImageIcon className="w-3 h-3" /> Foto
                        </span>
                      )}
                      {entry.mediaType === 'video' && !isYt && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide shadow-sm bg-[#18A96A] text-white">
                          Video
                        </span>
                      )}
                    </div>
                    {entry.durationText ? (
                      <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/78 text-[11px] font-mono text-white tabular-nums">
                        {entry.durationText}
                      </span>
                    ) : entry.durationSec ? (
                      <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/78 text-[11px] font-mono text-white tabular-nums">
                        {formatDuration(entry.durationSec)}
                      </span>
                    ) : null}
                  </button>

                  <div className="p-4 flex-1 flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openWatch(entry)}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <h3 className="text-[15px] font-bold text-[#0D1612] line-clamp-2 leading-snug group-hover:text-[#0F3D2E]">
                          {entry.title}
                        </h3>
                      </button>
                      {isOwnerOrStaff && entry.rawMedia && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(entry.rawMedia!)}
                          disabled={deletingId === entry.rawMedia.id}
                          className="p-1.5 rounded-full text-[#8E9C95] hover:text-[#D70015] hover:bg-[#FF3B30]/10 cursor-pointer shrink-0"
                          aria-label="Hapus video"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {entry.creatorUid ? (
                      <button
                        type="button"
                        onClick={() => onNavigate?.('profile', entry.creatorUid)}
                        className="text-xs font-semibold text-[#18A96A] hover:underline text-left w-fit cursor-pointer"
                      >
                        {entry.creatorName}
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-semibold text-[#0F3D2E] truncate max-w-[180px]">
                          {entry.creatorName}
                        </span>
                        {(entry.viewsText || entry.publishedText) && (
                          <span className="text-[11px] text-[#6B7A73] truncate">
                            {[entry.viewsText, entry.publishedText].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </div>
                    )}

                    {entry.description && (
                      <p className="text-xs text-[#58665F] line-clamp-2 leading-relaxed">
                        {entry.description}
                      </p>
                    )}

                    {entry.rawRecording && (isStaff || user?.uid === entry.rawRecording.hostUid) && (
                      <div className="mt-auto pt-2.5 border-t border-black/6 flex flex-wrap items-center gap-2">
                        {isStaff && (
                          <button
                            onClick={() => void handlePublishReplay(entry.rawRecording!)}
                            className="rpg-btn-primary px-3 py-1 text-[11px] cursor-pointer"
                          >
                            {entry.rawRecording.status === 'published' ? 'Tarik' : 'Publikasikan'}
                          </button>
                        )}
                        <button
                          onClick={() => void handleToggleAvailability(entry.rawRecording!)}
                          className="rpg-btn-ghost px-3 py-1 text-[11px] cursor-pointer"
                        >
                          {entry.rawRecording.replayEnabled ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </div>
                    )}
                  </div>
                </RpgPanel>
              );
            })}
          </div>
        )}
      </section>

      {/* TikTok-Style Clean White Upload / Add Video Sheet */}
      {uploadOpen && (() => {
        const previewYtId = extractYouTubeId(mediaUrl);
        const linkPreviewValid = isValidHttpUrl(mediaUrl.trim());
        const hasPreview =
          inputMode === 'file'
            ? Boolean(selectedFilePreview)
            : Boolean(previewYtId || linkPreviewValid);

        return (
          <div
            className="fixed inset-0 z-[90] bg-black/45 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => !submitting && setUploadOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-lg h-[95dvh] sm:h-auto sm:max-h-[92vh] bg-white rounded-t-[32px] sm:rounded-[32px] shadow-2xl flex flex-col overflow-hidden fx-sheet-enter"
            >
              {/* Clean Top Header */}
              <div className="px-4 py-3.5 flex items-center gap-3 border-b border-black/6 shrink-0">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setUploadOpen(false)}
                  className="w-9 h-9 rounded-full bg-[#F4F5F7] hover:bg-[#EAECEF] text-[#0D1612] flex items-center justify-center cursor-pointer transition-colors"
                  aria-label="Kembali"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <h2 className="text-[17px] font-bold text-[#0D1612] flex-1">Upload Video</h2>
                <div className="flex items-center gap-1 p-0.5 rounded-full bg-[#F4F5F7]">
                  <button
                    type="button"
                    onClick={() => setInputMode('link')}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      inputMode === 'link' ? 'bg-white text-[#0D1612] shadow-xs' : 'text-[#6B7280]'
                    }`}
                  >
                    <Link2 className="w-3 h-3" /> Link
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('file')}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      inputMode === 'file' ? 'bg-white text-[#0D1612] shadow-xs' : 'text-[#6B7280]'
                    }`}
                  >
                    <Upload className="w-3 h-3" /> File
                  </button>
                </div>
              </div>

              {/* Scrollable Sheet Body */}
              <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                {/* Large Rounded Top Media Preview Card */}
                <div className="relative rounded-[24px] overflow-hidden bg-[#F4F5F7] h-[220px] sm:h-[240px]">
                  {hasPreview ? (
                    <>
                      {inputMode === 'file' ? (
                        mediaType === 'image' ? (
                          <img
                            src={selectedFilePreview}
                            alt="Pratinjau"
                            className="w-full h-full object-cover bg-black"
                          />
                        ) : (
                          <video
                            src={selectedFilePreview}
                            controls
                            muted
                            playsInline
                            className="w-full h-full object-cover bg-black"
                          />
                        )
                      ) : previewYtId ? (
                        <div className="relative w-full h-full bg-black">
                          <img
                            src={
                              isValidHttpUrl(thumbnailUrl.trim())
                                ? thumbnailUrl.trim()
                                : `https://i.ytimg.com/vi/${previewYtId}/hqdefault.jpg`
                            }
                            alt="Thumbnail Video"
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                            <div className="px-3 py-1.5 rounded-full bg-[#0F3D2E] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg">
                              <Play className="w-4 h-4 fill-current" /> Link Video Terdeteksi
                            </div>
                          </div>
                        </div>
                      ) : mediaType === 'image' ? (
                        <img
                          src={mediaUrl.trim()}
                          alt="Pratinjau"
                          className="w-full h-full object-cover bg-black"
                        />
                      ) : (
                        <video
                          src={mediaUrl.trim()}
                          controls
                          muted
                          playsInline
                          className="w-full h-full object-cover bg-black"
                        />
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (inputMode === 'file') setSelectedFile(null);
                          else setMediaUrl('');
                        }}
                        className="absolute top-2.5 left-2.5 w-8 h-8 rounded-full bg-black/75 text-white flex items-center justify-center shadow-md cursor-pointer hover:bg-black"
                        aria-label="Hapus media"
                      >
                        <X className="w-4 h-4" />
                      </button>

                      {inputMode === 'file' && (
                        <button
                          type="button"
                          onClick={() => mediaFileInputRef.current?.click()}
                          className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-white/88 backdrop-blur-md text-[#0D1612] text-xs font-bold shadow-md cursor-pointer hover:bg-white"
                        >
                          <Plus className="w-3.5 h-3.5" /> Ganti
                        </button>
                      )}
                    </>
                  ) : inputMode === 'file' ? (
                    <button
                      type="button"
                      onClick={() => mediaFileInputRef.current?.click()}
                      className="w-full h-full flex flex-col items-center justify-center text-center p-6 cursor-pointer hover:bg-[#ECEEF2] transition-colors"
                    >
                      <div className="w-12 h-12 rounded-2xl bg-white shadow-sm flex items-center justify-center mb-3">
                        <Upload className="w-5 h-5 text-[#0D1612]" />
                      </div>
                      <p className="text-[14px] font-bold text-[#0D1612]">
                        Pilih file {mediaType === 'image' ? 'gambar' : 'video (MP4 / WebM)'}
                      </p>
                      <p className="text-[12px] text-[#6B7280] mt-1">
                        {cloudSettings.configured
                          ? 'Unggah langsung ke library komunitas'
                          : 'Cloudinary belum diatur · Gunakan tab Link jika perlu'}
                      </p>
                    </button>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-center p-6 space-y-2.5">
                      <div className="w-12 h-12 rounded-2xl bg-white shadow-sm flex items-center justify-center">
                        <Tv className="w-5 h-5 text-[#18A96A]" />
                      </div>
                      <p className="text-[13.5px] font-bold text-[#0D1612]">
                        Tempel Link Video, MP4, atau Foto
                      </p>
                      <input
                        required
                        value={mediaUrl}
                        onChange={(e) => setMediaUrl(e.target.value)}
                        placeholder="https://.../video atau https://.../video.mp4"
                        className="w-full max-w-sm px-4 py-2.5 rounded-2xl bg-white border border-black/10 text-xs font-mono text-[#0D1612] outline-none focus:border-[#0D1612]"
                      />
                      {fetchingOEmbed && (
                        <p className="text-[11px] font-semibold text-[#18A96A] inline-flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Mengambil info video...
                        </p>
                      )}
                      {!extractYouTubeId(mediaUrl) && extractYouTubeChannelRef(mediaUrl) && (
                        <button
                          type="button"
                          onClick={() => {
                            const raw = mediaUrl.trim();
                            setUploadOpen(false);
                            setYtModalInitial(raw);
                            setYtModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0F3D2E] text-white text-[11.5px] font-bold shadow-sm cursor-pointer hover:bg-[#175540]"
                        >
                          <Tv className="w-3.5 h-3.5" />
                          Tambahkan sebagai Channel Resmi
                        </button>
                      )}
                    </div>
                  )}
                  <input
                    ref={mediaFileInputRef}
                    type="file"
                    accept={mediaType === 'image' ? 'image/*' : 'video/*'}
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </div>

                {/* Title Box */}
                <div className="space-y-1.5">
                  <label className="text-[13px] font-semibold text-[#0D1612]">Judul Video</label>
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={LIMITS.TITLE_MAX}
                    placeholder="Contoh: Official MV, Stage Practice, Vlog"
                    className="w-full px-4 py-3 rounded-2xl bg-[#F4F5F7] text-[14px] text-[#0D1612] placeholder:text-[#8E95A0] outline-none focus:ring-2 focus:ring-[#0D1612]/15"
                  />
                </div>

                {/* Description Box */}
                <div className="space-y-1.5">
                  <label className="text-[13px] font-semibold text-[#0D1612]">Cerita / Deskripsi</label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={500}
                    rows={3}
                    placeholder="Tulis keterangan singkat tentang video ini..."
                    className="w-full px-4 py-3 rounded-2xl bg-[#F4F5F7] text-[14px] text-[#0D1612] placeholder:text-[#8E95A0] outline-none resize-none focus:ring-2 focus:ring-[#0D1612]/15"
                  />
                </div>

                {/* Clean Icon Option Rows */}
                <div className="space-y-2.5">
                  <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#F4F5F7]">
                    <Film className="w-4 h-4 text-[#4B5563] shrink-0" />
                    <span className="text-[13px] font-medium text-[#4B5563] w-24 shrink-0">Tipe Media</span>
                    <select
                      value={mediaType}
                      onChange={(e) => setMediaType(e.target.value as 'video' | 'replay' | 'image')}
                      className="flex-1 bg-transparent text-[13.5px] font-semibold text-[#0D1612] outline-none cursor-pointer"
                    >
                      <option value="video">Video</option>
                      <option value="replay">Replay Live</option>
                      <option value="image">Arsip Foto</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#F4F5F7]">
                    <ImageIcon className="w-4 h-4 text-[#4B5563] shrink-0" />
                    <input
                      value={thumbnailUrl}
                      onChange={(e) => setThumbnailUrl(e.target.value)}
                      placeholder="URL thumbnail kustom (opsional)"
                      className="flex-1 bg-transparent text-[12.5px] font-mono text-[#0D1612] placeholder:text-[#8E95A0] outline-none"
                    />
                  </div>

                  {cloudSettings.configured && (
                    <div className="flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#F4F5F7]">
                      <Upload className="w-4 h-4 text-[#4B5563] shrink-0" />
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setSelectedThumbFile(e.target.files?.[0] || null)}
                        className="flex-1 text-[12px] text-[#4B5563] file:mr-2 file:py-1 file:px-3 file:rounded-full file:border-0 file:bg-white file:text-[#0D1612] file:font-semibold cursor-pointer"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[#F4F5F7]">
                    <div className="flex items-center gap-3 min-w-0">
                      <Eye className="w-4 h-4 text-[#4B5563] shrink-0" />
                      <span className="text-[13px] font-medium text-[#0D1612]">Tampilkan untuk publik</span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isPublic}
                      onClick={() => setIsPublic((v) => !v)}
                      className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                        isPublic ? 'bg-[#0D1612]' : 'bg-black/20'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          isPublic ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>

              {/* Sticky Full-Width Publish Button (safe above mobile home bar) */}
              <div className="shrink-0 px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] bg-white border-t border-black/6">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-[52px] rounded-full bg-[#0D1612] hover:bg-[#1B2B24] text-white text-[15px] font-bold shadow-lg active:scale-[0.98] transition-all disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Memulai Unggahan...' : 'Publikasikan Video'}
                </button>
                <p className="text-[11px] text-center text-[#6B7280] mt-2">
                  Unggahan berjalan di latar belakang, kamu bisa langsung pindah menu.
                </p>
              </div>
              </form>
            </div>
          </div>
        );
      })()}

      {ytModalOpen && (
        <ConnectYouTubeModal
          initialInput={ytModalInitial}
          onClose={() => setYtModalOpen(false)}
          onConnected={() => setFilter('youtube')}
        />
      )}

      {deleteChannelTarget && (
        <ConfirmDialog
          title="Lepas Channel Resmi?"
          description={`Channel "${deleteChannelTarget.channelTitle}" akan dilepas dari daftar DRAEVERSE.`}
          confirmLabel="Lepas Channel"
          busy={deletingChannel}
          onConfirm={() => void handleDeleteYouTubeChannel(deleteChannelTarget)}
          onCancel={() => !deletingChannel && setDeleteChannelTarget(null)}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Hapus Video?"
          description={`Video "${deleteTarget.title}" akan dihapus permanen dari DRAEVERSE.`}
          confirmLabel="Hapus Video"
          busy={deletingId === deleteTarget.id}
          onConfirm={() => void handleDeleteMedia(deleteTarget)}
          onCancel={() => !deletingId && setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
