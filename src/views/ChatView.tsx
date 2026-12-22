import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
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
  ArrowLeft,
  BadgeCheck,
  Crown,
  Hash,
  MessageSquarePlus,
  Plus,
  Send,
  Sparkles,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { loadStarterRealmData } from '../lib/seedData';
import { ChatMessage, ChatRoom, LIMITS, NavRoute, UserProfile } from '../lib/types';

interface ChatViewProps {
  initialRoomId?: string;
  onNavigate?: (route: NavRoute, refId?: string) => void;
}

function formatClock(ts?: { toMillis?: () => number }): string {
  const ms = ts?.toMillis?.();
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

export function ChatView({ initialRoomId, onNavigate }: ChatViewProps) {
  const { user, profile, isStaff, signIn } = useAuth();
  const { showToast } = useToast();

  const [publicRooms, setPublicRooms] = useState<ChatRoom[]>([]);
  const [dmRooms, setDmRooms] = useState<ChatRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(initialRoomId || null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const [msgText, setMsgText] = useState('');
  const [sending, setSending] = useState(false);
  const [mobileThreadOpen, setMobileThreadOpen] = useState(!!initialRoomId);

  const [dmModalOpen, setDmModalOpen] = useState(false);
  const [directory, setDirectory] = useState<UserProfile[]>([]);
  const [loadingDir, setLoadingDir] = useState(false);

  const [newRoomOpen, setNewRoomOpen] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomDesc, setNewRoomDesc] = useState('');
  const [creatingRoom, setCreatingRoom] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLoadingRooms(true);
    const q = query(collection(db, 'chatRooms'), where('kind', '==', 'public'), limit(20));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatRoom, 'id'>) }))
          .sort((a, b) => (b.lastMessageAt?.toMillis?.() || 0) - (a.lastMessageAt?.toMillis?.() || 0));
        setPublicRooms(list);
        setLoadingRooms(false);
        setActiveRoomId((curr) => curr || initialRoomId || list[0]?.id || null);
      },
      (err) => {
        console.error('Public rooms error:', err);
        setLoadingRooms(false);
      }
    );
    return () => unsub();
  }, [initialRoomId]);

  useEffect(() => {
    if (!user) {
      setDmRooms([]);
      return;
    }
    const q = query(
      collection(db, 'chatRooms'),
      where('participantUids', 'array-contains', user.uid),
      limit(20)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatRoom, 'id'>) }))
          .filter((r) => r.kind === 'dm')
          .sort((a, b) => (b.lastMessageAt?.toMillis?.() || 0) - (a.lastMessageAt?.toMillis?.() || 0));
        setDmRooms(list);
      },
      (err) => console.error('DM rooms error:', err)
    );
    return () => unsub();
  }, [user?.uid]);

  const allRooms = useMemo(() => [...publicRooms, ...dmRooms], [publicRooms, dmRooms]);
  const activeRoom = useMemo(
    () => allRooms.find((r) => r.id === activeRoomId) || null,
    [allRooms, activeRoomId]
  );

  useEffect(() => {
    if (!activeRoom) {
      setMessages([]);
      return;
    }
    const q = query(collection(db, 'chatRooms', activeRoom.id, 'messages'), limit(60));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
          .sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
        setMessages(list);
        requestAnimationFrame(() => {
          endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
        });
      },
      (err) => console.error('Messages listener error:', err)
    );
    return () => unsub();
  }, [activeRoom?.id]);

  const handleSelectRoom = (id: string) => {
    setActiveRoomId(id);
    setMobileThreadOpen(true);
  };

  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeRoom) return;
    if (!user) {
      await signIn();
      return;
    }
    const clean = msgText.trim();
    if (!clean) return;
    setSending(true);
    try {
      const authorName = (profile?.displayName || user.displayName || 'Penggemar').slice(0, 80);
      await addDoc(collection(db, 'chatRooms', activeRoom.id, 'messages'), {
        roomId: activeRoom.id,
        authorUid: user.uid,
        authorName,
        authorAvatar: profile?.avatarUrl || user.photoURL || '',
        authorRole: profile?.role || 'fan',
        text: clean.slice(0, LIMITS.ROOM_MSG_MAX),
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'chatRooms', activeRoom.id), {
        lastMessageText: clean.slice(0, 200),
        lastMessageAt: serverTimestamp(),
      });
      setMsgText('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `chatRooms/${activeRoom.id}/messages`);
    } finally {
      setSending(false);
    }
  };

  const handleOpenDmPicker = async () => {
    if (!user) {
      await signIn();
      return;
    }
    setDmModalOpen(true);
    setLoadingDir(true);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'users'),
          where('role', 'in', ['fan', 'artist', 'moderator', 'staff', 'admin']),
          limit(24)
        )
      );
      setDirectory(
        snap.docs.map((d) => d.data() as UserProfile).filter((u) => u.uid !== user.uid)
      );
    } catch (err) {
      console.error('Directory load error:', err);
    } finally {
      setLoadingDir(false);
    }
  };

  const handleStartDm = async (target: UserProfile) => {
    if (!user) return;
    const sorted = [user.uid, target.uid].sort();
    const roomId = `dm_${sorted[0]}_${sorted[1]}`.slice(0, 120);
    const myName = profile?.displayName || user.displayName || 'Penggemar';
    try {
      await setDoc(
        doc(db, 'chatRooms', roomId),
        {
          name: `${myName} & ${target.displayName}`.slice(0, 80),
          description: `Pesan pribadi antara ${myName} dan ${target.displayName}`.slice(0, 240),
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
      setDmModalOpen(false);
      setActiveRoomId(roomId);
      setMobileThreadOpen(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `chatRooms/${roomId}`);
    }
  };

  const handleCreatePublicRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !isStaff) return;
    const name = newRoomName.trim();
    if (name.length < 2) return;
    setCreatingRoom(true);
    try {
      const ref = await addDoc(collection(db, 'chatRooms'), {
        name: name.slice(0, 80),
        description: newRoomDesc.trim().slice(0, 240) || 'Ruang obrolan komunitas Draevens Ent.',
        kind: 'public',
        topic: 'Umum',
        participantUids: [],
        createdByUid: user.uid,
        lastMessageText: 'Ruang baru telah dibuka!',
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
      setNewRoomName('');
      setNewRoomDesc('');
      setNewRoomOpen(false);
      setActiveRoomId(ref.id);
      setMobileThreadOpen(true);
      showToast(`Ruang "${name}" dibuat!`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'chatRooms');
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleLoadStarter = async () => {
    if (!user) {
      await signIn();
      return;
    }
    setSeeding(true);
    try {
      const res = await loadStarterRealmData(user.uid, profile?.displayName || user.displayName || 'Admin');
      showToast(res.message, res.created ? 'success' : 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data awal.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 md:px-6 pt-4 md:pt-5">
      <div className="bg-white rounded-[28px] border border-[#E2EFE7] shadow-[0_8px_28px_rgba(15,61,46,0.07)] overflow-hidden h-[calc(100dvh-180px)] md:h-[calc(100dvh-124px)] min-h-[500px] grid grid-cols-1 md:grid-cols-12">
        {/* Kiri: Daftar Ruang & DM */}
        <aside
          className={`md:col-span-4 border-r border-[#E6F1EB] flex flex-col min-h-0 bg-white ${
            mobileThreadOpen ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="px-4 py-4 border-b border-[#EEF5F1] flex items-center justify-between gap-2">
            <div>
              <h1 className="text-lg font-extrabold text-[#0E241C]">Chat</h1>
              <p className="text-[11px] text-[#5F776D]">Ruang publik &amp; pesan pribadi</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => void handleOpenDmPicker()}
                className="rpg-btn-ghost px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                DM
              </button>
              {isStaff && (
                <button
                  onClick={() => setNewRoomOpen(true)}
                  className="rpg-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Ruang
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            <div>
              <p className="px-2 pb-1.5 text-[11px] font-bold text-[#5F776D] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#22B976]" /> Ruang Publik
              </p>
              {loadingRooms ? (
                <p className="px-2 py-3 text-xs text-[#6F877D]">Memuat ruang...</p>
              ) : publicRooms.length === 0 ? (
                <div className="p-3.5 rounded-2xl bg-[#F4FAF6] space-y-2">
                  <p className="text-xs text-[#5F776D]">Belum ada ruang obrolan.</p>
                  <button
                    onClick={() => void handleLoadStarter()}
                    disabled={seeding}
                    className="rpg-btn-gold px-3.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    {seeding ? 'Memuat...' : 'Muat Data Awal'}
                  </button>
                </div>
              ) : (
                <div className="space-y-1">
                  {publicRooms.map((room) => {
                    const active = room.id === activeRoomId;
                    return (
                      <button
                        key={room.id}
                        onClick={() => handleSelectRoom(room.id)}
                        className={`w-full text-left px-3 py-2.5 rounded-2xl flex items-center gap-3 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#0F3D2E] text-white'
                            : 'hover:bg-[#F3FAF6] text-[#0E241C]'
                        }`}
                      >
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            active ? 'bg-white/15 text-white' : 'bg-[#E6F4EC] text-[#0F3D2E]'
                          }`}
                        >
                          <Hash className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold truncate">{room.name}</span>
                            <span className={`text-[10px] shrink-0 ${active ? 'text-white/75' : 'text-[#6F877D]'}`}>
                              {formatClock(room.lastMessageAt)}
                            </span>
                          </div>
                          <p className={`text-xs truncate mt-0.5 ${active ? 'text-white/80' : 'text-[#5F776D]'}`}>
                            {room.lastMessageText}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <p className="px-2 pb-1.5 text-[11px] font-bold text-[#5F776D] flex items-center gap-1.5">
                <UserRound className="w-3.5 h-3.5 text-[#22B976]" /> Pesan Pribadi (DM)
              </p>
              {!user ? (
                <button
                  onClick={() => void signIn()}
                  className="w-full text-left px-3.5 py-3 rounded-2xl bg-[#F4FAF6] text-xs font-medium text-[#0F3D2E] hover:bg-[#E7F4ED] cursor-pointer"
                >
                  Masuk dengan Google untuk membuka DM.
                </button>
              ) : dmRooms.length === 0 ? (
                <p className="px-2 text-xs text-[#6F877D]">Belum ada DM. Klik tombol DM di atas.</p>
              ) : (
                <div className="space-y-1">
                  {dmRooms.map((room) => {
                    const active = room.id === activeRoomId;
                    return (
                      <button
                        key={room.id}
                        onClick={() => handleSelectRoom(room.id)}
                        className={`w-full text-left px-3 py-2.5 rounded-2xl flex items-center gap-3 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#0F3D2E] text-white'
                            : 'hover:bg-[#F3FAF6] text-[#0E241C]'
                        }`}
                      >
                        <SafeImage alt={room.name} fallbackTitle={room.name} className="w-10 h-10 rounded-full shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold truncate">{room.name}</span>
                            <span className={`text-[10px] shrink-0 ${active ? 'text-white/75' : 'text-[#6F877D]'}`}>
                              {formatClock(room.lastMessageAt)}
                            </span>
                          </div>
                          <p className={`text-xs truncate mt-0.5 ${active ? 'text-white/80' : 'text-[#5F776D]'}`}>
                            {room.lastMessageText}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* Kanan: Thread Pesan */}
        <section
          className={`md:col-span-8 flex flex-col min-h-0 bg-[#F7FCF9] ${
            mobileThreadOpen ? 'flex' : 'hidden md:flex'
          }`}
        >
          {activeRoom ? (
            <>
              <div className="px-4 py-3.5 border-b border-[#E6F1EB] flex items-center gap-3 bg-white">
                <button
                  onClick={() => setMobileThreadOpen(false)}
                  className="md:hidden w-9 h-9 rounded-xl bg-[#F0F7F3] flex items-center justify-center text-[#0F3D2E] cursor-pointer"
                  aria-label="Kembali"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="w-10 h-10 rounded-xl bg-[#E6F4EC] flex items-center justify-center text-[#0F3D2E] shrink-0">
                  {activeRoom.kind === 'dm' ? <UserRound className="w-4 h-4" /> : <Hash className="w-4 h-4" />}
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm sm:text-base font-extrabold text-[#0E241C] truncate">
                    {activeRoom.name}
                  </h2>
                  <p className="text-xs text-[#5F776D] truncate">{activeRoom.description}</p>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center px-6">
                    <p className="text-base font-bold text-[#0F3D2E]">Belum ada pesan</p>
                    <p className="text-xs text-[#5F776D] mt-1">Kirim sapaan pertamamu sekarang!</p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMine = user?.uid === msg.authorUid;
                    return (
                      <div
                        key={msg.id}
                        className={`flex items-end gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}
                      >
                        {!isMine && (
                          <button
                            type="button"
                            onClick={() => onNavigate?.('profile', msg.authorUid)}
                            className="shrink-0 mb-1 cursor-pointer"
                          >
                            <SafeImage
                              src={msg.authorAvatar}
                              alt={msg.authorName}
                              fallbackTitle={msg.authorName}
                              className="w-7 h-7 rounded-full object-cover"
                            />
                          </button>
                        )}
                        <div className={`max-w-[78%] sm:max-w-[66%] flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                          {!isMine && (
                            <button
                              type="button"
                              onClick={() => onNavigate?.('profile', msg.authorUid)}
                              className="flex items-center gap-1 text-[11px] mb-0.5 px-1 hover:underline cursor-pointer"
                            >
                              <span className="font-semibold text-[#3C564B]">{msg.authorName}</span>
                              {(msg.authorRole === 'admin' || msg.authorRole === 'staff') && (
                                <Crown className="w-3 h-3 text-[#22B976]" />
                              )}
                              {msg.authorRole === 'artist' && (
                                <BadgeCheck className="w-3 h-3 text-[#22B976]" />
                              )}
                            </button>
                          )}
                          <div
                            className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed break-words shadow-xs ${
                              isMine
                                ? 'bg-[#0F3D2E] text-white rounded-br-sm'
                                : 'bg-white text-[#0E241C] border border-[#E2EFE7] rounded-bl-sm'
                            }`}
                          >
                            {msg.text}
                          </div>
                          <span className="text-[10px] text-[#7A9188] mt-1 px-1">
                            {formatClock(msg.createdAt)}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              <form
                onSubmit={(e) => void handleSendMessage(e)}
                className="p-3 bg-white border-t border-[#E6F1EB] flex items-center gap-2"
              >
                <input
                  type="text"
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  maxLength={LIMITS.ROOM_MSG_MAX}
                  placeholder={user ? 'Tulis pesan...' : 'Masuk dengan Google untuk mengirim pesan...'}
                  className="rpg-input flex-1 px-4 py-2.5 text-sm rounded-full"
                />
                <button
                  type="submit"
                  disabled={sending || (!!user && !msgText.trim())}
                  className="rpg-btn-primary h-[42px] px-5 text-xs inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline">{user ? 'Kirim' : 'Masuk'}</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-2">
              <Users className="w-10 h-10 text-[#9FC4B1]" />
              <p className="text-base font-bold text-[#0E241C]">Pilih Ruang Obrolan</p>
              <p className="text-xs text-[#5F776D] max-w-xs">
                Pilih ruang publik di samping atau mulai DM baru dengan sesama penggemar.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Modal DM Baru */}
      {dmModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F3D2E]/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DFEEE5] shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EEF5F1] flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#0E241C]">Mulai Pesan Pribadi</h3>
              <button onClick={() => setDmModalOpen(false)} className="p-1.5 rounded-full hover:bg-[#F0F7F3] text-[#5F776D] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 max-h-80 overflow-y-auto space-y-1">
              {loadingDir ? (
                <p className="p-4 text-center text-xs text-[#5F776D]">Memuat daftar anggota...</p>
              ) : directory.length === 0 ? (
                <p className="p-4 text-center text-xs text-[#5F776D]">Belum ada anggota lain terdaftar.</p>
              ) : (
                directory.map((member) => (
                  <button
                    key={member.uid}
                    onClick={() => void handleStartDm(member)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-[#F3FAF6] text-left cursor-pointer"
                  >
                    <SafeImage
                      src={member.avatarUrl}
                      alt={member.displayName}
                      fallbackTitle={member.displayName}
                      className="w-10 h-10 rounded-full object-cover shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-[#0E241C] truncate">{member.displayName}</p>
                      <p className="text-xs text-[#5F776D] truncate">@{member.username}</p>
                    </div>
                    <span className="text-[11px] font-semibold text-[#22B976] capitalize">{member.role}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Buat Ruang Baru */}
      {newRoomOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F3D2E]/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DFEEE5] shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EEF5F1] flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#0E241C]">Buat Ruang Publik</h3>
              <button onClick={() => setNewRoomOpen(false)} className="p-1.5 rounded-full hover:bg-[#F0F7F3] text-[#5F776D] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreatePublicRoom(e)} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#0E241C] mb-1">Nama Ruang</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder="Contoh: Nobar Konser Draevens"
                  className="rpg-input w-full px-4 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0E241C] mb-1">Deskripsi Singkat</label>
                <input
                  type="text"
                  maxLength={240}
                  value={newRoomDesc}
                  onChange={(e) => setNewRoomDesc(e.target.value)}
                  placeholder="Topik utama ruang obrolan ini..."
                  className="rpg-input w-full px-4 py-2.5 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setNewRoomOpen(false)} className="rpg-btn-ghost px-4 py-2 text-xs cursor-pointer">
                  Batal
                </button>
                <button type="submit" disabled={creatingRoom} className="rpg-btn-primary px-5 py-2 text-xs cursor-pointer">
                  {creatingRoom ? 'Membuat...' : 'Buat Ruang'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
