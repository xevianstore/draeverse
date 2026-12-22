import { useEffect, useState } from 'react';
import { addDoc, collection, getDocs, limit, query, serverTimestamp, where } from 'firebase/firestore';
import { Pin, Plus } from 'lucide-react';
import { RpgPanel } from '../components/RpgUi';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { BRAND_INFO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { Notice } from '../lib/types';

export function NoticesView() {
  const { user, isStaff } = useAuth();
  const { showToast } = useToast();
  const [notices, setNotices] = useState<Notice[]>([]);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<Notice['category']>('Announcement');
  const [isPinned, setIsPinned] = useState(false);

  const load = async () => {
    try {
      const snap = await getDocs(query(collection(db, 'notices'), where('isPublic', '==', true), limit(30)));
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Notice, 'id'>) }))
        .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
      setNotices(list);
    } catch (err) {
      console.error('Notices load error:', err);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isStaff) return;
    try {
      await addDoc(collection(db, 'notices'), {
        title: title.trim().slice(0, 140),
        body: body.trim().slice(0, 2000),
        category,
        authorUid: user.uid,
        isPinned,
        isPublic: true,
        createdAt: serverTimestamp(),
      });
      showToast('Notice published.', 'success');
      setTitle('');
      setBody('');
      setIsPinned(false);
      setCreating(false);
      await load();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'notices');
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 md:px-8 pt-6 pb-10 space-y-6 fx-enter">
      <div className="rounded-3xl bg-white border border-[#E2EFE7] p-6 md:p-7 shadow-[0_6px_24px_rgba(15,61,46,0.05)] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#1AA266]">
            {BRAND_INFO.parentCompany} · Informasi
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0E241C] mt-1">
            Pengumuman Resmi
          </h1>
          <p className="text-sm text-[#5F776D] mt-1">
            Jadwal acara, rilis terbaru, dan pengumuman resmi dari {BRAND_INFO.parentCompany}.
          </p>
        </div>
        {isStaff && (
          <button
            onClick={() => setCreating((v) => !v)}
            className="rpg-btn-gold inline-flex items-center gap-2 px-4 py-2.5 text-xs cursor-pointer self-start"
          >
            <Plus className="w-4 h-4" /> Buat Pengumuman
          </button>
        )}
      </div>

      {creating && isStaff && (
        <RpgPanel variant="gold" className="p-6">
          <form onSubmit={handlePublish} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Judul pengumuman"
                className="sm:col-span-2 rpg-input px-4 py-2.5 text-sm"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Notice['category'])}
                className="rpg-input px-4 py-2.5 text-sm"
              >
                <option value="Announcement">Pengumuman</option>
                <option value="Event">Event</option>
                <option value="Release">Rilis</option>
                <option value="Maintenance">Maintenance</option>
              </select>
            </div>
            <textarea
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={4}
              placeholder="Tulis isi pengumuman resmi..."
              className="w-full rpg-input px-4 py-2.5 text-sm"
            />
            <div className="flex items-center justify-between gap-4">
              <label className="inline-flex items-center gap-2 text-sm text-[#2A4238] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(e) => setIsPinned(e.target.checked)}
                  className="accent-[#0F3D2E]"
                />
                Sematkan di atas
              </label>
              <div className="flex gap-2.5">
                <button type="button" onClick={() => setCreating(false)} className="rpg-btn-ghost px-4 py-2 text-xs cursor-pointer">
                  Batal
                </button>
                <button type="submit" className="rpg-btn-primary px-5 py-2 text-xs cursor-pointer">
                  Publikasikan
                </button>
              </div>
            </div>
          </form>
        </RpgPanel>
      )}

      {notices.length === 0 ? (
        <RpgPanel className="p-10 text-center text-sm text-[#5F776D]">
          Belum ada pengumuman yang dipublikasikan.
        </RpgPanel>
      ) : (
        <div className="space-y-4">
          {notices.map((n) => {
            const dt = n.createdAt ? n.createdAt.toDate() : null;
            const day = dt ? String(dt.getDate()).padStart(2, '0') : '--';
            const mon = dt ? dt.toLocaleString('id-ID', { month: 'short' }).toUpperCase() : 'BARU';
            return (
              <RpgPanel key={n.id} variant={n.isPinned ? 'gold' : 'emerald'} className="p-5 sm:p-6">
                <div className="flex items-start gap-4">
                  <div className="w-14 h-14 rounded-2xl shrink-0 bg-[#E6F4EC] border border-[#CDE6D8] flex flex-col items-center justify-center">
                    <span className="font-mono tabular-nums text-lg font-bold text-[#0F3D2E] leading-none">
                      {day}
                    </span>
                    <span className="text-[10px] font-bold text-[#1AA266] mt-0.5">
                      {mon}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {n.isPinned && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0F3D2E] text-white font-semibold text-[10px]">
                          <Pin className="w-2.5 h-2.5" /> Disematkan
                        </span>
                      )}
                      <span className="text-xs font-semibold text-[#1AA266]">
                        {n.category}
                      </span>
                    </div>
                    <h2 className="text-lg sm:text-xl font-bold text-[#0E241C]">{n.title}</h2>
                    <p className="text-sm text-[#486157] leading-relaxed whitespace-pre-line">{n.body}</p>
                  </div>
                </div>
              </RpgPanel>
            );
          })}
        </div>
      )}
    </div>
  );
}
