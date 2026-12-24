import { useEffect, useState } from 'react';
import { addDoc, collection, doc, getDocs, limit, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { Radio, X } from 'lucide-react';
import { RpgPanel } from './RpgUi';
import { useToast } from './Toast';
import { useAuth } from '../context/AuthContext';
import { BRAND_INFO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getCloudinarySettings, isValidHttpUrl, uploadToCloudinary } from '../lib/mediaUpload';
import { Community, LIMITS } from '../lib/types';

interface StartLiveModalProps {
  onClose: () => void;
  onCreated: (streamId: string) => void;
}

export function StartLiveModal({ onClose, onCreated }: StartLiveModalProps) {
  const { user, profile, platformConfig, signIn } = useAuth();
  const { showToast } = useToast();
  const cloudinary = getCloudinarySettings(platformConfig);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [communityId, setCommunityId] = useState('');
  const [hostKind, setHostKind] = useState<'artist' | 'group'>('artist');
  const [visibility, setVisibility] = useState<'public' | 'community'>('public');
  const [slowModeSec, setSlowModeSec] = useState(0);
  const [chatEnabled, setChatEnabled] = useState(true);
  const [allowGifts, setAllowGifts] = useState(true);
  const [allowReplay, setAllowReplay] = useState(true);
  const [maxParticipants, setMaxParticipants] = useState(
    platformConfig.maxLiveParticipants || LIMITS.DEFAULT_LIVE_PARTICIPANTS
  );
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverUrlInput, setCoverUrlInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void (async () => {
      try {
        const snap = await getDocs(query(collection(db, 'communities'), where('isPublic', '==', true), limit(20)));
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Community, 'id'>) }));
        setCommunities(list);
        if (list.length > 0 && !communityId) setCommunityId(list[0].id);
      } catch (err) {
        console.error('Communities fetch error:', err);
      }
    })();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signIn();
      return;
    }
    if (!title.trim()) {
      setError('Masukkan judul siaran live.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      let coverUrl = coverUrlInput.trim();
      if (coverFile) {
        if (!cloudinary.configured) {
          setError('Untuk upload file cover, atur Cloudinary gratis di Panel Admin atau tempel Link URL gambar.');
          setSubmitting(false);
          return;
        }
        const up = await uploadToCloudinary(coverFile, 'image', cloudinary);
        coverUrl = up.secureUrl;
      } else if (coverUrl && !isValidHttpUrl(coverUrl)) {
        setError('Link gambar cover harus diawali https:// atau http://.');
        setSubmitting(false);
        return;
      }

      const selectedCommunity = communities.find((c) => c.id === communityId);
      const roomName = `drae_${user.uid.slice(0, 6)}_${Date.now()}`;

      const streamRef = await addDoc(collection(db, 'liveStreams'), {
        hostUid: user.uid,
        hostName: (profile?.displayName || user.displayName || 'Artist').slice(0, 80),
        hostAvatar: profile?.avatarUrl || user.photoURL || '',
        hostKind,
        communityId: selectedCommunity?.id || '',
        communityName: selectedCommunity?.name || '',
        title: title.trim().slice(0, LIMITS.TITLE_MAX),
        description: description.trim().slice(0, 600),
        coverUrl,
        roomName,
        visibility,
        status: 'live',
        layoutMode: 'single',
        maxParticipants: Math.min(8, Math.max(2, maxParticipants)),
        slowModeSec,
        chatEnabled,
        allowGifts,
        allowReplay,
        pinnedMessageId: '',
        pinnedMessageText: '',
        moderatorUids: [],
        viewerCount: 0,
        likesCount: 0,
        createdAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'liveParticipants', `${streamRef.id}_${user.uid}`), {
        streamId: streamRef.id,
        userId: user.uid,
        displayName: (profile?.displayName || user.displayName || 'Host').slice(0, 80),
        avatarUrl: profile?.avatarUrl || user.photoURL || '',
        role: 'host',
        micEnabled: true,
        camEnabled: true,
        status: 'active',
        joinedAt: serverTimestamp(),
      });

      showToast('Siaran live dibuat. Membuka Studio Live...', 'success');
      onCreated(streamRef.id);
      onClose();
    } catch (err) {
      if (err instanceof Error && err.message.includes('storage/')) {
        setError(`Cover upload failed: ${err.message}`);
        setSubmitting(false);
        return;
      }
      handleFirestoreError(err, OperationType.CREATE, 'liveStreams');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] bg-[#0F3D2E]/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <RpgPanel variant="gold" className="w-full sm:max-w-xl max-h-[94dvh] rounded-t-[28px] sm:rounded-[28px] flex flex-col shadow-2xl sm:my-auto overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2EFE7] flex items-center justify-between">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#0E241C]">Mulai Siaran Live</h2>
            <p className="text-xs text-[#5F776D]">
              {BRAND_INFO.parentCompany} · Atur panggung, privasi, chat, dan batas tamu.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full text-[#5F776D] hover:text-[#0E241C] hover:bg-[#EFF7F2] cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] overflow-y-auto space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#0F3D2E] mb-1">
              Judul Live
            </label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={LIMITS.TITLE_MAX}
              placeholder="Sesi Akustik Malam Ini"
              className="rpg-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0F3D2E] mb-1">
                Komunitas
              </label>
              <select
                value={communityId}
                onChange={(e) => setCommunityId(e.target.value)}
                className="rpg-input w-full px-3.5 py-2.5 text-sm"
              >
                <option value="">Umum — {BRAND_INFO.parentCompany}</option>
                {communities.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F3D2E] mb-1">
                Format Siaran
              </label>
              <select
                value={hostKind}
                onChange={(e) => setHostKind(e.target.value as 'artist' | 'group')}
                className="rpg-input w-full px-3.5 py-2.5 text-sm"
              >
                <option value="artist">Solo Artist</option>
                <option value="group">Group / Ensemble</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F3D2E] mb-1">
              Deskripsi
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              maxLength={600}
              placeholder="Ceritakan apa yang akan dibahas atau ditampilkan..."
              className="rpg-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#0F3D2E]">
              Gambar Cover (opsional — gratis via Cloudinary atau Link URL)
            </label>
            <input
              value={coverUrlInput}
              onChange={(e) => setCoverUrlInput(e.target.value)}
              placeholder="Tempel link gambar https://... (opsional)"
              className="rpg-input w-full px-3.5 py-2 text-xs font-mono"
            />
            {cloudinary.configured && (
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setCoverFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-[#5F776D] file:mr-3 file:py-1.5 file:px-3.5 file:rounded-full file:border-0 file:bg-[#E6F4EC] file:text-[#0F3D2E] file:font-semibold cursor-pointer"
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0F3D2E] mb-1">Akses</label>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'public' | 'community')}
                className="rpg-input w-full px-3.5 py-2 text-sm"
              >
                <option value="public">Publik</option>
                <option value="community">Khusus Komunitas</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F3D2E] mb-1">Slow Mode</label>
              <select
                value={slowModeSec}
                onChange={(e) => setSlowModeSec(Number(e.target.value))}
                className="rpg-input w-full px-3.5 py-2 text-sm"
              >
                <option value={0}>Mati</option>
                <option value={5}>5 detik</option>
                <option value={15}>15 detik</option>
                <option value={30}>30 detik</option>
                <option value={60}>60 detik</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F3D2E] mb-1">Maks Tampil</label>
              <select
                value={maxParticipants}
                onChange={(e) => setMaxParticipants(Number(e.target.value))}
                className="rpg-input w-full px-3.5 py-2 text-sm"
              >
                <option value={2}>2 (Split)</option>
                <option value={3}>3 (Trio)</option>
                <option value={4}>4 (Grid)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-5 pt-1 text-sm text-[#2A4238]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={chatEnabled} onChange={(e) => setChatEnabled(e.target.checked)} className="accent-[#0F3D2E]" />
              Live Chat
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={allowGifts} onChange={(e) => setAllowGifts(e.target.checked)} className="accent-[#0F3D2E]" />
              Gift &amp; Reaksi
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={allowReplay} onChange={(e) => setAllowReplay(e.target.checked)} className="accent-[#0F3D2E]" />
              Izinkan Replay
            </label>
          </div>

          {error && (
            <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-2xl p-3">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={onClose} className="rpg-btn-ghost px-4 py-2 text-xs cursor-pointer">
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rpg-btn-gold inline-flex items-center gap-2 px-5 py-2.5 text-xs disabled:opacity-60 cursor-pointer"
            >
              <Radio className="w-4 h-4" />
              {submitting ? 'Membuka Live...' : 'Mulai Live'}
            </button>
          </div>
        </form>
      </RpgPanel>
    </div>
  );
}
