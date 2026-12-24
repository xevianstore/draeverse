import { useEffect, useMemo, useState } from 'react';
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
  CheckCircle2,
  Film,
  Pencil,
  PlayCircle,
  Plus,
  Radio,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { RpgArtCard, RpgPanel } from '../components/RpgUi';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { BRAND_INFO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getCloudinarySettings, uploadToCloudinary } from '../lib/mediaUpload';
import { Artist, formatCount, NavRoute, UserProfile } from '../lib/types';

function slugHandle(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 40);
}

export function ArtistsView({ onNavigate }: { onNavigate: (route: NavRoute, refId?: string) => void }) {
  const { user, isStaff, platformConfig, signIn, followedUids, toggleFollow } = useAuth();
  const { showToast } = useToast();

  const [artists, setArtists] = useState<Artist[]>([]);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [filter, setFilter] = useState<'all' | 'artist' | 'group'>('all');
  const [loading, setLoading] = useState(true);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Artist | null>(null);
  const [kind, setKind] = useState<'artist' | 'group'>('artist');
  const [stageName, setStageName] = useState('');
  const [handle, setHandle] = useState('');
  const [communityName, setCommunityName] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [ownerUid, setOwnerUid] = useState('');
  const [selectedMemberUids, setSelectedMemberUids] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [isVerified, setIsVerified] = useState(false);
  const [isFeatured, setIsFeatured] = useState(false);
  const [isPublic, setIsPublic] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<'avatar' | 'banner' | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const cloudSettings = getCloudinarySettings(platformConfig);

  const loadData = async () => {
    setLoading(true);
    try {
      const artistQ = isStaff
        ? query(collection(db, 'artists'), limit(50))
        : query(collection(db, 'artists'), where('isPublic', '==', true), limit(50));

      const [artistRes, userRes] = await Promise.allSettled([
        getDocs(artistQ),
        getDocs(query(collection(db, 'users'), limit(80))),
      ]);

      if (artistRes.status === 'fulfilled') {
        setArtists(
          artistRes.value.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Artist, 'id'>) }))
            .sort(
              (a, b) =>
                Number(b.isFeatured) - Number(a.isFeatured) ||
                (b.followerCount || 0) - (a.followerCount || 0)
            )
        );
      }
      if (userRes.status === 'fulfilled') {
        setMembers(
          userRes.value.docs.map((d) => d.data() as UserProfile).filter((u) => Boolean(u.uid))
        );
      }
    } catch (err) {
      console.error('Artists load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [isStaff, user?.uid]);

  const memberMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    members.forEach((m) => map.set(m.uid, m));
    return map;
  }, [members]);

  const filtered = artists.filter((a) => filter === 'all' || a.kind === filter);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.displayName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q)
    );
  }, [members, memberSearch]);

  const openCreateModal = async () => {
    if (!user) {
      await signIn();
      return;
    }
    setEditing(null);
    setKind('artist');
    setStageName('');
    setHandle('');
    setCommunityName('');
    setBio('');
    setAvatarUrl('');
    setBannerUrl('');
    setOwnerUid(user.uid);
    setSelectedMemberUids([]);
    setMemberSearch('');
    setIsVerified(false);
    setIsFeatured(false);
    setIsPublic(true);
    setModalOpen(true);
  };

  const openEditModal = (artist: Artist) => {
    setEditing(artist);
    setKind(artist.kind);
    setStageName(artist.stageName);
    setHandle(artist.handle);
    setCommunityName(artist.communityName || '');
    setBio(artist.bio || '');
    setAvatarUrl(artist.avatarUrl || '');
    setBannerUrl(artist.bannerUrl || '');
    setOwnerUid(artist.ownerUid);
    setSelectedMemberUids(artist.memberUids || []);
    setMemberSearch('');
    setIsVerified(artist.isVerified);
    setIsFeatured(artist.isFeatured);
    setIsPublic(artist.isPublic);
    setModalOpen(true);
  };

  const handleToggleMemberUid = (uid: string) => {
    setSelectedMemberUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid].slice(0, 30)
    );
  };

  const handleImageUpload = async (file: File | null, field: 'avatar' | 'banner') => {
    if (!file) return;
    if (!cloudSettings.configured) {
      showToast('Cloudinary belum diatur. Tempel URL gambar secara langsung.', 'info');
      return;
    }
    setUploadingField(field);
    try {
      const res = await uploadToCloudinary(file, 'image', cloudSettings);
      if (field === 'avatar') setAvatarUrl(res.secureUrl);
      else setBannerUrl(res.secureUrl);
      showToast(field === 'avatar' ? 'Foto profil diunggah.' : 'Banner diunggah.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunggah gambar.', 'error');
    } finally {
      setUploadingField(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signIn();
      return;
    }
    const cleanName = stageName.trim();
    const cleanHandle = slugHandle(handle || cleanName);
    if (cleanName.length < 1) {
      showToast('Nama artis atau grup wajib diisi.', 'error');
      return;
    }
    if (cleanHandle.length < 2) {
      showToast('Handle minimal 2 karakter.', 'error');
      return;
    }

    const finalOwnerUid = isStaff ? ownerUid || user.uid : editing?.ownerUid || user.uid;
    setSaving(true);
    try {
      const payload = {
        ownerUid: finalOwnerUid,
        stageName: cleanName.slice(0, 80),
        handle: cleanHandle,
        kind,
        communityName: communityName.trim().slice(0, 80),
        avatarUrl: avatarUrl.trim().slice(0, 600),
        bannerUrl: bannerUrl.trim().slice(0, 600),
        bio: bio.trim().slice(0, 600),
        memberUids: selectedMemberUids.slice(0, 30),
        isVerified: isStaff ? isVerified : editing?.isVerified ?? false,
        isFeatured: isStaff ? isFeatured : editing?.isFeatured ?? false,
        isPublic,
      };

      if (editing) {
        await updateDoc(doc(db, 'artists', editing.id), payload);
        showToast(`${cleanName} berhasil diperbarui.`, 'success');
      } else {
        await addDoc(collection(db, 'artists'), {
          ...payload,
          followerCount: 0,
          createdAt: serverTimestamp(),
        });
        showToast(`${cleanName} berhasil ditambahkan!`, 'success');
      }

      setModalOpen(false);
      await loadData();
    } catch (err) {
      console.error('Artist save error:', err);
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan artis/grup.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (artist: Artist) => {
    if (!user) return;
    if (!isStaff && user.uid !== artist.ownerUid) return;
    setDeletingId(artist.id);
    try {
      await deleteDoc(doc(db, 'artists', artist.id));
      showToast(`${artist.stageName} dihapus.`, 'info');
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `artists/${artist.id}`);
    } finally {
      setDeletingId(null);
    }
  };

  const FAKE_SEED_IDS = ['lyra-valen', 'veridian-ensemble'];
  const fakeSeedArtists = isStaff ? artists.filter((a) => FAKE_SEED_IDS.includes(a.id)) : [];

  const handleDeleteFakeSeeds = async () => {
    if (!user || !isStaff || fakeSeedArtists.length === 0) return;
    setDeletingId('bulk-fake');
    try {
      await Promise.all(fakeSeedArtists.map((a) => deleteDoc(doc(db, 'artists', a.id))));
      showToast('Data artis/grup bawaan berhasil dihapus.', 'success');
      await loadData();
    } catch (err) {
      console.error('Cleanup fake artists error:', err);
      showToast(err instanceof Error ? err.message : 'Gagal menghapus data palsu.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleFollow = async (artist: Artist) => {
    if (!user) {
      await signIn();
      return;
    }
    try {
      const added = await toggleFollow(artist.ownerUid, artist.stageName);
      setArtists((prev) =>
        prev.map((a) =>
          a.id === artist.id
            ? { ...a, followerCount: Math.max(0, (a.followerCount || 0) + (added ? 1 : -1)) }
            : a
        )
      );
      showToast(
        added ? `Mengikuti ${artist.stageName}` : `Berhenti mengikuti ${artist.stageName}`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui status ikuti.', 'error');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-8 pt-6 pb-10 space-y-6 fx-enter">
      <div className="liquid-glass-card rounded-[26px] p-6 md:p-7 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#1AA266]">
              {BRAND_INFO.parentCompany} · Artis Resmi
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0E241C] mt-1">
              Artis &amp; Grup
            </h1>
            <p className="text-sm text-[#5F776D] mt-1">
              Tambahkan artis solo atau grup secara manual dan hubungkan langsung dengan akun member.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
            {fakeSeedArtists.length > 0 && (
              <button
                onClick={() => void handleDeleteFakeSeeds()}
                disabled={deletingId === 'bulk-fake'}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-[#FF3B30]/12 text-[#D70015] hover:bg-[#FF3B30]/20 text-xs font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingId === 'bulk-fake' ? 'Menghapus...' : `Hapus ${fakeSeedArtists.length} Data Palsu`}
              </button>
            )}
            <button
              onClick={() => void openCreateModal()}
              className="rpg-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tambah Artis / Grup
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center ios-segmented">
            {([
              ['all', 'Semua'],
              ['artist', 'Solo'],
              ['group', 'Grup'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={`px-4 py-1.5 text-[13px] font-semibold cursor-pointer transition-all ${
                  filter === key
                    ? 'ios-segmented-active'
                    : 'text-[#636B67] hover:text-[#111815]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-xs font-semibold text-[#5F776D] tabular-nums">
            {filtered.length} terdaftar
          </span>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-72 rounded-[26px] bg-white/50 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <RpgPanel className="p-10 text-center space-y-3">
          <Users className="w-10 h-10 mx-auto text-[#18A96A]/65" />
          <p className="text-base font-bold text-[#0E241C]">
            Belum ada artis atau grup pada kategori ini.
          </p>
          <p className="text-sm text-[#5F776D]">
            Klik tombol &ldquo;Tambah Artis / Grup&rdquo; untuk membuatnya secara manual dan menghubungkan member.
          </p>
        </RpgPanel>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((artist) => {
            const isFollowing = followedUids.has(artist.ownerUid);
            const canManage = Boolean(user && (isStaff || user.uid === artist.ownerUid));
            const linkedMembers = (artist.memberUids || [])
              .map((uid) => memberMap.get(uid))
              .filter((m): m is UserProfile => Boolean(m));
            const ownerProfile = memberMap.get(artist.ownerUid);

            return (
              <RpgPanel
                key={artist.id}
                variant={artist.kind === 'group' ? 'gold' : 'emerald'}
                className="overflow-hidden flex flex-col"
              >
                <div className="relative h-36 bg-[#E6F4EC]">
                  {artist.bannerUrl ? (
                    <SafeImage
                      src={artist.bannerUrl}
                      alt={artist.stageName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <RpgArtCard
                      kind={artist.kind === 'group' ? 'gold' : 'music'}
                      compact
                      className="w-full h-full"
                    />
                  )}
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-full bg-black/55 backdrop-blur-md text-[10px] font-bold uppercase tracking-wide text-white">
                      {artist.kind === 'group' ? 'Grup' : 'Solo'}
                    </span>
                    {!artist.isPublic && (
                      <span className="px-2 py-0.5 rounded-full bg-[#FFB340] text-[10px] font-bold text-[#0E241C]">
                        Privat
                      </span>
                    )}
                  </div>
                  {canManage && (
                    <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(artist)}
                        className="w-8 h-8 rounded-full bg-white/88 backdrop-blur-md text-[#0F3D2E] flex items-center justify-center shadow-sm hover:bg-white cursor-pointer"
                        aria-label={`Edit ${artist.stageName}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === artist.id}
                        onClick={() => void handleDelete(artist)}
                        className="w-8 h-8 rounded-full bg-white/88 backdrop-blur-md text-[#D70015] flex items-center justify-center shadow-sm hover:bg-white cursor-pointer"
                        aria-label={`Hapus ${artist.stageName}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="p-5 flex-1 flex flex-col gap-3.5 -mt-11 relative z-10">
                  <div className="flex items-end justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onNavigate('profile', artist.ownerUid)}
                      className="p-1 rounded-full bg-white shadow-md cursor-pointer"
                      aria-label={`Lihat profil ${artist.stageName}`}
                    >
                      <SafeImage
                        src={artist.avatarUrl || ownerProfile?.avatarUrl}
                        alt={artist.stageName}
                        fallbackTitle={artist.stageName}
                        className="w-18 h-18 rounded-full object-cover"
                      />
                    </button>
                    <button
                      onClick={() => void handleFollow(artist)}
                      className={`px-4 py-2 text-xs cursor-pointer ${
                        isFollowing ? 'rpg-btn-gold' : 'rpg-btn-primary'
                      }`}
                    >
                      {isFollowing ? 'Mengikuti' : 'Ikuti'}
                    </button>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => onNavigate('profile', artist.ownerUid)}
                      className="flex items-center gap-1.5 text-left group cursor-pointer"
                    >
                      <h2 className="text-xl font-bold text-[#0E241C] group-hover:underline">
                        {artist.stageName}
                      </h2>
                      {artist.isVerified && <CheckCircle2 className="w-4 h-4 text-[#22B976]" />}
                    </button>
                    <p className="text-xs text-[#5F776D] font-mono tabular-nums mt-0.5">
                      @{artist.handle} · {artist.communityName || BRAND_INFO.parentCompany} ·{' '}
                      {formatCount(artist.followerCount)} pengikut
                    </p>
                    {artist.bio && (
                      <p className="text-sm text-[#2A4238] mt-2.5 leading-relaxed line-clamp-3">
                        {artist.bio}
                      </p>
                    )}
                  </div>

                  {/* Linked Account & Group Members */}
                  {(ownerProfile || linkedMembers.length > 0) && (
                    <div className="space-y-2 pt-2 border-t border-black/6">
                      <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#5F776D]">
                        {artist.kind === 'group' ? 'Member Terhubung' : 'Akun Terhubung'}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {linkedMembers.length > 0 ? (
                          linkedMembers.map((m) => (
                            <button
                              key={m.uid}
                              type="button"
                              onClick={() => onNavigate('profile', m.uid)}
                              className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full bg-white/80 border border-[#DCECE3] hover:border-[#22B976] text-[11px] font-semibold text-[#0E241C] cursor-pointer transition-colors"
                            >
                              <SafeImage
                                src={m.avatarUrl}
                                alt={m.displayName}
                                fallbackTitle={m.displayName}
                                className="w-5 h-5 rounded-full object-cover"
                              />
                              <span className="max-w-[96px] truncate">{m.displayName}</span>
                            </button>
                          ))
                        ) : ownerProfile ? (
                          <button
                            type="button"
                            onClick={() => onNavigate('profile', ownerProfile.uid)}
                            className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full bg-white/80 border border-[#DCECE3] hover:border-[#22B976] text-[11px] font-semibold text-[#0E241C] cursor-pointer transition-colors"
                          >
                            <SafeImage
                              src={ownerProfile.avatarUrl}
                              alt={ownerProfile.displayName}
                              fallbackTitle={ownerProfile.displayName}
                              className="w-5 h-5 rounded-full object-cover"
                            />
                            <span className="max-w-[120px] truncate">{ownerProfile.displayName}</span>
                          </button>
                        ) : null}
                      </div>
                    </div>
                  )}

                  <div className="mt-auto pt-3 border-t border-[#E2EFE7] flex flex-wrap items-center gap-4 text-xs font-semibold text-[#0F3D2E]">
                    <button
                      onClick={() => onNavigate('media')}
                      className="inline-flex items-center gap-1.5 hover:text-[#22B976] cursor-pointer"
                    >
                      <PlayCircle className="w-3.5 h-3.5" /> Video
                    </button>
                    <button
                      onClick={() => onNavigate('shorts')}
                      className="inline-flex items-center gap-1.5 hover:text-[#22B976] cursor-pointer"
                    >
                      <Film className="w-3.5 h-3.5" /> Shorts
                    </button>
                    <button
                      onClick={() => onNavigate('live')}
                      className="inline-flex items-center gap-1.5 hover:text-[#22B976] cursor-pointer"
                    >
                      <Radio className="w-3.5 h-3.5" /> Live
                    </button>
                  </div>
                </div>
              </RpgPanel>
            );
          })}
        </div>
      )}

      {/* Manual Add / Edit Artist or Group Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[90] bg-black/32 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full sm:max-w-xl rounded-t-[30px] sm:rounded-[30px] p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-4 max-h-[92dvh] overflow-y-auto fx-enter"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-[#0D1612]">
                  {editing ? 'Edit Artis / Grup' : 'Tambah Artis / Grup'}
                </h2>
                <p className="text-xs text-[#58665F]">
                  Isi detail profil dan hubungkan member DRAEVERSE secara langsung.
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="liquid-glass-circle w-8 h-8 rounded-full flex items-center justify-center text-[#4B5A53] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              {/* Solo / Grup Toggle */}
              <div className="ios-segmented grid grid-cols-2 p-1">
                <button
                  type="button"
                  onClick={() => setKind('artist')}
                  className={`py-2 text-xs font-bold cursor-pointer ${
                    kind === 'artist' ? 'ios-segmented-active' : 'text-[#58665F]'
                  }`}
                >
                  Artis Solo
                </button>
                <button
                  type="button"
                  onClick={() => setKind('group')}
                  className={`py-2 text-xs font-bold cursor-pointer ${
                    kind === 'group' ? 'ios-segmented-active' : 'text-[#58665F]'
                  }`}
                >
                  Grup / Unit
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#0D1612]">
                    Nama {kind === 'group' ? 'Grup' : 'Panggung'}
                  </label>
                  <input
                    required
                    value={stageName}
                    onChange={(e) => {
                      setStageName(e.target.value);
                      if (!editing && !handle) setHandle(slugHandle(e.target.value));
                    }}
                    maxLength={80}
                    placeholder={kind === 'group' ? 'Masukkan nama grup' : 'Masukkan nama panggung'}
                    className="rpg-input w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#0D1612]">Handle (@)</label>
                  <input
                    required
                    value={handle}
                    onChange={(e) => setHandle(slugHandle(e.target.value))}
                    maxLength={40}
                    placeholder="nama.handle"
                    className="rpg-input w-full px-3.5 py-2.5 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#0D1612]">
                  Label / Komunitas (opsional)
                </label>
                <input
                  value={communityName}
                  onChange={(e) => setCommunityName(e.target.value)}
                  maxLength={80}
                  placeholder={BRAND_INFO.parentCompany}
                  className="rpg-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#0D1612]">Bio / Deskripsi</label>
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  maxLength={600}
                  rows={3}
                  placeholder="Ceritakan singkat tentang artis atau grup ini..."
                  className="rpg-input w-full px-3.5 py-2.5 text-sm resize-none"
                />
              </div>

              {/* Avatar & Banner */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#0D1612]">Foto Profil (URL)</label>
                  <input
                    value={avatarUrl}
                    onChange={(e) => setAvatarUrl(e.target.value)}
                    placeholder="https://..."
                    className="rpg-input w-full px-3 py-2 text-xs font-mono"
                  />
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#18A96A] cursor-pointer hover:underline">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingField === 'avatar' ? 'Mengunggah...' : 'Unggah foto'}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => void handleImageUpload(e.target.files?.[0] || null, 'avatar')}
                    />
                  </label>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#0D1612]">Banner (URL)</label>
                  <input
                    value={bannerUrl}
                    onChange={(e) => setBannerUrl(e.target.value)}
                    placeholder="https://..."
                    className="rpg-input w-full px-3 py-2 text-xs font-mono"
                  />
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#18A96A] cursor-pointer hover:underline">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingField === 'banner' ? 'Mengunggah...' : 'Unggah banner'}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => void handleImageUpload(e.target.files?.[0] || null, 'banner')}
                    />
                  </label>
                </div>
              </div>

              {/* Staff: Primary Connected Member Picker */}
              {isStaff && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#0D1612]">
                    Akun Member Utama (Owner)
                  </label>
                  <select
                    value={ownerUid}
                    onChange={(e) => setOwnerUid(e.target.value)}
                    className="rpg-input w-full px-3.5 py-2.5 text-sm"
                  >
                    {members.length === 0 ? (
                      <option value={user?.uid || ''}>Akun saya saat ini</option>
                    ) : (
                      members.map((m) => (
                        <option key={m.uid} value={m.uid}>
                          {m.displayName} (@{m.username}) · {m.role}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}

              {/* Multi-Member Link Picker */}
              <div className="space-y-2 rounded-2xl bg-black/[0.03] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-[#0D1612]">
                    Hubungkan Member ({selectedMemberUids.length})
                  </label>
                  <div className="relative w-44">
                    <Search className="w-3.5 h-3.5 text-[#58665F] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder="Cari member..."
                      className="rpg-input w-full pl-8 pr-2.5 py-1 text-[11px]"
                    />
                  </div>
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                  {filteredMembers.length === 0 ? (
                    <p className="text-xs text-[#58665F] py-3 text-center">
                      Tidak ada member ditemukan.
                    </p>
                  ) : (
                    filteredMembers.map((m) => {
                      const checked = selectedMemberUids.includes(m.uid);
                      return (
                        <button
                          key={m.uid}
                          type="button"
                          onClick={() => handleToggleMemberUid(m.uid)}
                          className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-xl text-left transition-colors cursor-pointer ${
                            checked
                              ? 'bg-[#18A96A]/15 border border-[#18A96A]/45'
                              : 'bg-white/65 hover:bg-white border border-transparent'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <SafeImage
                              src={m.avatarUrl}
                              alt={m.displayName}
                              fallbackTitle={m.displayName}
                              className="w-7 h-7 rounded-full object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#0D1612] truncate">
                                {m.displayName}
                              </p>
                              <p className="text-[10.5px] text-[#58665F] truncate">
                                @{m.username}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                              checked
                                ? 'bg-[#0F3D2E] text-white'
                                : 'bg-black/8 text-[#4B5A53]'
                            }`}
                          >
                            {checked ? 'Terhubung' : 'Pilih'}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Toggles */}
              <div className="space-y-2">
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

                {isStaff && (
                  <>
                    <label className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-black/[0.03] cursor-pointer">
                      <span className="text-xs font-semibold text-[#0D1612]">Terverifikasi (Centang Hijau)</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isVerified}
                        onClick={() => setIsVerified((v) => !v)}
                        className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer ${
                          isVerified ? 'bg-[#18A96A]' : 'bg-black/20'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                            isVerified ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </label>
                    <label className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-black/[0.03] cursor-pointer">
                      <span className="text-xs font-semibold text-[#0D1612]">Tampilkan di Unggulan</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isFeatured}
                        onClick={() => setIsFeatured((v) => !v)}
                        className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer ${
                          isFeatured ? 'bg-[#18A96A]' : 'bg-black/20'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                            isFeatured ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </label>
                  </>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="rpg-btn-ghost px-4 py-2 text-xs cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingField !== null}
                  className="rpg-btn-primary px-5 py-2 text-xs cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Artis / Grup'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
