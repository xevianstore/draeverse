import { useEffect, useState } from 'react';
import {
  addDoc,
  arrayUnion,
  collection,
  doc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useLocalParticipant,
  useParticipants,
  useTracks,
  VideoTrack,
} from '@livekit/components-react';
import { Track } from 'livekit-client';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CameraOff,
  Eye,
  Flag,
  Gift,
  Heart,
  LayoutGrid,
  Mic,
  MicOff,
  MoreHorizontal,
  PhoneOff,
  Pin,
  Send,
  Share2,
  Shield,
  Smile,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { SafeImage } from './BrandCrest';
import { ReportModal } from './ReportModal';
import { RpgArtCard, RpgPanel } from './RpgUi';
import { useToast } from './Toast';
import { useAuth } from '../context/AuthContext';
import {
  endLiveKitRoom,
  kickLiveKitParticipant,
  requestLiveKitToken,
} from '../lib/api';
import { BRAND_INFO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  APPRECIATION_GIFTS,
  formatCount,
  LIMITS,
  LIVE_EMOJIS,
  LiveLayoutMode,
  LiveMessage,
  LiveParticipant,
  LiveReaction,
  LiveStream,
  NavRoute,
  UserProfile,
} from '../lib/types';

interface LiveRoomStageProps {
  streamId: string;
  liveKitConfigured: boolean;
  onBack: () => void;
  onNavigate: (route: NavRoute) => void;
}

function SpeakingBars() {
  return (
    <span className="inline-flex items-end gap-[2px] h-3 shrink-0" aria-hidden="true">
      <span className="w-[2.5px] rounded-full bg-[#22E08A] animate-pulse" style={{ height: '55%', animationDuration: '450ms' }} />
      <span className="w-[2.5px] rounded-full bg-[#22E08A] animate-pulse" style={{ height: '100%', animationDuration: '360ms', animationDelay: '90ms' }} />
      <span className="w-[2.5px] rounded-full bg-[#22E08A] animate-pulse" style={{ height: '65%', animationDuration: '520ms', animationDelay: '160ms' }} />
    </span>
  );
}

function MultiGuestGrid({
  layoutMode,
  isHost,
  firestoreParticipants,
  hostUid,
  hostAvatar,
  onRemoveGuest,
}: {
  layoutMode: LiveLayoutMode;
  isHost: boolean;
  firestoreParticipants: LiveParticipant[];
  hostUid: string;
  hostAvatar?: string;
  onRemoveGuest: (uid: string) => void;
}) {
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }]);
  const participants = useParticipants();

  const participantMap = new Map(firestoreParticipants.map((p) => [p.userId, p]));
  const liveKitParticipantMap = new Map(participants.map((p) => [p.identity, p]));

  const cameraTracks = tracks.slice(0, 4);

  const gridClass =
    layoutMode === 'single' || cameraTracks.length <= 1
      ? 'grid-cols-1'
      : layoutMode === 'split2' || cameraTracks.length === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : 'grid-cols-2';

  if (participants.length === 0 && cameraTracks.length === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#0B1D16] text-white/85 p-6 text-center">
        <p className="text-base font-semibold">Menunggu peserta terhubung…</p>
      </div>
    );
  }

  return (
    <div className={`grid ${gridClass} gap-2 w-full h-full p-2 bg-[#0B1D16]`}>
      {cameraTracks.map((trackRef, idx) => {
        const isTrioLead = layoutMode === 'trio3' && idx === 0;
        const identity = trackRef.participant.identity;
        const fsInfo = participantMap.get(identity);
        const lkInfo = liveKitParticipantMap.get(identity) || trackRef.participant;
        const label = fsInfo?.displayName || trackRef.participant.name || identity;
        const avatarUrl =
          fsInfo?.avatarUrl || (identity === hostUid ? hostAvatar : undefined) || '';
        const isSpeaking = Boolean(lkInfo.isSpeaking);
        const isMicMuted = !lkInfo.isMicrophoneEnabled;

        return (
          <div
            key={trackRef.participant.sid + (trackRef.source || '')}
            className={`relative rounded-2xl overflow-hidden bg-gradient-to-br from-[#0F2A20] via-[#0B1D16] to-[#081510] transition-all duration-200 ${
              isSpeaking
                ? 'border-2 border-[#22E08A] shadow-[0_0_24px_rgba(34,224,138,0.45)]'
                : 'border border-white/10'
            } ${isTrioLead ? 'col-span-2 min-h-[200px]' : 'min-h-[150px]'}`}
          >
            {trackRef.publication && trackRef.publication.track && !trackRef.publication.isMuted ? (
              <VideoTrack trackRef={trackRef} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center relative">
                {isSpeaking && (
                  <>
                    <span
                      className="absolute w-32 h-32 sm:w-36 sm:h-36 rounded-full bg-[#22E08A]/22 animate-ping"
                      style={{ animationDuration: '1.6s' }}
                    />
                    <span className="absolute w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#22E08A]/30 blur-xl" />
                  </>
                )}
                <div
                  className={`relative z-10 rounded-full p-1 transition-all duration-200 ${
                    isSpeaking
                      ? 'ring-4 ring-[#22E08A] shadow-[0_0_36px_rgba(34,224,138,0.75)] scale-105'
                      : 'ring-2 ring-white/20 shadow-xl'
                  }`}
                >
                  <SafeImage
                    src={avatarUrl}
                    alt={label}
                    fallbackTitle={label}
                    className="w-24 h-24 sm:w-28 sm:h-28 rounded-full object-cover bg-[#133829]"
                  />
                </div>
              </div>
            )}

            <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 z-20">
              <span
                className={`inline-flex items-center gap-1.5 text-xs text-white backdrop-blur-md px-2.5 py-1 rounded-full truncate max-w-[75%] transition-colors ${
                  isSpeaking
                    ? 'bg-[#0A2C1E]/85 border border-[#22E08A]/70'
                    : 'bg-black/55 border border-white/10'
                }`}
              >
                {isSpeaking ? (
                  <SpeakingBars />
                ) : isMicMuted ? (
                  <MicOff className="w-3 h-3 text-[#F87171] shrink-0" />
                ) : null}
                <span className="truncate font-medium">{label}</span>
              </span>
              {isHost && !trackRef.participant.isLocal && (
                <button
                  onClick={() => onRemoveGuest(identity)}
                  className="text-[11px] bg-[#DC2626] text-white px-2.5 py-1 rounded-full font-semibold cursor-pointer shrink-0"
                >
                  Keluarkan
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LocalMediaControls({
  micEnabled,
  camEnabled,
  onToggleMic,
  onToggleCam,
}: {
  micEnabled: boolean;
  camEnabled: boolean;
  onToggleMic: () => void;
  onToggleCam: () => void;
}) {
  const { localParticipant } = useLocalParticipant();

  const toggleMic = async () => {
    await localParticipant.setMicrophoneEnabled(!micEnabled);
    onToggleMic();
  };
  const toggleCam = async () => {
    await localParticipant.setCameraEnabled(!camEnabled);
    onToggleCam();
  };

  return (
    <div className="flex items-center gap-2">
      <button
        onClick={() => void toggleMic()}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer backdrop-blur-md transition-colors ${
          micEnabled
            ? 'bg-[#0F3D2E]/85 text-white border border-[#22B976]/60'
            : 'bg-[#DC2626]/90 text-white border border-[#F87171]/60'
        }`}
      >
        {micEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
        {micEnabled ? 'Mic Aktif' : 'Bisu'}
      </button>
      <button
        onClick={() => void toggleCam()}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer backdrop-blur-md transition-colors ${
          camEnabled
            ? 'bg-[#0F3D2E]/85 text-white border border-[#22B976]/60'
            : 'bg-[#DC2626]/90 text-white border border-[#F87171]/60'
        }`}
      >
        {camEnabled ? <Camera className="w-3.5 h-3.5" /> : <CameraOff className="w-3.5 h-3.5" />}
        {camEnabled ? 'Kamera Aktif' : 'Kamera Mati'}
      </button>
    </div>
  );
}

export function LiveRoomStage({
  streamId,
  liveKitConfigured,
  onBack,
  onNavigate,
}: LiveRoomStageProps) {
  const { user, profile, isAdmin, isStaff, signIn, followedUids, toggleFollow } = useAuth();
  const { showToast } = useToast();
  const [stream, setStream] = useState<LiveStream | null>(null);
  const [participants, setParticipants] = useState<LiveParticipant[]>([]);
  const [messages, setMessages] = useState<LiveMessage[]>([]);
  const [floating, setFloating] = useState<{ id: string; emoji: string; drift: number }[]>([]);
  const [draft, setDraft] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [giftsOpen, setGiftsOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [candidateUsers, setCandidateUsers] = useState<UserProfile[]>([]);
  const [tokenState, setTokenState] = useState<{ token: string; serverUrl: string } | null>(null);
  const [tokenError, setTokenError] = useState('');
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [reportTarget, setReportTarget] = useState<{ type: 'live' | 'message'; id: string; label: string } | null>(null);
  const [saveReplayOpen, setSaveReplayOpen] = useState(false);
  const [replayTitle, setReplayTitle] = useState('');
  const [replayUrl, setReplayUrl] = useState('');

  useEffect(() => {
    const unsubStream = onSnapshot(
      doc(db, 'liveStreams', streamId),
      (snap) => {
        if (snap.exists()) {
          setStream({ id: snap.id, ...(snap.data() as Omit<LiveStream, 'id'>) });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `liveStreams/${streamId}`)
    );

    const unsubParts = onSnapshot(
      query(collection(db, 'liveParticipants'), where('streamId', '==', streamId), limit(40)),
      (snap) => {
        setParticipants(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<LiveParticipant, 'id'>) }))
            .filter((p) => p.status === 'active')
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'liveParticipants')
    );

    const unsubMsgs = onSnapshot(
      query(collection(db, 'liveMessages'), where('streamId', '==', streamId), limit(100)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<LiveMessage, 'id'>) }))
          .filter((m) => !m.isDeleted)
          .sort((a, b) => (a.createdAt?.toMillis() || 0) - (b.createdAt?.toMillis() || 0));
        setMessages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'liveMessages')
    );

    const unsubReactions = onSnapshot(
      query(collection(db, 'liveReactions'), where('streamId', '==', streamId), limit(25)),
      (snap) => {
        snap.docChanges().forEach((change) => {
          if (change.type === 'added') {
            const data = change.doc.data() as LiveReaction;
            const id = change.doc.id;
            setFloating((prev) => [
              ...prev.slice(-14),
              { id, emoji: data.emoji, drift: Math.round((Math.random() - 0.5) * 60) },
            ]);
            window.setTimeout(() => {
              setFloating((prev) => prev.filter((item) => item.id !== id));
            }, 2500);
          }
        });
      },
      () => {}
    );

    return () => {
      unsubStream();
      unsubParts();
      unsubMsgs();
      unsubReactions();
    };
  }, [streamId]);

  const isHost = Boolean(user && stream && user.uid === stream.hostUid);
  const myParticipant = participants.find((p) => p.userId === user?.uid);
  const isGuest = myParticipant?.role === 'guest';
  const isModerator = Boolean(
    isHost || isStaff || (user && stream?.moderatorUids?.includes(user.uid))
  );

  useEffect(() => {
    if (!stream || !liveKitConfigured || !user || stream.status === 'ended') return;
    let cancelled = false;
    const role: 'host' | 'guest' | 'viewer' = isHost ? 'host' : isGuest ? 'guest' : 'viewer';
    setTokenError('');
    void requestLiveKitToken({
      roomName: stream.roomName,
      displayName: profile?.displayName || user.displayName || 'Viewer',
      role,
    })
      .then((res) => {
        if (!cancelled) setTokenState({ token: res.token, serverUrl: res.serverUrl });
      })
      .catch((err) => {
        if (!cancelled) setTokenError(err instanceof Error ? err.message : 'Unable to obtain LiveKit token.');
      });
    return () => {
      cancelled = true;
    };
  }, [stream?.roomName, stream?.status, liveKitConfigured, user?.uid, isHost, isGuest]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const openInviteModal = async () => {
    setInviteOpen(true);
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(24)));
      setCandidateUsers(
        snap.docs
          .map((d) => d.data() as UserProfile)
          .filter((u) => u.uid !== user?.uid)
      );
    } catch (err) {
      console.error(err);
    }
  };

  const handleSendInvite = async (target: UserProfile) => {
    if (!user || !stream) return;
    const onStageCount = participants.filter((p) => p.role === 'host' || p.role === 'guest').length;
    if (onStageCount >= stream.maxParticipants) {
      showToast(`Stage limit reached (${stream.maxParticipants} max).`, 'error');
      return;
    }
    try {
      const invRef = await addDoc(collection(db, 'liveInvitations'), {
        streamId: stream.id,
        streamTitle: stream.title,
        hostUid: user.uid,
        hostName: stream.hostName,
        guestUid: target.uid,
        guestName: target.displayName,
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'notifications'), {
        recipientUid: target.uid,
        actorUid: user.uid,
        type: 'guest_invite',
        title: `${stream.hostName} invited you live`,
        body: `Join "${stream.title}" on split screen.`,
        refId: invRef.id,
        isRead: false,
        createdAt: serverTimestamp(),
      });
      showToast(`Invited ${target.displayName} to join.`, 'success');
      setInviteOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'liveInvitations');
    }
  };

  const handleRemoveGuest = async (targetUid: string) => {
    if (!stream || !isHost) return;
    try {
      await updateDoc(doc(db, 'liveParticipants', `${stream.id}_${targetUid}`), {
        status: 'removed',
        role: 'viewer',
      });
      if (liveKitConfigured) {
        await kickLiveKitParticipant(stream.roomName, targetUid).catch(() => {});
      }
      showToast('Guest removed from stage.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `liveParticipants/${stream.id}_${targetUid}`);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stream || !draft.trim() || stream.status === 'ended') return;
    if (!user) {
      await signIn();
      return;
    }
    if (!stream.chatEnabled && !isModerator) {
      showToast('Chat is currently paused by the host.', 'info');
      return;
    }
    if (cooldown > 0 && !isModerator) return;
    try {
      await addDoc(collection(db, 'liveMessages'), {
        streamId: stream.id,
        authorUid: user.uid,
        authorName: (profile?.displayName || user.displayName || 'Viewer').slice(0, 80),
        authorRole: profile?.role || 'fan',
        text: draft.trim().slice(0, LIMITS.CHAT_MAX),
        type: 'chat',
        isPinned: false,
        isDeleted: false,
        createdAt: serverTimestamp(),
      });
      setDraft('');
      if (stream.slowModeSec > 0 && !isModerator) {
        setCooldown(stream.slowModeSec);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'liveMessages');
    }
  };

  const handleSendReaction = async (emoji: string, giftName?: string) => {
    if (!stream) return;
    if (!user) {
      await signIn();
      return;
    }
    try {
      await addDoc(collection(db, 'liveReactions'), {
        streamId: stream.id,
        userId: user.uid,
        emoji,
        ...(giftName ? { giftType: giftName } : {}),
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'liveStreams', stream.id), { likesCount: increment(1) });
      if (giftName && stream.status !== 'ended') {
        await addDoc(collection(db, 'liveMessages'), {
          streamId: stream.id,
          authorUid: user.uid,
          authorName: (profile?.displayName || user.displayName || 'Fan').slice(0, 80),
          authorRole: profile?.role || 'fan',
          text: `sent ${giftName}`,
          type: 'gift',
          giftName,
          isPinned: false,
          isDeleted: false,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'liveReactions');
    }
  };

  const handlePinMessage = async (msg: LiveMessage) => {
    if (!stream || !isModerator) return;
    try {
      const nextPinnedId = stream.pinnedMessageId === msg.id ? '' : msg.id;
      await updateDoc(doc(db, 'liveStreams', stream.id), {
        pinnedMessageId: nextPinnedId,
        pinnedMessageText: nextPinnedId ? `${msg.authorName}: ${msg.text}`.slice(0, 380) : '',
      });
      showToast(nextPinnedId ? 'Comment pinned.' : 'Comment unpinned.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `liveStreams/${stream.id}`);
    }
  };

  const handleDeleteMessage = async (msg: LiveMessage) => {
    if (!isModerator) return;
    try {
      await updateDoc(doc(db, 'liveMessages', msg.id), { isDeleted: true });
      showToast('Message removed.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `liveMessages/${msg.id}`);
    }
  };

  const handleBlockUser = async (targetUid: string) => {
    if (!user || targetUid === user.uid) return;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'private', 'info'), {
        blockedUserIds: arrayUnion(targetUid),
        updatedAt: serverTimestamp(),
      });
      showToast('User blocked from your personal view.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/private/info`);
    }
  };

  const handleEndBroadcast = async () => {
    if (!stream || !isHost) return;
    try {
      await updateDoc(doc(db, 'liveStreams', stream.id), {
        status: 'ended',
        endedAt: serverTimestamp(),
      });
      await endLiveKitRoom(stream.roomName);
      setTokenState(null);
      setReplayTitle(`${stream.title} (Replay)`);
      setSaveReplayOpen(true);
      showToast('Broadcast ended.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `liveStreams/${stream.id}`);
    }
  };

  const handleSaveRecording = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stream || !user) return;
    try {
      await addDoc(collection(db, 'liveRecordings'), {
        streamId: stream.id,
        hostUid: user.uid,
        hostName: stream.hostName,
        title: replayTitle.trim().slice(0, 120),
        description: stream.description || '',
        coverUrl: stream.coverUrl || '',
        videoUrl: replayUrl.trim(),
        storagePath: '',
        durationSec: 0,
        replayEnabled: stream.allowReplay,
        status: isStaff ? 'published' : 'draft',
        createdAt: serverTimestamp(),
      });
      showToast(isStaff ? 'Replay published to Media Library.' : 'Recording saved as draft for staff publishing.', 'success');
      setSaveReplayOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'liveRecordings');
    }
  };

  if (!stream) {
    return (
      <div className="max-w-5xl mx-auto px-4 pt-12 text-center text-sm text-[#5F776D] font-semibold">
        Memuat ruang siaran live…
      </div>
    );
  }

  const stageGuests = participants.filter((p) => p.role === 'host' || p.role === 'guest');
  const audienceViewers = participants.filter((p) => p.role === 'viewer');
  const isFollowingHost = followedUids.has(stream.hostUid);
  const viewerTotal = Math.max(stream.viewerCount, participants.length);

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-8 pt-3 md:pt-4 pb-8 space-y-4 fx-enter">
      {/* Main Split Layout: Immersive Social Live Stage + Real-Time Chat */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Video Stage Column */}
        <div className="lg:col-span-8 flex flex-col gap-4">
          <div className="relative h-[74dvh] max-h-[680px] sm:h-auto sm:aspect-[4/5] lg:aspect-video rounded-[30px] overflow-hidden bg-gradient-to-b from-[#133A2C] via-[#0B1D16] to-[#07110D] shadow-[0_18px_46px_rgba(11,42,31,0.28)] border border-white/15">
            {/* Soft Atmospheric Blurred Glow Backdrop */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <div className="absolute -top-16 -left-16 w-64 h-64 rounded-full bg-[#22E08A]/18 blur-3xl" />
              <div className="absolute -bottom-20 -right-12 w-72 h-72 rounded-full bg-[#0E7490]/20 blur-3xl" />
            </div>

            {/* Floating Top Social Live Bar (matches reference: Back | Speaker Avatars + Viewer Pill | More) */}
            <div className="absolute top-3.5 inset-x-3.5 z-30 flex items-start justify-between gap-2 pointer-events-none">
              <button
                onClick={onBack}
                className="pointer-events-auto w-10 h-10 rounded-full bg-white/22 hover:bg-white/32 backdrop-blur-xl border border-white/25 text-white flex items-center justify-center shadow-lg cursor-pointer shrink-0 transition-colors"
                aria-label="Kembali ke Live"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>

              <div className="pointer-events-auto flex flex-col items-center gap-1.5 min-w-0">
                <div className="flex items-center justify-center -space-x-2">
                  {(stageGuests.length > 0
                    ? stageGuests.slice(0, 4)
                    : [
                        {
                          id: 'host',
                          userId: stream.hostUid,
                          displayName: stream.hostName,
                          avatarUrl: stream.hostAvatar || '',
                          role: 'host' as const,
                        },
                      ]
                  ).map((p) => (
                    <div key={p.id} className="relative">
                      <SafeImage
                        src={p.avatarUrl}
                        alt={p.displayName}
                        fallbackTitle={p.displayName}
                        className="w-10 h-10 sm:w-11 sm:h-11 rounded-full object-cover ring-2 ring-white/85 bg-[#133829] shadow-md"
                      />
                      {p.role === 'host' ? (
                        <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded-full bg-white text-[#0D1612] text-[8.5px] font-extrabold shadow-xs leading-tight">
                          Host
                        </span>
                      ) : (
                        <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#22B976] text-white flex items-center justify-center ring-2 ring-white">
                          <Mic className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                <div className="inline-flex items-center gap-2 px-3 py-0.5 rounded-full bg-black/40 backdrop-blur-xl border border-white/15 text-white text-[11px] font-semibold tabular-nums shadow-xs">
                  {stream.status === 'live' ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#FF3B30] animate-pulse" />
                  ) : null}
                  <Eye className="w-3 h-3 opacity-85" />
                  <span>{formatCount(viewerTotal)}</span>
                </div>
              </div>

              <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(`${window.location.origin}?view=live&id=${stream.id}`).catch(() => {});
                    showToast('Link siaran disalin.', 'success');
                  }}
                  className="w-10 h-10 rounded-full bg-white/22 hover:bg-white/32 backdrop-blur-xl border border-white/25 text-white flex items-center justify-center shadow-lg cursor-pointer transition-colors"
                  aria-label="Opsi & Bagikan"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Floating reaction burst layer */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
              {floating.map((f) => (
                <span
                  key={f.id}
                  style={{ '--drift': `${f.drift}px` } as React.CSSProperties}
                  className="animate-float-reaction absolute bottom-20 right-8 text-2xl select-none"
                >
                  {f.emoji}
                </span>
              ))}
            </div>

            {/* Mobile Floating Translucent Live Chat Overlay (matches reference image_f81c2171) */}
            <div className="lg:hidden pointer-events-none absolute left-3 right-14 bottom-18 z-20 flex flex-col gap-1.5 max-h-[34%] overflow-hidden justify-end">
              {messages.slice(-5).map((msg) => (
                <div
                  key={msg.id}
                  className="flex items-center gap-2 text-white text-[12px] leading-snug drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]"
                >
                  <SafeImage
                    src=""
                    alt={msg.authorName}
                    fallbackTitle={msg.authorName}
                    className="w-6 h-6 rounded-full object-cover ring-1 ring-white/60 shrink-0"
                  />
                  <p className="truncate">
                    <span className="font-bold mr-1.5">{msg.authorName}</span>
                    <span className="text-white/90">{msg.text}</span>
                  </p>
                </div>
              ))}
            </div>

            {/* Mobile Floating Bottom Composer Bar directly over live stage */}
            {stream.status !== 'ended' && (
              <div className="lg:hidden absolute inset-x-3 bottom-3 z-30 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSendReaction('💚')}
                  className="w-10 h-10 rounded-full bg-white/22 hover:bg-white/32 backdrop-blur-xl border border-white/25 text-white flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label="Kirim suka"
                >
                  <Heart className="w-4 h-4 fill-white" />
                </button>
                <button
                  type="button"
                  onClick={() => setGiftsOpen((g) => !g)}
                  className="w-10 h-10 rounded-full bg-white/22 hover:bg-white/32 backdrop-blur-xl border border-white/25 text-white flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label="Reaksi & Apresiasi"
                >
                  <Smile className="w-4 h-4" />
                </button>
                <form onSubmit={handleSendMessage} className="flex-1 flex items-center gap-1.5">
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    maxLength={LIMITS.CHAT_MAX}
                    placeholder={user ? 'Tulis pesan...' : 'Masuk untuk chat'}
                    className="flex-1 h-10 px-4 rounded-full bg-black/40 backdrop-blur-xl border border-white/20 text-white placeholder:text-white/70 text-[13px] outline-none"
                  />
                  <button
                    type="submit"
                    disabled={cooldown > 0}
                    className="w-10 h-10 rounded-full bg-[#22E08A] text-[#0B1D16] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                    aria-label="Kirim pesan"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}

            {stream.status === 'ended' ? (
              <div className="w-full h-full relative flex items-center justify-center">
                {stream.coverUrl ? (
                  <SafeImage src={stream.coverUrl} alt={stream.title} className="w-full h-full object-cover opacity-30" />
                ) : (
                  <RpgArtCard kind="live" compact className="w-full h-full opacity-40" />
                )}
                <div className="absolute inset-0 flex flex-col items-center justify-center text-white text-center p-6 bg-black/55">
                  <h2 className="text-2xl font-bold">Siaran Ini Telah Berakhir</h2>
                  <p className="text-sm text-white/80 mt-1.5 max-w-md">
                    Replay yang dipublikasikan akan tampil di halaman Media setelah disetujui staf.
                  </p>
                  <button
                    onClick={() => onNavigate('media')}
                    className="mt-5 px-5 py-2.5 rounded-full bg-white text-[#0F3D2E] text-xs font-bold cursor-pointer"
                  >
                    Lihat Replay
                  </button>
                </div>
              </div>
            ) : !liveKitConfigured ? (
              <div className="w-full h-full relative flex items-center justify-center">
                {stream.coverUrl ? (
                  <SafeImage src={stream.coverUrl} alt={stream.title} className="w-full h-full object-cover opacity-30" />
                ) : (
                  <RpgArtCard kind="live" compact className="w-full h-full opacity-40" />
                )}
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-4 sm:p-6 bg-black/55">
                  <div className="max-w-md rounded-3xl bg-white p-6 space-y-3 shadow-xl">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#B45309]">
                      <AlertTriangle className="w-4 h-4" />
                      Koneksi LiveKit Diperlukan
                    </div>
                    <h3 className="text-xl font-bold text-[#0E241C]">Video Live Belum Terhubung</h3>
                    <p className="text-xs text-[#5F776D] leading-relaxed">
                      Chat langsung, reaksi, dan undangan tamu sudah aktif di samping. Audio &amp; video otomatis aktif setelah kredensial LiveKit disimpan di Panel Admin.
                    </p>
                    {isAdmin && (
                      <button
                        onClick={() => onNavigate('admin')}
                        className="rpg-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs cursor-pointer"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        Atur LiveKit
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : tokenError ? (
              <div className="w-full h-full flex flex-col items-center justify-center text-white p-6 text-center space-y-2">
                <AlertTriangle className="w-7 h-7 text-[#F87171]" />
                <p className="text-xl font-bold">Gagal Terhubung ke LiveKit</p>
                <p className="text-xs text-white/75 max-w-md">{tokenError}</p>
              </div>
            ) : !tokenState ? (
              <div className="w-full h-full flex flex-col items-center justify-center text-white p-6 text-center space-y-3">
                {!user ? (
                  <>
                    <p className="text-xl font-bold">Masuk untuk Menonton Live</p>
                    <button
                      onClick={() => void signIn()}
                      className="px-5 py-2.5 rounded-full bg-white text-[#0F3D2E] text-xs font-bold cursor-pointer"
                    >
                      Masuk dengan Google
                    </button>
                  </>
                ) : (
                  <p className="text-sm font-semibold text-white/85">Menyiapkan koneksi LiveKit…</p>
                )}
              </div>
            ) : (
              <LiveKitRoom
                token={tokenState.token}
                serverUrl={tokenState.serverUrl}
                connect={true}
                audio={isHost || isGuest ? micEnabled : false}
                video={isHost || isGuest ? camEnabled : false}
                className="w-full h-full flex flex-col"
              >
                <MultiGuestGrid
                  layoutMode={stream.layoutMode}
                  isHost={isHost}
                  firestoreParticipants={participants}
                  hostUid={stream.hostUid}
                  hostAvatar={stream.hostAvatar}
                  onRemoveGuest={(uid) => void handleRemoveGuest(uid)}
                />
                <RoomAudioRenderer />
                {(isHost || isGuest) && (
                  <div className="absolute top-20 left-3 z-20">
                    <LocalMediaControls
                      micEnabled={micEnabled}
                      camEnabled={camEnabled}
                      onToggleMic={() => setMicEnabled((v) => !v)}
                      onToggleCam={() => setCamEnabled((v) => !v)}
                    />
                  </div>
                )}
              </LiveKitRoom>
            )}
          </div>

          {/* Audience Avatar Grid (matches reference speaker/audience circle strip) */}
          {audienceViewers.length > 0 && (
            <RpgPanel className="px-4 py-3.5">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-bold text-[#0E241C]">
                  Penonton di Ruang ({audienceViewers.length})
                </span>
                <span className="text-[11px] text-[#18A96A] font-semibold tabular-nums">
                  {formatCount(stream.likesCount)} reaksi
                </span>
              </div>
              <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-0.5">
                {audienceViewers.slice(0, 12).map((viewer) => (
                  <div
                    key={viewer.id}
                    className="flex flex-col items-center gap-1 shrink-0 w-14"
                  >
                    <SafeImage
                      src={viewer.avatarUrl}
                      alt={viewer.displayName}
                      fallbackTitle={viewer.displayName}
                      className="w-11 h-11 rounded-full object-cover ring-2 ring-[#E2EFE7]"
                    />
                    <span className="text-[10.5px] font-medium text-[#2A4238] truncate w-full text-center">
                      {viewer.displayName.split(' ')[0]}
                    </span>
                  </div>
                ))}
              </div>
            </RpgPanel>
          )}

          {/* Stream Info & Host Multi-Guest Controls */}
          <RpgPanel className="p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <SafeImage
                  src={stream.hostAvatar}
                  alt={stream.hostName}
                  className="w-12 h-12 rounded-full object-cover ring-2 ring-[#E6F4EC] shrink-0"
                />
                <div className="min-w-0">
                  <h1 className="text-xl sm:text-2xl font-bold text-[#0E241C] leading-tight">
                    {stream.title}
                  </h1>
                  <p className="text-xs text-[#1AA266] font-semibold mt-0.5">
                    {stream.hostName}
                    {stream.communityName ? ` · ${stream.communityName}` : ` · ${BRAND_INFO.parentCompany}`}
                    {` · ${stageGuests.length}/${stream.maxParticipants} di layar`}
                  </p>
                  {stream.description && (
                    <p className="text-sm text-[#5F776D] mt-2 leading-relaxed">{stream.description}</p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!isHost && (
                  <button
                    onClick={() => {
                      if (!user) void signIn();
                      else void toggleFollow(stream.hostUid, stream.hostName);
                    }}
                    className={`px-4 py-2 text-xs cursor-pointer ${
                      isFollowingHost ? 'rpg-btn-gold' : 'rpg-btn-primary'
                    }`}
                  >
                    {isFollowingHost ? 'Mengikuti' : 'Ikuti'}
                  </button>
                )}
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(`${window.location.origin}?view=live&id=${stream.id}`).catch(() => {});
                    showToast('Link siaran disalin.', 'success');
                  }}
                  className="rpg-btn-ghost p-2 cursor-pointer"
                  aria-label="Bagikan live"
                >
                  <Share2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setReportTarget({ type: 'live', id: stream.id, label: stream.title })}
                  className="rpg-btn-ghost p-2 hover:text-[#DC2626] cursor-pointer"
                  aria-label="Laporkan siaran"
                >
                  <Flag className="w-4 h-4" />
                </button>
              </div>
            </div>

            {isHost && stream.status !== 'ended' && (
              <div className="pt-4 border-t border-[#E2EFE7] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => void openInviteModal()}
                    className="rpg-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Undang Tamu
                  </button>
                  <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#EFF7F2]">
                    <LayoutGrid className="w-3.5 h-3.5 text-[#0F3D2E] mx-1.5" />
                    {(['single', 'split2', 'trio3', 'grid4'] as LiveLayoutMode[]).map((mode) => (
                      <button
                        key={mode}
                        onClick={() => void updateDoc(doc(db, 'liveStreams', stream.id), { layoutMode: mode })}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                          stream.layoutMode === mode
                            ? 'bg-[#0F3D2E] text-white'
                            : 'text-[#5F776D] hover:text-[#0E241C]'
                        }`}
                      >
                        {mode === 'single' ? '1' : mode === 'split2' ? '2 Split' : mode === 'trio3' ? '3 Trio' : '4 Grid'}
                      </button>
                    ))}
                  </div>
                  <select
                    value={stream.slowModeSec}
                    onChange={(e) => void updateDoc(doc(db, 'liveStreams', stream.id), { slowModeSec: Number(e.target.value) })}
                    className="rpg-input px-3 py-1.5 text-xs"
                    aria-label="Slow mode"
                  >
                    <option value={0}>Slow Mode: Mati</option>
                    <option value={5}>Slow Mode: 5d</option>
                    <option value={15}>Slow Mode: 15d</option>
                    <option value={30}>Slow Mode: 30d</option>
                    <option value={60}>Slow Mode: 60d</option>
                  </select>
                </div>

                <button
                  onClick={() => void handleEndBroadcast()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer"
                >
                  <PhoneOff className="w-3.5 h-3.5" />
                  Akhiri Live
                </button>
              </div>
            )}

            {/* Emoji Reaction & Gift Bar */}
            {stream.allowGifts && stream.status !== 'ended' && (
              <div className="pt-3 border-t border-[#E2EFE7] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {LIVE_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      onClick={() => void handleSendReaction(emoji)}
                      className="w-9 h-9 rounded-full border border-[#E2EFE7] bg-[#F4FAF6] hover:border-[#22B976] hover:bg-[#E6F4EC] text-base flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                      aria-label={`Reaksi ${emoji}`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setGiftsOpen((g) => !g)}
                  className="rpg-btn-gold inline-flex items-center gap-1.5 px-4 py-2 text-xs cursor-pointer"
                >
                  <Gift className="w-3.5 h-3.5" />
                  Kirim Apresiasi
                </button>
              </div>
            )}

            {giftsOpen && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2">
                {APPRECIATION_GIFTS.map((gift) => (
                  <button
                    key={gift.id}
                    onClick={() => {
                      void handleSendReaction(gift.emoji, gift.label);
                      setGiftsOpen(false);
                    }}
                    className="p-3 rounded-2xl border border-[#E2EFE7] bg-[#F4FAF6] hover:border-[#22B976] hover:bg-[#E6F4EC] text-center cursor-pointer transition-colors"
                  >
                    <span className="text-2xl block">{gift.emoji}</span>
                    <span className="text-xs font-semibold text-[#0E241C] block mt-1">{gift.label}</span>
                  </button>
                ))}
              </div>
            )}
          </RpgPanel>
        </div>

        {/* Real-Time Chat Column */}
        <RpgPanel className="lg:col-span-4 flex flex-col h-[520px] lg:h-auto lg:min-h-[560px] overflow-hidden">
          <div className="px-4 py-3.5 border-b border-[#E2EFE7] flex items-center justify-between">
            <h2 className="text-base font-bold text-[#0E241C]">Obrolan Langsung</h2>
            <button
              onClick={() => void handleSendReaction('💚')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1AA266] hover:text-[#0F3D2E] cursor-pointer"
            >
              <Heart className="w-3.5 h-3.5" /> Suka
            </button>
          </div>

          {stream.pinnedMessageText && (
            <div className="px-4 py-2.5 bg-[#E6F4EC] border-b border-[#CDE6D8] flex items-start gap-2 text-xs text-[#0F3D2E]">
              <Pin className="w-3.5 h-3.5 text-[#1AA266] shrink-0 mt-0.5" />
              <span className="line-clamp-2 flex-1 font-medium">{stream.pinnedMessageText}</span>
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-[#FAFDFB]">
            {messages.length === 0 ? (
              <p className="text-xs text-[#5F776D] text-center py-8">
                Selamat datang di ruang live. Sapa semua orang!
              </p>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`group text-sm leading-snug rounded-2xl px-3 py-2 ${
                    msg.type === 'gift'
                      ? 'bg-[#E6F4EC] border border-[#BDE5CF]'
                      : 'hover:bg-[#EFF7F2]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="break-words min-w-0">
                      <span className="font-bold text-[#0F3D2E] mr-1.5">
                        {msg.authorName}
                      </span>
                      <span className="text-[#2A4238]">{msg.text}</span>
                    </p>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      {isModerator && (
                        <>
                          <button
                            onClick={() => void handlePinMessage(msg)}
                            className="p-1 text-[#1AA266] hover:text-[#0F3D2E] cursor-pointer"
                            title="Sematkan pesan"
                          >
                            <Pin className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => void handleDeleteMessage(msg)}
                            className="p-1 text-[#DC2626] cursor-pointer"
                            title="Hapus pesan"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                      {user && msg.authorUid !== user.uid && (
                        <button
                          onClick={() => void handleBlockUser(msg.authorUid)}
                          className="p-1 text-[#5F776D] hover:text-[#DC2626] cursor-pointer"
                          title="Blokir pengguna"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleSendMessage} className="p-3 border-t border-[#E2EFE7] bg-white flex items-center gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={LIMITS.CHAT_MAX}
              disabled={stream.status === 'ended' || (!stream.chatEnabled && !isModerator)}
              placeholder={
                stream.status === 'ended'
                  ? 'Siaran berakhir'
                  : cooldown > 0
                  ? `Slow mode (${cooldown}d)...`
                  : user
                  ? 'Tulis pesan...'
                  : 'Masuk untuk chat'
              }
              className="rpg-input flex-1 px-3.5 py-2 text-sm disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={stream.status === 'ended' || cooldown > 0}
              className="rpg-btn-primary w-10 h-10 flex items-center justify-center disabled:opacity-50 cursor-pointer"
              aria-label="Kirim pesan"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </RpgPanel>
      </div>

      {/* Invite Guest Modal */}
      {inviteOpen && (
        <div className="fixed inset-0 z-[90] bg-[#0F3D2E]/40 backdrop-blur-sm flex items-center justify-center p-4">
          <RpgPanel variant="gold" className="w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0E241C]">Undang Tamu ke Panggung</h3>
              <button
                onClick={() => setInviteOpen(false)}
                className="p-1.5 rounded-full text-[#5F776D] hover:text-[#0E241C] hover:bg-[#EFF7F2] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#5F776D]">
              Pilih anggota atau artis untuk bergabung di layar ({stageGuests.length}/{stream.maxParticipants} slot terisi).
            </p>
            <div className="max-h-72 overflow-y-auto divide-y divide-[#E2EFE7]">
              {candidateUsers.length === 0 ? (
                <p className="text-sm text-[#5F776D] py-6 text-center">Belum ada anggota lain yang terdaftar.</p>
              ) : (
                candidateUsers.map((u) => (
                  <div key={u.uid} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <SafeImage
                        src={u.avatarUrl}
                        alt={u.displayName}
                        className="w-9 h-9 rounded-full object-cover border border-[#E2EFE7] shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#0E241C] truncate">{u.displayName}</p>
                        <p className="text-xs text-[#5F776D] capitalize">@{u.username} · {u.role}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => void handleSendInvite(u)}
                      className="rpg-btn-primary px-3.5 py-1.5 text-xs cursor-pointer"
                    >
                      Undang
                    </button>
                  </div>
                ))
              )}
            </div>
          </RpgPanel>
        </div>
      )}

      {/* Save Recording Modal after End Broadcast */}
      {saveReplayOpen && (
        <div className="fixed inset-0 z-[90] bg-[#0F3D2E]/40 backdrop-blur-sm flex items-center justify-center p-4">
          <RpgPanel variant="gold" className="w-full max-w-md p-6">
            <form onSubmit={handleSaveRecording} className="space-y-4">
              <h3 className="text-lg font-bold text-[#0E241C]">Simpan Rekaman Siaran</h3>
              <p className="text-xs text-[#5F776D]">
                Simpan catatan replay ini ke galeri. Staf dapat mempublikasikannya agar bisa ditonton ulang.
              </p>
              <input
                required
                value={replayTitle}
                onChange={(e) => setReplayTitle(e.target.value)}
                placeholder="Judul replay"
                className="rpg-input w-full px-3.5 py-2.5 text-sm"
              />
              <input
                value={replayUrl}
                onChange={(e) => setReplayUrl(e.target.value)}
                placeholder="Link rekaman MP4/WebM (opsional)"
                className="rpg-input w-full px-3.5 py-2.5 text-sm font-mono"
              />
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setSaveReplayOpen(false)}
                  className="rpg-btn-ghost px-4 py-2 text-xs cursor-pointer"
                >
                  Lewati
                </button>
                <button
                  type="submit"
                  className="rpg-btn-primary px-5 py-2 text-xs cursor-pointer"
                >
                  Simpan Replay
                </button>
              </div>
            </form>
          </RpgPanel>
        </div>
      )}

      {reportTarget && (
        <ReportModal
          targetType={reportTarget.type}
          targetId={reportTarget.id}
          targetLabel={reportTarget.label}
          onClose={() => setReportTarget(null)}
        />
      )}
    </div>
  );
}
