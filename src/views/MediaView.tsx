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
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Link2,
  Play,
  Plus,
  Search,
  Share2,
  Trash2,
  Upload,
  X,
  Youtube,
} from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { RpgArtCard, RpgPanel } from '../components/RpgUi';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { BRAND_INFO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  getCloudinarySettings,
  isValidHttpUrl,
  uploadToCloudinary,
} from '../lib/mediaUpload';
import {
  formatDuration,
  LIMITS,
  LiveRecording,
  MediaItem,
  NavRoute,
} from '../lib/types';

function extractYouTubeId(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=)([a-zA-Z0-9_-]{11})/,
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/,
  ];
  for (const re of patterns) {
    const match = trimmed.match(re);
    if (match?.[1]) return match[1];
  }
  return null;
}

function getPreviewThumbnail(mediaUrl?: string, thumbnailUrl?: string): string {
  if (thumbnailUrl && thumbnailUrl.trim()) return thumbnailUrl.trim();
  const ytId = extractYouTubeId(mediaUrl);
  if (ytId) return `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
  return mediaUrl?.trim() || '';
}

interface UnifiedVideoEntry {
  id: string;
  source: 'media' | 'recording';
  title: string;
  description: string;
  creatorUid: string;
  creatorName: string;
  mediaType: 'video' | 'replay' | 'image';
  mediaUrl: string;
  thumbnailUrl: string;
  durationSec?: number;
  createdAtMs: number;
  rawMedia?: MediaItem;
  rawRecording?: LiveRecording;
}

export function MediaView({
  onNavigate,
}: {
  onNavigate?: (route: NavRoute, refId?: string) => void;
}) {
  const { user, profile, isStaff, platformConfig, signIn } = useAuth();
  const { showToast } = useToast();

  const [recordings, setRecordings] = useState<LiveRecording[]>([]);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'video' | 'replay' | 'image'>('all');
  const [activeEntry, setActiveEntry] = useState<UnifiedVideoEntry | null>(null);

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
  const [selectedThumbFile, setSelectedThumbFile] = useState<File | null>(null);
  const [uploadPct, setUploadPct] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const watchTopRef = useRef<HTMLDivElement | null>(null);

  const cloudSettings = getCloudinarySettings(platformConfig);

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

      const [recRes, mediaRes] = await Promise.allSettled([getDocs(recQ), getDocs(mediaQ)]);
      if (recRes.status === 'fulfilled') {
        setRecordings(
          recRes.value.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<LiveRecording, 'id'>),
          }))
        );
      }
      if (mediaRes.status === 'fulfilled') {
        setItems(
          mediaRes.value.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MediaItem, 'id'>),
          }))
        );
      }
    } catch (err) {
      console.error('Media load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [isStaff, user?.uid]);

  const allEntries = useMemo<UnifiedVideoEntry[]>(() => {
    const fromMedia: UnifiedVideoEntry[] = items.map((m) => ({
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
      rawMedia: m,
    }));

    const fromRecs: UnifiedVideoEntry[] = recordings.map((r) => ({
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
      rawRecording: r,
    }));

    return [...fromMedia, ...fromRecs].sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [items, recordings]);

  const term = search.trim().toLowerCase();
  const filtered = useMemo(() => {
    return allEntries
      .filter((e) => filter === 'all' || e.mediaType === filter)
      .filter(
        (e) =>
          !term ||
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
    setUploadPct(0);
    setInputMode('link');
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

    setSubmitting(true);
    try {
      let finalMediaUrl = mediaUrl.trim();
      let finalThumbUrl = thumbnailUrl.trim();

      if (inputMode === 'file') {
        if (!selectedFile) {
          throw new Error('Pilih file video atau gambar terlebih dahulu.');
        }
        const kind = mediaType === 'image' ? 'image' : 'video';
        const uploaded = await uploadToCloudinary(selectedFile, kind, cloudSettings, setUploadPct);
        finalMediaUrl = uploaded.secureUrl;
      } else {
        if (!finalMediaUrl || !isValidHttpUrl(finalMediaUrl)) {
          throw new Error('Masukkan link URL YouTube, MP4, atau gambar yang valid (https://...).');
        }
      }

      if (selectedThumbFile) {
        const thumbRes = await uploadToCloudinary(selectedThumbFile, 'image', cloudSettings);
        finalThumbUrl = thumbRes.secureUrl;
      }

      if (!finalThumbUrl) {
        const ytId = extractYouTubeId(finalMediaUrl);
        if (ytId) {
          finalThumbUrl = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
        }
      }

      await addDoc(collection(db, 'mediaItems'), {
        artistUid: user.uid,
        artistName: (profile?.displayName || user.displayName || 'Creator').slice(0, 80),
        title: cleanTitle.slice(0, LIMITS.TITLE_MAX),
        description: description.trim().slice(0, 500),
        mediaType,
        mediaUrl: finalMediaUrl.slice(0, 1000),
        thumbnailUrl: finalThumbUrl.slice(0, 1000),
        isPublic,
        createdAt: serverTimestamp(),
      });

      showToast('Video berhasil dipublikasikan!', 'success');
      setUploadOpen(false);
      resetForm();
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan video.', 'error');
    } finally {
      setSubmitting(false);
      setUploadPct(0);
    }
  };

  const handleDeleteMedia = async (item: MediaItem) => {
    if (!user) return;
    if (!isStaff && user.uid !== item.artistUid) return;
    setDeletingId(item.id);
    try {
      await deleteDoc(doc(db, 'mediaItems', item.id));
      if (activeEntry?.id === `media_${item.id}`) setActiveEntry(null);
      showToast('Video dihapus.', 'info');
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
              Tonton video panjang, MV, penampilan YouTube, dan replay live resmi.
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
              </div>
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

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {([
              ['all', 'Semua'],
              ['video', 'Video'],
              ['replay', 'Replay Live'],
              ['image', 'Arsip Foto'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={`px-4 py-1.5 rounded-full text-[12.5px] font-semibold whitespace-nowrap cursor-pointer transition-all ${
                  filter === key
                    ? 'bg-[#0F3D2E] text-white shadow-sm'
                    : 'bg-white/65 border border-black/8 text-[#4B5A53] hover:text-[#0D1612]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-[#58665F] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari video, artis, replay..."
              className="ios-search w-full h-10 pl-10 pr-4 rounded-full text-[13px] text-[#0D1612] outline-none"
            />
          </div>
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
                  src={`https://www.youtube.com/embed/${activeYtId}?autoplay=1&rel=0`}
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
                      {activeYtId ? (
                        <>
                          <Youtube className="w-3 h-3 text-[#FF3B30]" /> YouTube
                        </>
                      ) : activeEntry.mediaType === 'replay' ? (
                        'Replay Live'
                      ) : activeEntry.mediaType === 'image' ? (
                        'Arsip Foto'
                      ) : (
                        'Video'
                      )}
                    </span>
                    {activeEntry.rawRecording && (
                      <span className="text-[11px] font-semibold text-[#58665F] capitalize">
                        {activeEntry.rawRecording.status}
                      </span>
                    )}
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold text-[#0D1612] leading-snug">
                    {activeEntry.title}
                  </h2>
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
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                      onClick={() => void handleDeleteMedia(activeEntry.rawMedia!)}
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
                        ) : isYt ? (
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-[#FF3B30] text-[9px] font-bold text-white">
                            YT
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
          <h2 className="text-lg sm:text-xl font-bold text-[#0D1612]">
            {filter === 'all'
              ? 'Jelajahi Video'
              : filter === 'video'
              ? 'Video Unggahan & YouTube'
              : filter === 'replay'
              ? 'Replay Siaran Live'
              : 'Arsip Foto'}
          </h2>
          <span className="text-xs font-semibold text-[#58665F] tabular-nums">
            {filtered.length} item
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="rounded-[24px] bg-white/50 h-64 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <RpgPanel className="p-10 text-center space-y-3">
            <Film className="w-10 h-10 mx-auto text-[#18A96A]/65" />
            <h3 className="text-lg font-bold text-[#0D1612]">Belum ada video di kategori ini</h3>
            <p className="text-sm text-[#58665F] max-w-md mx-auto">
              Unggah video MP4 atau tempel link YouTube agar komunitas dapat menonton bersama seperti YouTube.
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
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide shadow-sm ${
                          isYt
                            ? 'bg-[#FF3B30] text-white'
                            : entry.mediaType === 'replay'
                            ? 'bg-[#0F3D2E]/90 text-white'
                            : entry.mediaType === 'image'
                            ? 'bg-white/90 text-[#0F3D2E]'
                            : 'bg-[#18A96A] text-white'
                        }`}
                      >
                        {isYt ? (
                          <>
                            <Youtube className="w-3 h-3" /> YouTube
                          </>
                        ) : entry.mediaType === 'replay' ? (
                          'Replay'
                        ) : entry.mediaType === 'image' ? (
                          <>
                            <ImageIcon className="w-3 h-3" /> Foto
                          </>
                        ) : (
                          'Video'
                        )}
                      </span>
                    </div>
                    {entry.durationSec ? (
                      <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/75 text-[11px] font-mono text-white tabular-nums">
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
                          onClick={() => void handleDeleteMedia(entry.rawMedia!)}
                          disabled={deletingId === entry.rawMedia.id}
                          className="p-1.5 rounded-full text-[#8E9C95] hover:text-[#D70015] hover:bg-[#FF3B30]/10 cursor-pointer shrink-0"
                          aria-label="Hapus video"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigate?.('profile', entry.creatorUid)}
                      className="text-xs font-semibold text-[#18A96A] hover:underline text-left w-fit cursor-pointer"
                    >
                      {entry.creatorName}
                    </button>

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

      {/* Liquid Glass Upload / Add Video Modal */}
      {uploadOpen && (
        <div
          className="fixed inset-0 z-[75] bg-black/32 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => !submitting && setUploadOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full max-w-lg rounded-[30px] p-6 space-y-5 max-h-[90vh] overflow-y-auto fx-enter"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-[#0D1612]">Upload Video Baru</h2>
                <p className="text-xs text-[#58665F]">Tempel link YouTube/MP4 atau unggah file langsung.</p>
              </div>
              <button
                type="button"
                onClick={() => !submitting && setUploadOpen(false)}
                className="liquid-glass-circle w-8 h-8 rounded-full flex items-center justify-center text-[#4B5A53] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="ios-segmented grid grid-cols-2 p-1">
                <button
                  type="button"
                  onClick={() => setInputMode('link')}
                  className={`py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    inputMode === 'link' ? 'ios-segmented-active' : 'text-[#58665F]'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Link YouTube / URL
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('file')}
                  className={`py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    inputMode === 'file' ? 'ios-segmented-active' : 'text-[#58665F]'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload File
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#0D1612]">Judul Video</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={LIMITS.TITLE_MAX}
                  placeholder="Contoh: Official MV, Stage Practice, Vlog"
                  className="rpg-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                {([
                  ['video', 'Video'],
                  ['replay', 'Replay'],
                  ['image', 'Arsip Foto'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMediaType(key)}
                    className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-all ${
                      mediaType === key
                        ? 'bg-[#0F3D2E] text-white border-[#0F3D2E]'
                        : 'bg-white/70 text-[#4B5A53] border-black/8'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {inputMode === 'link' ? (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#0D1612]">
                    URL YouTube / MP4 / Gambar
                  </label>
                  <input
                    required
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="https://youtube.com/watch?v=... atau https://.../video.mp4"
                    className="rpg-input w-full px-3.5 py-2.5 text-xs font-mono"
                  />
                  {extractYouTubeId(mediaUrl) && (
                    <div className="flex items-center gap-2 p-2 rounded-xl bg-[#FF3B30]/8 border border-[#FF3B30]/20 text-[11.5px] font-semibold text-[#B42318]">
                      <Youtube className="w-4 h-4 shrink-0" />
                      Link YouTube terdeteksi! Thumbnail otomatis dipakai.
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-[#0D1612]">
                    Pilih File {mediaType === 'image' ? 'Gambar' : 'Video (MP4/WebM)'}
                  </label>
                  <input
                    type="file"
                    accept={mediaType === 'image' ? 'image/*' : 'video/*'}
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                    className="rpg-input w-full px-3 py-2 text-xs"
                  />
                  {!cloudSettings.configured && (
                    <p className="text-[11px] text-[#B45309]">
                      Cloudinary belum diatur di Panel Admin. Gunakan tab Link YouTube / URL jika ingin langsung posting.
                    </p>
                  )}
                  {submitting && uploadPct > 0 && (
                    <div className="h-2 rounded-full bg-black/8 overflow-hidden">
                      <div
                        className="h-full bg-[#18A96A] transition-all"
                        style={{ width: `${uploadPct}%` }}
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#0D1612]">
                  Thumbnail Kustom (opsional)
                </label>
                <input
                  value={thumbnailUrl}
                  onChange={(e) => setThumbnailUrl(e.target.value)}
                  placeholder="https://.../thumbnail.jpg"
                  className="rpg-input w-full px-3.5 py-2 text-xs font-mono"
                />
                {cloudSettings.configured && (
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setSelectedThumbFile(e.target.files?.[0] || null)}
                    className="rpg-input w-full px-3 py-1.5 text-[11px]"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#0D1612]">Deskripsi</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder="Tulis keterangan singkat tentang video ini..."
                  className="rpg-input w-full px-3.5 py-2.5 text-sm resize-none"
                />
              </div>

              <label className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-black/[0.03] cursor-pointer">
                <span className="text-xs font-semibold text-[#0D1612]">Tampilkan untuk publik</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isPublic}
                  onClick={() => setIsPublic((v) => !v)}
                  className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer ${
                    isPublic ? 'bg-[#18A96A]' : 'bg-black/20'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      isPublic ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setUploadOpen(false)}
                  className="rpg-btn-ghost px-4 py-2 text-xs cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rpg-btn-primary px-5 py-2 text-xs cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Mengunggah...' : 'Publikasikan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
