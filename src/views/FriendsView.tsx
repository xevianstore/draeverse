import { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BadgeCheck,
  Check,
  Clock,
  MessageCircle,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { Friendship, NavRoute, UserProfile } from '../lib/types';

type FriendsTab = 'friends' | 'incoming' | 'sent' | 'discover';

function makeFriendshipId(uidA: string, uidB: string): string {
  const sorted = [uidA, uidB].sort();
  return `${sorted[0]}_${sorted[1]}`.slice(0, 120);
}

export function FriendsView({
  onNavigate,
}: {
  onNavigate: (route: NavRoute, refId?: string) => void;
}) {
  const { user, profile, signIn } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<FriendsTab>('friends');
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [removeTarget, setRemoveTarget] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    if (!user) {
      setFriendships([]);
      setLoading(false);
      return;
    }
    const q = query(
      collection(db, 'friendships'),
      where('participantUids', 'array-contains', user.uid),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Friendship, 'id'>) }))
          .sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0));
        setFriendships(list);
        setLoading(false);
      },
      (err) => {
        console.error('Friendships load error:', err);
        setLoading(false);
      }
    );
    return unsub;
  }, [user?.uid]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDocs(
          query(
            collection(db, 'users'),
            where('role', 'in', ['fan', 'artist', 'moderator', 'staff', 'admin']),
            limit(60)
          )
        );
        if (!cancelled) {
          setAllUsers(snap.docs.map((d) => d.data() as UserProfile));
        }
      } catch (err) {
        console.error('Users list error:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  const accepted = useMemo(
    () => friendships.filter((f) => f.status === 'accepted'),
    [friendships]
  );
  const incoming = useMemo(
    () =>
      friendships.filter(
        (f) => f.status === 'pending' && user && f.recipientUid === user.uid
      ),
    [friendships, user]
  );
  const sent = useMemo(
    () =>
      friendships.filter(
        (f) => f.status === 'pending' && user && f.requesterUid === user.uid
      ),
    [friendships, user]
  );

  const relationByUid = useMemo(() => {
    const map = new Map<string, Friendship>();
    if (!user) return map;
    friendships.forEach((f) => {
      const otherUid = f.requesterUid === user.uid ? f.recipientUid : f.requesterUid;
      map.set(otherUid, f);
    });
    return map;
  }, [friendships, user]);

  const term = search.trim().toLowerCase().replace(/^@/, '');

  const filteredDiscover = useMemo(
    () =>
      allUsers.filter(
        (u) =>
          u.uid !== user?.uid &&
          (!term ||
            u.displayName.toLowerCase().includes(term) ||
            u.username.toLowerCase().includes(term))
      ),
    [allUsers, user?.uid, term]
  );

  const handleAddFriend = async (target: UserProfile) => {
    if (!user) {
      await signIn();
      return;
    }
    const id = makeFriendshipId(user.uid, target.uid);
    const myName = (profile?.displayName || user.displayName || 'Member').slice(0, 80);
    setBusyId(target.uid);
    try {
      await setDoc(doc(db, 'friendships', id), {
        participantUids: [user.uid, target.uid].sort(),
        requesterUid: user.uid,
        recipientUid: target.uid,
        requesterName: myName,
        requesterAvatar: (profile?.avatarUrl || user.photoURL || '').slice(0, 600),
        recipientName: (target.displayName || 'Member').slice(0, 80),
        recipientAvatar: (target.avatarUrl || '').slice(0, 600),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'notifications'), {
        recipientUid: target.uid,
        actorUid: user.uid,
        type: 'friend_request',
        title: 'Permintaan pertemanan baru',
        body: `${myName} ingin berteman denganmu.`,
        refId: user.uid,
        isRead: false,
        createdAt: serverTimestamp(),
      }).catch(() => {});
      showToast(`Permintaan teman dikirim ke ${target.displayName}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `friendships/${id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleAccept = async (f: Friendship) => {
    if (!user) return;
    setBusyId(f.id);
    const myName = (profile?.displayName || user.displayName || 'Member').slice(0, 80);
    try {
      await updateDoc(doc(db, 'friendships', f.id), {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'notifications'), {
        recipientUid: f.requesterUid,
        actorUid: user.uid,
        type: 'friend_accepted',
        title: 'Permintaan teman diterima',
        body: `${myName} menerima permintaan pertemananmu.`,
        refId: user.uid,
        isRead: false,
        createdAt: serverTimestamp(),
      }).catch(() => {});
      showToast(`Kamu sekarang berteman dengan ${f.requesterName}!`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `friendships/${f.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteFriendship = async (id: string, msg: string) => {
    setBusyId(id);
    try {
      await deleteDoc(doc(db, 'friendships', id));
      showToast(msg, 'info');
      setRemoveTarget(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `friendships/${id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleStartDm = async (otherUid: string, otherName: string) => {
    if (!user) {
      await signIn();
      return;
    }
    const sorted = [user.uid, otherUid].sort();
    const roomId = `dm_${sorted[0]}_${sorted[1]}`.slice(0, 120);
    const myName = (profile?.displayName || user.displayName || 'Member').slice(0, 80);
    try {
      await setDoc(
        doc(db, 'chatRooms', roomId),
        {
          name: `${myName} & ${otherName}`.slice(0, 80),
          description: `Pesan pribadi antara ${myName} dan ${otherName}`.slice(0, 240),
          kind: 'dm',
          topic: 'DM',
          participantUids: sorted,
          createdByUid: user.uid,
          lastMessageText: 'Mulai obrolan pribadi!',
          lastMessageAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        },
        { merge: true }
      );
      onNavigate('chat', roomId);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `chatRooms/${roomId}`);
    }
  };

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 pt-14 pb-12 fx-enter">
        <div className="rounded-[32px] bg-[#0F3D2E] p-8 text-center text-white space-y-4 shadow-xl">
          <Users className="w-12 h-12 mx-auto text-[#7BE4B2]" />
          <h1 className="text-2xl font-extrabold">Teman &amp; Pertemanan</h1>
          <p className="text-sm text-white/75 leading-relaxed">
            Masuk dengan Google untuk menambahkan teman, menerima permintaan pertemanan, dan mengirim pesan pribadi.
          </p>
          <button
            onClick={() => void signIn()}
            className="w-full py-3.5 rounded-full bg-white text-[#0F3D2E] font-bold text-sm cursor-pointer"
          >
            Masuk dengan Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 md:px-6 pt-5 pb-12 space-y-5 fx-enter">
      {/* Header */}
      <div className="liquid-glass-card rounded-[28px] p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0D1612] tracking-[-0.025em]">
              Pertemanan
            </h1>
            <p className="text-xs sm:text-sm text-[#58665F] mt-0.5">
              Tambah teman sesama anggota &amp; mulai obrolan pribadi lebih mudah.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-bold text-[#0F3D2E] bg-[#E6F4EC] px-3.5 py-2 rounded-full tabular-nums">
            <UserCheck className="w-4 h-4 text-[#18A96A]" />
            {accepted.length} Teman
          </div>
        </div>

        <div className="grid grid-cols-4 ios-segmented">
          {(
            [
              ['friends', `Teman (${accepted.length})`],
              ['incoming', `Masuk${incoming.length ? ` (${incoming.length})` : ''}`],
              ['sent', `Terkirim (${sent.length})`],
              ['discover', 'Cari'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`py-2 px-1 text-[11.5px] sm:text-[12.5px] font-semibold truncate cursor-pointer transition-all ${
                tab === id ? 'ios-segmented-active' : 'text-[#58665F] hover:text-[#0D1612]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content */}
      {tab === 'discover' && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#58665F] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama atau @username..."
              className="ios-search w-full h-11 pl-11 pr-4 text-sm"
            />
          </div>

          <div className="liquid-glass-card rounded-[26px] overflow-hidden divide-y divide-black/7">
            {filteredDiscover.length === 0 ? (
              <p className="p-8 text-center text-sm text-[#58665F]">
                Belum ada pengguna lain yang cocok.
              </p>
            ) : (
              filteredDiscover.map((u) => {
                const rel = relationByUid.get(u.uid);
                const verified =
                  u.isVerified || u.role === 'artist' || u.role === 'admin' || u.role === 'staff';
                return (
                  <div key={u.uid} className="p-4 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onNavigate('profile', u.uid)}
                      className="flex items-center gap-3 min-w-0 text-left flex-1 cursor-pointer"
                    >
                      <SafeImage
                        src={u.avatarUrl}
                        alt={u.displayName}
                        fallbackTitle={u.displayName}
                        className="w-11 h-11 rounded-full object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0D1612] truncate inline-flex items-center gap-1">
                          <span className="truncate">{u.displayName}</span>
                          {verified && <BadgeCheck className="w-3.5 h-3.5 text-[#18A96A] shrink-0" />}
                        </p>
                        <p className="text-xs text-[#58665F] truncate">@{u.username}</p>
                      </div>
                    </button>

                    {!rel ? (
                      <button
                        type="button"
                        disabled={busyId === u.uid}
                        onClick={() => void handleAddFriend(u)}
                        className="rpg-btn-primary px-4 h-9 text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Tambah
                      </button>
                    ) : rel.status === 'accepted' ? (
                      <button
                        type="button"
                        onClick={() => void handleStartDm(u.uid, u.displayName)}
                        className="rpg-btn-ghost px-3.5 h-9 text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Chat
                      </button>
                    ) : rel.recipientUid === user.uid ? (
                      <button
                        type="button"
                        disabled={busyId === rel.id}
                        onClick={() => void handleAccept(rel)}
                        className="rpg-btn-gold px-4 h-9 text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Terima
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === rel.id}
                        onClick={() => void handleDeleteFriendship(rel.id, 'Permintaan dibatalkan.')}
                        className="px-3.5 h-9 rounded-full bg-black/6 text-[#4B5A53] text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        Menunggu
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {tab === 'friends' && (
        <div className="liquid-glass-card rounded-[26px] overflow-hidden divide-y divide-black/7">
          {loading ? (
            <div className="p-6 text-center text-sm text-[#58665F]">Memuat daftar teman...</div>
          ) : accepted.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Users className="w-10 h-10 mx-auto text-[#18A96A]/65" />
              <p className="text-base font-bold text-[#0D1612]">Belum ada teman</p>
              <p className="text-xs text-[#58665F]">
                Cari anggota lain dan kirim permintaan pertemanan untuk terhubung lebih dekat.
              </p>
              <button
                onClick={() => setTab('discover')}
                className="rpg-btn-primary px-5 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                Cari Teman
              </button>
            </div>
          ) : (
            accepted.map((f) => {
              const otherUid = f.requesterUid === user.uid ? f.recipientUid : f.requesterUid;
              const otherName = f.requesterUid === user.uid ? f.recipientName : f.requesterName;
              const otherAvatar = f.requesterUid === user.uid ? f.recipientAvatar : f.requesterAvatar;
              return (
                <div key={f.id} className="p-4 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('profile', otherUid)}
                    className="flex items-center gap-3 min-w-0 text-left flex-1 cursor-pointer"
                  >
                    <SafeImage
                      src={otherAvatar}
                      alt={otherName}
                      fallbackTitle={otherName}
                      className="w-11 h-11 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0D1612] truncate">{otherName}</p>
                      <p className="text-xs text-[#18A96A] font-semibold">Teman</p>
                    </div>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleStartDm(otherUid, otherName)}
                      className="rpg-btn-primary px-3.5 h-9 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Chat
                    </button>
                    <button
                      type="button"
                      onClick={() => setRemoveTarget({ id: f.id, name: otherName })}
                      className="w-9 h-9 rounded-full bg-black/5 hover:bg-[#FEE2E2] text-[#58665F] hover:text-[#DC2626] flex items-center justify-center cursor-pointer transition-colors"
                      aria-label={`Hapus teman ${otherName}`}
                    >
                      <UserMinus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'incoming' && (
        <div className="liquid-glass-card rounded-[26px] overflow-hidden divide-y divide-black/7">
          {incoming.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#58665F]">
              Tidak ada permintaan pertemanan masuk.
            </p>
          ) : (
            incoming.map((f) => (
              <div key={f.id} className="p-4 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('profile', f.requesterUid)}
                  className="flex items-center gap-3 min-w-0 text-left flex-1 cursor-pointer"
                >
                  <SafeImage
                    src={f.requesterAvatar}
                    alt={f.requesterName}
                    fallbackTitle={f.requesterName}
                    className="w-11 h-11 rounded-full object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#0D1612] truncate">{f.requesterName}</p>
                    <p className="text-xs text-[#58665F]">Ingin berteman denganmu</p>
                  </div>
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === f.id}
                    onClick={() => void handleAccept(f)}
                    className="rpg-btn-primary px-4 h-9 text-xs inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" /> Terima
                  </button>
                  <button
                    type="button"
                    disabled={busyId === f.id}
                    onClick={() => void handleDeleteFriendship(f.id, 'Permintaan ditolak.')}
                    className="w-9 h-9 rounded-full bg-black/6 hover:bg-[#FEE2E2] text-[#4B5A53] hover:text-[#DC2626] flex items-center justify-center cursor-pointer"
                    aria-label="Tolak permintaan"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'sent' && (
        <div className="liquid-glass-card rounded-[26px] overflow-hidden divide-y divide-black/7">
          {sent.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#58665F]">
              Belum ada permintaan pertemanan yang dikirim.
            </p>
          ) : (
            sent.map((f) => (
              <div key={f.id} className="p-4 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('profile', f.recipientUid)}
                  className="flex items-center gap-3 min-w-0 text-left flex-1 cursor-pointer"
                >
                  <SafeImage
                    src={f.recipientAvatar}
                    alt={f.recipientName}
                    fallbackTitle={f.recipientName}
                    className="w-11 h-11 rounded-full object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#0D1612] truncate">{f.recipientName}</p>
                    <p className="text-xs text-[#58665F]">Menunggu konfirmasi</p>
                  </div>
                </button>
                <button
                  type="button"
                  disabled={busyId === f.id}
                  onClick={() => void handleDeleteFriendship(f.id, 'Permintaan dibatalkan.')}
                  className="px-4 h-9 rounded-full bg-black/6 hover:bg-black/12 text-[#0D1612] text-xs font-semibold cursor-pointer"
                >
                  Batalkan
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {removeTarget && (
        <ConfirmDialog
          title="Hapus Teman?"
          description={`Yakin ingin menghapus ${removeTarget.name} dari daftar temanmu?`}
          confirmLabel="Hapus Teman"
          busy={busyId === removeTarget.id}
          onCancel={() => setRemoveTarget(null)}
          onConfirm={() => void handleDeleteFriendship(removeTarget.id, `${removeTarget.name} dihapus dari teman.`)}
        />
      )}
    </div>
  );
}
