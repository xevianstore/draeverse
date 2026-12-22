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
import { RpgPanel } from '../components/RpgUi';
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

export function ChatView({ initialRoomId }: ChatViewProps) {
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

  // Mobile pane state: false = list, true = thread
  const [mobileThreadOpen, setMobileThreadOpen] = useState(!!initialRoomId);

  // Modals
  const [dmModalOpen, setDmModalOpen] = useState(false);
  const [directory, setDirectory] = useState<UserProfile[]>([]);
  const [loadingDir, setLoadingDir] = useState(false);

  const [newRoomOpen, setNewRoomOpen] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomDesc, setNewRoomDesc] = useState('');
  const [creatingRoom, setCreatingRoom] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);

  // Public chat rooms listener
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

  // DM rooms listener (signed in only)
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

  // Active room messages listener
  useEffect(() => {
    if (!activeRoom) {
      setMessages([]);
      return;
    }
    const q = query(
      collection(db, 'chatRooms', activeRoom.id, 'messages'),
      limit(60)
    );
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
        snap.docs
          .map((d) => d.data() as UserProfile)
          .filter((u) => u.uid !== user.uid)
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
    <div className="max-w-[1280px] mx-auto px-4 md:px-6 pt-4 md:pt-6">
      <RpgPanel className="overflow-hidden h-[calc(100dvh-148px)] md:h-[calc(100dvh-132px)] min-h-[520px] grid grid-cols-1 md:grid-cols-12" corners={false}>
        {/* LEFT PANE: Room & DM List */}
        <aside
          className={`md:col-span-4 border-r border-[#1F4437]/55 flex flex-col min-h-0 bg-[#07130F]/80 ${
            mobileThreadOpen ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="px-4 py-3.5 border-b border-[#1F4437]/55 flex items-center justify-between gap-2">
            <div>
              <h1 className="font-display text-lg font-bold text-[#F2F7F5]">Chat</h1>
              <p className="text-[11px] text-[#98AFA7]">Ruang publik &amp; pesan pribadi</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => void handleOpenDmPicker()}
                className="rpg-btn-ghost px-2.5 py-1.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                title="Mulai DM baru"
              >
                <MessageSquarePlus className="w-3.5 h-3.5 text-[#67E8B8]" />
                DM
              </button>
              {isStaff && (
                <button
                  onClick={() => setNewRoomOpen(true)}
                  className="rpg-btn-gold px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  title="Buat ruang publik baru"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Ruang
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
            {/* Public Rooms */}
            <div>
              <p className="px-2 pb-1.5 text-[10px] font-display font-semibold tracking-widest text-[#D8B66E] uppercase flex items-center gap-1.5">
                <Users className="w-3 h-3" /> Ruang Publik
              </p>
              {loadingRooms ? (
                <p className="px-2 py-3 text-xs text-[#8FA89F]">Memuat ruang...</p>
              ) : publicRooms.length === 0 ? (
                <div className="p-3 rounded-lg border border-[#1F4437]/45 bg-[#0A1A15]/60 space-y-2">
                  <p className="text-xs text-[#98AFA7]">Belum ada ruang obrolan.</p>
                  <button
                    onClick={() => void handleLoadStarter()}
                    disabled={seeding}
                    className="rpg-btn-gold px-3 py-1.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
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
                        className={`w-full text-left px-3 py-2.5 rounded-lg flex items-start gap-2.5 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#143328] border border-[#67E8B8]/40 text-[#F2F7F5]'
                            : 'hover:bg-[#0D211A] border border-transparent text-[#DCECE6]'
                        }`}
                      >
                        <div className="w-9 h-9 rounded-lg bg-[#0A1E17] border border-[#34705B]/55 flex items-center justify-center text-[#67E8B8] shrink-0">
                          <Hash className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs sm:text-sm font-semibold truncate">{room.name}</span>
                            <span className="text-[10px] text-[#8FA89F] shrink-0">
                              {formatClock(room.lastMessageAt)}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#8FA89F] truncate mt-0.5">{room.lastMessageText}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* DM Rooms */}
            <div>
              <p className="px-2 pb-1.5 text-[10px] font-display font-semibold tracking-widest text-[#D8B66E] uppercase flex items-center gap-1.5">
                <UserRound className="w-3 h-3" /> Pesan Pribadi (DM)
              </p>
              {!user ? (
                <button
                  onClick={() => void signIn()}
                  className="w-full text-left px-3 py-2.5 rounded-lg bg-[#0A1A15]/70 border border-[#1F4437]/45 text-xs text-[#98AFA7] hover:text-[#67E8B8] cursor-pointer"
                >
                  Masuk dengan Google untuk membuka DM.
                </button>
              ) : dmRooms.length === 0 ? (
                <p className="px-2 text-xs text-[#8FA89F]">Belum ada DM. Klik tombol DM di atas untuk mulai ngobrol.</p>
              ) : (
                <div className="space-y-1">
                  {dmRooms.map((room) => {
                    const active = room.id === activeRoomId;
                    return (
                      <button
                        key={room.id}
                        onClick={() => handleSelectRoom(room.id)}
                        className={`w-full text-left px-3 py-2.5 rounded-lg flex items-start gap-2.5 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1F2A22] border border-[#D8B66E]/45 text-[#F2F7F5]'
                            : 'hover:bg-[#0D211A] border border-transparent text-[#DCECE6]'
                        }`}
                      >
                        <SafeImage
                          alt={room.name}
                          fallbackTitle={room.name}
                          className="w-9 h-9 rounded-full shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs sm:text-sm font-semibold truncate">{room.name}</span>
                            <span className="text-[10px] text-[#8FA89F] shrink-0">
                              {formatClock(room.lastMessageAt)}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#8FA89F] truncate mt-0.5">{room.lastMessageText}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* RIGHT PANE: Active Message Thread */}
        <section
          className={`md:col-span-8 flex flex-col min-h-0 bg-[#050C0A]/75 ${
            mobileThreadOpen ? 'flex' : 'hidden md:flex'
          }`}
        >
          {activeRoom ? (
            <>
              {/* Thread Header */}
              <div className="px-4 py-3 border-b border-[#1F4437]/55 flex items-center gap-3 bg-[#07130F]/70">
                <button
                  onClick={() => setMobileThreadOpen(false)}
                  className="md:hidden p-1.5 rounded-lg border border-[#1F4437]/60 text-[#DCECE6] cursor-pointer"
                  aria-label="Kembali"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="w-9 h-9 rounded-lg bg-[#10261F] border border-[#34705B]/55 flex items-center justify-center text-[#67E8B8] shrink-0">
                  {activeRoom.kind === 'dm' ? <UserRound className="w-4 h-4" /> : <Hash className="w-4 h-4" />}
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-sm sm:text-base font-bold text-[#F2F7F5] truncate">
                    {activeRoom.name}
                  </h2>
                  <p className="text-[11px] text-[#98AFA7] truncate">{activeRoom.description}</p>
                </div>
              </div>

              {/* Messages List */}
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center px-6">
                    <p className="font-display text-base font-semibold text-[#D8B66E]">
                      Belum ada pesan di sini
                    </p>
                    <p className="text-xs text-[#98AFA7] mt-1">
                      Kirim sapaan pertamamu untuk memulai obrolan!
                    </p>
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
                          <SafeImage
                            src={msg.authorAvatar}
                            alt={msg.authorName}
                            fallbackTitle={msg.authorName}
                            className="w-7 h-7 rounded-full object-cover shrink-0 mb-0.5"
                          />
                        )}
                        <div className={`max-w-[78%] sm:max-w-[68%] ${isMine ? 'items-end' : 'items-start'} flex flex-col`}>
                          {!isMine && (
                            <div className="flex items-center gap-1 text-[11px] mb-0.5 px-1">
                              <span className="font-semibold text-[#C6DBD3]">{msg.authorName}</span>
                              {(msg.authorRole === 'admin' || msg.authorRole === 'staff') && (
                                <Crown className="w-3 h-3 text-[#D8B66E]" />
                              )}
                              {msg.authorRole === 'artist' && (
                                <BadgeCheck className="w-3 h-3 text-[#67E8B8]" />
                              )}
                            </div>
                          )}
                          <div
                            className={`px-3.5 py-2 rounded-2xl text-xs sm:text-sm leading-relaxed break-words ${
                              isMine
                                ? 'bg-gradient-to-br from-[#174A38] to-[#0F3125] text-[#F2F7F5] border border-[#67E8B8]/40 rounded-br-sm'
                                : 'bg-[#0C1D17] text-[#E6F1ED] border border-[#1F4437]/65 rounded-bl-sm'
                            }`}
                          >
                            {msg.text}
                          </div>
                          <span className="text-[10px] text-[#6F887F] mt-0.5 px-1">
                            {formatClock(msg.createdAt)}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              {/* Message Composer */}
              <form
                onSubmit={(e) => void handleSendMessage(e)}
                className="p-3 border-t border-[#1F4437]/55 bg-[#07130F]/85 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  maxLength={LIMITS.ROOM_MSG_MAX}
                  placeholder={user ? 'Tulis pesan...' : 'Masuk dengan Google untuk mengirim pesan...'}
                  className="rpg-input flex-1 px-4 py-2.5 rounded-xl text-sm"
                />
                <button
                  type="submit"
                  disabled={sending || (!!user && !msgText.trim())}
                  className="rpg-btn-primary h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline">{user ? 'Kirim' : 'Masuk'}</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
              <Users className="w-10 h-10 text-[#34705B]" />
              <p className="font-display text-lg font-semibold text-[#F2F7F5]">Pilih Ruang Obrolan</p>
              <p className="text-xs text-[#98AFA7] max-w-xs">
                Pilih salah satu ruang publik di samping atau mulai pesan pribadi (DM) dengan penggemar dan artis lainnya.
              </p>
            </div>
          )}
        </section>
      </RpgPanel>

      {/* DM Picker Modal */}
      {dmModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <RpgPanel variant="gold" className="w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1F4437]/60 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#D8B66E]">Mulai Pesan Pribadi (DM)</h3>
              <button
                onClick={() => setDmModalOpen(false)}
                className="p-1 text-[#98AFA7] hover:text-[#F2F7F5] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 max-h-80 overflow-y-auto space-y-1.5">
              {loadingDir ? (
                <p className="p-4 text-center text-xs text-[#98AFA7]">Memuat daftar anggota...</p>
              ) : directory.length === 0 ? (
                <p className="p-4 text-center text-xs text-[#98AFA7]">
                  Belum ada anggota lain yang terdaftar.
                </p>
              ) : (
                directory.map((member) => (
                  <button
                    key={member.uid}
                    onClick={() => void handleStartDm(member)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[#132E24] transition-colors text-left cursor-pointer"
                  >
                    <SafeImage
                      src={member.avatarUrl}
                      alt={member.displayName}
                      fallbackTitle={member.displayName}
                      className="w-9 h-9 rounded-full object-cover shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[#F2F7F5] truncate">{member.displayName}</p>
                      <p className="text-xs text-[#98AFA7] truncate">@{member.username}</p>
                    </div>
                    <span className="text-[10px] uppercase font-display text-[#67E8B8]">{member.role}</span>
                  </button>
                ))
              )}
            </div>
          </RpgPanel>
        </div>
      )}

      {/* New Public Room Modal (Staff Only) */}
      {newRoomOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <RpgPanel variant="gold" className="w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1F4437]/60 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#D8B66E]">Buat Ruang Publik</h3>
              <button
                onClick={() => setNewRoomOpen(false)}
                className="p-1 text-[#98AFA7] hover:text-[#F2F7F5] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreatePublicRoom(e)} className="p-4 space-y-3">
              <div>
                <label className="block text-xs text-[#C6DBD3] mb-1">Nama Ruang</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder="Contoh: Nobar Konser Draevens"
                  className="rpg-input w-full px-3 py-2 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[#C6DBD3] mb-1">Deskripsi Singkat</label>
                <input
                  type="text"
                  maxLength={240}
                  value={newRoomDesc}
                  onChange={(e) => setNewRoomDesc(e.target.value)}
                  placeholder="Topik utama ruang obrolan ini..."
                  className="rpg-input w-full px-3 py-2 rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewRoomOpen(false)}
                  className="rpg-btn-ghost px-4 py-2 rounded-lg text-xs cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creatingRoom}
                  className="rpg-btn-primary px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  {creatingRoom ? 'Membuat...' : 'Buat Ruang'}
                </button>
              </div>
            </form>
          </RpgPanel>
        </div>
      )}
    </div>
  );
}
