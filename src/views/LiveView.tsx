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
import { AlertTriangle, Bell, BellRing, Calendar, Radio, Shield, Trash2, Users } from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { ConfirmDialog } from '../components/ConfirmDialog';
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
  const { user, isAdmin, isStaff, signIn, followedUids } = useAuth();
  const { showToast } = useToast();
  const [streams, setStreams] = useState<LiveStream[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledLive[]>([]);
  const [remindedIds, setRemindedIds] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<LiveFilter>('All Live');
  const [activeStreamId, setActiveStreamId] = useState<string | null>(initialStreamId || null);
  const [startOpen, setStartOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ScheduledLive | null>(null);
  const [clearAllOpen, setClearAllOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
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
        showToast(`Pengingat aktif untuk ${event.title}.`, 'success');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `scheduledReminders/${id}`);
    }
  };

  const handleDeleteSchedule = async (event: ScheduledLive) => {
    if (!user || (!isStaff && user.uid !== event.hostUid)) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'scheduledLives', event.id));
      setScheduled((prev) => prev.filter((e) => e.id !== event.id));
      setDeleteTarget(null);
      showToast('Jadwal live dihapus.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `scheduledLives/${event.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleClearAllSchedules = async () => {
    if (!user || !isStaff) return;
    setDeleting(true);
    try {
      const snap = await getDocs(query(collection(db, 'scheduledLives'), limit(50)));
      await Promise.all(snap.docs.map((d) => deleteDoc(doc(db, 'scheduledLives', d.id))));
      setScheduled([]);
      setClearAllOpen(false);
      showToast('Semua jadwal live berhasil dibersihkan.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'scheduledLives');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-8 pt-6 pb-10 space-y-6 fx-enter">
      <div className="rounded-3xl bg-gradient-to-br from-[#0F3D2E] via-[#13533D] to-[#22B976] p-6 md:p-8 text-white shadow-[0_14px_34px_rgba(15,61,46,0.18)] flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div>
          <p className="text-xs font-semibold text-white/75">
            {BRAND_INFO.parentCompany} · Siaran Live
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold mt-1">
            DRAEVERSE Live
          </h1>
          <p className="text-sm text-white/80 mt-1 max-w-xl">
            Siaran interaktif multi-tamu dengan LiveKit, obrolan langsung, dan jadwal acara resmi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => {
              if (!user) void signIn();
              else setScheduleOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-semibold cursor-pointer transition-colors"
          >
            <Calendar className="w-4 h-4" />
            Jadwalkan Live
          </button>
          <button
            onClick={() => {
              if (!user) void signIn();
              else setStartOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-white text-[#0F3D2E] hover:bg-[#F4FAF6] text-xs font-bold shadow-md cursor-pointer transition-colors"
          >
            <Radio className="w-4 h-4 text-[#22B976]" />
            Mulai Live
          </button>
        </div>
      </div>

      {/* LiveKit status notice */}
      {!lkStatus.configured && (
        <div className="rounded-3xl bg-[#FFFBEB] border border-[#FDE68A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm text-[#92400E]">
              Server LiveKit belum dikonfigurasi. Ruang live tetap mendukung obrolan dan moderasi, dan kamera/audio akan otomatis aktif setelah kredensial LiveKit disimpan.
            </p>
          </div>
          {isAdmin && (
            <button
              onClick={() => onNavigate('admin')}
              className="rpg-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs shrink-0 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              Atur LiveKit
            </button>
          )}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {LIVE_FILTERS.map((item) => (
          <button
            key={item}
            onClick={() => setFilter(item)}
            className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer border transition-colors ${
              filter === item
                ? 'border-[#0F3D2E] bg-[#0F3D2E] text-white shadow-sm'
                : 'border-[#DCECE3] bg-white text-[#5F776D] hover:border-[#22B976] hover:text-[#0E241C]'
            }`}
          >
            {item}
          </button>
        ))}
      </div>

      {/* Active Broadcasts Grid */}
      {filtered.length === 0 ? (
        <RpgPanel className="p-6 md:p-8 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          <div className="aspect-video rounded-3xl overflow-hidden bg-[#E6F4EC]">
            <RpgArtCard kind="live" title="Panggung Siaga" subtitle="Siap Siaran" className="w-full h-full" />
          </div>
          <div className="space-y-3.5">
            <h2 className="text-xl sm:text-2xl font-bold text-[#0E241C]">
              Belum Ada Siaran di &ldquo;{filter}&rdquo;
            </h2>
            <p className="text-sm text-[#5F776D] leading-relaxed">
              Mulai siaran solo atau multi-tamu (hingga {lkStatus.maxLiveParticipants} peserta di layar bersamaan) atau aktifkan pengingat untuk jadwal berikutnya.
            </p>
            <button
              onClick={() => {
                if (!user) void signIn();
                else setStartOpen(true);
              }}
              className="rpg-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs cursor-pointer"
            >
              <Radio className="w-4 h-4" /> Mulai Siaran Sekarang
            </button>
          </div>
        </RpgPanel>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((s) => (
            <button
              key={s.id}
              onClick={() => setActiveStreamId(s.id)}
              className="text-left group rpg-panel rounded-3xl overflow-hidden hover:border-[#22B976] transition-colors cursor-pointer"
            >
              <div className="relative aspect-video bg-[#E6F4EC] overflow-hidden">
                {s.coverUrl ? (
                  <SafeImage src={s.coverUrl} alt={s.title} className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform" />
                ) : (
                  <RpgArtCard kind="live" title={s.title} subtitle={s.hostName} className="w-full h-full" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B2A1F]/70 via-transparent to-transparent pointer-events-none" />
                <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#DC2626] text-white text-[10px] font-bold tracking-wide uppercase shadow-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  LIVE
                </span>
                <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/55 backdrop-blur-sm text-xs text-white font-mono tabular-nums">
                  <Users className="w-3.5 h-3.5 text-[#7BE4B2]" />
                  {formatCount(s.viewerCount)}
                </span>
              </div>
              <div className="p-4">
                <h3 className="text-base font-bold text-[#0E241C] truncate">{s.title}</h3>
                <p className="text-xs text-[#5F776D] mt-1">
                  {s.hostName} {s.communityName ? `· ${s.communityName}` : ''} · {s.hostKind}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      <RpgDivider label="Jadwal Mendatang" />

      {/* Scheduled Live Events */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#0E241C]">Jadwal Siaran Live</h2>
            <p className="text-sm text-[#5F776D] mt-0.5">Hanya jadwal asli yang ditambahkan oleh kreator atau staf.</p>
          </div>
          <div className="flex items-center gap-3">
            {isStaff && scheduled.length > 0 && (
              <button
                onClick={() => setClearAllOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FF3B30]/10 hover:bg-[#FF3B30]/18 text-[#D70015] text-xs font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus Semua Jadwal
              </button>
            )}
            <button
              onClick={() => onNavigate('media')}
              className="text-xs font-semibold text-[#1AA266] hover:text-[#0F3D2E] cursor-pointer"
            >
              Tonton replay sebelumnya
            </button>
          </div>
        </div>

        {scheduled.length === 0 ? (
          <RpgPanel className="p-8 text-sm text-[#5F776D] text-center">
            Belum ada jadwal siaran mendatang.
          </RpgPanel>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {scheduled.map((event) => {
              const reminded = remindedIds.has(event.id);
              return (
                <RpgPanel key={event.id} className="overflow-hidden flex flex-col">
                  <div className="aspect-video bg-[#E6F4EC]">
                    {event.coverUrl ? (
                      <SafeImage src={event.coverUrl} alt={event.title} className="w-full h-full object-cover" />
                    ) : (
                      <RpgArtCard kind="celestial" title={event.title} subtitle={event.hostName} className="w-full h-full" />
                    )}
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs text-[#1AA266] font-semibold font-mono tabular-nums mb-1.5">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <CountdownText target={event.scheduledAt} />
                      </div>
                      <h3 className="text-lg font-bold text-[#0E241C]">{event.title}</h3>
                      <p className="text-xs text-[#0F3D2E] font-medium mt-0.5">
                        {event.hostName} · {event.communityName || BRAND_INFO.parentCompany}
                      </p>
                      {event.description && <p className="text-sm text-[#5F776D] mt-2 line-clamp-2">{event.description}</p>}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#E2EFE7]">
                      <span className="text-xs text-[#5F776D] font-mono tabular-nums">
                        {formatCount(event.reminderCount)} pengingat
                      </span>
                      <div className="flex items-center gap-1.5">
                        {user && (isStaff || user.uid === event.hostUid) && (
                          <button
                            onClick={() => setDeleteTarget(event)}
                            className="p-1.5 rounded-full text-[#8E9C95] hover:text-[#D70015] hover:bg-[#FF3B30]/10 cursor-pointer"
                            aria-label="Hapus jadwal live"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => void handleToggleReminder(event)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs cursor-pointer ${
                            reminded ? 'rpg-btn-gold' : 'rpg-btn-primary'
                          }`}
                        >
                          {reminded ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                          {reminded ? 'Diingatkan' : 'Ingatkan'}
                        </button>
                      </div>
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

      {deleteTarget && (
        <ConfirmDialog
          title="Hapus Jadwal Live?"
          description={`Jadwal "${deleteTarget.title}" akan dihapus permanen.`}
          confirmLabel="Hapus Jadwal"
          busy={deleting}
          onConfirm={() => void handleDeleteSchedule(deleteTarget)}
          onCancel={() => !deleting && setDeleteTarget(null)}
        />
      )}

      {clearAllOpen && (
        <ConfirmDialog
          title="Hapus Semua Jadwal Live?"
          description="Semua jadwal live lama di DRAEVERSE akan dihapus permanen agar hanya jadwal resmi yang tampil."
          confirmLabel="Hapus Semua"
          busy={deleting}
          onConfirm={() => void handleClearAllSchedules()}
          onCancel={() => !deleting && setClearAllOpen(false)}
        />
      )}
    </div>
  );
}
