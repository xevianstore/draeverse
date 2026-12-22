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
    <div className="fixed inset-0 z-[75] bg-[#0F3D2E]/40 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <RpgPanel variant="gold" className="w-full max-w-3xl overflow-hidden shadow-2xl my-auto">
        <div className="px-6 py-4 border-b border-[#E2EFE7] flex items-center justify-between">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#0E241C]">Unggah Video Shorts</h2>
            <p className="text-xs text-[#5F776D]">
              {BRAND_INFO.parentCompany} · Gratis tanpa Firebase Storage · Maks {maxDuration} detik
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full text-[#5F776D] hover:text-[#0E241C] hover:bg-[#EFF7F2] cursor-pointer"
            aria-label="Tutup dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toggle Mode Gratis */}
        <div className="px-6 pt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('url');
              setError('');
            }}
            className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
              mode === 'url'
                ? 'bg-[#0F3D2E] text-white border-[#0F3D2E]'
                : 'bg-[#F4FAF6] text-[#5F776D] border-[#DCECE3] hover:text-[#0E241C]'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            Link URL Video
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('cloudinary');
              setError('');
            }}
            className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
              mode === 'cloudinary'
                ? 'bg-[#0F3D2E] text-white border-[#0F3D2E]'
                : 'bg-[#F4FAF6] text-[#5F776D] border-[#DCECE3] hover:text-[#0E241C]'
            }`}
          >
            <Cloud className="w-3.5 h-3.5" />
            Upload File (Cloudinary)
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Kolom Preview */}
          <div className="md:col-span-5 space-y-3">
            {mode === 'cloudinary' ? (
              <label className="block aspect-[9/16] max-h-[380px] mx-auto rounded-3xl border-2 border-dashed border-[#B7DFC9] bg-[#E6F4EC] overflow-hidden relative cursor-pointer hover:border-[#22B976] transition-colors">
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
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-[#5F776D]">
                    <div className="w-12 h-12 rounded-2xl bg-white shadow-sm flex items-center justify-center mb-3">
                      <Upload className="w-5 h-5 text-[#0F3D2E]" />
                    </div>
                    <p className="text-xs font-semibold text-[#0E241C]">Pilih MP4 atau WebM</p>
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
              <div className="aspect-[9/16] max-h-[380px] mx-auto rounded-3xl border border-[#DCECE3] bg-[#E6F4EC] overflow-hidden flex items-center justify-center">
                {activePreview ? (
                  <video
                    src={activePreview}
                    controls
                    muted
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="p-5 text-center text-xs text-[#5F776D] space-y-2">
                    <Video className="w-8 h-8 text-[#0F3D2E]/45 mx-auto" />
                    <p>Tempel link video langsung (.mp4 / .webm) di sebelah kanan untuk melihat preview.</p>
                  </div>
                )}
              </div>
            )}

            {mode === 'cloudinary' && durationSec > 0 && (
              <p className={`text-xs text-center font-mono tabular-nums ${durationSec > maxDuration ? 'text-[#B91C1C]' : 'text-[#0F3D2E]'}`}>
                Durasi: {durationSec}d / {maxDuration}d maks
              </p>
            )}
          </div>

          {/* Kolom Metadata */}
          <div className="md:col-span-7 space-y-3.5">
            {mode === 'url' && (
              <div>
                <label className="block text-xs font-semibold text-[#0F3D2E] mb-1">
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
              <label className="block text-xs font-semibold text-[#0F3D2E] mb-1">Judul</label>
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
              <label className="block text-xs font-semibold text-[#0F3D2E] mb-1">Caption</label>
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
                <label className="block text-xs font-semibold text-[#0F3D2E] mb-1">Kategori</label>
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
                <label className="block text-xs font-semibold text-[#0F3D2E] mb-1">Visibilitas</label>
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
              <label className="block text-xs font-semibold text-[#0F3D2E] mb-1">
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
                <label className="block text-xs font-semibold text-[#0F3D2E] mb-1 inline-flex items-center gap-1">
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
                <label className="block text-xs font-semibold text-[#0F3D2E] mb-1">
                  Thumbnail (opsional)
                </label>
                {mode === 'cloudinary' ? (
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setThumbFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-[#5F776D] file:mr-2 file:py-1.5 file:px-3 file:rounded-full file:border-0 file:bg-[#E6F4EC] file:text-[#0F3D2E] file:font-semibold cursor-pointer"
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
              <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-2xl p-3">
                {error}
              </p>
            )}

            {progress !== null && (
              <div className="space-y-1.5">
                <div className="h-2 rounded-full bg-[#E6F4EC] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#0F3D2E] to-[#22B976] transition-all duration-200"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-xs text-[#0F3D2E] font-mono tabular-nums">Memproses {progress}%</p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rpg-btn-ghost px-4 py-2 text-xs cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={progress !== null || (mode === 'cloudinary' && durationSec > maxDuration)}
                className="rpg-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs disabled:opacity-60 cursor-pointer"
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
