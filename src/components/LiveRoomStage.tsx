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
  Flag,
  Gift,
  Heart,
  LayoutGrid,
  Mic,
  MicOff,
  PhoneOff,
  Pin,
  Send,
  Share2,
  Shield,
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

function MultiGuestGrid({
  layoutMode,
  isHost,
  onRemoveGuest,
}: {
  layoutMode: LiveLayoutMode;
  isHost: boolean;
  onRemoveGuest: (uid: string) => void;
}) {
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }]);
  const participants = useParticipants();

  const cameraTracks = tracks.slice(0, 4);

  const gridClass =
    layoutMode === 'single' || cameraTracks.length <= 1
      ? 'grid-cols-1'
      : layoutMode === 'split2' || cameraTracks.length === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : 'grid-cols-2';

  if (participants.length === 0 && cameraTracks.length === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#06130E] text-[#D8B66E] p-6 text-center">
        <p className="font-display text-xl tracking-wide">Waiting for host camera stream…</p>
      </div>
    );
  }

  return (
    <div className={`grid ${gridClass} gap-2 w-full h-full p-2 bg-[#040B09]`}>
      {cameraTracks.map((trackRef, idx) => {
        const isTrioLead = layoutMode === 'trio3' && idx === 0;
        const identity = trackRef.participant.identity;
        const label = trackRef.participant.name || identity;
        return (
          <div
            key={trackRef.participant.sid + (trackRef.source || '')}
            className={`relative rounded-lg overflow-hidden bg-[#091A14] border border-[#34705B]/70 ${
              isTrioLead ? 'col-span-2 min-h-[200px]' : 'min-h-[150px]'
            }`}
          >
            {trackRef.publication?.track ? (
              <VideoTrack trackRef={trackRef} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-[#D8B66E]">
                <CameraOff className="w-6 h-6 opacity-60 mb-2" />
                <span className="text-xs font-display tracking-wider">{label}</span>
              </div>
            )}
            <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between">
              <span className="text-xs text-[#F2F7F5] bg-[#040B09]/80 border border-[#34705B]/50 px-2.5 py-1 rounded truncate max-w-[70%]">
                {label}
              </span>
              {isHost && !trackRef.participant.isLocal && (
                <button
                  onClick={() => onRemoveGuest(identity)}
                  className="text-[11px] bg-[#B42318] border border-[#F87171]/60 text-white px-2.5 py-1 rounded cursor-pointer"
                >
                  Remove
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
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer border backdrop-blur-md ${
          micEnabled
            ? 'bg-[#081913]/85 border-[#67E8B8]/60 text-[#67E8B8]'
            : 'bg-[#2C1012]/90 border-[#F87171]/60 text-[#FCA5A5]'
        }`}
      >
        {micEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
        {micEnabled ? 'Mic On' : 'Muted'}
      </button>
      <button
        onClick={() => void toggleCam()}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer border backdrop-blur-md ${
          camEnabled
            ? 'bg-[#081913]/85 border-[#67E8B8]/60 text-[#67E8B8]'
            : 'bg-[#2C1012]/90 border-[#F87171]/60 text-[#FCA5A5]'
        }`}
      >
        {camEnabled ? <Camera className="w-3.5 h-3.5" /> : <CameraOff className="w-3.5 h-3.5" />}
        {camEnabled ? 'Cam On' : 'Cam Off'}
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
      <div className="max-w-5xl mx-auto px-4 pt-12 text-center text-sm text-[#98AFA7] font-display tracking-wider uppercase">
        Loading live chamber…
      </div>
    );
  }

  const stageGuests = participants.filter((p) => p.role === 'host' || p.role === 'guest');
  const isFollowingHost = followedUids.has(stream.hostUid);

  return (
    <div className="max-w-[1440px] mx-auto px-4 md:px-8 pt-4 pb-8 space-y-4 fx-enter">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-display tracking-wider uppercase text-[#67E8B8] hover:text-[#D8B66E] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Live
        </button>

        <div className="flex items-center gap-3 text-xs">
          {stream.status === 'live' ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#B42318]/90 border border-[#F87171]/60 text-white font-display tracking-widest uppercase text-[10px]">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
              LIVE
            </span>
          ) : (
            <span className="px-2.5 py-1 rounded bg-[#10241D] border border-[#34705B]/50 text-[#98AFA7] font-display tracking-wider uppercase text-[10px]">
              Ended
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-[#F2F7F5] font-mono tabular-nums">
            <Users className="w-3.5 h-3.5 text-[#67E8B8]" />
            {formatCount(Math.max(stream.viewerCount, participants.length))}
          </span>
          <span className="text-[#D8B66E] font-mono tabular-nums">
            {formatCount(stream.likesCount)} reactions
          </span>
        </div>
      </div>

      {/* Main Split Layout: Stage + Real-Time Chat */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Video Stage Column */}
        <div className="lg:col-span-8 flex flex-col gap-4">
          <RpgPanel variant="gold" className="relative aspect-video overflow-hidden bg-[#040B09]">
            {/* Floating reaction burst layer */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
              {floating.map((f) => (
                <span
                  key={f.id}
                  style={{ '--drift': `${f.drift}px` } as React.CSSProperties}
                  className="animate-float-reaction absolute bottom-8 right-10 text-2xl select-none"
                >
                  {f.emoji}
                </span>
              ))}
            </div>

            {stream.status === 'ended' ? (
              <div className="w-full h-full relative flex items-center justify-center">
                {stream.coverUrl ? (
                  <SafeImage src={stream.coverUrl} alt={stream.title} className="w-full h-full object-cover opacity-25" />
                ) : (
                  <RpgArtCard kind="live" compact className="w-full h-full opacity-40" />
                )}
                <div className="absolute inset-0 flex flex-col items-center justify-center text-[#F2F7F5] text-center p-6 bg-[#030806]/65">
                  <h2 className="font-display text-3xl font-semibold">This Broadcast Has Ended</h2>
                  <p className="text-sm text-[#D8B66E] mt-2 max-w-md">
                    Published replays appear in the Media Vault once approved by staff.
                  </p>
                  <button
                    onClick={() => onNavigate('media')}
                    className="rpg-btn-primary mt-5 px-5 py-2.5 text-xs font-display tracking-wider uppercase cursor-pointer"
                  >
                    Browse Replays
                  </button>
                </div>
              </div>
            ) : !liveKitConfigured ? (
              /* Honest unconfigured LiveKit state — NEVER fakes a video stream */
              <div className="w-full h-full relative flex items-center justify-center">
                {stream.coverUrl ? (
                  <SafeImage src={stream.coverUrl} alt={stream.title} className="w-full h-full object-cover opacity-25" />
                ) : (
                  <RpgArtCard kind="live" compact className="w-full h-full opacity-40" />
                )}
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-4 sm:p-6 bg-[#030806]/65">
                  <RpgPanel variant="gold" className="max-w-md p-6 space-y-3 bg-[#081712]/95">
                    <div className="inline-flex items-center gap-2 text-[11px] font-display tracking-wider uppercase text-[#D8B66E]">
                      <AlertTriangle className="w-4 h-4" />
                      LiveKit Connection Required
                    </div>
                    <h3 className="font-display text-2xl font-semibold text-[#F2F7F5]">Live Video Is Not Connected</h3>
                    <p className="text-xs text-[#98AFA7] leading-relaxed">
                      DRAEVERSE never simulates live video. Real-time chat, reactions, and guest invitations are active beside you, and audio/video connects once LiveKit credentials are configured.
                    </p>
                    {isAdmin && (
                      <button
                        onClick={() => onNavigate('admin')}
                        className="rpg-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-display tracking-wider uppercase cursor-pointer"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        Configure LiveKit
                      </button>
                    )}
                  </RpgPanel>
                </div>
              </div>
            ) : tokenError ? (
              <div className="w-full h-full flex flex-col items-center justify-center text-[#F2F7F5] p-6 text-center space-y-2">
                <AlertTriangle className="w-7 h-7 text-[#FCA5A5]" />
                <p className="font-display text-2xl">Unable to Connect to LiveKit</p>
                <p className="text-xs text-[#98AFA7] max-w-md">{tokenError}</p>
              </div>
            ) : !tokenState ? (
              <div className="w-full h-full flex flex-col items-center justify-center text-[#D8B66E] p-6 text-center space-y-3">
                {!user ? (
                  <>
                    <p className="font-display text-2xl text-[#F2F7F5]">Sign In to Join Live Video</p>
                    <button
                      onClick={() => void signIn()}
                      className="rpg-btn-primary mt-1 px-5 py-2.5 text-xs font-display tracking-wider uppercase cursor-pointer"
                    >
                      Sign In with Google
                    </button>
                  </>
                ) : (
                  <p className="text-sm font-display tracking-wider uppercase">Requesting secure LiveKit room token…</p>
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
                  onRemoveGuest={(uid) => void handleRemoveGuest(uid)}
                />
                <RoomAudioRenderer />
                {(isHost || isGuest) && (
                  <div className="absolute top-3 left-3 z-20">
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
          </RpgPanel>

          {/* Stream Info & Host Multi-Guest Controls */}
          <RpgPanel className="p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <SafeImage
                  src={stream.hostAvatar}
                  alt={stream.hostName}
                  className="w-12 h-12 rounded-full object-cover border border-[#D8B66E] shrink-0"
                />
                <div className="min-w-0">
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F2F7F5] leading-tight">
                    {stream.title}
                  </h1>
                  <p className="text-xs text-[#67E8B8] mt-1">
                    {stream.hostName}
                    {stream.communityName ? ` · ${stream.communityName}` : ` · ${BRAND_INFO.parentCompany}`}
                    {` · ${stageGuests.length}/${stream.maxParticipants} on stage`}
                  </p>
                  {stream.description && (
                    <p className="text-sm text-[#98AFA7] mt-2 leading-relaxed">{stream.description}</p>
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
                    className={`px-4 py-2 text-xs font-display tracking-wider uppercase cursor-pointer ${
                      isFollowingHost ? 'rpg-btn-gold' : 'rpg-btn-primary'
                    }`}
                  >
                    {isFollowingHost ? 'Following' : 'Follow'}
                  </button>
                )}
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(`${window.location.origin}?view=live&id=${stream.id}`).catch(() => {});
                    showToast('Live link copied.', 'success');
                  }}
                  className="rpg-btn-ghost p-2 cursor-pointer"
                  aria-label="Share live"
                >
                  <Share2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setReportTarget({ type: 'live', id: stream.id, label: stream.title })}
                  className="rpg-btn-ghost p-2 hover:text-[#FCA5A5] cursor-pointer"
                  aria-label="Report broadcast"
                >
                  <Flag className="w-4 h-4" />
                </button>
              </div>
            </div>

            {isHost && stream.status !== 'ended' && (
              <div className="pt-4 border-t border-[#34705B]/40 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => void openInviteModal()}
                    className="rpg-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-display tracking-wider uppercase cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Invite Guest
                  </button>
                  <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-[#34705B]/60 bg-[#050D0A]">
                    <LayoutGrid className="w-3.5 h-3.5 text-[#D8B66E] mx-1" />
                    {(['single', 'split2', 'trio3', 'grid4'] as LiveLayoutMode[]).map((mode) => (
                      <button
                        key={mode}
                        onClick={() => void updateDoc(doc(db, 'liveStreams', stream.id), { layoutMode: mode })}
                        className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                          stream.layoutMode === mode
                            ? 'bg-[#103226] text-[#67E8B8] border border-[#67E8B8]/45'
                            : 'text-[#98AFA7] border border-transparent hover:text-[#F2F7F5]'
                        }`}
                      >
                        {mode === 'single' ? '1' : mode === 'split2' ? '2 Split' : mode === 'trio3' ? '3 Trio' : '4 Grid'}
                      </button>
                    ))}
                  </div>
                  <select
                    value={stream.slowModeSec}
                    onChange={(e) => void updateDoc(doc(db, 'liveStreams', stream.id), { slowModeSec: Number(e.target.value) })}
                    className="rpg-input px-2.5 py-1.5 text-xs"
                    aria-label="Slow mode"
                  >
                    <option value={0}>Slow Mode: Off</option>
                    <option value={5}>Slow Mode: 5s</option>
                    <option value={15}>Slow Mode: 15s</option>
                    <option value={30}>Slow Mode: 30s</option>
                    <option value={60}>Slow Mode: 60s</option>
                  </select>
                </div>

                <button
                  onClick={() => void handleEndBroadcast()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#912018] border border-[#F87171]/60 text-white text-xs font-display tracking-wider uppercase hover:bg-[#B42318] cursor-pointer"
                >
                  <PhoneOff className="w-3.5 h-3.5" />
                  End Broadcast
                </button>
              </div>
            )}

            {/* Emoji Reaction & Gift Bar */}
            {stream.allowGifts && stream.status !== 'ended' && (
              <div className="pt-3 border-t border-[#34705B]/40 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {LIVE_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      onClick={() => void handleSendReaction(emoji)}
                      className="w-9 h-9 rounded-full border border-[#34705B]/60 bg-[#071511] hover:border-[#D8B66E] hover:bg-[#102A21] text-base flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                      aria-label={`React ${emoji}`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setGiftsOpen((g) => !g)}
                  className="rpg-btn-gold inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-display tracking-wider uppercase cursor-pointer"
                >
                  <Gift className="w-3.5 h-3.5" />
                  Send Appreciation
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
                    className="p-3 rounded-lg border border-[#34705B]/60 bg-[#06140F] hover:border-[#D8B66E] text-center cursor-pointer transition-colors"
                  >
                    <span className="text-2xl block">{gift.emoji}</span>
                    <span className="text-xs font-medium text-[#F2F7F5] block mt-1">{gift.label}</span>
                  </button>
                ))}
              </div>
            )}
          </RpgPanel>
        </div>

        {/* Real-Time Chat Column */}
        <RpgPanel className="lg:col-span-4 flex flex-col h-[540px] lg:h-auto lg:min-h-[580px] overflow-hidden">
          <div className="px-4 py-3.5 border-b border-[#34705B]/45 flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-[#F2F7F5]">Live Chat</h2>
            <button
              onClick={() => void handleSendReaction('💚')}
              className="inline-flex items-center gap-1 text-xs font-display tracking-wider uppercase text-[#67E8B8] hover:text-[#D8B66E] cursor-pointer"
            >
              <Heart className="w-3.5 h-3.5" /> Like
            </button>
          </div>

          {stream.pinnedMessageText && (
            <div className="px-4 py-2.5 bg-[#241E11]/90 border-b border-[#D8B66E]/45 flex items-start gap-2 text-xs text-[#F5E7C4]">
              <Pin className="w-3.5 h-3.5 text-[#D8B66E] shrink-0 mt-0.5" />
              <span className="line-clamp-2 flex-1">{stream.pinnedMessageText}</span>
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            {messages.length === 0 ? (
              <p className="text-xs text-[#98AFA7] text-center py-8">
                Welcome to the live chamber. Say hello!
              </p>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`group text-sm leading-snug rounded-lg px-3 py-2 ${
                    msg.type === 'gift'
                      ? 'bg-[#241E11]/85 border border-[#D8B66E]/45'
                      : 'hover:bg-[#0D221B]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="break-words min-w-0">
                      <span className="font-semibold text-[#67E8B8] mr-1.5">
                        {msg.authorName}
                      </span>
                      <span className="text-[#E4EDE9]">{msg.text}</span>
                    </p>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      {isModerator && (
                        <>
                          <button
                            onClick={() => void handlePinMessage(msg)}
                            className="p-1 text-[#D8B66E] hover:text-[#F2F7F5] cursor-pointer"
                            title="Pin comment"
                          >
                            <Pin className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => void handleDeleteMessage(msg)}
                            className="p-1 text-[#FCA5A5] cursor-pointer"
                            title="Delete comment"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                      {user && msg.authorUid !== user.uid && (
                        <button
                          onClick={() => void handleBlockUser(msg.authorUid)}
                          className="p-1 text-[#98AFA7] hover:text-[#FCA5A5] cursor-pointer"
                          title="Block user"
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

          <form onSubmit={handleSendMessage} className="p-3 border-t border-[#34705B]/45 bg-[#040B09] flex items-center gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={LIMITS.CHAT_MAX}
              disabled={stream.status === 'ended' || (!stream.chatEnabled && !isModerator)}
              placeholder={
                stream.status === 'ended'
                  ? 'Broadcast ended'
                  : cooldown > 0
                  ? `Slow mode (${cooldown}s)...`
                  : user
                  ? 'Write a message...'
                  : 'Sign in to chat'
              }
              className="rpg-input flex-1 px-3.5 py-2 text-sm disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={stream.status === 'ended' || cooldown > 0}
              className="rpg-btn-primary w-10 h-10 flex items-center justify-center disabled:opacity-50 cursor-pointer"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </RpgPanel>
      </div>

      {/* Invite Guest Modal */}
      {inviteOpen && (
        <div className="fixed inset-0 z-[75] bg-[#020605]/80 backdrop-blur-sm flex items-center justify-center p-4">
          <RpgPanel variant="gold" className="w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-semibold text-[#F2F7F5]">Invite Guest to Stage</h3>
              <button
                onClick={() => setInviteOpen(false)}
                className="p-1.5 rounded-lg text-[#98AFA7] hover:text-[#F2F7F5] hover:bg-[#10261E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#98AFA7]">
              Select a member or artist to send a real-time split-screen invitation ({stageGuests.length}/{stream.maxParticipants} slots used).
            </p>
            <div className="max-h-72 overflow-y-auto divide-y divide-[#34705B]/40">
              {candidateUsers.length === 0 ? (
                <p className="text-sm text-[#98AFA7] py-6 text-center">No other members registered yet.</p>
              ) : (
                candidateUsers.map((u) => (
                  <div key={u.uid} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <SafeImage
                        src={u.avatarUrl}
                        alt={u.displayName}
                        className="w-9 h-9 rounded-full object-cover border border-[#D8B66E]/60 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#F2F7F5] truncate">{u.displayName}</p>
                        <p className="text-xs text-[#98AFA7] capitalize">@{u.username} · {u.role}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => void handleSendInvite(u)}
                      className="rpg-btn-primary px-3 py-1.5 text-xs font-display tracking-wider uppercase cursor-pointer"
                    >
                      Invite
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
        <div className="fixed inset-0 z-[75] bg-[#020605]/80 backdrop-blur-sm flex items-center justify-center p-4">
          <RpgPanel variant="gold" className="w-full max-w-md p-6">
            <form onSubmit={handleSaveRecording} className="space-y-4">
              <h3 className="font-display text-2xl font-semibold text-[#F2F7F5]">Save Broadcast Recording</h3>
              <p className="text-xs text-[#98AFA7]">
                Save this broadcast replay record for your vault. Authorized staff can publish drafts for fans to watch.
              </p>
              <input
                required
                value={replayTitle}
                onChange={(e) => setReplayTitle(e.target.value)}
                placeholder="Replay title"
                className="rpg-input w-full px-3.5 py-2.5 text-sm"
              />
              <input
                value={replayUrl}
                onChange={(e) => setReplayUrl(e.target.value)}
                placeholder="Recording MP4/WebM URL (optional, from LiveKit Egress)"
                className="rpg-input w-full px-3.5 py-2.5 text-sm"
              />
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setSaveReplayOpen(false)}
                  className="rpg-btn-ghost px-4 py-2 text-xs font-display tracking-wider uppercase cursor-pointer"
                >
                  Skip
                </button>
                <button
                  type="submit"
                  className="rpg-btn-primary px-5 py-2 text-xs font-display tracking-wider uppercase cursor-pointer"
                >
                  Save Replay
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
