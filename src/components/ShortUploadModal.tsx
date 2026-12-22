import { useRef, useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { Cloud, Link2, Music, Upload, Video, X } from 'lucide-react';
import { RpgPanel } from './RpgUi';
import { useToast } from './Toast';
import { useAuth } from '../context/AuthContext';
import { BRAND_INFO } from '../lib/assets';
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
        setError('Masukkan link video valid yang diawali https:// (misal link .mp4 / .webm / Cloudinary).');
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

  const activePreview = mode === 'cloudinary' ? videoPreview : isValidHttpUrl(videoUrlInput) ? videoUrlInput.trim() : '';

  return (
    <div className="fixed inset-0 z-[75] bg-[#020605]/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <RpgPanel variant="gold" className="w-full max-w-3xl overflow-hidden shadow-2xl my-auto">
        <div className="px-6 py-4 border-b border-[#D8B66E]/35 flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F2F7F5]">Unggah Video Shorts</h2>
            <p className="text-xs text-[#98AFA7]">
              {BRAND_INFO.parentCompany} · Gratis tanpa Firebase Storage · Maks {maxDuration} detik
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-[#98AFA7] hover:text-[#F2F7F5] hover:bg-[#10261E] cursor-pointer"
            aria-label="Tutup dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toggle Mode Gratis */}
        <div className="px-6 pt-4 flex gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('url');
              setError('');
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
              mode === 'url'
                ? 'bg-[#143328] text-[#67E8B8] border-[#67E8B8]/50'
                : 'bg-[#081511] text-[#98AFA7] border-[#1F4437]/50 hover:text-[#F2F7F5]'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            Link URL Video (Gratis Langsung)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('cloudinary');
              setError('');
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
              mode === 'cloudinary'
                ? 'bg-[#143328] text-[#67E8B8] border-[#67E8B8]/50'
                : 'bg-[#081511] text-[#98AFA7] border-[#1F4437]/50 hover:text-[#F2F7F5]'
            }`}
          >
            <Cloud className="w-3.5 h-3.5" />
            Upload File (Cloudinary Gratis)
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Kolom Preview */}
          <div className="md:col-span-5 space-y-3">
            {mode === 'cloudinary' ? (
              <label className="block aspect-[9/16] max-h-[380px] mx-auto rounded-xl border border-dashed border-[#D8B66E]/70 bg-[#050D0A] overflow-hidden relative cursor-pointer hover:border-[#67E8B8] transition-colors">
                {videoPreview ? (
                  <video
                    ref={videoProbeRef}
                    src={videoPreview}
                    controls
                    muted
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-[#98AFA7]">
                    <div className="w-12 h-12 rounded-full border border-[#67E8B8]/50 bg-[#0C261D] flex items-center justify-center mb-3">
                      <Upload className="w-5 h-5 text-[#67E8B8]" />
                    </div>
                    <p className="text-xs font-semibold text-[#F2F7F5]">Pilih MP4 atau WebM</p>
                    <p className="text-[11px] mt-1">
                      {cloudinary.configured
                        ? `Terhubung ke Cloudinary (${cloudinary.cloudName})`
                        : 'Atur Cloudinary di Panel Admin terlebih dahulu'}
                    </p>
                  </div>
                )}
                <input
                  type="file"
                  accept="video/mp4,video/webm"
                  onChange={(e) => handleSelectVideo(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            ) : (
              <div className="aspect-[9/16] max-h-[380px] mx-auto rounded-xl border border-[#34705B]/60 bg-[#050D0A] overflow-hidden flex items-center justify-center">
                {activePreview ? (
                  <video
                    src={activePreview}
                    controls
                    muted
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="p-5 text-center text-xs text-[#98AFA7] space-y-2">
                    <Video className="w-8 h-8 text-[#67E8B8]/60 mx-auto" />
                    <p>Tempel link video langsung (`.mp4` / `.webm`) di sebelah kanan untuk melihat preview.</p>
                  </div>
                )}
              </div>
            )}

            {mode === 'cloudinary' && durationSec > 0 && (
              <p className={`text-xs text-center font-mono tabular-nums ${durationSec > maxDuration ? 'text-[#FCA5A5]' : 'text-[#67E8B8]'}`}>
                Durasi: {durationSec}d / {maxDuration}d maks
              </p>
            )}
          </div>

          {/* Kolom Metadata */}
          <div className="md:col-span-7 space-y-3.5">
            {mode === 'url' && (
              <div>
                <label className="block text-[11px] font-semibold text-[#D8B66E] mb-1">
                  Link URL Video (.mp4 / .webm)
                </label>
                <input
                  required
                  value={videoUrlInput}
                  onChange={(e) => setVideoUrlInput(e.target.value)}
                  placeholder="https://res.cloudinary.com/.../video.mp4"
                  className="rpg-input w-full px-3.5 py-2 text-xs font-mono"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-[#D8B66E] mb-1">Judul</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={LIMITS.TITLE_MAX}
                placeholder="Latihan akustik malam ini"
                className="rpg-input w-full px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#D8B66E] mb-1">Caption</label>
              <textarea
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                maxLength={LIMITS.CAPTION_MAX}
                rows={2}
                placeholder="Ceritakan momen singkat di balik video ini..."
                className="rpg-input w-full px-3.5 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#D8B66E] mb-1">Kategori</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ShortCategory)}
                  className="rpg-input w-full px-3 py-2 text-sm"
                >
                  {SHORT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#D8B66E] mb-1">Visibilitas</label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as 'public' | 'community' | 'private')}
                  className="rpg-input w-full px-3 py-2 text-sm"
                >
                  <option value="public">Publik</option>
                  <option value="community">Khusus Komunitas</option>
                  <option value="private">Privat</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#D8B66E] mb-1">
                Hashtag (pisahkan dengan spasi atau koma)
              </label>
              <input
                value={hashtagsRaw}
                onChange={(e) => setHashtagsRaw(e.target.value)}
                placeholder="#vocalcover #draeverse #draevensent"
                className="rpg-input w-full px-3.5 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#D8B66E] mb-1 inline-flex items-center gap-1">
                  <Music className="w-3 h-3" /> Judul Audio
                </label>
                <input
                  value={musicTitle}
                  onChange={(e) => setMusicTitle(e.target.value)}
                  maxLength={120}
                  placeholder="Suara Asli"
                  className="rpg-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#D8B66E] mb-1">
                  Thumbnail (opsional)
                </label>
                {mode === 'cloudinary' ? (
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setThumbFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-[#98AFA7] file:mr-2 file:py-1.5 file:px-3 file:rounded file:border file:border-[#67E8B8]/40 file:bg-[#0D2B20] file:text-[#67E8B8] file:font-medium cursor-pointer"
                  />
                ) : (
                  <input
                    value={thumbUrlInput}
                    onChange={(e) => setThumbUrlInput(e.target.value)}
                    placeholder="https://...gambar.jpg"
                    className="rpg-input w-full px-3 py-2 text-xs font-mono"
                  />
                )}
              </div>
            </div>

            {error && (
              <p className="text-xs text-[#FCA5A5] bg-[#2C1012] border border-[#F87171]/50 rounded-lg p-3">
                {error}
              </p>
            )}

            {progress !== null && (
              <div className="space-y-1.5">
                <div className="h-2 rounded-full bg-[#0A1F18] border border-[#34705B]/45 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#38C693] to-[#D8B66E] transition-all duration-200"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-xs text-[#67E8B8] font-mono tabular-nums">Memproses {progress}%</p>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rpg-btn-ghost px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={progress !== null || (mode === 'cloudinary' && durationSec > maxDuration)}
                className="rpg-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                <Video className="w-4 h-4" />
                {progress !== null ? 'Menyimpan...' : 'Publikasikan'}
              </button>
            </div>
          </div>
        </form>
      </RpgPanel>
    </div>
  );
}
