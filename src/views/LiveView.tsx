import { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { AlertTriangle, Bell, BellRing, Calendar, Radio, Shield, Users } from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { CountdownText } from '../components/CountdownText';
import { LiveRoomStage } from '../components/LiveRoomStage';
import { RpgArtCard, RpgDivider, RpgPanel } from '../components/RpgUi';
import { ScheduleLiveModal } from '../components/ScheduleLiveModal';
import { StartLiveModal } from '../components/StartLiveModal';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { fetchLiveKitStatus, LiveKitStatus } from '../lib/api';
import { BRAND_INFO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  formatCount,
  LIVE_FILTERS,
  LiveFilter,
  LiveStream,
  NavRoute,
  ScheduledLive,
} from '../lib/types';

interface LiveViewProps {
  initialStreamId?: string;
  onNavigate: (route: NavRoute, refId?: string) => void;
}

export function LiveView({ initialStreamId, onNavigate }: LiveViewProps) {
  const { user, isAdmin, signIn, followedUids } = useAuth();
  const { showToast } = useToast();
  const [streams, setStreams] = useState<LiveStream[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledLive[]>([]);
  const [remindedIds, setRemindedIds] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<LiveFilter>('All Live');
  const [activeStreamId, setActiveStreamId] = useState<string | null>(initialStreamId || null);
  const [startOpen, setStartOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [lkStatus, setLkStatus] = useState<LiveKitStatus>({
    configured: false,
    url: null,
    source: 'none',
    maxLiveParticipants: 4,
    maxShortDurationSec: 180,
  });

  useEffect(() => {
    if (initialStreamId) setActiveStreamId(initialStreamId);
  }, [initialStreamId]);

  const loadAll = async () => {
    try {
      const [status, liveSnap, schedSnap] = await Promise.all([
        fetchLiveKitStatus().catch(() => null),
        getDocs(query(collection(db, 'liveStreams'), where('visibility', '==', 'public'), limit(24))),
        getDocs(query(collection(db, 'scheduledLives'), where('isPublic', '==', true), limit(12))),
      ]);
      if (status) setLkStatus(status);
      setStreams(
        liveSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<LiveStream, 'id'>) }))
          .filter((s) => s.status === 'live')
      );
      setScheduled(
        schedSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ScheduledLive, 'id'>) }))
          .sort((a, b) => (a.scheduledAt?.toMillis() || 0) - (b.scheduledAt?.toMillis() || 0))
      );

      if (user) {
        const remSnap = await getDocs(
          query(collection(db, 'scheduledReminders'), where('userId', '==', user.uid), limit(50))
        );
        const set = new Set<string>();
        remSnap.docs.forEach((d) => set.add(d.data().eventId as string));
        setRemindedIds(set);
      }
    } catch (err) {
      console.error('LiveView load error:', err);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [user?.uid]);

  if (activeStreamId) {
    return (
      <LiveRoomStage
        streamId={activeStreamId}
        liveKitConfigured={lkStatus.configured}
        onBack={() => {
          setActiveStreamId(null);
          void loadAll();
        }}
        onNavigate={onNavigate}
      />
    );
  }

  const filtered = streams
    .filter((s) => {
      if (filter === 'Artists') return s.hostKind === 'artist';
      if (filter === 'Groups') return s.hostKind === 'group';
      if (filter === 'Following') return followedUids.has(s.hostUid);
      return true;
    })
    .sort((a, b) =>
      filter === 'Popular'
        ? b.viewerCount - a.viewerCount || b.likesCount - a.likesCount
        : (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
    );

  const handleToggleReminder = async (event: ScheduledLive) => {
    if (!user) {
      await signIn();
      return;
    }
    const id = `${event.id}_${user.uid}`;
    const has = remindedIds.has(event.id);
    try {
      if (has) {
        await deleteDoc(doc(db, 'scheduledReminders', id));
        await updateDoc(doc(db, 'scheduledLives', event.id), { reminderCount: increment(-1) });
        setRemindedIds((prev) => {
          const n = new Set(prev);
          n.delete(event.id);
          return n;
        });
        setScheduled((prev) =>
          prev.map((e) => (e.id === event.id ? { ...e, reminderCount: Math.max(0, e.reminderCount - 1) } : e))
        );
      } else {
        await setDoc(doc(db, 'scheduledReminders', id), {
          eventId: event.id,
          userId: user.uid,
          createdAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'scheduledLives', event.id), { reminderCount: increment(1) });
        setRemindedIds((prev) => new Set(prev).add(event.id));
        setScheduled((prev) =>
          prev.map((e) => (e.id === event.id ? { ...e, reminderCount: e.reminderCount + 1 } : e))
        );
        showToast(`Reminder set for ${event.title}.`, 'success');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `scheduledReminders/${id}`);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 md:px-8 pt-8 pb-10 space-y-8 fx-enter">
      <RpgPanel className="p-6 md:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div>
          <p className="text-[11px] font-display tracking-[0.22em] text-[#D8B66E] uppercase">
            {BRAND_INFO.parentCompany} · Broadcast Chambers
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F2F7F5] mt-1">
            DRAEVERSE Live
          </h1>
          <p className="text-sm text-[#98AFA7] mt-1.5">
            Interactive multi-guest broadcasts powered by LiveKit, real-time chat, and scheduled recitals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => {
              if (!user) void signIn();
              else setScheduleOpen(true);
            }}
            className="rpg-btn-ghost inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-display tracking-wider uppercase cursor-pointer"
          >
            <Calendar className="w-4 h-4 text-[#D8B66E]" />
            Schedule Live
          </button>
          <button
            onClick={() => {
              if (!user) void signIn();
              else setStartOpen(true);
            }}
            className="rpg-btn-gold inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-display tracking-wider uppercase cursor-pointer"
          >
            <Radio className="w-4 h-4" />
            Start Live
          </button>
        </div>
      </RpgPanel>

      {/* Honest LiveKit infrastructure status */}
      {!lkStatus.configured && (
        <RpgPanel variant="gold" className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-[#D8B66E] shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm text-[#E4EDE9]">
              LiveKit streaming server is not configured yet. Rooms still support live chat, invitations, and moderation, and audio/video connects automatically once LiveKit credentials are saved.
            </p>
          </div>
          {isAdmin && (
            <button
              onClick={() => onNavigate('admin')}
              className="rpg-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-display tracking-wider uppercase shrink-0 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              Configure LiveKit
            </button>
          )}
        </RpgPanel>
      )}

      {/* Filter Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {LIVE_FILTERS.map((item) => (
          <button
            key={item}
            onClick={() => setFilter(item)}
            className={`px-4 py-2 rounded-lg text-xs font-display tracking-wider uppercase whitespace-nowrap cursor-pointer border transition-colors ${
              filter === item
                ? 'border-[#67E8B8]/70 bg-[#102B22] text-[#67E8B8]'
                : 'border-[#34705B]/45 bg-[#06120E] text-[#98AFA7] hover:border-[#D8B66E]/60 hover:text-[#F2F7F5]'
            }`}
          >
            {item}
          </button>
        ))}
      </div>

      {/* Active Broadcasts Grid */}
      {filtered.length === 0 ? (
        <RpgPanel className="p-8 md:p-10 grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
          <div className="aspect-video rounded-xl overflow-hidden border border-[#34705B]/60">
            <RpgArtCard kind="live" title="Stage Standing By" subtitle="Ready For Broadcast" className="w-full h-full" />
          </div>
          <div className="space-y-4">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F2F7F5]">
              No Ongoing Broadcasts in &ldquo;{filter}&rdquo;
            </h2>
            <p className="text-sm text-[#98AFA7] leading-relaxed">
              Launch a solo or multi-guest broadcast (up to {lkStatus.maxLiveParticipants} participants on screen simultaneously) or set a reminder for an upcoming recital.
            </p>
            <button
              onClick={() => {
                if (!user) void signIn();
                else setStartOpen(true);
              }}
              className="rpg-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs font-display tracking-wider uppercase cursor-pointer"
            >
              <Radio className="w-4 h-4" /> Start a Broadcast
            </button>
          </div>
        </RpgPanel>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((s) => (
            <button
              key={s.id}
              onClick={() => setActiveStreamId(s.id)}
              className="text-left group rpg-panel rounded-xl overflow-hidden hover:border-[#D8B66E] transition-colors cursor-pointer"
            >
              <div className="relative aspect-video bg-[#040A08] border-b border-[#34705B]/45 overflow-hidden">
                {s.coverUrl ? (
                  <SafeImage src={s.coverUrl} alt={s.title} className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform" />
                ) : (
                  <RpgArtCard kind="live" title={s.title} subtitle={s.hostName} className="w-full h-full" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#030806]/85 via-transparent to-transparent pointer-events-none" />
                <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#B42318]/90 border border-[#F87171]/60 text-white text-[10px] font-display tracking-widest uppercase">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  LIVE
                </span>
                <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#030806]/75 border border-[#34705B]/60 text-xs text-[#F2F7F5] font-mono tabular-nums">
                  <Users className="w-3.5 h-3.5 text-[#67E8B8]" />
                  {formatCount(s.viewerCount)}
                </span>
              </div>
              <div className="p-4">
                <h3 className="font-display text-xl font-semibold text-[#F2F7F5] truncate">{s.title}</h3>
                <p className="text-xs text-[#98AFA7] mt-1">
                  {s.hostName} {s.communityName ? `· ${s.communityName}` : ''} · {s.hostKind}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      <RpgDivider label="Scheduled Recitals" />

      {/* Scheduled Live Events */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F2F7F5]">Scheduled Live Events</h2>
            <p className="text-sm text-[#98AFA7] mt-1">Upcoming broadcasts with live countdown timers.</p>
          </div>
          <button
            onClick={() => onNavigate('media')}
            className="text-xs font-display tracking-wider uppercase text-[#67E8B8] hover:text-[#D8B66E] cursor-pointer"
          >
            Watch past replays
          </button>
        </div>

        {scheduled.length === 0 ? (
          <RpgPanel className="p-8 text-sm text-[#98AFA7] text-center">
            No upcoming recitals scheduled yet.
          </RpgPanel>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {scheduled.map((event) => {
              const reminded = remindedIds.has(event.id);
              return (
                <RpgPanel key={event.id} className="overflow-hidden flex flex-col">
                  <div className="aspect-video bg-[#040A08] border-b border-[#34705B]/45">
                    {event.coverUrl ? (
                      <SafeImage src={event.coverUrl} alt={event.title} className="w-full h-full object-cover" />
                    ) : (
                      <RpgArtCard kind="celestial" title={event.title} subtitle={event.hostName} className="w-full h-full" />
                    )}
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-[#D8B66E] font-mono tabular-nums mb-1.5">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <CountdownText target={event.scheduledAt} />
                      </div>
                      <h3 className="font-display text-xl font-semibold text-[#F2F7F5]">{event.title}</h3>
                      <p className="text-xs text-[#67E8B8] mt-0.5">
                        {event.hostName} · {event.communityName || BRAND_INFO.parentCompany}
                      </p>
                      {event.description && <p className="text-sm text-[#98AFA7] mt-2 line-clamp-2">{event.description}</p>}
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-[#34705B]/40">
                      <span className="text-xs text-[#98AFA7] font-mono tabular-nums">
                        {formatCount(event.reminderCount)} reminded
                      </span>
                      <button
                        onClick={() => void handleToggleReminder(event)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-display tracking-wider uppercase cursor-pointer ${
                          reminded ? 'rpg-btn-gold' : 'rpg-btn-primary'
                        }`}
                      >
                        {reminded ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                        {reminded ? 'Reminded' : 'Remind Me'}
                      </button>
                    </div>
                  </div>
                </RpgPanel>
              );
            })}
          </div>
        )}
      </section>

      {startOpen && (
        <StartLiveModal
          onClose={() => setStartOpen(false)}
          onCreated={(id) => {
            setActiveStreamId(id);
            void loadAll();
          }}
        />
      )}

      {scheduleOpen && (
        <ScheduleLiveModal
          onClose={() => setScheduleOpen(false)}
          onScheduled={() => void loadAll()}
        />
      )}
    </div>
  );
}
