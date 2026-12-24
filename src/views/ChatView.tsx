import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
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
  ArrowLeft,
  BadgeCheck,
  Crown,
  Hash,
  MessageSquarePlus,
  Pin,
  Plus,
  Send,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getCloudinarySettings, uploadToCloudinary } from '../lib/mediaUpload';
import { loadStarterRealmData } from '../lib/seedData';
import {
  ChatAccentColor,
  ChatMessage,
  ChatRoom,
  LIMITS,
  NavRoute,
  UserProfile,
} from '../lib/types';

interface ChatViewProps {
  initialRoomId?: string;
  onNavigate?: (route: NavRoute, refId?: string) => void;
}

const ACCENT_THEMES: Record<
  ChatAccentColor,
  {
    label: string;
    swatch: string;
    bubbleBg: string;
    activeBg: string;
    softBg: string;
    softText: string;
    borderSoft: string;
  }
> = {
  emerald: {
    label: 'Emerald',
    swatch: 'bg-[#18A96A]',
    bubbleBg: 'bg-[#0F3D2E] text-white',
    activeBg: 'bg-[#0F3D2E] text-white',
    softBg: 'bg-[#E6F4EC]',
    softText: 'text-[#0F3D2E]',
    borderSoft: 'border-[#C5E4D3]',
  },
  forest: {
    label: 'Forest',
    swatch: 'bg-[#1B4332]',
    bubbleBg: 'bg-[#1B4332] text-white',
    activeBg: 'bg-[#1B4332] text-white',
    softBg: 'bg-[#E4EFEA]',
    softText: 'text-[#1B4332]',
    borderSoft: 'border-[#B9D4C8]',
  },
  ocean: {
    label: 'Ocean',
    swatch: 'bg-[#0284C7]',
    bubbleBg: 'bg-[#0369A1] text-white',
    activeBg: 'bg-[#0369A1] text-white',
    softBg: 'bg-[#E0F2FE]',
    softText: 'text-[#0C4A6E]',
    borderSoft: 'border-[#BAE6FD]',
  },
  sunset: {
    label: 'Sunset',
    swatch: 'bg-[#EA580C]',
    bubbleBg: 'bg-[#C2410C] text-white',
    activeBg: 'bg-[#C2410C] text-white',
    softBg: 'bg-[#FFEDD5]',
    softText: 'text-[#7C2D12]',
    borderSoft: 'border-[#FED7AA]',
  },
  violet: {
    label: 'Violet',
    swatch: 'bg-[#7C3AED]',
    bubbleBg: 'bg-[#6D28D9] text-white',
    activeBg: 'bg-[#6D28D9] text-white',
    softBg: 'bg-[#EDE9FE]',
    softText: 'text-[#4C1D95]',
    borderSoft: 'border-[#DDD6FE]',
  },
  rose: {
    label: 'Rose',
    swatch: 'bg-[#E11D48]',
    bubbleBg: 'bg-[#BE123C] text-white',
    activeBg: 'bg-[#BE123C] text-white',
    softBg: 'bg-[#FFE4E6]',
    softText: 'text-[#881337]',
    borderSoft: 'border-[#FECDD3]',
  },
  slate: {
    label: 'Slate',
    swatch: 'bg-[#334155]',
    bubbleBg: 'bg-[#1E293B] text-white',
    activeBg: 'bg-[#1E293B] text-white',
    softBg: 'bg-[#E2E8F0]',
    softText: 'text-[#0F172A]',
    borderSoft: 'border-[#CBD5E1]',
  },
};

const TOPIC_OPTIONS = ['Umum', 'Artis', 'Musik', 'Acara', 'Fandom', 'Santai'];

function getTheme(accent?: ChatAccentColor) {
  return ACCENT_THEMES[accent && accent in ACCENT_THEMES ? accent : 'emerald'];
}

function formatClock(ts?: { toMillis?: () => number }): string {
  const ms = ts?.toMillis?.();
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

export function ChatView({ initialRoomId, onNavigate }: ChatViewProps) {
  const { user, profile, isStaff, platformConfig, signIn } = useAuth();
  const { showToast } = useToast();
  const cloudSettings = getCloudinarySettings(platformConfig);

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

  // Create & Customize Group Modal state
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<ChatRoom | null>(null);
  const [roomName, setRoomName] = useState('');
  const [roomDesc, setRoomDesc] = useState('');
  const [roomTopic, setRoomTopic] = useState('Umum');
  const [roomAccent, setRoomAccent] = useState<ChatAccentColor>('emerald');
  const [roomAvatarUrl, setRoomAvatarUrl] = useState('');
  const [roomBannerUrl, setRoomBannerUrl] = useState('');
  const [roomAnnouncement, setRoomAnnouncement] = useState('');
  const [savingRoom, setSavingRoom] = useState(false);
  const [uploadingField, setUploadingField] = useState<'avatar' | 'banner' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLoadingRooms(true);
    const q = query(collection(db, 'chatRooms'), where('kind', '==', 'public'), limit(30));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatRoom, 'id'>) }))
          .sort((a, b) => (b.lastMessageAt?.toMillis?.() || 0) - (a.lastMessageAt?.toMillis?.() || 0));
        setPublicRooms(list);
        setLoadingRooms(false);
        setActiveRoomId((curr) =>
          curr && list.some((r) => r.id === curr)
            ? curr
            : initialRoomId || list[0]?.id || curr
        );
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

  const activeTheme = getTheme(activeRoom?.accentColor);
  const canCustomizeActive = Boolean(
    activeRoom &&
      activeRoom.kind === 'public' &&
      user &&
      (isStaff || activeRoom.createdByUid === user.uid)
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

  const openCreateRoom = async () => {
    if (!user) {
      await signIn();
      return;
    }
    setEditingRoom(null);
    setRoomName('');
    setRoomDesc('');
    setRoomTopic('Umum');
    setRoomAccent('emerald');
    setRoomAvatarUrl('');
    setRoomBannerUrl('');
    setRoomAnnouncement('');
    setConfirmDelete(false);
    setRoomModalOpen(true);
  };

  const openCustomizeRoom = (room: ChatRoom) => {
    setEditingRoom(room);
    setRoomName(room.name);
    setRoomDesc(room.description || '');
    setRoomTopic(room.topic || 'Umum');
    setRoomAccent(room.accentColor && room.accentColor in ACCENT_THEMES ? room.accentColor : 'emerald');
    setRoomAvatarUrl(room.avatarUrl || '');
    setRoomBannerUrl(room.bannerUrl || '');
    setRoomAnnouncement(room.announcement || '');
    setConfirmDelete(false);
    setRoomModalOpen(true);
  };

  const handleUploadRoomImage = async (file: File | null, field: 'avatar' | 'banner') => {
    if (!file) return;
    if (!cloudSettings.configured) {
      showToast('Cloudinary belum diatur. Tempel URL gambar langsung.', 'info');
      return;
    }
    setUploadingField(field);
    try {
      const res = await uploadToCloudinary(file, 'image', cloudSettings);
      if (field === 'avatar') setRoomAvatarUrl(res.secureUrl);
      else setRoomBannerUrl(res.secureUrl);
      showToast(field === 'avatar' ? 'Ikon grup diunggah.' : 'Banner grup diunggah.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunggah gambar.', 'error');
    } finally {
      setUploadingField(null);
    }
  };

  const handleSaveRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signIn();
      return;
    }
    const name = roomName.trim();
    if (name.length < 2) {
      showToast('Nama grup minimal 2 karakter.', 'error');
      return;
    }
    setSavingRoom(true);
    try {
      const customFields = {
        name: name.slice(0, 80),
        description: roomDesc.trim().slice(0, 240) || 'Ruang obrolan komunitas.',
        topic: roomTopic.trim().slice(0, 40) || 'Umum',
        accentColor: roomAccent,
        avatarUrl: roomAvatarUrl.trim().slice(0, 600),
        bannerUrl: roomBannerUrl.trim().slice(0, 600),
        announcement: roomAnnouncement.trim().slice(0, 300),
      };

      if (editingRoom) {
        await updateDoc(doc(db, 'chatRooms', editingRoom.id), customFields);
        showToast(`Grup "${name}" diperbarui!`, 'success');
      } else {
        const ref = await addDoc(collection(db, 'chatRooms'), {
          ...customFields,
          kind: 'public',
          participantUids: [],
          createdByUid: user.uid,
          lastMessageText: 'Grup baru telah dibuat!',
          lastMessageAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        });
        setActiveRoomId(ref.id);
        setMobileThreadOpen(true);
        showToast(`Grup "${name}" berhasil dibuat!`, 'success');
      }
      setRoomModalOpen(false);
    } catch (err) {
      console.error('Save chat room error:', err);
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan grup.', 'error');
    } finally {
      setSavingRoom(false);
    }
  };

  const handleDeleteRoom = async () => {
    if (!editingRoom || !user) return;
    setSavingRoom(true);
    try {
      await deleteDoc(doc(db, 'chatRooms', editingRoom.id));
      if (activeRoomId === editingRoom.id) {
        setActiveRoomId(null);
        setMobileThreadOpen(false);
      }
      setRoomModalOpen(false);
      showToast(`Grup "${editingRoom.name}" dihapus.`, 'info');
    } catch (err) {
      console.error('Delete chat room error:', err);
      showToast(err instanceof Error ? err.message : 'Gagal menghapus grup.', 'error');
    } finally {
      setSavingRoom(false);
    }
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
      <div className="rpg-panel rounded-[30px] overflow-hidden h-[calc(100dvh-180px)] md:h-[calc(100dvh-124px)] min-h-[500px] grid grid-cols-1 md:grid-cols-12">
        {/* Kiri: Daftar Grup & DM */}
        <aside
          className={`md:col-span-4 border-r border-[#E6F1EB] flex flex-col min-h-0 bg-white ${
            mobileThreadOpen ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="px-4 py-4 border-b border-[#EEF5F1] flex items-center justify-between gap-2">
            <div>
              <h1 className="text-lg font-extrabold text-[#0E241C]">Chat</h1>
              <p className="text-[11px] text-[#5F776D]">Grup kustom &amp; pesan pribadi</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => void handleOpenDmPicker()}
                className="rpg-btn-ghost px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                DM
              </button>
              <button
                onClick={() => void openCreateRoom()}
                className="rpg-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Grup
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            <div>
              <p className="px-2 pb-1.5 text-[11px] font-bold text-[#5F776D] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#22B976]" /> Grup Obrolan
              </p>
              {loadingRooms ? (
                <p className="px-2 py-3 text-xs text-[#6F877D]">Memuat grup...</p>
              ) : publicRooms.length === 0 ? (
                <div className="p-3.5 rounded-2xl bg-[#F4FAF6] space-y-2">
                  <p className="text-xs text-[#5F776D]">Belum ada grup obrolan.</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => void openCreateRoom()}
                      className="rpg-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      Buat Grup
                    </button>
                    {isStaff && (
                      <button
                        onClick={() => void handleLoadStarter()}
                        disabled={seeding}
                        className="rpg-btn-gold px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        {seeding ? 'Memuat...' : 'Muat Awal'}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  {publicRooms.map((room) => {
                    const active = room.id === activeRoomId;
                    const theme = getTheme(room.accentColor);
                    return (
                      <button
                        key={room.id}
                        onClick={() => handleSelectRoom(room.id)}
                        className={`w-full text-left px-3 py-2.5 rounded-2xl flex items-center gap-3 transition-colors cursor-pointer ${
                          active
                            ? theme.activeBg
                            : 'hover:bg-[#F3FAF6] text-[#0E241C]'
                        }`}
                      >
                        {room.avatarUrl ? (
                          <SafeImage
                            src={room.avatarUrl}
                            alt={room.name}
                            fallbackTitle={room.name}
                            className="w-10 h-10 rounded-xl object-cover shrink-0 ring-1 ring-white/40"
                          />
                        ) : (
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              active ? 'bg-white/18 text-white' : `${theme.softBg} ${theme.softText}`
                            }`}
                          >
                            <Hash className="w-4 h-4" />
                          </div>
                        )}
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
              <div className="relative overflow-hidden border-b border-[#E6F1EB] bg-white">
                {activeRoom.bannerUrl && (
                  <>
                    <SafeImage
                      src={activeRoom.bannerUrl}
                      alt={activeRoom.name}
                      className="absolute inset-0 w-full h-full object-cover opacity-22 pointer-events-none"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-white/92 via-white/80 to-white/85 pointer-events-none" />
                  </>
                )}
                <div className="relative z-10 px-4 py-3.5 flex items-center gap-3">
                  <button
                    onClick={() => setMobileThreadOpen(false)}
                    className="md:hidden w-9 h-9 rounded-xl bg-[#F0F7F3] flex items-center justify-center text-[#0F3D2E] cursor-pointer"
                    aria-label="Kembali"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  {activeRoom.avatarUrl ? (
                    <SafeImage
                      src={activeRoom.avatarUrl}
                      alt={activeRoom.name}
                      fallbackTitle={activeRoom.name}
                      className="w-10 h-10 rounded-xl object-cover shrink-0 shadow-xs ring-1 ring-black/8"
                    />
                  ) : (
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${activeTheme.softBg} ${activeTheme.softText}`}
                    >
                      {activeRoom.kind === 'dm' ? (
                        <UserRound className="w-4 h-4" />
                      ) : (
                        <Hash className="w-4 h-4" />
                      )}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm sm:text-base font-extrabold text-[#0E241C] truncate">
                        {activeRoom.name}
                      </h2>
                      {activeRoom.topic && activeRoom.kind === 'public' && (
                        <span
                          className={`hidden sm:inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${activeTheme.softBg} ${activeTheme.softText}`}
                        >
                          {activeRoom.topic}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#5F776D] truncate">{activeRoom.description}</p>
                  </div>
                  {canCustomizeActive && (
                    <button
                      type="button"
                      onClick={() => openCustomizeRoom(activeRoom)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/85 hover:bg-white border border-black/10 text-xs font-semibold text-[#0E241C] shadow-xs cursor-pointer shrink-0"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Atur Grup</span>
                    </button>
                  )}
                </div>
              </div>

              {activeRoom.announcement && (
                <div
                  className={`px-4 py-2 border-b flex items-start gap-2 text-xs ${activeTheme.softBg} ${activeTheme.softText} ${activeTheme.borderSoft}`}
                >
                  <Pin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <p className="leading-snug font-medium line-clamp-2">{activeRoom.announcement}</p>
                </div>
              )}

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
                                ? `${activeTheme.bubbleBg} rounded-br-sm`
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
              <p className="text-base font-bold text-[#0E241C]">Pilih Grup Obrolan</p>
              <p className="text-xs text-[#5F776D] max-w-xs">
                Pilih grup di samping, buat grup kustom baru, atau mulai DM pribadi.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Modal DM Baru */}
      {dmModalOpen && (
        <div className="fixed inset-0 z-[90] bg-[#0F3D2E]/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="liquid-glass-sheet rounded-[28px] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-black/8 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#0E241C]">Mulai Pesan Pribadi</h3>
              <button onClick={() => setDmModalOpen(false)} className="liquid-glass-circle w-8 h-8 rounded-full flex items-center justify-center text-[#5F776D] cursor-pointer">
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
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-black/5 text-left cursor-pointer"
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

      {/* Modal Buat / Kustomisasi Grup Chat */}
      {roomModalOpen && (
        <div
          className="fixed inset-0 z-[90] bg-black/32 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !savingRoom && setRoomModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet rounded-t-[30px] sm:rounded-[30px] w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-4 fx-enter"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold text-[#0D1612]">
                  {editingRoom ? 'Kustomisasi Grup' : 'Buat Grup Obrolan Baru'}
                </h3>
                <p className="text-xs text-[#58665F]">
                  Atur nama, topik, ikon, banner, pengumuman, dan warna tema grup.
                </p>
              </div>
              <button
                type="button"
                disabled={savingRoom}
                onClick={() => setRoomModalOpen(false)}
                className="liquid-glass-circle w-8 h-8 rounded-full flex items-center justify-center text-[#5F776D] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveRoom(e)} className="space-y-4">
              {/* Live Preview Bar */}
              <div className="relative rounded-2xl overflow-hidden border border-black/8 bg-white p-3 flex items-center gap-3">
                {roomBannerUrl && (
                  <>
                    <SafeImage
                      src={roomBannerUrl}
                      alt="Banner"
                      className="absolute inset-0 w-full h-full object-cover opacity-25 pointer-events-none"
                    />
                    <div className="absolute inset-0 bg-white/65 pointer-events-none" />
                  </>
                )}
                <div className="relative z-10 flex items-center gap-3 min-w-0 flex-1">
                  {roomAvatarUrl ? (
                    <SafeImage
                      src={roomAvatarUrl}
                      alt={roomName || 'Grup'}
                      fallbackTitle={roomName || 'G'}
                      className="w-11 h-11 rounded-xl object-cover shrink-0 shadow-xs"
                    />
                  ) : (
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${getTheme(roomAccent).softBg} ${getTheme(roomAccent).softText}`}
                    >
                      <Hash className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#0D1612] truncate">
                      {roomName.trim() || 'Nama Grup'}
                    </p>
                    <p className="text-xs text-[#58665F] truncate">
                      {roomDesc.trim() || 'Deskripsi singkat grup obrolan'}
                    </p>
                  </div>
                </div>
                <span className={`relative z-10 px-3 py-1 rounded-full text-[11px] font-bold shrink-0 ${getTheme(roomAccent).bubbleBg}`}>
                  Contoh
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#0D1612]">Nama Grup</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    placeholder="Contoh: Nobar Konser"
                    className="rpg-input w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#0D1612]">Topik</label>
                  <select
                    value={roomTopic}
                    onChange={(e) => setRoomTopic(e.target.value)}
                    className="rpg-input w-full px-3.5 py-2.5 text-sm"
                  >
                    {TOPIC_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#0D1612]">Deskripsi Grup</label>
                <input
                  type="text"
                  maxLength={240}
                  value={roomDesc}
                  onChange={(e) => setRoomDesc(e.target.value)}
                  placeholder="Topik utama grup obrolan ini..."
                  className="rpg-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#0D1612]">
                  Pengumuman / Aturan Pinned (opsional)
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={roomAnnouncement}
                  onChange={(e) => setRoomAnnouncement(e.target.value)}
                  placeholder="Pesan yang selalu tampil di bagian atas ruang chat..."
                  className="rpg-input w-full px-3.5 py-2 text-sm resize-none"
                />
              </div>

              {/* Theme Color Swatches */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-[#0D1612]">Tema Warna Grup</label>
                <div className="flex flex-wrap items-center gap-2">
                  {(Object.keys(ACCENT_THEMES) as ChatAccentColor[]).map((colorKey) => {
                    const theme = ACCENT_THEMES[colorKey];
                    const selected = roomAccent === colorKey;
                    return (
                      <button
                        key={colorKey}
                        type="button"
                        onClick={() => setRoomAccent(colorKey)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-all ${
                          selected
                            ? 'bg-white border-[#0D1612] shadow-sm scale-105'
                            : 'bg-white/60 border-black/10 text-[#4B5A53]'
                        }`}
                      >
                        <span className={`w-3.5 h-3.5 rounded-full ${theme.swatch}`} />
                        {theme.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Avatar & Banner Upload / URL */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#0D1612]">Ikon / Foto Grup (URL)</label>
                  <input
                    value={roomAvatarUrl}
                    onChange={(e) => setRoomAvatarUrl(e.target.value)}
                    placeholder="https://..."
                    className="rpg-input w-full px-3 py-2 text-xs font-mono"
                  />
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#18A96A] cursor-pointer hover:underline">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingField === 'avatar' ? 'Mengunggah...' : 'Unggah ikon'}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => void handleUploadRoomImage(e.target.files?.[0] || null, 'avatar')}
                    />
                  </label>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#0D1612]">Banner Header (URL)</label>
                  <input
                    value={roomBannerUrl}
                    onChange={(e) => setRoomBannerUrl(e.target.value)}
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
                      onChange={(e) => void handleUploadRoomImage(e.target.files?.[0] || null, 'banner')}
                    />
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/8">
                {editingRoom ? (
                  confirmDelete ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={savingRoom}
                        onClick={() => void handleDeleteRoom()}
                        className="px-3.5 py-2 rounded-full bg-[#D70015] text-white text-xs font-semibold cursor-pointer"
                      >
                        Ya, Hapus Grup
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="text-xs font-semibold text-[#58665F] cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#FF3B30]/12 text-[#D70015] text-xs font-semibold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus Grup
                    </button>
                  )
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={savingRoom}
                    onClick={() => setRoomModalOpen(false)}
                    className="rpg-btn-ghost px-4 py-2 text-xs cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingRoom || uploadingField !== null}
                    className="rpg-btn-primary px-5 py-2 text-xs cursor-pointer disabled:opacity-60"
                  >
                    {savingRoom ? 'Menyimpan...' : editingRoom ? 'Simpan Perubahan' : 'Buat Grup'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
