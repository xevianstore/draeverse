import { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Plus, Trash2, Users } from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { RpgArtCard, RpgPanel } from '../components/RpgUi';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { BRAND_INFO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { Community, formatCount } from '../lib/types';

const FAKE_COMMUNITY_IDS = ['emerald-conservatory', 'ivory-pavilion', 'gilded-lyre'];

export function CommunitiesView() {
  const { user, isStaff, isAdmin, profile, signIn, updateProfileFields } = useAuth();
  const { showToast } = useToast();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [crestType, setCrestType] = useState<Community['crestType']>('emerald');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = async () => {
    try {
      const snap = await getDocs(
        query(collection(db, 'communities'), where('isPublic', '==', true), limit(24))
      );
      setCommunities(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Community, 'id'>) })));
    } catch (err) {
      console.error('Communities error:', err);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const fakeCommunities = isAdmin
    ? communities.filter((c) => FAKE_COMMUNITY_IDS.includes(c.id))
    : [];

  const handleDeleteCommunity = async (community: Community) => {
    if (!user || !isAdmin) return;
    setDeletingId(community.id);
    try {
      await deleteDoc(doc(db, 'communities', community.id));
      showToast(`Komunitas "${community.name}" dihapus.`, 'info');
      await load();
    } catch (err) {
      console.error('Delete community error:', err);
      showToast(err instanceof Error ? err.message : 'Gagal menghapus komunitas.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteFakeCommunities = async () => {
    if (!user || !isAdmin || fakeCommunities.length === 0) return;
    setDeletingId('bulk-fake');
    try {
      await Promise.all(fakeCommunities.map((c) => deleteDoc(doc(db, 'communities', c.id))));
      showToast('Komunitas palsu bawaan berhasil dihapus.', 'success');
      await load();
    } catch (err) {
      console.error('Bulk delete fake communities error:', err);
      showToast(err instanceof Error ? err.message : 'Gagal menghapus komunitas palsu.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleJoin = async (community: Community) => {
    if (!user) {
      await signIn();
      return;
    }
    try {
      await updateProfileFields({ communityId: community.id });
      await updateDoc(doc(db, 'communities', community.id), { memberCount: increment(1) });
      setCommunities((prev) =>
        prev.map((c) => (c.id === community.id ? { ...c, memberCount: c.memberCount + 1 } : c))
      );
      showToast(`Bergabung ke ${community.name}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `communities/${community.id}`);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isStaff) return;
    const slug = name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);
    if (slug.length < 2) return;
    try {
      await addDoc(collection(db, 'communities'), {
        name: name.trim().slice(0, 80),
        slug,
        description: description.trim().slice(0, 600),
        crestType,
        bannerUrl: '',
        memberCount: 1,
        isFeatured: false,
        isPublic: true,
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
      });
      showToast('Komunitas dibuat.', 'success');
      setCreating(false);
      setName('');
      setDescription('');
      await load();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'communities');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-8 pt-6 pb-10 space-y-6 fx-enter">
      <div className="liquid-glass-card rounded-[26px] p-6 md:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#1AA266]">
            {BRAND_INFO.parentCompany} · Komunitas
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0E241C] mt-1">
            Komunitas Resmi Artis
          </h1>
          <p className="text-sm text-[#5F776D] mt-1">
            Bergabung ke komunitas favoritmu untuk Shorts eksklusif dan siaran live khusus anggota.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {fakeCommunities.length > 0 && (
            <button
              onClick={() => void handleDeleteFakeCommunities()}
              disabled={deletingId === 'bulk-fake'}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-[#FF3B30]/12 text-[#D70015] hover:bg-[#FF3B30]/20 text-xs font-semibold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {deletingId === 'bulk-fake'
                ? 'Menghapus...'
                : `Hapus ${fakeCommunities.length} Komunitas Palsu`}
            </button>
          )}
          {isStaff && (
            <button
              onClick={() => setCreating((v) => !v)}
              className="rpg-btn-gold inline-flex items-center gap-2 px-4 py-2.5 text-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Komunitas Baru
            </button>
          )}
        </div>
      </div>

      {creating && isStaff && (
        <RpgPanel variant="gold" className="p-6">
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama komunitas"
              className="rpg-input px-4 py-2.5 text-sm"
            />
            <select
              value={crestType}
              onChange={(e) => setCrestType(e.target.value as Community['crestType'])}
              className="rpg-input px-4 py-2.5 text-sm"
            >
              <option value="emerald">Tema Emerald</option>
              <option value="botanical">Tema Botanical</option>
              <option value="gold">Tema Gold</option>
              <option value="music">Tema Music</option>
              <option value="celestial">Tema Celestial</option>
            </select>
            <textarea
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Deskripsi singkat komunitas..."
              className="md:col-span-2 rpg-input px-4 py-2.5 text-sm"
            />
            <div className="md:col-span-2 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="rpg-btn-ghost px-4 py-2 text-xs cursor-pointer"
              >
                Batal
              </button>
              <button type="submit" className="rpg-btn-primary px-5 py-2 text-xs cursor-pointer">
                Buat Komunitas
              </button>
            </div>
          </form>
        </RpgPanel>
      )}

      {communities.length === 0 ? (
        <RpgPanel className="p-10 text-center space-y-3">
          <Users className="w-10 h-10 mx-auto text-[#18A96A]/65" />
          <p className="text-lg font-bold text-[#0E241C]">Belum Ada Komunitas</p>
          <p className="text-sm text-[#5F776D]">
            {isStaff
              ? 'Klik tombol "Komunitas Baru" untuk menambahkan komunitas resmi pertama.'
              : 'Komunitas resmi akan tampil di sini setelah ditambahkan oleh admin atau staf.'}
          </p>
        </RpgPanel>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {communities.map((c) => {
            const joined = profile?.communityId === c.id;
            return (
              <RpgPanel
                key={c.id}
                variant={joined ? 'gold' : 'emerald'}
                className="overflow-hidden flex flex-col"
              >
                <div className="relative h-44 bg-[#E6F4EC]">
                  {c.bannerUrl ? (
                    <SafeImage
                      src={c.bannerUrl}
                      alt={c.name}
                      className="w-full h-full object-cover"
                      fallbackTitle={c.name}
                    />
                  ) : (
                    <RpgArtCard
                      kind={c.crestType}
                      title={c.name}
                      subtitle={c.crestType}
                      className="w-full h-full"
                    />
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={deletingId === c.id}
                      onClick={() => void handleDeleteCommunity(c)}
                      className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-white/90 backdrop-blur-md text-[#D70015] flex items-center justify-center shadow-sm hover:bg-white cursor-pointer"
                      aria-label={`Hapus ${c.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-semibold text-[#1AA266] capitalize mb-1">
                      {c.crestType}
                    </p>
                    <h2 className="text-xl font-bold text-[#0E241C]">{c.name}</h2>
                    <p className="text-sm text-[#5F776D] mt-1.5 leading-relaxed">{c.description}</p>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-[#E2EFE7]">
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#5F776D] font-mono tabular-nums">
                      <Users className="w-3.5 h-3.5 text-[#1AA266]" />
                      {formatCount(c.memberCount)} anggota
                    </span>
                    <button
                      onClick={() => void handleJoin(c)}
                      className={`px-4 py-2 text-xs cursor-pointer ${
                        joined ? 'rpg-btn-gold' : 'rpg-btn-primary'
                      }`}
                    >
                      {joined ? 'Tergabung' : 'Gabung'}
                    </button>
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
