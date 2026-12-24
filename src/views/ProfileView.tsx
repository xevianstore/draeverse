import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BadgeCheck,
  Bell,
  Bookmark,
  Camera,
  ChevronLeft,
  Clock,
  Film,
  Grid3X3,
  Heart,
  LogOut,
  MessageCircle,
  MessageSquareText,
  Play,
  PlayCircle,
  Plus,
  Search,
  Settings,
  Share2,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { RpgArtCard } from '../components/RpgUi';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { useUploads } from '../context/UploadContext';
import { BRAND_INFO, DRAEVERSE_LOGO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getCloudinarySettings, uploadToCloudinary } from '../lib/mediaUpload';
import {
  Artist,
  formatCount,
  formatDuration,
  Friendship,
  MediaItem,
  NavRoute,
  POST_TOPICS,
  Post,
  ShortVideo,
  UserProfile,
} from '../lib/types';

interface ProfileViewProps {
  targetUid?: string;
  onBack?: () => void;
  onNavigate: (route: NavRoute, refId?: string) => void;
}

type ProfileTab = 'shorts' | 'videos' | 'posts' | 'liked' | 'saved';

function chunkArray<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export function ProfileView({ targetUid, onBack, onNavigate }: ProfileViewProps) {
  const {
    user,
    profile: myProfile,
    privateInfo,
    isStaff,
    followedUids,
    platformConfig,
    signIn,
    signOut,
    toggleFollow,
    updateProfileFields,
    updateNotificationPrefs,
  } = useAuth();
  const { lastCompletedShortAt, lastCompletedMediaAt } = useUploads();
  const { showToast } = useToast();

  const effectiveUid = targetUid || user?.uid || '';
  const isOwnProfile = Boolean(user && effectiveUid === user.uid);

  const [viewedProfile, setViewedProfile] = useState<UserProfile | null>(null);
  const [artistCard, setArtistCard] = useState<Artist | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [profileNotFound, setProfileNotFound] = useState(false);

  const [shorts, setShorts] = useState<ShortVideo[]>([]);
  const [videos, setVideos] = useState<MediaItem[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [likedShorts, setLikedShorts] = useState<ShortVideo[]>([]);
  const [savedShorts, setSavedShorts] = useState<ShortVideo[]>([]);
  const [loadingContent, setLoadingContent] = useState(false);

  const [friendship, setFriendship] = useState<Friendship | null>(null);
  const [friendBusy, setFriendBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'short'; id: string; title: string }
    | { kind: 'video'; id: string; title: string }
    | { kind: 'post'; id: string; title: string }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  const [activeTab, setActiveTab] = useState<ProfileTab>('shorts');
  const [followBusy, setFollowBusy] = useState(false);
  const [dmBusy, setDmBusy] = useState(false);

  // Settings / Edit Profile Modal
  const [editOpen, setEditOpen] = useState(false);
  const [editTab, setEditTab] = useState<'profile' | 'notifications'>('profile');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync own profile edits
  useEffect(() => {
    if (isOwnProfile && myProfile) {
      setViewedProfile(myProfile);
      setProfileNotFound(false);
      setDisplayName(myProfile.displayName || '');
      setUsername(myProfile.username || '');
      setBio(myProfile.bio || '');
      setAvatarUrl(myProfile.avatarUrl || '');
    }
  }, [isOwnProfile, myProfile]);

  // Reset tab when switching user
  useEffect(() => {
    if (!isOwnProfile && (activeTab === 'liked' || activeTab === 'saved')) {
      setActiveTab('shorts');
    }
  }, [isOwnProfile, activeTab]);

  // Fetch public profile when viewing someone else
  useEffect(() => {
    if (!effectiveUid) {
      setViewedProfile(null);
      setArtistCard(null);
      setProfileNotFound(false);
      return;
    }

    let cancelled = false;
    (async () => {
      if (!isOwnProfile) setLoadingProfile(true);
      try {
        const [userSnap, artistSnap] = await Promise.all([
          isOwnProfile ? Promise.resolve(null) : getDoc(doc(db, 'users', effectiveUid)),
          getDocs(query(collection(db, 'artists'), where('ownerUid', '==', effectiveUid), limit(1))),
        ]);
        if (cancelled) return;

        if (!artistSnap.empty) {
          setArtistCard({
            id: artistSnap.docs[0].id,
            ...(artistSnap.docs[0].data() as Omit<Artist, 'id'>),
          });
        } else {
          setArtistCard(null);
        }

        if (!isOwnProfile) {
          if (userSnap && userSnap.exists()) {
            setViewedProfile(userSnap.data() as UserProfile);
            setProfileNotFound(false);
          } else if (!artistSnap.empty) {
            const a = artistSnap.docs[0].data() as Artist;
            setViewedProfile({
              uid: effectiveUid,
              displayName: a.stageName,
              username: a.handle,
              avatarUrl: a.avatarUrl || '',
              bio: a.bio || '',
              role: 'artist',
              isVerified: a.isVerified,
              followerCount: a.followerCount || 0,
              followingCount: 0,
            });
            setProfileNotFound(false);
          } else {
            setViewedProfile(null);
            setProfileNotFound(true);
          }
        }
      } catch (err) {
        console.error('Public profile load error:', err);
        if (!cancelled && !isOwnProfile) setProfileNotFound(true);
      } finally {
        if (!cancelled) setLoadingProfile(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [effectiveUid, isOwnProfile]);

  // Load friendship status when viewing someone else
  useEffect(() => {
    if (!user || !effectiveUid || isOwnProfile) {
      setFriendship(null);
      return;
    }
    const pairId = [user.uid, effectiveUid].sort().join('_');
    let cancelled = false;
    getDoc(doc(db, 'friendships', pairId))
      .then((snap) => {
        if (cancelled) return;
        setFriendship(snap.exists() ? ({ id: snap.id, ...(snap.data() as Omit<Friendship, 'id'>) }) : null);
      })
      .catch(() => {
        if (!cancelled) setFriendship(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, effectiveUid, isOwnProfile]);

  // Load shorts, videos, posts, and (for own profile) liked/saved shorts
  useEffect(() => {
    if (!effectiveUid) {
      setShorts([]);
      setVideos([]);
      setPosts([]);
      setLikedShorts([]);
      setSavedShorts([]);
      return;
    }

    let cancelled = false;
    (async () => {
      setLoadingContent(true);
      try {
        const shortsQuery = isOwnProfile
          ? query(collection(db, 'shortVideos'), where('creatorUid', '==', effectiveUid), limit(30))
          : query(
              collection(db, 'shortVideos'),
              where('creatorUid', '==', effectiveUid),
              where('visibility', '==', 'public'),
              limit(30)
            );
        const mediaQuery = isOwnProfile
          ? query(collection(db, 'mediaItems'), where('artistUid', '==', effectiveUid), limit(30))
          : query(
              collection(db, 'mediaItems'),
              where('artistUid', '==', effectiveUid),
              where('isPublic', '==', true),
              limit(30)
            );
        const postsQuery = query(
          collection(db, 'posts'),
          where('authorUid', '==', effectiveUid),
          where('topic', 'in', [...POST_TOPICS]),
          limit(30)
        );

        const [shRes, mRes, pRes] = await Promise.allSettled([
          getDocs(shortsQuery),
          getDocs(mediaQuery),
          getDocs(postsQuery),
        ]);
        if (cancelled) return;

        if (shRes.status === 'fulfilled') {
          setShorts(
            shRes.value.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<ShortVideo, 'id'>) }))
              .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
          );
        }
        if (mRes.status === 'fulfilled') {
          setVideos(
            mRes.value.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<MediaItem, 'id'>) }))
              .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
          );
        }
        if (pRes.status === 'fulfilled') {
          setPosts(
            pRes.value.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<Post, 'id'>) }))
              .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
          );
        }

        if (isOwnProfile && user) {
          const [likeSnap, bmSnap] = await Promise.all([
            getDocs(query(collection(db, 'videoLikes'), where('userId', '==', user.uid), limit(30))),
            getDocs(query(collection(db, 'videoBookmarks'), where('userId', '==', user.uid), limit(30))),
          ]);
          const likeIds = likeSnap.docs.map((d) => d.data().videoId as string).filter(Boolean);
          const bmIds = bmSnap.docs.map((d) => d.data().videoId as string).filter(Boolean);

          const fetchByIds = async (ids: string[]) => {
            const results: ShortVideo[] = [];
            for (const chunk of chunkArray(Array.from(new Set(ids)), 10)) {
              const s = await getDocs(
                query(collection(db, 'shortVideos'), where(documentId(), 'in', chunk), limit(10))
              );
              s.docs.forEach((docSnap) => {
                results.push({ id: docSnap.id, ...(docSnap.data() as Omit<ShortVideo, 'id'>) });
              });
            }
            return results.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
          };

          const [likedList, savedList] = await Promise.all([fetchByIds(likeIds), fetchByIds(bmIds)]);
          if (!cancelled) {
            setLikedShorts(likedList);
            setSavedShorts(savedList);
          }
        } else {
          setLikedShorts([]);
          setSavedShorts([]);
        }
      } catch (err) {
        console.error('Profile content load error:', err);
      } finally {
        if (!cancelled) setLoadingContent(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [effectiveUid, isOwnProfile, user?.uid, lastCompletedShortAt, lastCompletedMediaAt]);

  const totalLikes = useMemo(() => {
    const shortLikes = shorts.reduce((sum, s) => sum + (s.likesCount || 0), 0);
    const postLikes = posts.reduce((sum, p) => sum + (p.likesCount || 0), 0);
    return shortLikes + postLikes;
  }, [shorts, posts]);

  const featuredShort = shorts[0] || null;
  const featuredPost = posts[0] || null;
  const isFollowing = Boolean(effectiveUid && followedUids.has(effectiveUid));
  const isVerifiedBadge = Boolean(
    viewedProfile?.isVerified ||
      viewedProfile?.role === 'artist' ||
      viewedProfile?.role === 'admin' ||
      viewedProfile?.role === 'staff' ||
      artistCard?.isVerified
  );

  // Guest viewing their own profile tab (not signed in & no targetUid)
  if (!effectiveUid) {
    return (
      <div className="max-w-md mx-auto px-4 pt-12 pb-12 fx-enter">
        <div className="rounded-[32px] bg-[#0F3D2E] p-8 sm:p-10 text-center text-white shadow-[0_18px_44px_rgba(15,61,46,0.22)] space-y-5">
          <div className="w-20 h-20 mx-auto rounded-3xl overflow-hidden ring-2 ring-[#4CE39F]/50 shadow-lg">
            <img src={DRAEVERSE_LOGO} alt="DRAEVERSE" className="w-full h-full object-cover" />
          </div>
          <p className="text-xs font-semibold text-[#7BE4B2]">{BRAND_INFO.parentCompany}</p>
          <h1 className="text-2xl font-extrabold">Profil Publikmu Menanti</h1>
          <p className="text-sm text-white/75 leading-relaxed">
            Masuk dengan Google untuk membuat profil publik, mengunggah Shorts, mengikuti kreator, dan berkirim pesan.
          </p>
          <button
            onClick={() => void signIn()}
            className="w-full py-3.5 rounded-full bg-white text-[#0F3D2E] hover:bg-[#EFFAF4] font-bold text-sm shadow-md transition-transform active:scale-[0.98] cursor-pointer"
          >
            Masuk dengan Google
          </button>
          <button
            onClick={() => onNavigate('discover')}
            className="w-full py-3 rounded-full bg-white/12 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            Cari Kreator &amp; Konten
          </button>
        </div>
      </div>
    );
  }

  const handleFollowToggle = async () => {
    if (!user) {
      await signIn();
      return;
    }
    if (!viewedProfile || isOwnProfile || followBusy) return;
    setFollowBusy(true);
    try {
      const added = await toggleFollow(viewedProfile.uid, viewedProfile.displayName);
      setViewedProfile((prev) =>
        prev
          ? {
              ...prev,
              followerCount: Math.max(0, (prev.followerCount || 0) + (added ? 1 : -1)),
            }
          : prev
      );
      showToast(
        added ? `Mengikuti ${viewedProfile.displayName}` : `Berhenti mengikuti ${viewedProfile.displayName}`,
        'success'
      );
      if (added) {
        addDoc(collection(db, 'notifications'), {
          recipientUid: viewedProfile.uid,
          actorUid: user.uid,
          type: 'follow',
          title: `${(myProfile?.displayName || user.displayName || 'Anggota').slice(0, 40)} mulai mengikutimu`,
          body: '',
          refId: user.uid,
          isRead: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui status ikuti.', 'error');
    } finally {
      setFollowBusy(false);
    }
  };

  const handleFriendAction = async () => {
    if (!user) {
      await signIn();
      return;
    }
    if (!viewedProfile || isOwnProfile || friendBusy) return;
    setFriendBusy(true);
    const pairId = [user.uid, viewedProfile.uid].sort().join('_');
    const ref = doc(db, 'friendships', pairId);
    const myName = (myProfile?.displayName || user.displayName || 'Anggota').slice(0, 80);
    const myAvatar = myProfile?.avatarUrl || user.photoURL || '';
    try {
      if (!friendship) {
        const sorted = [user.uid, viewedProfile.uid].sort();
        await setDoc(ref, {
          participantUids: sorted,
          requesterUid: user.uid,
          recipientUid: viewedProfile.uid,
          requesterName: myName,
          requesterAvatar: myAvatar,
          recipientName: viewedProfile.displayName.slice(0, 80),
          recipientAvatar: viewedProfile.avatarUrl || '',
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setFriendship({
          id: pairId,
          participantUids: sorted,
          requesterUid: user.uid,
          recipientUid: viewedProfile.uid,
          requesterName: myName,
          requesterAvatar: myAvatar,
          recipientName: viewedProfile.displayName,
          recipientAvatar: viewedProfile.avatarUrl || '',
          status: 'pending',
        });
        addDoc(collection(db, 'notifications'), {
          recipientUid: viewedProfile.uid,
          actorUid: user.uid,
          type: 'friend_request',
          title: `${myName.slice(0, 40)} mengirim permintaan pertemanan`,
          body: '',
          refId: pairId,
          isRead: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
        showToast('Permintaan pertemanan terkirim!', 'success');
      } else if (friendship.status === 'pending' && friendship.recipientUid === user.uid) {
        await updateDoc(ref, { status: 'accepted', updatedAt: serverTimestamp() });
        setFriendship({ ...friendship, status: 'accepted' });
        addDoc(collection(db, 'notifications'), {
          recipientUid: friendship.requesterUid,
          actorUid: user.uid,
          type: 'friend_accepted',
          title: `${myName.slice(0, 40)} menerima permintaan pertemananmu`,
          body: '',
          refId: pairId,
          isRead: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
        showToast('Sekarang kalian berteman!', 'success');
      } else {
        await deleteDoc(ref);
        setFriendship(null);
        showToast(
          friendship.status === 'accepted' ? 'Pertemanan dihapus.' : 'Permintaan dibatalkan.',
          'info'
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `friendships/${pairId}`);
    } finally {
      setFriendBusy(false);
    }
  };

  const handleConfirmDeleteContent = async () => {
    if (!deleteTarget || !user) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'short') {
        await deleteDoc(doc(db, 'shortVideos', deleteTarget.id));
        setShorts((prev) => prev.filter((s) => s.id !== deleteTarget.id));
        showToast('Short dihapus.', 'info');
      } else if (deleteTarget.kind === 'video') {
        await deleteDoc(doc(db, 'mediaItems', deleteTarget.id));
        setVideos((prev) => prev.filter((v) => v.id !== deleteTarget.id));
        showToast('Video dihapus.', 'info');
      } else {
        await deleteDoc(doc(db, 'posts', deleteTarget.id));
        setPosts((prev) => prev.filter((p) => p.id !== deleteTarget.id));
        showToast('Postingan dihapus.', 'info');
      }
      setDeleteTarget(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, deleteTarget.kind);
    } finally {
      setDeleting(false);
    }
  };

  const handleStartDm = async () => {
    if (!user) {
      await signIn();
      return;
    }
    if (!viewedProfile || isOwnProfile || dmBusy) return;
    setDmBusy(true);
    const sorted = [user.uid, viewedProfile.uid].sort();
    const roomId = `dm_${sorted[0]}_${sorted[1]}`.slice(0, 120);
    const myName = myProfile?.displayName || user.displayName || 'Penggemar';
    try {
      await setDoc(
        doc(db, 'chatRooms', roomId),
        {
          name: `${myName} & ${viewedProfile.displayName}`.slice(0, 80),
          description: `Pesan pribadi antara ${myName} dan ${viewedProfile.displayName}`.slice(0, 240),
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
    } finally {
      setDmBusy(false);
    }
  };

  const handleShareProfile = async () => {
    const url = `${window.location.origin}/?view=profile&id=${effectiveUid}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Tautan profil disalin!', 'success');
    } catch {
      showToast('Tautan profil siap dibagikan.', 'info');
    }
  };

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const settings = getCloudinarySettings(platformConfig);
    if (!settings.configured) {
      showToast('Cloudinary belum diatur di Panel Admin. Tempel link foto langsung.', 'info');
      return;
    }
    setUploadingAvatar(true);
    try {
      const res = await uploadToCloudinary(file, 'image', settings);
      setAvatarUrl(res.secureUrl);
      showToast('Foto profil siap disimpan!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunggah foto.', 'error');
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanUser = username.trim().replace(/[^a-zA-Z0-9_.]/g, '').slice(0, 40);
      await updateProfileFields({
        displayName: (displayName.trim() || 'Member').slice(0, 80),
        username: cleanUser.length >= 2 ? cleanUser : `${cleanUser || 'member'}dv`,
        bio: bio.trim().slice(0, 400),
        avatarUrl: avatarUrl.trim().slice(0, 600),
      });
      showToast('Profil berhasil diperbarui!', 'success');
      setEditOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan profil.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loadingProfile) {
    return (
      <div className="max-w-3xl mx-auto px-4 md:px-6 pt-5 space-y-4">
        <div className="h-[340px] rounded-[32px] bg-[#0F3D2E]/15 animate-pulse" />
        <div className="grid grid-cols-2 gap-3.5">
          <div className="h-44 rounded-[28px] bg-[#E6F4EC] animate-pulse" />
          <div className="h-44 rounded-[28px] bg-[#E6F4EC] animate-pulse" />
        </div>
      </div>
    );
  }

  if (profileNotFound || !viewedProfile) {
    return (
      <div className="max-w-md mx-auto px-4 pt-14 pb-12 text-center space-y-4">
        <div className="bg-white rounded-[32px] border border-[#E2EFE7] p-8 shadow-sm space-y-4">
          <p className="text-lg font-extrabold text-[#0E241C]">Profil Tidak Ditemukan</p>
          <p className="text-sm text-[#5F776D]">Pengguna ini mungkin belum terdaftar atau tautan tidak valid.</p>
          <div className="flex justify-center gap-2.5">
            <button onClick={() => (onBack ? onBack() : onNavigate('home'))} className="rpg-btn-ghost px-5 py-2.5 text-xs cursor-pointer">
              Kembali
            </button>
            <button onClick={() => onNavigate('discover')} className="rpg-btn-primary px-5 py-2.5 text-xs cursor-pointer">
              Cari Pengguna
            </button>
          </div>
        </div>
      </div>
    );
  }

  const displayRoleLabel =
    viewedProfile.role === 'admin'
      ? 'Admin'
      : viewedProfile.role === 'staff'
      ? 'Staf Resmi'
      : viewedProfile.role === 'artist'
      ? artistCard?.kind === 'group'
        ? 'Grup Resmi'
        : 'Artis Resmi'
      : viewedProfile.role === 'moderator'
      ? 'Moderator'
      : 'Anggota';

  const activeVideosList =
    activeTab === 'liked' ? likedShorts : activeTab === 'saved' ? savedShorts : shorts;

  return (
    <div className="max-w-[920px] mx-auto px-3.5 sm:px-6 pt-4 md:pt-6 pb-10 space-y-4 fx-enter">
      {/* Dark Forest Hero Profile Card */}
      <section className="relative overflow-hidden rounded-[32px] bg-gradient-to-b from-[#0B241B] via-[#0F3D2E] to-[#0A2018] text-white px-5 sm:px-8 pt-5 pb-7 shadow-[0_22px_54px_rgba(11,36,27,0.28)] ring-1 ring-white/12">
        {artistCard?.bannerUrl && (
          <>
            <img
              src={artistCard.bannerUrl}
              alt=""
              referrerPolicy="no-referrer"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-25 mix-blend-luminosity"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0B241B]/75 via-[#0F3D2E]/88 to-[#0A2018]" />
          </>
        )}
        {/* Soft ambient emerald highlight */}
        <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[440px] h-[270px] rounded-full bg-[#22B976]/26 blur-3xl" />

        {/* Top Bar inside Hero */}
        <div className="relative z-10 flex items-center justify-between gap-3">
          <button
            onClick={() => (onBack ? onBack() : onNavigate('home'))}
            aria-label="Kembali"
            className="liquid-glass-dark w-10 h-10 rounded-full hover:brightness-125 flex items-center justify-center transition-all active:scale-92 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            onClick={() => onNavigate('discover')}
            className="liquid-glass-dark px-3.5 h-9 rounded-full hover:brightness-125 text-xs font-semibold text-white/95 inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Cari</span>
          </button>

          <div className="flex items-center gap-2">
            {isOwnProfile && isStaff && (
              <button
                onClick={() => onNavigate('admin')}
                aria-label="Panel Admin"
                className="liquid-glass-dark w-10 h-10 rounded-full hover:brightness-125 flex items-center justify-center transition-all active:scale-92 cursor-pointer"
              >
                <Shield className="w-4 h-4 text-[#7BE4B2]" />
              </button>
            )}
            {isOwnProfile ? (
              <button
                onClick={() => {
                  setEditTab('profile');
                  setEditOpen(true);
                }}
                aria-label="Pengaturan profil"
                className="liquid-glass-dark w-10 h-10 rounded-full hover:brightness-125 flex items-center justify-center transition-all active:scale-92 cursor-pointer"
              >
                <Settings className="w-4 h-4" />
              </button>
            ) : (
              <button
                onClick={() => void handleShareProfile()}
                aria-label="Bagikan profil"
                className="liquid-glass-dark w-10 h-10 rounded-full hover:brightness-125 flex items-center justify-center transition-all active:scale-92 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Center Avatar flanked by Followers / Following */}
        <div className="relative z-10 mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6 max-w-md mx-auto">
          <div className="text-center">
            <p className="text-xl sm:text-2xl font-extrabold tabular-nums tracking-tight">
              {formatCount(viewedProfile.followerCount || 0)}
            </p>
            <p className="text-[11px] sm:text-xs text-white/65 font-medium mt-0.5">pengikut</p>
          </div>

          <div className="p-1.5 rounded-full bg-gradient-to-br from-[#4CE39F]/80 via-white/80 to-[#22B976]/40 shadow-[0_10px_30px_rgba(0,0,0,0.3)]">
            <SafeImage
              src={viewedProfile.avatarUrl}
              alt={viewedProfile.displayName}
              fallbackTitle={viewedProfile.displayName}
              className="w-24 h-24 sm:w-28 sm:h-28 rounded-full object-cover bg-[#134635]"
            />
          </div>

          <div className="text-center">
            <p className="text-xl sm:text-2xl font-extrabold tabular-nums tracking-tight">
              {formatCount(viewedProfile.followingCount || 0)}
            </p>
            <p className="text-[11px] sm:text-xs text-white/65 font-medium mt-0.5">mengikuti</p>
          </div>
        </div>

        {/* Identity & Tagline */}
        <div className="relative z-10 text-center mt-4 space-y-1.5 max-w-lg mx-auto">
          <div className="flex items-center justify-center gap-1.5">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight truncate max-w-[280px] sm:max-w-md">
              {viewedProfile.displayName}
            </h1>
            {isVerifiedBadge && (
              <BadgeCheck className="w-5 h-5 text-[#4CE39F] shrink-0" />
            )}
          </div>

          <p className="text-xs text-white/65 font-medium">
            @{viewedProfile.username} <span aria-hidden="true">·</span> {displayRoleLabel}
          </p>

          <p className="text-xs sm:text-sm text-white/80 leading-relaxed pt-1 line-clamp-3">
            {viewedProfile.bio || 'Anggota komunitas resmi DRAEVERSE.'}
          </p>
        </div>

        {/* Action Pills */}
        <div className="relative z-10 mt-6 flex flex-wrap items-center justify-center gap-2.5 max-w-md mx-auto">
          {isOwnProfile ? (
            <>
              <button
                onClick={() => {
                  setEditTab('profile');
                  setEditOpen(true);
                }}
                className="flex-1 min-w-[110px] h-11 rounded-full bg-white text-[#0F3D2E] hover:bg-[#EFFAF4] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-md transition-transform active:scale-[0.98] cursor-pointer"
              >
                Edit Profil
              </button>
              <button
                onClick={() => onNavigate('friends')}
                className="flex-1 min-w-[100px] h-11 rounded-full bg-[#22B976] hover:bg-[#1FA86B] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-md transition-transform active:scale-[0.98] cursor-pointer"
              >
                <Users className="w-4 h-4" />
                Teman
              </button>
              <button
                onClick={() => void handleShareProfile()}
                className="h-11 px-4 rounded-full bg-white/12 hover:bg-white/20 border border-white/25 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                aria-label="Bagikan profil"
              >
                <Share2 className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => void handleFollowToggle()}
                disabled={followBusy}
                className={`flex-1 min-w-[100px] h-11 rounded-full text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer ${
                  isFollowing
                    ? 'bg-white/14 hover:bg-white/22 border border-white/30 text-white'
                    : 'bg-white text-[#0F3D2E] hover:bg-[#EFFAF4] shadow-md'
                }`}
              >
                {isFollowing ? <UserCheck className="w-4 h-4 text-[#4CE39F]" /> : <UserPlus className="w-4 h-4" />}
                {isFollowing ? 'Diikuti' : 'Ikuti'}
              </button>
              <button
                onClick={() => void handleFriendAction()}
                disabled={friendBusy}
                className={`flex-1 min-w-[116px] h-11 rounded-full text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer ${
                  friendship?.status === 'accepted'
                    ? 'bg-[#22B976]/25 border border-[#4CE39F]/60 text-white'
                    : friendship?.status === 'pending' && friendship.recipientUid === user?.uid
                    ? 'bg-[#FFB340] text-[#0D1612]'
                    : friendship?.status === 'pending'
                    ? 'bg-white/15 border border-white/30 text-white'
                    : 'bg-white/18 hover:bg-white/26 border border-white/30 text-white'
                }`}
              >
                {friendship?.status === 'accepted' ? (
                  <>
                    <Users className="w-4 h-4 text-[#4CE39F]" /> Teman
                  </>
                ) : friendship?.status === 'pending' && friendship.recipientUid === user?.uid ? (
                  <>
                    <UserCheck className="w-4 h-4" /> Terima
                  </>
                ) : friendship?.status === 'pending' ? (
                  <>
                    <Clock className="w-4 h-4" /> Menunggu
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" /> Berteman
                  </>
                )}
              </button>
              <button
                onClick={() => void handleStartDm()}
                disabled={dmBusy}
                className="h-11 px-4 rounded-full bg-[#22B976] hover:bg-[#1FA86B] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-[0_8px_22px_rgba(34,185,118,0.35)] transition-transform active:scale-[0.98] cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                Pesan
              </button>
            </>
          )}
        </div>
      </section>

      {/* Bento Highlight Row (inspired by right phone cards, tailored organically to Draeverse) */}
      <section className="space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {/* Left Tile: Latest Post Highlight */}
          <div className="liquid-glass-card rounded-[28px] p-5 flex flex-col justify-between gap-4 min-h-[176px]">
            <div className="flex items-center gap-2.5">
              <SafeImage
                src={viewedProfile.avatarUrl}
                alt={viewedProfile.displayName}
                fallbackTitle={viewedProfile.displayName}
                className="w-8 h-8 rounded-full object-cover shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#0E241C] truncate inline-flex items-center gap-1">
                  {viewedProfile.displayName}
                  {isVerifiedBadge && <BadgeCheck className="w-3.5 h-3.5 text-[#22B976]" />}
                </p>
                <p className="text-[11px] text-[#5F776D]">
                  {featuredPost ? `Diskusi · ${featuredPost.topic}` : 'Sorotan Diskusi'}
                </p>
              </div>
            </div>

            <p className="text-sm text-[#1E362C] leading-relaxed line-clamp-3 flex-1">
              {featuredPost
                ? featuredPost.content
                : isOwnProfile
                ? 'Bagikan pemikiran atau kabar pertamamu di halaman Diskusi agar muncul di profil publikmu.'
                : `${viewedProfile.displayName} belum membagikan postingan diskusi.`}
            </p>

            <button
              onClick={() => onNavigate('feed')}
              className="self-start h-9 px-4 rounded-full bg-[#0F3D2E] hover:bg-[#175540] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              {featuredPost ? 'Lihat Diskusi' : isOwnProfile ? 'Tulis Diskusi' : 'Buka Diskusi'}
            </button>
          </div>

          {/* Right Tile: Featured Short Preview */}
          <button
            onClick={() => (featuredShort ? onNavigate('shorts', featuredShort.id) : onNavigate('shorts'))}
            className="text-left relative rounded-[28px] overflow-hidden bg-[#0F3D2E] min-h-[176px] border border-[#DCECE3] shadow-[0_6px_22px_rgba(15,61,46,0.08)] group cursor-pointer"
          >
            {featuredShort?.thumbnailUrl ? (
              <img
                src={featuredShort.thumbnailUrl}
                alt={featuredShort.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover absolute inset-0 group-hover:scale-[1.03] transition-transform duration-300"
              />
            ) : (
              <RpgArtCard
                kind="short"
                title={featuredShort ? featuredShort.title : 'Klip Shorts'}
                subtitle={featuredShort ? featuredShort.category : 'Belum ada video'}
                className="w-full h-full absolute inset-0"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#091F17]/90 via-[#091F17]/30 to-transparent" />
            <div className="relative z-10 h-full p-5 flex flex-col justify-between">
              <span className="self-end px-2.5 py-1 rounded-full bg-black/45 backdrop-blur-md text-[11px] font-mono tabular-nums text-white inline-flex items-center gap-1">
                <Play className="w-3 h-3 fill-current" />
                {featuredShort ? formatDuration(featuredShort.durationSec || 0) : '0:00'}
              </span>
              <div>
                <p className="text-[11px] font-semibold text-[#7BE4B2]">
                  {featuredShort ? 'Short Terbaru' : 'Galeri Video'}
                </p>
                <p className="text-base font-extrabold text-white line-clamp-1 mt-0.5">
                  {featuredShort
                    ? featuredShort.title
                    : isOwnProfile
                    ? 'Unggah Short pertamamu'
                    : 'Jelajahi Shorts DRAEVERSE'}
                </p>
              </div>
            </div>
          </button>
        </div>

        {/* Wide Creator Summary Banner */}
        <div className="rpg-panel-gold rounded-[26px] px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#1AA266]">Ringkasan Aktivitas</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#0E241C] tabular-nums">
              <span><strong>{formatCount(shorts.length)}</strong> Shorts</span>
              <span aria-hidden="true" className="text-[#9AB9A8]">·</span>
              <span><strong>{formatCount(posts.length)}</strong> Diskusi</span>
              <span aria-hidden="true" className="text-[#9AB9A8]">·</span>
              <span><strong>{formatCount(totalLikes)}</strong> Suka</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isOwnProfile ? (
              <button
                onClick={() => onNavigate('shorts')}
                className="rpg-btn-primary h-10 px-5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Unggah Short
              </button>
            ) : (
              <button
                onClick={() => void handleStartDm()}
                disabled={dmBusy}
                className="rpg-btn-primary h-10 px-5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                Kirim Pesan
              </button>
            )}
          </div>
        </div>
      </section>

      {/* TikTok-Style Content Tabs */}
      <section className="liquid-glass-card rounded-[28px] overflow-hidden">
        <div
          role="tablist"
          aria-label="Konten profil"
          className="flex border-b border-black/7 overflow-x-auto no-scrollbar"
        >
          {(
            [
              { id: 'shorts', label: 'Shorts', icon: Grid3X3, show: true },
              { id: 'videos', label: 'Video', icon: PlayCircle, show: true },
              { id: 'posts', label: 'Diskusi', icon: MessageSquareText, show: true },
              { id: 'liked', label: 'Disukai', icon: Heart, show: isOwnProfile },
              { id: 'saved', label: 'Tersimpan', icon: Bookmark, show: isOwnProfile },
            ] as const
          )
            .filter((t) => t.show)
            .map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex-1 min-w-[92px] h-13 px-3 inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 relative transition-colors cursor-pointer ${
                    active ? 'text-[#0F3D2E]' : 'text-[#6F877D] hover:text-[#0E241C]'
                  }`}
                >
                  <Icon className="w-4 h-4" strokeWidth={active ? 2.4 : 1.9} />
                  <span>{tab.label}</span>
                  {active && (
                    <span className="absolute bottom-0 left-5 right-5 h-[3px] rounded-full bg-[#0F3D2E]" />
                  )}
                </button>
              );
            })}
        </div>

        <div className="p-3 sm:p-5">
          {loadingContent ? (
            <div className="grid grid-cols-3 gap-2">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="aspect-[9/16] rounded-2xl bg-[#EEF6F1] animate-pulse" />
              ))}
            </div>
          ) : activeTab === 'videos' ? (
            videos.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <PlayCircle className="w-8 h-8 mx-auto text-[#9AB9A8]" />
                <p className="text-sm font-bold text-[#0E241C]">Belum ada video</p>
                {isOwnProfile && (
                  <button
                    onClick={() => onNavigate('media')}
                    className="rpg-btn-primary px-5 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> Upload Video
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {videos.map((v) => (
                  <div key={v.id} className="rounded-2xl overflow-hidden bg-white border border-black/7 flex flex-col">
                    <button
                      type="button"
                      onClick={() => onNavigate('media')}
                      className="relative aspect-video bg-[#0B1D16] w-full overflow-hidden cursor-pointer"
                    >
                      {v.thumbnailUrl ? (
                        <SafeImage src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />
                      ) : (
                        <RpgArtCard kind="music" title={v.title} compact className="w-full h-full" />
                      )}
                      {!v.isPublic && (
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/70 text-[#7BE4B2] text-[10px] font-bold">
                          Privat
                        </span>
                      )}
                    </button>
                    <div className="p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0D1612] truncate">{v.title}</p>
                        <p className="text-[11px] text-[#58665F] capitalize">{v.mediaType}</p>
                      </div>
                      {(isOwnProfile || isStaff) && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ kind: 'video', id: v.id, title: v.title })}
                          className="p-2 rounded-full text-[#8E9C95] hover:text-[#D70015] hover:bg-[#FF3B30]/10 cursor-pointer shrink-0"
                          aria-label="Hapus video"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : activeTab === 'posts' ? (
            posts.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <MessageSquareText className="w-8 h-8 mx-auto text-[#9AB9A8]" />
                <p className="text-sm font-bold text-[#0E241C]">Belum ada diskusi</p>
                <p className="text-xs text-[#5F776D]">
                  {isOwnProfile
                    ? 'Tulis postingan pertamamu di menu Diskusi.'
                    : 'Pengguna ini belum membuat postingan diskusi.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#EEF5F1]">
                {posts.map((post) => (
                  <div
                    key={post.id}
                    className="py-4 first:pt-1 last:pb-1 flex items-start justify-between gap-3"
                  >
                    <button
                      onClick={() => onNavigate('feed')}
                      className="text-left flex-1 min-w-0 hover:opacity-80 cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center gap-2 text-xs text-[#5F776D]">
                        <span className="font-semibold text-[#1AA266]">{post.topic}</span>
                        <span className="tabular-nums">
                          {formatCount(post.likesCount)} suka · {formatCount(post.repliesCount)} balasan
                        </span>
                      </div>
                      <p className="text-sm text-[#0E241C] leading-relaxed whitespace-pre-wrap break-words">
                        {post.content}
                      </p>
                    </button>
                    {(isOwnProfile || isStaff) && (
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            kind: 'post',
                            id: post.id,
                            title: post.content.slice(0, 40),
                          })
                        }
                        className="p-2 rounded-full text-[#8E9C95] hover:text-[#D70015] hover:bg-[#FF3B30]/10 cursor-pointer shrink-0"
                        aria-label="Hapus postingan"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : activeVideosList.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <Film className="w-8 h-8 mx-auto text-[#9AB9A8]" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-[#0E241C]">
                  {activeTab === 'liked'
                    ? 'Belum ada Short yang disukai'
                    : activeTab === 'saved'
                    ? 'Belum ada Short tersimpan'
                    : 'Belum ada Shorts'}
                </p>
                <p className="text-xs text-[#5F776D]">
                  {activeTab === 'shorts' && isOwnProfile
                    ? 'Unggah video vertikal pertamamu untuk tampil di grid ini.'
                    : 'Video yang muncul di sini bisa langsung diputar.'}
                </p>
              </div>
              {activeTab === 'shorts' && isOwnProfile && (
                <button
                  onClick={() => onNavigate('shorts')}
                  className="rpg-btn-primary px-5 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Buka Shorts
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
              {activeVideosList.map((video) => (
                <div
                  key={video.id}
                  className="relative aspect-[9/16] rounded-xl sm:rounded-2xl overflow-hidden bg-[#0F3D2E] group"
                >
                  <button
                    type="button"
                    onClick={() => onNavigate('shorts', video.id)}
                    className="w-full h-full block text-left cursor-pointer"
                  >
                    {video.thumbnailUrl ? (
                      <img
                        src={video.thumbnailUrl}
                        alt={video.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300"
                      />
                    ) : (
                      <RpgArtCard
                        kind="short"
                        title={video.title}
                        subtitle={video.category}
                        compact
                        className="w-full h-full"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />
                    <div className="absolute bottom-2 left-2 right-2 flex items-end justify-between gap-1 text-white">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold tabular-nums drop-shadow">
                        <Play className="w-3 h-3 fill-current" />
                        {formatCount(video.viewsCount || video.likesCount || 0)}
                      </span>
                      {video.visibility !== 'public' && (
                        <span className="text-[10px] text-[#7BE4B2] font-semibold capitalize">
                          {video.visibility}
                        </span>
                      )}
                    </div>
                  </button>
                  {activeTab === 'shorts' && (isOwnProfile || isStaff) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTarget({ kind: 'short', id: video.id, title: video.title });
                      }}
                      className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/65 hover:bg-[#D70015] text-white flex items-center justify-center shadow-md cursor-pointer transition-colors"
                      aria-label="Hapus Short"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Edit Profile & Notification Settings Modal (Owner Only) */}
      {editOpen && isOwnProfile && (
        <div className="fixed inset-0 z-[90] bg-black/28 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="liquid-glass-sheet w-full sm:max-w-lg rounded-t-[34px] sm:rounded-[30px] overflow-hidden max-h-[92dvh] flex flex-col fx-sheet-enter">
            <div className="w-10 h-[5px] rounded-full bg-black/18 mx-auto mt-2.5 sm:hidden" />

            <div className="px-5 py-3.5 border-b border-black/8 flex items-center justify-between gap-3">
              <h2 className="text-[18px] font-bold text-[#0D1612] tracking-tight">Pengaturan</h2>
              <button
                onClick={() => setEditOpen(false)}
                className="liquid-glass-circle w-8 h-8 rounded-full text-[#4B5A53] flex items-center justify-center cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 pt-3">
              <div className="grid grid-cols-2 ios-segmented">
                <button
                  onClick={() => setEditTab('profile')}
                  className={`py-1.5 text-[13px] font-semibold transition-all cursor-pointer ${
                    editTab === 'profile' ? 'ios-segmented-active' : 'text-[#636B67]'
                  }`}
                >
                  Edit Profil
                </button>
                <button
                  onClick={() => setEditTab('notifications')}
                  className={`py-1.5 text-[13px] font-semibold transition-all cursor-pointer ${
                    editTab === 'notifications' ? 'ios-segmented-active' : 'text-[#636B67]'
                  }`}
                >
                  Notifikasi &amp; Akun
                </button>
              </div>
            </div>

            <div className="p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] overflow-y-auto flex-1">
              {editTab === 'profile' ? (
                <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
                  <div className="flex items-center gap-4">
                    <div className="relative shrink-0">
                      <SafeImage
                        src={avatarUrl || myProfile?.avatarUrl || user?.photoURL}
                        alt={displayName || 'Avatar'}
                        fallbackTitle={displayName || 'U'}
                        className="w-18 h-18 rounded-full object-cover ring-2 ring-[#E2EFE7]"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadingAvatar}
                        aria-label="Unggah foto profil"
                        className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[#0F3D2E] text-white flex items-center justify-center shadow-md hover:bg-[#195742] cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleAvatarUpload(e)}
                        className="hidden"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-bold text-[#0E241C]">Foto Profil</p>
                      <input
                        value={avatarUrl}
                        onChange={(e) => setAvatarUrl(e.target.value)}
                        placeholder="https://... atau klik ikon kamera"
                        className="rpg-input w-full px-3 py-2 text-xs"
                      />
                      {uploadingAvatar && (
                        <p className="text-[11px] font-semibold text-[#22B976]">Mengunggah foto...</p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0F3D2E] mb-1.5">
                      Nama Tampilan
                    </label>
                    <input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      maxLength={80}
                      required
                      className="rpg-input w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0F3D2E] mb-1.5">
                      Username
                    </label>
                    <input
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      maxLength={40}
                      required
                      className="rpg-input w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0F3D2E] mb-1.5">
                      Bio
                    </label>
                    <textarea
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      rows={3}
                      maxLength={400}
                      placeholder="Contoh: Vokalis | Penulis Lagu | Draevens Ent"
                      className="rpg-input w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setEditOpen(false)}
                      className="rpg-btn-ghost px-5 py-2.5 text-xs cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={saving || uploadingAvatar}
                      className="rpg-btn-primary px-6 py-2.5 text-xs cursor-pointer"
                    >
                      {saving ? 'Menyimpan...' : 'Simpan Profil'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-5">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-2xl bg-[#E6F4EC] flex items-center justify-center">
                      <Bell className="w-4 h-4 text-[#0F3D2E]" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#0E241C]">Notifikasi</p>
                      <p className="text-xs text-[#5F776D]">Pengaturan privat untuk akunmu.</p>
                    </div>
                  </div>

                  <div className="liquid-glass-card rounded-[20px] overflow-hidden divide-y divide-black/7">
                    {(
                      [
                        ['notifyLiveStart', 'Artis memulai live', 'Saat artis unggulan mulai siaran'],
                        ['notifyFollowedLive', 'Akun diikuti live', 'Prioritas dari akun yang kamu ikuti'],
                        ['notifyGuestInvite', 'Undangan tamu live', 'Terima ajakan naik ke panggung'],
                        ['notifyScheduledEvent', 'Jadwal live mendekat', 'Pengingat sebelum acara dimulai'],
                      ] as const
                    ).map(([key, title, desc]) => {
                      const checked = privateInfo ? privateInfo[key] : true;
                      return (
                        <div
                          key={key}
                          className="px-4 py-3 flex items-center justify-between gap-4"
                        >
                          <div className="min-w-0">
                            <p className="text-[15px] font-medium text-[#111815]">{title}</p>
                            <p className="text-[12px] text-[#8E8E93]">{desc}</p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={checked}
                            aria-label={title}
                            onClick={() => void updateNotificationPrefs({ [key]: !checked })}
                            className={`relative w-[51px] h-[31px] rounded-full shrink-0 transition-colors duration-200 cursor-pointer ${
                              checked ? 'bg-[#18A96A]' : 'bg-[#E9E9EA]'
                            }`}
                          >
                            <span
                              className={`block w-[27px] h-[27px] rounded-full bg-white shadow-[0_2px_5px_rgba(0,0,0,0.2)] transition-transform duration-200 ${
                                checked ? 'translate-x-[22px]' : 'translate-x-[2px]'
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-3 border-t border-[#E7F2EC] flex items-center justify-between gap-3">
                    {isStaff ? (
                      <button
                        onClick={() => {
                          setEditOpen(false);
                          onNavigate('admin');
                        }}
                        className="rpg-btn-ghost px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Shield className="w-3.5 h-3.5 text-[#22B976]" />
                        Panel Admin
                      </button>
                    ) : (
                      <span />
                    )}
                    <button
                      onClick={() => {
                        setEditOpen(false);
                        void signOut();
                      }}
                      className="px-4 py-2.5 rounded-full bg-[#FDEEEF] text-[#B42318] hover:bg-[#FADADC] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Keluar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDialog
          title={
            deleteTarget.kind === 'short'
              ? 'Hapus Short?'
              : deleteTarget.kind === 'video'
              ? 'Hapus Video?'
              : 'Hapus Postingan?'
          }
          description={`"${deleteTarget.title}" akan dihapus permanen.`}
          confirmLabel="Hapus Permanen"
          busy={deleting}
          onConfirm={() => void handleConfirmDeleteContent()}
          onCancel={() => !deleting && setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
