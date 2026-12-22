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
    <div className="max-w-4xl mx-auto px-4 md:px-8 pt-8 pb-10 space-y-8 fx-enter">
      <RpgPanel className="p-6 md:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-display tracking-[0.22em] text-[#D8B66E] uppercase">
            {BRAND_INFO.parentCompany} · Chronicles
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F2F7F5] mt-1">
            Official Notices
          </h1>
          <p className="text-sm text-[#98AFA7] mt-1.5">
            Decrees, recital schedules, and announcements from {BRAND_INFO.parentCompany}.
          </p>
        </div>
        {isStaff && (
          <button
            onClick={() => setCreating((v) => !v)}
            className="rpg-btn-gold inline-flex items-center gap-2 px-4 py-2.5 text-xs font-display tracking-wider uppercase cursor-pointer self-start"
          >
            <Plus className="w-4 h-4" /> Post Notice
          </button>
        )}
      </RpgPanel>

      {creating && isStaff && (
        <RpgPanel variant="gold" className="p-6">
          <form onSubmit={handlePublish} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Notice title"
                className="sm:col-span-2 rpg-input px-4 py-2.5 text-sm"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Notice['category'])}
                className="rpg-input px-4 py-2.5 text-sm"
              >
                <option value="Announcement">Announcement</option>
                <option value="Event">Event</option>
                <option value="Release">Release</option>
                <option value="Maintenance">Maintenance</option>
              </select>
            </div>
            <textarea
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={4}
              placeholder="Write the official notice..."
              className="w-full rpg-input px-4 py-2.5 text-sm"
            />
            <div className="flex items-center justify-between gap-4">
              <label className="inline-flex items-center gap-2 text-sm text-[#B7CBC3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(e) => setIsPinned(e.target.checked)}
                  className="accent-[#D8B66E]"
                />
                Pin to top
              </label>
              <div className="flex gap-3">
                <button type="button" onClick={() => setCreating(false)} className="rpg-btn-ghost px-4 py-2 text-xs font-display tracking-wider uppercase cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="rpg-btn-primary px-5 py-2 text-xs font-display tracking-wider uppercase cursor-pointer">
                  Publish
                </button>
              </div>
            </div>
          </form>
        </RpgPanel>
      )}

      {notices.length === 0 ? (
        <RpgPanel className="p-10 text-center text-sm text-[#98AFA7]">
          No notices posted yet.
        </RpgPanel>
      ) : (
        <div className="space-y-4">
          {notices.map((n) => {
            const dt = n.createdAt ? n.createdAt.toDate() : null;
            const day = dt ? String(dt.getDate()).padStart(2, '0') : '--';
            const mon = dt ? dt.toLocaleString('en-US', { month: 'short' }).toUpperCase() : 'NEW';
            return (
              <RpgPanel key={n.id} variant={n.isPinned ? 'gold' : 'emerald'} className="p-5 sm:p-6">
                <div className="flex items-start gap-4">
                  {/* Circular RPG Date Medallion */}
                  <div className="w-14 h-14 rounded-full shrink-0 border border-[#D8B66E]/65 bg-gradient-to-b from-[#112A22] to-[#040B09] flex flex-col items-center justify-center shadow-[0_0_16px_rgba(103,232,184,0.12)]">
                    <span className="font-mono tabular-nums text-base font-bold text-[#F2F7F5] leading-none">
                      {day}
                    </span>
                    <span className="font-display text-[9px] tracking-[0.16em] text-[#D8B66E] mt-1">
                      {mon}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {n.isPinned && (
                        <span className="inline-flex items-center gap-1 text-[#D8B66E] font-display tracking-wider uppercase text-[10px]">
                          <Pin className="w-3 h-3" /> Pinned
                        </span>
                      )}
                      <span className="font-display tracking-[0.14em] uppercase text-[11px] text-[#67E8B8]">
                        {n.category}
                      </span>
                    </div>
                    <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F2F7F5]">{n.title}</h2>
                    <p className="text-sm text-[#B7CBC3] leading-relaxed whitespace-pre-line">{n.body}</p>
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
