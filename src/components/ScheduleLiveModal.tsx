import { useEffect, useState } from 'react';
import { addDoc, collection, getDocs, limit, query, serverTimestamp, Timestamp, where } from 'firebase/firestore';
import { Calendar, X } from 'lucide-react';
import { RpgPanel } from './RpgUi';
import { useToast } from './Toast';
import { useAuth } from '../context/AuthContext';
import { BRAND_INFO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getCloudinarySettings, isValidHttpUrl, uploadToCloudinary } from '../lib/mediaUpload';
import { Community, LIMITS } from '../lib/types';

export function ScheduleLiveModal({
  onClose,
  onScheduled,
}: {
  onClose: () => void;
  onScheduled: () => void;
}) {
  const { user, profile, platformConfig, signIn } = useAuth();
  const { showToast } = useToast();
  const cloudinary = getCloudinarySettings(platformConfig);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [communityId, setCommunityId] = useState('');
  const [dateTime, setDateTime] = useState(() => {
    const d = new Date(Date.now() + 1000 * 60 * 60 * 24);
    d.setMinutes(0, 0, 0);
    return d.toISOString().slice(0, 16);
  });
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverUrlInput, setCoverUrlInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const snap = await getDocs(query(collection(db, 'communities'), where('isPublic', '==', true), limit(20)));
        setCommunities(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Community, 'id'>) })));
      } catch (err) {
        console.error(err);
      }
    })();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signIn();
      return;
    }
    setSubmitting(true);
    try {
      let coverUrl = coverUrlInput.trim();
      if (coverFile && cloudinary.configured) {
        const up = await uploadToCloudinary(coverFile, 'image', cloudinary);
        coverUrl = up.secureUrl;
      } else if (coverUrl && !isValidHttpUrl(coverUrl)) {
        showToast('Link cover harus diawali https:// atau http://.', 'error');
        setSubmitting(false);
        return;
      }
      const comm = communities.find((c) => c.id === communityId);
      const when = new Date(dateTime);
      await addDoc(collection(db, 'scheduledLives'), {
        hostUid: user.uid,
        hostName: (profile?.displayName || user.displayName || 'Artist').slice(0, 80),
        hostAvatar: profile?.avatarUrl || user.photoURL || '',
        communityId: comm?.id || '',
        communityName: comm?.name || BRAND_INFO.parentCompany,
        title: title.trim().slice(0, LIMITS.TITLE_MAX),
        description: description.trim().slice(0, 600),
        coverUrl,
        scheduledAt: Timestamp.fromDate(when),
        reminderCount: 0,
        status: 'upcoming',
        isPublic: true,
        createdAt: serverTimestamp(),
      });
      showToast('Jadwal live berhasil disimpan.', 'success');
      onScheduled();
      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'scheduledLives');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] bg-[#0F3D2E]/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <RpgPanel variant="gold" className="w-full sm:max-w-lg max-h-[94dvh] rounded-t-[28px] sm:rounded-[28px] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2EFE7] flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#0E241C]">Jadwalkan Siaran Live</h2>
            <p className="text-xs text-[#5F776D]">Kalender Event {BRAND_INFO.parentCompany}</p>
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
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Judul acara live"
            className="rpg-input w-full px-3.5 py-2.5 text-sm"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              type="datetime-local"
              value={dateTime}
              onChange={(e) => setDateTime(e.target.value)}
              className="rpg-input w-full px-3.5 py-2.5 text-sm font-mono"
            />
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
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="Deskripsikan siaran yang akan datang..."
            className="rpg-input w-full px-3.5 py-2.5 text-sm"
          />
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#0F3D2E]">
              Gambar Cover (opsional — Link URL atau Cloudinary)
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
          <div className="flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={onClose} className="rpg-btn-ghost px-4 py-2 text-xs cursor-pointer">
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rpg-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs disabled:opacity-60 cursor-pointer"
            >
              <Calendar className="w-4 h-4" />
              {submitting ? 'Menjadwalkan...' : 'Simpan Jadwal'}
            </button>
          </div>
        </form>
      </RpgPanel>
    </div>
  );
}
