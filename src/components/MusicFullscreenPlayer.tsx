import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Clock,
  Disc3,
  Heart,
  Info,
  ListMusic,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useToast } from './Toast';
import { useMusic } from '../context/MusicContext';
import {
  formatMusicTime,
  formatRemainingTime,
  formatTimerRemaining,
  MusicTrack,
  PlaybackRate,
} from '../lib/music';

interface MusicFullscreenPlayerProps {
  open: boolean;
  contextLabel?: string;
  onClose: () => void;
  onAddToPlaylist: (track: MusicTrack) => void;
}

type OverlayTab = 'artwork' | 'queue' | 'details';

const SLEEP_PRESETS = [
  { label: 'Mati', minutes: null },
  { label: '15 mnt', minutes: 15 },
  { label: '30 mnt', minutes: 30 },
  { label: '45 mnt', minutes: 45 },
  { label: '60 mnt', minutes: 60 },
];

const SPEED_PRESETS: PlaybackRate[] = [0.75, 1, 1.25, 1.5];

export function MusicFullscreenPlayer({
  open,
  contextLabel,
  onClose,
  onAddToPlaylist,
}: MusicFullscreenPlayerProps) {
  const {
    currentTrack,
    tracks,
    queue,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    volume,
    shuffle,
    repeatMode,
    playbackRate,
    sleepTimerEndsAt,
    isFavorite,
    toggleFavorite,
    playTrack,
    togglePlay,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    setPlaybackRate,
    setSleepTimer,
    removeFromQueue,
    moveQueueItem,
    clearUpcomingQueue,
  } = useMusic();
  const { showToast } = useToast();

  const [tab, setTab] = useState<OverlayTab>('artwork');
  const [showRemaining, setShowRemaining] = useState(true);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    if (!open || !sleepTimerEndsAt) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [open, sleepTimerEndsAt]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  const active = currentTrack || tracks[0] || null;
  if (!active) return null;

  const isCurrent = Boolean(currentTrack && currentTrack.videoId === active.videoId);
  const effectiveDuration = isCurrent
    ? duration || active.durationSec || 0
    : active.durationSec || 0;
  const effectiveTime = isCurrent ? currentTime : 0;
  const progressPct =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (effectiveTime / effectiveDuration) * 100))
      : 0;
  const liked = isFavorite(active.videoId);
  const timerLabel = formatTimerRemaining(sleepTimerEndsAt, nowMs);

  const effectiveQueue = queue.length > 0 ? queue : tracks;
  const currentIdx = currentTrack
    ? effectiveQueue.findIndex((t) => t.videoId === currentTrack.videoId)
    : -1;
  const upcomingEntries = effectiveQueue
    .map((track, idx) => ({ track, idx }))
    .filter((item) => item.idx > currentIdx);

  const handleShare = () => {
    const shareText = `${active.title} — ${active.artist}`;
    navigator.clipboard?.writeText(shareText).catch(() => {});
    showToast('Info lagu disalin ke papan klip.', 'success');
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex flex-col overflow-hidden bg-[#0E1512] text-white fx-sheet-enter"
      role="dialog"
      aria-modal="true"
      aria-label="Pemutar musik layar penuh"
    >
      {/* Dynamic Apple Music Dual-Layer Blurred Artwork Backdrop */}
      {active.thumbnailUrl && (
        <>
          <img
            src={active.thumbnailUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute -inset-16 w-[calc(100%+8rem)] h-[calc(100%+8rem)] object-cover blur-[72px] opacity-65 music-ambient-drift"
          />
          <img
            src={active.thumbnailUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute -inset-24 w-[calc(100%+12rem)] h-[calc(100%+12rem)] object-cover blur-[96px] opacity-40 music-ambient-drift-alt"
          />
        </>
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-black/30 to-black/72" />

      {/* Top Chrome */}
      <div className="relative z-10 shrink-0 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-2 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onClose}
          className="w-11 h-11 rounded-full bg-white/12 hover:bg-white/22 flex items-center justify-center transition-colors cursor-pointer"
          aria-label="Tutup layar penuh"
        >
          <ChevronDown className="w-6 h-6" />
        </button>

        <div className="text-center min-w-0 flex-1">
          <p className="text-[11px] font-medium text-white/65 truncate">
            Sedang Diputar
          </p>
          <p className="text-[13px] font-semibold text-white truncate">
            {contextLabel || active.album || 'DRAEVERSE Musik'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleShare}
          className="w-11 h-11 rounded-full bg-white/12 hover:bg-white/22 flex items-center justify-center transition-colors cursor-pointer"
          aria-label="Bagikan lagu"
        >
          <Share2 className="w-[18px] h-[18px]" />
        </button>
      </div>

      {/* Main Content Area */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col max-w-2xl w-full mx-auto px-6">
        {tab === 'artwork' && (
          <div className="flex-1 flex flex-col items-center justify-center py-4 gap-6">
            <div
              className={`relative w-full max-w-[330px] sm:max-w-[370px] aspect-square rounded-[24px] overflow-hidden bg-black/30 ring-1 ring-white/18 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isCurrent && isPlaying
                  ? 'scale-100 shadow-[0_32px_70px_rgba(0,0,0,0.55)]'
                  : 'scale-[0.86] shadow-[0_18px_40px_rgba(0,0,0,0.38)]'
              }`}
            >
              {active.thumbnailUrl ? (
                <img
                  src={active.thumbnailUrl}
                  alt={active.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Disc3 className="w-20 h-20 text-white/35" />
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'queue' && (
          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar py-3 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold tracking-tight">Berikutnya</h3>
                <p className="text-xs text-white/65 tabular-nums">
                  {upcomingEntries.length} lagu dalam antrean
                </p>
              </div>
              {upcomingEntries.length > 0 && (
                <button
                  type="button"
                  onClick={clearUpcomingQueue}
                  className="px-3 py-1.5 rounded-full bg-white/12 hover:bg-white/22 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Kosongkan
                </button>
              )}
            </div>

            {upcomingEntries.length === 0 ? (
              <div className="py-16 text-center space-y-2 text-white/70">
                <ListMusic className="w-10 h-10 mx-auto opacity-50" />
                <p className="text-sm font-semibold">Tidak ada lagu berikutnya</p>
                <p className="text-xs text-white/55">
                  Pilih lagu lain atau aktifkan ulang urutan di tab Koleksi.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/10">
                {upcomingEntries.map(({ track, idx }) => (
                  <div
                    key={`${track.videoId}_${idx}`}
                    className="py-2.5 flex items-center gap-3 group"
                  >
                    <button
                      type="button"
                      onClick={() => playTrack(track, effectiveQueue)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <img
                        src={track.thumbnailUrl}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-[10px] object-cover shrink-0 bg-white/10"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-semibold truncate">{track.title}</p>
                        <p className="text-[12px] text-white/65 truncate">{track.artist}</p>
                      </div>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx <= currentIdx + 1}
                        onClick={() => moveQueueItem(idx, idx - 1)}
                        className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center disabled:opacity-25 cursor-pointer"
                        aria-label="Naikkan urutan"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx >= effectiveQueue.length - 1}
                        onClick={() => moveQueueItem(idx, idx + 1)}
                        className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center disabled:opacity-25 cursor-pointer"
                        aria-label="Turunkan urutan"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeFromQueue(track.videoId)}
                        className="w-8 h-8 rounded-full hover:bg-white/15 text-white/65 hover:text-white flex items-center justify-center cursor-pointer"
                        aria-label="Hapus dari antrean"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'details' && (
          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar py-4 space-y-6">
            <div className="space-y-1.5">
              <h3 className="text-lg font-bold tracking-tight">Informasi Lagu</h3>
              <div className="rounded-2xl bg-white/10 backdrop-blur-md divide-y divide-white/10 text-sm">
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-white/65">Judul</span>
                  <span className="font-semibold text-right truncate max-w-[65%]">{active.title}</span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-white/65">Artis</span>
                  <span className="font-semibold text-right truncate max-w-[65%]">{active.artist}</span>
                </div>
                {active.album && (
                  <div className="px-4 py-3 flex items-center justify-between gap-4">
                    <span className="text-white/65">Album</span>
                    <span className="font-semibold text-right truncate max-w-[65%]">{active.album}</span>
                  </div>
                )}
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-white/65">Durasi</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {effectiveDuration > 0 ? formatMusicTime(effectiveDuration) : active.durationText || '—'}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-white/75" />
                  Timer Tidur
                </h4>
                {timerLabel && (
                  <span className="text-xs font-mono tabular-nums text-[#6EE7B7]">
                    Sisa {timerLabel}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-5 gap-2">
                {SLEEP_PRESETS.map((preset) => {
                  const isActiveOff = preset.minutes === null && !sleepTimerEndsAt;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setSleepTimer(preset.minutes);
                        showToast(
                          preset.minutes
                            ? `Musik akan berhenti dalam ${preset.minutes} menit.`
                            : 'Timer tidur dimatikan.',
                          'info'
                        );
                      }}
                      className={`h-10 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        isActiveOff
                          ? 'bg-white text-[#0D1612]'
                          : 'bg-white/12 hover:bg-white/22 text-white'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              <h4 className="text-sm font-bold">Kecepatan Putar</h4>
              <div className="grid grid-cols-4 gap-2">
                {SPEED_PRESETS.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => {
                      setPlaybackRate(rate);
                      showToast(`Kecepatan putar diatur ke ${rate}x.`, 'info');
                    }}
                    className={`h-10 rounded-xl text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                      playbackRate === rate
                        ? 'bg-white text-[#0D1612]'
                        : 'bg-white/12 hover:bg-white/22 text-white'
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onAddToPlaylist(active)}
                className="h-11 rounded-xl bg-white/14 hover:bg-white/22 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <ListPlus className="w-4 h-4" />
                Simpan ke Playlist
              </button>
              <button
                type="button"
                onClick={() => {
                  const added = toggleFavorite(active);
                  showToast(
                    added ? 'Ditambahkan ke Lagu Disukai.' : 'Dihapus dari Lagu Disukai.',
                    'info'
                  );
                }}
                className="h-11 rounded-xl bg-white/14 hover:bg-white/22 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Heart className={`w-4 h-4 ${liked ? 'fill-current text-[#FF4F6D]' : ''}`} />
                {liked ? 'Disukai' : 'Sukai Lagu'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Transport Controls */}
      <div className="relative z-10 shrink-0 max-w-2xl w-full mx-auto px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2 space-y-4">
        {/* Title + Artist + Favorite + Playlist */}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[20px] sm:text-[22px] font-bold truncate leading-tight tracking-[-0.02em]">
              {active.title}
            </h2>
            <p className="text-[15px] text-white/75 truncate mt-0.5">{active.artist}</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const added = toggleFavorite(active);
                showToast(
                  added ? 'Ditambahkan ke Lagu Disukai.' : 'Dihapus dari Lagu Disukai.',
                  'info'
                );
              }}
              className={`w-10 h-10 rounded-full bg-white/12 hover:bg-white/22 flex items-center justify-center cursor-pointer transition-colors ${
                liked ? 'text-[#FF4F6D]' : 'text-white/85'
              }`}
              aria-label={liked ? 'Hapus dari favorit' : 'Sukai lagu'}
            >
              <Heart className={`w-5 h-5 ${liked ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => onAddToPlaylist(active)}
              className="w-10 h-10 rounded-full bg-white/12 hover:bg-white/22 flex items-center justify-center text-white/85 cursor-pointer"
              aria-label="Tambah ke playlist"
            >
              <ListPlus className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Apple Music Scrubber */}
        <div className="space-y-1.5">
          <input
            type="range"
            min={0}
            max={Math.max(1, Math.floor(effectiveDuration))}
            value={Math.min(Math.floor(effectiveTime), Math.max(1, Math.floor(effectiveDuration)))}
            disabled={!isCurrent || effectiveDuration <= 0}
            onChange={(e) => seekTo(Number(e.target.value))}
            aria-label="Geser durasi lagu"
            className="apple-scrubber w-full"
            style={{
              background: `linear-gradient(to right, rgba(255,255,255,0.92) ${progressPct}%, rgba(255,255,255,0.22) ${progressPct}%)`,
            }}
          />
          <div className="flex items-center justify-between text-[11.5px] font-mono tabular-nums text-white/65">
            <span>{formatMusicTime(effectiveTime)}</span>
            <button
              type="button"
              onClick={() => setShowRemaining((v) => !v)}
              className="hover:text-white cursor-pointer"
            >
              {showRemaining && effectiveDuration > 0
                ? formatRemainingTime(effectiveTime, effectiveDuration)
                : effectiveDuration > 0
                ? formatMusicTime(effectiveDuration)
                : active.durationText || '0:00'}
            </button>
          </div>
        </div>

        {/* Primary Playback Controls */}
        <div className="flex items-center justify-between max-w-sm mx-auto">
          <button
            type="button"
            onClick={toggleShuffle}
            className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              shuffle ? 'bg-white/22 text-white' : 'text-white/60 hover:text-white'
            }`}
            aria-label="Acak urutan lagu"
          >
            <Shuffle className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={prevTrack}
            className="w-14 h-14 rounded-full hover:bg-white/12 flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
            aria-label="Lagu sebelumnya"
          >
            <SkipBack className="w-8 h-8 fill-current" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (isCurrent) togglePlay();
              else playTrack(active, tracks);
            }}
            className="w-[72px] h-[72px] rounded-full bg-white text-[#0D1612] flex items-center justify-center shadow-[0_14px_34px_rgba(0,0,0,0.4)] active:scale-92 transition-transform cursor-pointer"
            aria-label={isCurrent && isPlaying ? 'Jeda' : 'Putar'}
          >
            {isCurrent && isBuffering ? (
              <Loader2 className="w-7 h-7 animate-spin" />
            ) : isCurrent && isPlaying ? (
              <Pause className="w-8 h-8 fill-current" />
            ) : (
              <Play className="w-8 h-8 fill-current ml-1" />
            )}
          </button>

          <button
            type="button"
            onClick={nextTrack}
            className="w-14 h-14 rounded-full hover:bg-white/12 flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
            aria-label="Lagu berikutnya"
          >
            <SkipForward className="w-8 h-8 fill-current" />
          </button>

          <button
            type="button"
            onClick={cycleRepeat}
            className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              repeatMode !== 'off' ? 'bg-white/22 text-white' : 'text-white/60 hover:text-white'
            }`}
            aria-label={`Ulangi: ${repeatMode === 'off' ? 'mati' : repeatMode === 'all' ? 'semua' : 'satu lagu'}`}
          >
            {repeatMode === 'one' ? (
              <Repeat1 className="w-5 h-5" />
            ) : (
              <Repeat className="w-5 h-5" />
            )}
          </button>
        </div>

        {/* Volume Slider */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={toggleMute}
            className="w-8 h-8 flex items-center justify-center text-white/70 hover:text-white cursor-pointer"
            aria-label={volume === 0 ? 'Aktifkan suara' : 'Bisukan'}
          >
            {volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            aria-label="Volume musik"
            className="apple-scrubber flex-1"
            style={{
              background: `linear-gradient(to right, rgba(255,255,255,0.88) ${volume}%, rgba(255,255,255,0.22) ${volume}%)`,
            }}
          />
          <span className="text-[11px] font-mono tabular-nums text-white/55 w-8 text-right">
            {volume}%
          </span>
        </div>

        {/* Apple Music Bottom Mode Switcher */}
        <div className="flex items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => setTab('details')}
            className={`h-10 px-4 rounded-full inline-flex items-center gap-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'details'
                ? 'bg-white text-[#0D1612]'
                : 'bg-white/10 hover:bg-white/18 text-white/85'
            }`}
          >
            <Info className="w-4 h-4" />
            Detail &amp; Timer
          </button>
          <button
            type="button"
            onClick={() => setTab('artwork')}
            className={`h-10 px-4 rounded-full inline-flex items-center gap-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'artwork'
                ? 'bg-white text-[#0D1612]'
                : 'bg-white/10 hover:bg-white/18 text-white/85'
            }`}
          >
            <Disc3 className="w-4 h-4" />
            Sampul
          </button>
          <button
            type="button"
            onClick={() => setTab('queue')}
            className={`h-10 px-4 rounded-full inline-flex items-center gap-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'queue'
                ? 'bg-white text-[#0D1612]'
                : 'bg-white/10 hover:bg-white/18 text-white/85'
            }`}
          >
            <ListMusic className="w-4 h-4" />
            Antrean ({upcomingEntries.length})
          </button>
        </div>

        {timerLabel && (
          <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#6EE7B7]">
            <Clock className="w-3.5 h-3.5" />
            <span>Timer tidur aktif · {timerLabel}</span>
            <button
              type="button"
              onClick={() => setSleepTimer(null)}
              className="ml-1 p-0.5 rounded-full hover:bg-white/15 cursor-pointer"
              aria-label="Batalkan timer tidur"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
