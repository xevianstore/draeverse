import { useRef, useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import {
  ChevronLeft,
  Cloud,
  Eye,
  Hash,
  Image as ImageIcon,
  Link2,
  Music,
  Plus,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import { useToast } from './Toast';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  getCloudinarySettings,
  isValidHttpUrl,
  uploadToCloudinary,
} from '../lib/mediaUpload';
import { LIMITS, SHORT_CATEGORIES, ShortCategory } from '../lib/types';

interface ShortUploadModalProps {
  onClose: () => void;
  onUploaded: (videoId: string) => void;
}

export function ShortUploadModal({ onClose, onUploaded }: ShortUploadModalProps) {
  const { user, profile, platformConfig, signIn } = useAuth();
  const { showToast } = useToast();
  const cloudinary = getCloudinarySettings(platformConfig);

  const [mode, setMode] = useState<'cloudinary' | 'url'>(
    cloudinary.configured ? 'cloudinary' : 'url'
  );
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreview, setVideoPreview] = useState('');
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [durationSec, setDurationSec] = useState(0);
  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [thumbUrlInput, setThumbUrlInput] = useState('');
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [hashtagsRaw, setHashtagsRaw] = useState('');
  const [musicTitle, setMusicTitle] = useState('');
  const [category, setCategory] = useState<ShortCategory>('Artist Moments');
  const [visibility, setVisibility] = useState<'public' | 'community' | 'private'>('public');
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoProbeRef = useRef<HTMLVideoElement | null>(null);

  const maxDuration = platformConfig.maxShortDurationSec || LIMITS.DEFAULT_SHORT_DURATION_SEC;

  const handleSelectVideo = (file: File | null) => {
    setError('');
    if (!file) return;
    if (!['video/mp4', 'video/webm'].includes(file.type)) {
      setError('Pilih file video berformat MP4 atau WebM.');
      return;
    }
    const url = URL.createObjectURL(file);
    setVideoFile(file);
    setVideoPreview(url);

    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => {
      const dur = Math.round(probe.duration || 0);
      setDurationSec(dur);
      if (dur > maxDuration) {
        setError(`Durasi video ${dur} detik, melebihi batas maksimal ${maxDuration} detik.`);
      }
      URL.revokeObjectURL(probe.src);
    };
    probe.src = URL.createObjectURL(file);
  };

  const handleClearMedia = () => {
    setVideoFile(null);
    setVideoPreview('');
    setVideoUrlInput('');
    setDurationSec(0);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signIn();
      return;
    }
    if (!title.trim()) {
      setError('Isi judul video terlebih dahulu.');
      return;
    }

    if (mode === 'cloudinary') {
      if (!videoFile) {
        setError('Pilih file video MP4 atau WebM untuk diunggah.');
        return;
      }
      if (!cloudinary.configured) {
        setError('Cloudinary belum diatur. Atur di Panel Admin atau pindah ke tab Link URL.');
        return;
      }
      if (durationSec > maxDuration) {
        setError(`Video melebihi batas durasi ${maxDuration} detik.`);
        return;
      }
    } else {
      if (!isValidHttpUrl(videoUrlInput)) {
        setError('Masukkan link video valid yang diawali https:// (.mp4 / .webm).');
        return;
      }
      if (thumbUrlInput.trim() && !isValidHttpUrl(thumbUrlInput)) {
        setError('Link thumbnail harus diawali https:// atau http://.');
        return;
      }
    }

    setError('');
    setProgress(5);

    try {
      let finalVideoUrl = '';
      let finalThumbUrl = thumbUrlInput.trim();
      let storagePath = '';
      let finalDuration = Math.max(1, durationSec || 15);

      if (mode === 'cloudinary' && videoFile) {
        const uploaded = await uploadToCloudinary(videoFile, 'video', cloudinary, (pct) => {
          setProgress(Math.round(pct * 0.8) + 5);
        });
        finalVideoUrl = uploaded.secureUrl;
        storagePath = uploaded.publicId ? `cloudinary:${uploaded.publicId}` : '';
        if (uploaded.durationSec) finalDuration = Math.min(maxDuration, Math.max(1, uploaded.durationSec));

        if (thumbFile) {
          const thumbUp = await uploadToCloudinary(thumbFile, 'image', cloudinary);
          finalThumbUrl = thumbUp.secureUrl;
        }
      } else {
        finalVideoUrl = videoUrlInput.trim();
        setProgress(60);
      }

      const hashtags = hashtagsRaw
        .split(/[\s,]+/)
        .map((t) => t.replace(/^#/, '').trim().toLowerCase())
        .filter(Boolean)
        .slice(0, LIMITS.HASHTAGS_MAX);

      setProgress(92);
      const docRef = await addDoc(collection(db, 'shortVideos'), {
        creatorUid: user.uid,
        creatorName: (profile?.displayName || user.displayName || 'Kreator').slice(0, 80),
        creatorHandle: (profile?.username || 'kreator').slice(0, 40),
        creatorAvatar: profile?.avatarUrl || user.photoURL || '',
        communityId: profile?.communityId || '',
        title: title.trim().slice(0, LIMITS.TITLE_MAX),
        caption: caption.trim().slice(0, LIMITS.CAPTION_MAX),
        category,
        hashtags,
        musicTitle: musicTitle.trim().slice(0, 120),
        videoUrl: finalVideoUrl,
        thumbnailUrl: finalThumbUrl,
        storagePath,
        durationSec: finalDuration,
        visibility,
        isTrending: false,
        isFeatured: false,
        likesCount: 0,
        commentsCount: 0,
        bookmarksCount: 0,
        viewsCount: 0,
        createdAt: serverTimestamp(),
      });

      setProgress(100);
      showToast('Short berhasil dipublikasikan!', 'success');
      onUploaded(docRef.id);
      onClose();
    } catch (err) {
      setProgress(null);
      if (err instanceof Error && !err.message.includes('Firestore')) {
        setError(err.message);
        return;
      }
      handleFirestoreError(err, OperationType.CREATE, 'shortVideos');
    }
  };

  const activePreview =
    mode === 'cloudinary' ? videoPreview : isValidHttpUrl(videoUrlInput) ? videoUrlInput.trim() : '';

  return (
    <div className="fixed inset-0 z-[75] bg-black/45 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-lg h-[96dvh] sm:h-auto sm:max-h-[92vh] bg-white rounded-t-[32px] sm:rounded-[32px] shadow-2xl flex flex-col overflow-hidden fx-sheet-enter">
        {/* Clean TikTok / Reference Top Header */}
        <div className="px-4 py-3.5 flex items-center gap-3 border-b border-black/6 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#F4F5F7] hover:bg-[#EAECEF] text-[#0D1612] flex items-center justify-center cursor-pointer transition-colors"
            aria-label="Kembali"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h2 className="text-[17px] font-bold text-[#0D1612] flex-1">Buat Short</h2>
          <div className="flex items-center gap-1 p-0.5 rounded-full bg-[#F4F5F7]">
            <button
              type="button"
              onClick={() => {
                setMode('cloudinary');
                setError('');
              }}
              className={`px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                mode === 'cloudinary' ? 'bg-white text-[#0D1612] shadow-xs' : 'text-[#6B7280]'
              }`}
            >
              <Cloud className="w-3 h-3" /> File
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('url');
                setError('');
              }}
              className={`px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                mode === 'url' ? 'bg-white text-[#0D1612] shadow-xs' : 'text-[#6B7280]'
              }`}
            >
              <Link2 className="w-3 h-3" /> Link
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Large Rounded Media Preview Card (matches image_1233474a) */}
          <div className="relative rounded-[24px] overflow-hidden bg-[#F4F5F7] h-[230px] sm:h-[250px]">
            {activePreview ? (
              <>
                <video
                  ref={videoProbeRef}
                  src={activePreview}
                  controls
                  muted
                  playsInline
                  className="w-full h-full object-cover bg-black"
                />
                <button
                  type="button"
                  onClick={handleClearMedia}
                  className="absolute top-2.5 left-2.5 w-8 h-8 rounded-full bg-black/75 text-white flex items-center justify-center shadow-md cursor-pointer hover:bg-black"
                  aria-label="Hapus media"
                >
                  <X className="w-4 h-4" />
                </button>
                {mode === 'cloudinary' && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-white/88 backdrop-blur-md text-[#0D1612] text-xs font-bold shadow-md cursor-pointer hover:bg-white"
                  >
                    <Plus className="w-3.5 h-3.5" /> Ganti
                  </button>
                )}
              </>
            ) : mode === 'cloudinary' ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-full flex flex-col items-center justify-center text-center p-6 cursor-pointer hover:bg-[#ECEEF2] transition-colors"
              >
                <div className="w-12 h-12 rounded-2xl bg-white shadow-sm flex items-center justify-center mb-3">
                  <Upload className="w-5 h-5 text-[#0D1612]" />
                </div>
                <p className="text-[14px] font-bold text-[#0D1612]">Pilih video vertikal (MP4 / WebM)</p>
                <p className="text-[12px] text-[#6B7280] mt-1">
                  Maksimal {maxDuration} detik
                  {cloudinary.configured ? '' : ' · Atur Cloudinary di Admin'}
                </p>
              </button>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-center p-6 space-y-2.5">
                <div className="w-12 h-12 rounded-2xl bg-white shadow-sm flex items-center justify-center">
                  <Link2 className="w-5 h-5 text-[#0D1612]" />
                </div>
                <p className="text-[13.5px] font-bold text-[#0D1612]">Tempel Link Video MP4 / WebM</p>
                <input
                  required
                  value={videoUrlInput}
                  onChange={(e) => setVideoUrlInput(e.target.value)}
                  placeholder="https://.../video.mp4"
                  className="w-full max-w-sm px-4 py-2.5 rounded-2xl bg-white border border-black/10 text-xs font-mono text-[#0D1612] outline-none focus:border-[#0D1612]"
                />
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/webm"
              onChange={(e) => handleSelectVideo(e.target.files?.[0] || null)}
              className="hidden"
            />
          </div>

          {mode === 'cloudinary' && durationSec > 0 && (
            <p className={`text-[11.5px] font-semibold tabular-nums text-center ${durationSec > maxDuration ? 'text-[#D70015]' : 'text-[#18A96A]'}`}>
              Durasi terdeteksi: {durationSec}d / {maxDuration}d maks
            </p>
          )}

          {/* Title */}
          <div className="space-y-1.5">
            <label className="text-[13px] font-semibold text-[#0D1612]">Judul</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={LIMITS.TITLE_MAX}
              placeholder="Tulis judul singkat yang menarik..."
              className="w-full px-4 py-3 rounded-2xl bg-[#F4F5F7] text-[14px] text-[#0D1612] placeholder:text-[#8E95A0] outline-none focus:ring-2 focus:ring-[#0D1612]/15"
            />
          </div>

          {/* Caption Box (matches clean gray box in reference) */}
          <div className="space-y-1.5">
            <label className="text-[13px] font-semibold text-[#0D1612]">Ada cerita apa di video ini?</label>
            <textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={LIMITS.CAPTION_MAX}
              rows={3}
              placeholder="Tulis deskripsi atau momen di balik video ini..."
              className="w-full px-4 py-3 rounded-2xl bg-[#F4F5F7] text-[14px] text-[#0D1612] placeholder:text-[#8E95A0] outline-none resize-none focus:ring-2 focus:ring-[#0D1612]/15"
            />
          </div>

          {/* Clean TikTok-Style Option Rows */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#F4F5F7]">
              <Tag className="w-4 h-4 text-[#4B5563] shrink-0" />
              <span className="text-[13px] font-medium text-[#4B5563] w-24 shrink-0">Kategori</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ShortCategory)}
                className="flex-1 bg-transparent text-[13.5px] font-semibold text-[#0D1612] outline-none cursor-pointer"
              >
                {SHORT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#F4F5F7]">
              <Eye className="w-4 h-4 text-[#4B5563] shrink-0" />
              <span className="text-[13px] font-medium text-[#4B5563] w-24 shrink-0">Siapa lihat?</span>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'public' | 'community' | 'private')}
                className="flex-1 bg-transparent text-[13.5px] font-semibold text-[#0D1612] outline-none cursor-pointer"
              >
                <option value="public">Semua orang (Publik)</option>
                <option value="community">Khusus Komunitas</option>
                <option value="private">Hanya Saya (Privat)</option>
              </select>
            </div>

            <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#F4F5F7]">
              <Hash className="w-4 h-4 text-[#4B5563] shrink-0" />
              <input
                value={hashtagsRaw}
                onChange={(e) => setHashtagsRaw(e.target.value)}
                placeholder="Tambah hashtag (#musik #dance)"
                className="flex-1 bg-transparent text-[13.5px] text-[#0D1612] placeholder:text-[#8E95A0] outline-none"
              />
            </div>

            <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#F4F5F7]">
              <Music className="w-4 h-4 text-[#4B5563] shrink-0" />
              <input
                value={musicTitle}
                onChange={(e) => setMusicTitle(e.target.value)}
                maxLength={120}
                placeholder="Judul audio / musik (opsional)"
                className="flex-1 bg-transparent text-[13.5px] text-[#0D1612] placeholder:text-[#8E95A0] outline-none"
              />
            </div>

            <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#F4F5F7]">
              <ImageIcon className="w-4 h-4 text-[#4B5563] shrink-0" />
              {mode === 'cloudinary' ? (
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setThumbFile(e.target.files?.[0] || null)}
                  className="flex-1 text-[12px] text-[#4B5563] file:mr-2 file:py-1 file:px-3 file:rounded-full file:border-0 file:bg-white file:text-[#0D1612] file:font-semibold cursor-pointer"
                />
              ) : (
                <input
                  value={thumbUrlInput}
                  onChange={(e) => setThumbUrlInput(e.target.value)}
                  placeholder="URL cover thumbnail (opsional)"
                  className="flex-1 bg-transparent text-[12.5px] font-mono text-[#0D1612] placeholder:text-[#8E95A0] outline-none"
                />
              )}
            </div>
          </div>

          {error && (
            <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-2xl p-3">
              {error}
            </p>
          )}

          {progress !== null && (
            <div className="space-y-1.5">
              <div className="h-2 rounded-full bg-[#F4F5F7] overflow-hidden">
                <div
                  className="h-full bg-[#0D1612] transition-all duration-200"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-xs text-[#0D1612] font-semibold tabular-nums">Mengunggah {progress}%</p>
            </div>
          )}

          {/* Full-width High-Contrast Bottom Publish Button (matches image_1233474a) */}
          <div className="pt-2 pb-1">
            <button
              type="submit"
              disabled={progress !== null || (mode === 'cloudinary' && durationSec > maxDuration)}
              className="w-full h-[52px] rounded-full bg-[#0D1612] hover:bg-[#1B2B24] text-white text-[15px] font-bold shadow-lg active:scale-[0.98] transition-all disabled:opacity-50 cursor-pointer"
            >
              {progress !== null ? 'Mempublikasikan...' : 'Publikasikan Short'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
