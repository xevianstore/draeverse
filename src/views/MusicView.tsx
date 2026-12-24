import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Clock,
  Disc3,
  Heart,
  Library,
  ListMusic,
  ListPlus,
  ListStart,
  Loader2,
  Maximize2,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { MusicFullscreenPlayer } from '../components/MusicFullscreenPlayer';
import { RpgPanel } from '../components/RpgUi';
import { useToast } from '../components/Toast';
import { useMusic } from '../context/MusicContext';
import {
  formatMusicTime,
  formatRemainingTime,
  formatTimerRemaining,
  MusicPlaylist,
  MusicTrack,
  PlaybackRate,
} from '../lib/music';

type MusicTab = 'home' | 'browse' | 'library' | 'queue';

interface GenreTile {
  label: string;
  subtitle: string;
  query: string;
  gradient: string;
}

const GENRE_TILES: GenreTile[] = [
  {
    label: 'Terbaru',
    subtitle: 'Rilis segar minggu ini',
    query: 'pop indonesia terbaru',
    gradient: 'from-[#0F3D2E] via-[#17684D] to-[#1FA971]',
  },
  {
    label: 'Pop Indo',
    subtitle: 'Paling banyak diputar',
    query: 'top hits indonesia',
    gradient: 'from-[#C81D4E] via-[#E1385A] to-[#F46B5E]',
  },
  {
    label: 'Galau',
    subtitle: 'Teman malam & hujan',
    query: 'lagu galau indonesia',
    gradient: 'from-[#283655] via-[#415A77] to-[#6E88A8]',
  },
  {
    label: 'Akustik',
    subtitle: 'Petikan hangat & santai',
    query: 'akustik indonesia santai',
    gradient: 'from-[#9A5B25] via-[#BE7835] to-[#DFA55A]',
  },
  {
    label: 'R&B',
    subtitle: 'Alunan groove lembut',
    query: 'r&b soul chill',
    gradient: 'from-[#4B2354] via-[#7A3573] to-[#B0568F]',
  },
  {
    label: 'Lo-Fi',
    subtitle: 'Fokus belajar & kerja',
    query: 'lofi chill beats',
    gradient: 'from-[#1F4E5F] via-[#2F7287] to-[#56A3B0]',
  },
  {
    label: 'K-Pop',
    subtitle: 'Energi panggung global',
    query: 'kpop hits',
    gradient: 'from-[#1A2A6C] via-[#4D44A5] to-[#B21F66]',
  },
  {
    label: 'Indie',
    subtitle: 'Suara alternatif lokal',
    query: 'indie indonesia hits',
    gradient: 'from-[#3D4B3B] via-[#5B7056] to-[#87A17E]',
  },
];

const SLEEP_PRESETS = [
  { label: 'Mati', minutes: null },
  { label: '15 mnt', minutes: 15 },
  { label: '30 mnt', minutes: 30 },
  { label: '45 mnt', minutes: 45 },
  { label: '60 mnt', minutes: 60 },
];

const SPEED_OPTIONS: PlaybackRate[] = [0.75, 1, 1.25, 1.5];

export function MusicView() {
  const {
    tracks,
    loadingTracks,
    searchError,
    activeQuery,
    queue,
    currentTrack,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    volume,
    shuffle,
    repeatMode,
    playbackRate,
    sleepTimerEndsAt,
    favorites,
    recentlyPlayed,
    playlists,
    isFavorite,
    searchTracks,
    playTrack,
    playQueueShuffled,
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
    playNextInQueue,
    addToQueue,
    removeFromQueue,
    moveQueueItem,
    clearUpcomingQueue,
    toggleFavorite,
    createPlaylist,
    deletePlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
  } = useMusic();
  const { showToast } = useToast();

  const [tab, setTab] = useState<MusicTab>('home');
  const [search, setSearch] = useState(activeQuery);
  const [activeGenre, setActiveGenre] = useState('Terbaru');
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [showRemaining, setShowRemaining] = useState(true);
  const [deckPopover, setDeckPopover] = useState<'none' | 'timer' | 'speed'>('none');
  const [nowMs, setNowMs] = useState(Date.now());

  // Library sub-state
  const [selectedLibraryView, setSelectedLibraryView] = useState<'overview' | 'favorites' | 'recent' | string>('overview');
  const [createPlaylistOpen, setCreatePlaylistOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [playlistModalTrack, setPlaylistModalTrack] = useState<MusicTrack | null>(null);
  const [actionMenuTrack, setActionMenuTrack] = useState<MusicTrack | null>(null);

  useEffect(() => {
    if (!sleepTimerEndsAt) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [sleepTimerEndsAt]);

  useEffect(() => {
    const clean = search.trim();
    const timer = window.setTimeout(() => {
      if (clean.length >= 2) {
        void searchTracks(clean);
      } else if (clean.length === 0 && activeQuery) {
        const preset = GENRE_TILES.find((g) => g.label === activeGenre);
        void searchTracks(preset?.query || '');
      }
    }, 520);
    return () => window.clearTimeout(timer);
  }, [search]);

  const activeDisplay = currentTrack || tracks[0] || null;
  const isShowingCurrent = Boolean(
    currentTrack && activeDisplay?.videoId === currentTrack.videoId
  );
  const displayDuration = isShowingCurrent
    ? duration || activeDisplay?.durationSec || 0
    : activeDisplay?.durationSec || 0;
  const displayTime = isShowingCurrent ? currentTime : 0;
  const progressPct =
    displayDuration > 0 ? Math.min(100, Math.max(0, (displayTime / displayDuration) * 100)) : 0;
  const timerLabel = formatTimerRemaining(sleepTimerEndsAt, nowMs);

  const effectiveQueue = queue.length > 0 ? queue : tracks;
  const currentQueueIdx = currentTrack
    ? effectiveQueue.findIndex((t) => t.videoId === currentTrack.videoId)
    : -1;
  const upcomingEntries = useMemo(
    () =>
      effectiveQueue
        .map((track, idx) => ({ track, idx }))
        .filter((item) => item.idx > currentQueueIdx),
    [effectiveQueue, currentQueueIdx]
  );

  const selectedPlaylist: MusicPlaylist | null = useMemo(() => {
    if (
      selectedLibraryView === 'overview' ||
      selectedLibraryView === 'favorites' ||
      selectedLibraryView === 'recent'
    ) {
      return null;
    }
    return playlists.find((p) => p.id === selectedLibraryView) || null;
  }, [selectedLibraryView, playlists]);

  const handleSelectGenre = (tile: GenreTile) => {
    setActiveGenre(tile.label);
    setSearch('');
    void searchTracks(tile.query);
    if (tab === 'browse') setTab('home');
  };

  const handleCreatePlaylist = (e: FormEvent) => {
    e.preventDefault();
    const created = createPlaylist(newPlaylistName, newPlaylistDesc);
    if (!created) {
      showToast('Masukkan nama playlist terlebih dahulu.', 'error');
      return;
    }
    if (playlistModalTrack) {
      addTrackToPlaylist(created.id, playlistModalTrack);
      showToast(`Playlist "${created.name}" dibuat & lagu ditambahkan.`, 'success');
      setPlaylistModalTrack(null);
    } else {
      showToast(`Playlist "${created.name}" berhasil dibuat.`, 'success');
    }
    setNewPlaylistName('');
    setNewPlaylistDesc('');
    setCreatePlaylistOpen(false);
  };

  const renderTrackRow = (
    track: MusicTrack,
    list: MusicTrack[],
    idx: number,
    options?: {
      onRemove?: () => void;
      removeLabel?: string;
    }
  ) => {
    const active = currentTrack?.videoId === track.videoId;
    const liked = isFavorite(track.videoId);
    return (
      <div
        key={`${track.videoId}_${idx}`}
        className={`group flex items-center gap-3 px-3 sm:px-4 py-2.5 transition-colors ${
          active ? 'bg-[#0F3D2E]/[0.07]' : 'hover:bg-white/60'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            if (active) togglePlay();
            else playTrack(track, list);
          }}
          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
        >
          <span className="hidden sm:flex w-5 justify-center text-[12px] font-mono tabular-nums text-[#6B7A73] shrink-0">
            {active && isPlaying ? (
              <span className="inline-flex items-end gap-[2px] h-3.5" aria-hidden="true">
                <span className="w-[2.5px] h-full bg-[#18A96A] rounded-full music-eq-bar" />
                <span className="w-[2.5px] h-full bg-[#18A96A] rounded-full music-eq-bar music-eq-bar-delay-1" />
                <span className="w-[2.5px] h-full bg-[#18A96A] rounded-full music-eq-bar music-eq-bar-delay-2" />
              </span>
            ) : (
              idx + 1
            )}
          </span>

          <div className="relative w-12 h-12 rounded-[11px] overflow-hidden bg-[#10261E] shrink-0">
            {track.thumbnailUrl ? (
              <img
                src={track.thumbnailUrl}
                alt={track.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-white/40">
                <Music2 className="w-5 h-5" />
              </div>
            )}
            <div
              className={`absolute inset-0 flex items-center justify-center bg-black/40 transition-opacity ${
                active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
              }`}
            >
              {active && isPlaying ? (
                <Pause className="w-4 h-4 text-white fill-current" />
              ) : (
                <Play className="w-4 h-4 text-white fill-current ml-0.5" />
              )}
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <p
              className={`text-[14px] font-semibold truncate ${
                active ? 'text-[#0F3D2E]' : 'text-[#0D1612]'
              }`}
            >
              {track.title}
            </p>
            <p className="text-[12px] text-[#58665F] truncate mt-0.5">
              {track.artist}
              {track.album ? ` · ${track.album}` : ''}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          {track.durationText && (
            <span className="hidden sm:inline text-[11.5px] font-mono tabular-nums text-[#6B7A73] mr-2">
              {track.durationText}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              const added = toggleFavorite(track);
              showToast(
                added ? 'Ditambahkan ke Lagu Disukai.' : 'Dihapus dari Lagu Disukai.',
                'info'
              );
            }}
            className={`w-9 h-9 rounded-full hover:bg-black/5 flex items-center justify-center transition-colors cursor-pointer ${
              liked ? 'text-[#E11D48]' : 'text-[#6B7A73] hover:text-[#0D1612]'
            }`}
            aria-label={liked ? 'Hapus dari favorit' : 'Sukai lagu'}
          >
            <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setActionMenuTrack(track)}
            className="w-9 h-9 rounded-full hover:bg-black/5 text-[#58665F] hover:text-[#0D1612] flex items-center justify-center cursor-pointer"
            aria-label="Opsi lagu"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
          {options?.onRemove && (
            <button
              type="button"
              onClick={options.onRemove}
              className="w-9 h-9 rounded-full hover:bg-[#FF3B30]/10 text-[#6B7A73] hover:text-[#D70015] flex items-center justify-center cursor-pointer"
              aria-label={options.removeLabel || 'Hapus lagu'}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 md:px-6 pt-3 md:pt-5 pb-48 md:pb-12 space-y-5 fx-enter">
      {/* Apple Music Workspace Top Strip */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-[30px] sm:text-[34px] font-bold text-[#0D1612] tracking-[-0.03em] leading-[1.08]">
            {tab === 'home'
              ? 'Dengarkan'
              : tab === 'browse'
              ? 'Telusuri'
              : tab === 'library'
              ? 'Koleksi'
              : 'Antrean'}
          </h1>
          <p className="text-[13px] text-[#58665F] mt-0.5">
            {tab === 'home'
              ? `Koleksi pilihan · ${activeGenre}`
              : tab === 'browse'
              ? 'Cari lagu, artis, atau jelajahi suasana musik'
              : tab === 'library'
              ? `${favorites.length} disukai · ${playlists.length} playlist · ${recentlyPlayed.length} riwayat`
              : `${upcomingEntries.length} lagu berikutnya dalam antrean`}
          </p>
        </div>

        {/* Clean iOS Segmented Tab Switcher */}
        <div className="ios-segmented grid grid-cols-4 md:inline-flex items-center p-1 w-full md:w-auto">
          {([
            ['home', 'Dengarkan', Disc3],
            ['browse', 'Telusuri', Search],
            ['library', 'Koleksi', Library],
            ['queue', 'Antrean', ListMusic],
          ] as const).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key);
                if (key === 'library') setSelectedLibraryView('overview');
              }}
              className={`h-9 px-3 sm:px-4 rounded-full text-[12px] sm:text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                tab === key
                  ? 'ios-segmented-active'
                  : 'text-[#58665F] hover:text-[#0D1612]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Split Layout: Content Area + Desktop Apple Music Player Deck */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6 min-w-0">
          {/* ======================= TAB: DENGARKAN (HOME) ======================= */}
          {tab === 'home' && (
            <>
              {/* Hero Spotlight Card */}
              {activeDisplay && (
                <section className="relative overflow-hidden rounded-[28px] bg-[#0E1A15] text-white shadow-[0_20px_48px_rgba(10,28,20,0.22)]">
                  {activeDisplay.thumbnailUrl && (
                    <img
                      src={activeDisplay.thumbnailUrl}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-125 blur-3xl opacity-55"
                    />
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/75 via-black/48 to-black/30" />

                  <div className="relative z-10 p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center gap-5 sm:gap-7">
                    <button
                      type="button"
                      onClick={() => setFullscreenOpen(true)}
                      className="w-28 h-28 sm:w-40 sm:h-40 rounded-[18px] overflow-hidden shrink-0 ring-1 ring-white/25 shadow-[0_16px_36px_rgba(0,0,0,0.45)] cursor-pointer group relative"
                      aria-label="Buka pemutar layar penuh"
                    >
                      {activeDisplay.thumbnailUrl ? (
                        <img
                          src={activeDisplay.thumbnailUrl}
                          alt={activeDisplay.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-black/30">
                          <Disc3 className="w-12 h-12 text-white/40" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/28 flex items-center justify-center transition-colors">
                        <Maximize2 className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>
                    </button>

                    <div className="min-w-0 flex-1 space-y-2.5">
                      <p className="text-[12px] font-medium text-white/75">
                        {isShowingCurrent && isPlaying ? 'Sedang Diputar' : 'Sorotan Utama'} ·{' '}
                        {activeGenre}
                      </p>
                      <h2 className="text-[22px] sm:text-[28px] font-bold leading-[1.14] tracking-[-0.025em] line-clamp-2">
                        {activeDisplay.title}
                      </h2>
                      <p className="text-[14px] text-white/80 truncate">
                        {activeDisplay.artist}
                        {activeDisplay.album ? ` · ${activeDisplay.album}` : ''}
                      </p>

                      <div className="flex flex-wrap items-center gap-2.5 pt-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (isShowingCurrent) togglePlay();
                            else playTrack(activeDisplay, tracks);
                          }}
                          className="h-10 px-5 rounded-full bg-white text-[#0D1612] hover:bg-white/92 text-[13px] font-bold inline-flex items-center gap-2 shadow-md active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                        >
                          {isShowingCurrent && isPlaying ? (
                            <>
                              <Pause className="w-4 h-4 fill-current" /> Jeda
                            </>
                          ) : (
                            <>
                              <Play className="w-4 h-4 fill-current" /> Putar
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => playQueueShuffled(tracks)}
                          className="h-10 px-4 rounded-full bg-white/16 hover:bg-white/24 text-white text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                        >
                          <Shuffle className="w-4 h-4" /> Acak
                        </button>
                        <button
                          type="button"
                          onClick={() => setFullscreenOpen(true)}
                          className="h-10 px-4 rounded-full bg-white/12 hover:bg-white/20 text-white text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                        >
                          <Maximize2 className="w-3.5 h-3.5" /> Layar Penuh
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* Quick Genre Selector */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {GENRE_TILES.map((tile) => {
                  const isActive = !search.trim() && activeGenre === tile.label;
                  return (
                    <button
                      key={tile.label}
                      type="button"
                      onClick={() => handleSelectGenre(tile)}
                      className={`px-4 h-9 rounded-full text-[12.5px] font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                        isActive
                          ? 'bg-[#0F3D2E] text-white shadow-sm'
                          : 'bg-white/70 border border-black/8 text-[#4B5A53] hover:text-[#0D1612]'
                      }`}
                    >
                      {tile.label}
                    </button>
                  );
                })}
              </div>

              {/* Baru Diputar Strip (when history exists) */}
              {recentlyPlayed.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between px-0.5">
                    <h2 className="text-[19px] font-bold text-[#0D1612] tracking-[-0.02em]">
                      Baru Diputar
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('library');
                        setSelectedLibraryView('recent');
                      }}
                      className="text-[13px] font-semibold text-[#18A96A] inline-flex items-center hover:opacity-75 cursor-pointer"
                    >
                      Semua <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 md:mx-0 md:px-0">
                    {recentlyPlayed.slice(0, 8).map((track) => {
                      const active = currentTrack?.videoId === track.videoId;
                      return (
                        <button
                          key={`recent_${track.videoId}`}
                          type="button"
                          onClick={() => {
                            if (active) togglePlay();
                            else playTrack(track, recentlyPlayed);
                          }}
                          className="text-left shrink-0 w-[138px] sm:w-[152px] space-y-2 group cursor-pointer"
                        >
                          <div className="relative aspect-square rounded-[16px] overflow-hidden bg-[#10261E] shadow-[0_8px_20px_rgba(10,28,20,0.12)]">
                            <img
                              src={track.thumbnailUrl}
                              alt={track.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <div
                              className={`absolute bottom-2 right-2 w-9 h-9 rounded-full bg-white/92 text-[#0D1612] flex items-center justify-center shadow-md transition-opacity ${
                                active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                              }`}
                            >
                              {active && isPlaying ? (
                                <Pause className="w-4 h-4 fill-current" />
                              ) : (
                                <Play className="w-4 h-4 fill-current ml-0.5" />
                              )}
                            </div>
                          </div>
                          <div>
                            <p className="text-[13px] font-semibold text-[#0D1612] truncate">
                              {track.title}
                            </p>
                            <p className="text-[11.5px] text-[#58665F] truncate">
                              {track.artist}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Pilihan Utama Album Cards */}
              {tracks.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between px-0.5">
                    <h2 className="text-[19px] font-bold text-[#0D1612] tracking-[-0.02em]">
                      Pilihan Utama
                    </h2>
                    <span className="text-[12px] text-[#58665F]">{activeGenre}</span>
                  </div>
                  <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 md:mx-0 md:px-0">
                    {tracks.slice(0, 6).map((track) => {
                      const active = currentTrack?.videoId === track.videoId;
                      return (
                        <button
                          key={`pick_${track.videoId}`}
                          type="button"
                          onClick={() => {
                            if (active) togglePlay();
                            else playTrack(track, tracks);
                          }}
                          className="text-left shrink-0 w-[160px] sm:w-[178px] space-y-2 group cursor-pointer"
                        >
                          <div className="relative aspect-square rounded-[18px] overflow-hidden bg-[#10261E] shadow-[0_10px_24px_rgba(10,28,20,0.13)]">
                            <img
                              src={track.thumbnailUrl}
                              alt={track.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
                            <div className="absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-white/92 text-[#0D1612] flex items-center justify-center shadow-lg transition-transform group-hover:scale-105">
                              {active && isPlaying ? (
                                <Pause className="w-4 h-4 fill-current" />
                              ) : (
                                <Play className="w-4 h-4 fill-current ml-0.5" />
                              )}
                            </div>
                          </div>
                          <div>
                            <p className="text-[13.5px] font-semibold text-[#0D1612] truncate">
                              {track.title}
                            </p>
                            <p className="text-[12px] text-[#58665F] truncate">
                              {track.artist}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Tangga Lagu / Track Table */}
              <section className="space-y-3">
                <div className="flex items-center justify-between px-0.5">
                  <h2 className="text-[19px] font-bold text-[#0D1612] tracking-[-0.02em] inline-flex items-center gap-2">
                    {search.trim() ? `Hasil "${search.trim()}"` : `Daftar Lagu · ${activeGenre}`}
                    {loadingTracks && <Loader2 className="w-4 h-4 animate-spin text-[#18A96A]" />}
                  </h2>
                  <span className="text-[12px] text-[#58665F] tabular-nums">
                    {tracks.length} lagu
                  </span>
                </div>

                {loadingTracks && tracks.length === 0 ? (
                  <div className="space-y-2">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="h-[66px] rounded-[18px] bg-white/55 animate-pulse" />
                    ))}
                  </div>
                ) : searchError && tracks.length === 0 ? (
                  <RpgPanel className="p-8 text-center space-y-3">
                    <Music2 className="w-9 h-9 mx-auto text-[#18A96A]/65" />
                    <p className="text-sm font-semibold text-[#0D1612]">{searchError}</p>
                    <button
                      type="button"
                      onClick={() => {
                        const preset = GENRE_TILES.find((g) => g.label === activeGenre);
                        void searchTracks(search.trim() || preset?.query || '', true);
                      }}
                      className="rpg-btn-primary h-9 px-5 text-xs cursor-pointer"
                    >
                      Coba Lagi
                    </button>
                  </RpgPanel>
                ) : tracks.length === 0 ? (
                  <RpgPanel className="p-8 text-center space-y-2">
                    <Music2 className="w-9 h-9 mx-auto text-[#18A96A]/65" />
                    <p className="text-sm font-semibold text-[#0D1612]">Lagu tidak ditemukan.</p>
                    <p className="text-xs text-[#58665F]">Coba kata kunci atau genre lain.</p>
                  </RpgPanel>
                ) : (
                  <div className="rpg-panel rounded-[24px] overflow-hidden divide-y divide-black/6">
                    {tracks.map((track, idx) => renderTrackRow(track, tracks, idx))}
                  </div>
                )}
              </section>
            </>
          )}

          {/* ======================= TAB: TELUSURI (BROWSE) ======================= */}
          {tab === 'browse' && (
            <div className="space-y-6">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void searchTracks(search.trim(), true);
                }}
                className="relative"
              >
                <Search className="w-4 h-4 text-[#58665F] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari judul lagu, nama artis, atau album..."
                  className="ios-search w-full h-12 pl-11 pr-11 rounded-2xl text-[14px] text-[#0D1612] outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="w-8 h-8 rounded-full hover:bg-black/6 flex items-center justify-center text-[#58665F] absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                    aria-label="Hapus pencarian"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </form>

              {!search.trim() && (
                <section className="space-y-3">
                  <h2 className="text-[19px] font-bold text-[#0D1612] tracking-[-0.02em]">
                    Jelajahi Genre &amp; Suasana
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {GENRE_TILES.map((tile) => (
                      <button
                        key={tile.label}
                        type="button"
                        onClick={() => handleSelectGenre(tile)}
                        className={`relative h-28 rounded-[20px] p-4 text-left text-white bg-gradient-to-br ${tile.gradient} overflow-hidden shadow-[0_8px_22px_rgba(0,0,0,0.12)] active:scale-[0.97] transition-transform cursor-pointer group`}
                      >
                        <div className="relative z-10 flex flex-col justify-between h-full">
                          <span className="text-[16px] font-bold tracking-[-0.02em]">
                            {tile.label}
                          </span>
                          <span className="text-[11.5px] text-white/80 line-clamp-1">
                            {tile.subtitle}
                          </span>
                        </div>
                        <Disc3 className="w-16 h-16 text-white/16 absolute -bottom-3 -right-3 group-hover:rotate-12 transition-transform duration-300" />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              <section className="space-y-3">
                <div className="flex items-center justify-between px-0.5">
                  <h2 className="text-[19px] font-bold text-[#0D1612] inline-flex items-center gap-2">
                    {search.trim() ? `Hasil untuk "${search.trim()}"` : `Rekomendasi · ${activeGenre}`}
                    {loadingTracks && <Loader2 className="w-4 h-4 animate-spin text-[#18A96A]" />}
                  </h2>
                  <span className="text-[12px] text-[#58665F] tabular-nums">
                    {tracks.length} lagu
                  </span>
                </div>
                <div className="rpg-panel rounded-[24px] overflow-hidden divide-y divide-black/6">
                  {tracks.length === 0 ? (
                    <div className="p-8 text-center text-sm text-[#58665F]">
                      {loadingTracks ? 'Mencari lagu...' : 'Tidak ada hasil yang cocok.'}
                    </div>
                  ) : (
                    tracks.map((track, idx) => renderTrackRow(track, tracks, idx))
                  )}
                </div>
              </section>
            </div>
          )}

          {/* ======================= TAB: KOLEKSI (LIBRARY) ======================= */}
          {tab === 'library' && (
            <div className="space-y-5">
              {selectedLibraryView === 'overview' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <button
                      type="button"
                      onClick={() => setSelectedLibraryView('favorites')}
                      className="text-left rounded-[24px] p-5 bg-gradient-to-br from-[#9F1239] via-[#E11D48] to-[#FB7185] text-white shadow-[0_12px_28px_rgba(225,29,72,0.24)] active:scale-[0.98] transition-transform cursor-pointer flex items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <Heart className="w-6 h-6 fill-current" />
                        <p className="text-[18px] font-bold pt-2">Lagu Disukai</p>
                        <p className="text-[12.5px] text-white/85 tabular-nums">
                          {favorites.length} lagu tersimpan
                        </p>
                      </div>
                      <ChevronRight className="w-5 h-5 text-white/80" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedLibraryView('recent')}
                      className="text-left rounded-[24px] p-5 bg-gradient-to-br from-[#0F3D2E] via-[#17684D] to-[#26B077] text-white shadow-[0_12px_28px_rgba(15,61,46,0.22)] active:scale-[0.98] transition-transform cursor-pointer flex items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <Clock className="w-6 h-6" />
                        <p className="text-[18px] font-bold pt-2">Baru Diputar</p>
                        <p className="text-[12.5px] text-white/85 tabular-nums">
                          {recentlyPlayed.length} lagu terakhir
                        </p>
                      </div>
                      <ChevronRight className="w-5 h-5 text-white/80" />
                    </button>
                  </div>

                  <section className="space-y-3">
                    <div className="flex items-center justify-between px-0.5">
                      <h2 className="text-[19px] font-bold text-[#0D1612]">Playlist Saya</h2>
                      <button
                        type="button"
                        onClick={() => {
                          setPlaylistModalTrack(null);
                          setCreatePlaylistOpen(true);
                        }}
                        className="rpg-btn-primary h-9 px-4 text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Playlist Baru
                      </button>
                    </div>

                    {playlists.length === 0 ? (
                      <RpgPanel className="p-9 text-center space-y-2.5">
                        <ListMusic className="w-10 h-10 mx-auto text-[#18A96A]/65" />
                        <p className="text-sm font-bold text-[#0D1612]">
                          Belum ada playlist pribadi
                        </p>
                        <p className="text-xs text-[#58665F] max-w-sm mx-auto">
                          Buat playlist untuk mengumpulkan lagu favoritmu berdasarkan mood atau aktivitas.
                        </p>
                      </RpgPanel>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {playlists.map((pl) => {
                          const cover = pl.tracks[0]?.thumbnailUrl;
                          return (
                            <button
                              key={pl.id}
                              type="button"
                              onClick={() => setSelectedLibraryView(pl.id)}
                              className="rpg-panel rounded-[22px] p-3.5 flex items-center gap-3.5 text-left hover:bg-white/80 transition-colors cursor-pointer"
                            >
                              <div className="w-16 h-16 rounded-[14px] overflow-hidden bg-gradient-to-br from-[#0F3D2E] to-[#1FA971] shrink-0 flex items-center justify-center text-white">
                                {cover ? (
                                  <img
                                    src={cover}
                                    alt={pl.name}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <ListMusic className="w-6 h-6" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-[15px] font-bold text-[#0D1612] truncate">
                                  {pl.name}
                                </p>
                                <p className="text-[12px] text-[#58665F] truncate mt-0.5 tabular-nums">
                                  {pl.tracks.length} lagu
                                  {pl.description ? ` · ${pl.description}` : ''}
                                </p>
                              </div>
                              <ChevronRight className="w-4 h-4 text-[#8E9C95] shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </>
              )}

              {selectedLibraryView === 'favorites' && (
                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedLibraryView('overview')}
                      className="text-[13px] font-semibold text-[#18A96A] hover:underline cursor-pointer"
                    >
                      Kembali ke Koleksi
                    </button>
                    {favorites.length > 0 && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => playTrack(favorites[0], favorites)}
                          className="rpg-btn-primary h-9 px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" /> Putar Semua
                        </button>
                        <button
                          type="button"
                          onClick={() => playQueueShuffled(favorites)}
                          className="rpg-btn-ghost h-9 px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Shuffle className="w-3.5 h-3.5" /> Acak
                        </button>
                      </div>
                    )}
                  </div>
                  <h2 className="text-2xl font-bold text-[#0D1612]">Lagu Disukai</h2>
                  {favorites.length === 0 ? (
                    <RpgPanel className="p-9 text-center text-sm text-[#58665F]">
                      Ketuk ikon hati pada lagu mana pun untuk menyimpannya di sini.
                    </RpgPanel>
                  ) : (
                    <div className="rpg-panel rounded-[24px] overflow-hidden divide-y divide-black/6">
                      {favorites.map((track, idx) => renderTrackRow(track, favorites, idx))}
                    </div>
                  )}
                </section>
              )}

              {selectedLibraryView === 'recent' && (
                <section className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setSelectedLibraryView('overview')}
                    className="text-[13px] font-semibold text-[#18A96A] hover:underline cursor-pointer"
                  >
                    Kembali ke Koleksi
                  </button>
                  <h2 className="text-2xl font-bold text-[#0D1612]">Baru Diputar</h2>
                  {recentlyPlayed.length === 0 ? (
                    <RpgPanel className="p-9 text-center text-sm text-[#58665F]">
                      Riwayat lagu yang kamu putar akan muncul di sini.
                    </RpgPanel>
                  ) : (
                    <div className="rpg-panel rounded-[24px] overflow-hidden divide-y divide-black/6">
                      {recentlyPlayed.map((track, idx) =>
                        renderTrackRow(track, recentlyPlayed, idx)
                      )}
                    </div>
                  )}
                </section>
              )}

              {selectedPlaylist && (
                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedLibraryView('overview')}
                      className="text-[13px] font-semibold text-[#18A96A] hover:underline cursor-pointer"
                    >
                      Kembali ke Koleksi
                    </button>
                    <div className="flex items-center gap-2">
                      {selectedPlaylist.tracks.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              playTrack(selectedPlaylist.tracks[0], selectedPlaylist.tracks)
                            }
                            className="rpg-btn-primary h-9 px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" /> Putar
                          </button>
                          <button
                            type="button"
                            onClick={() => playQueueShuffled(selectedPlaylist.tracks)}
                            className="rpg-btn-ghost h-9 px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Shuffle className="w-3.5 h-3.5" /> Acak
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          deletePlaylist(selectedPlaylist.id);
                          setSelectedLibraryView('overview');
                          showToast(`Playlist "${selectedPlaylist.name}" dihapus.`, 'info');
                        }}
                        className="h-9 px-3.5 rounded-full bg-[#FF3B30]/12 text-[#D70015] hover:bg-[#FF3B30]/20 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Hapus
                      </button>
                    </div>
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold text-[#0D1612]">{selectedPlaylist.name}</h2>
                    {selectedPlaylist.description && (
                      <p className="text-sm text-[#58665F] mt-0.5">{selectedPlaylist.description}</p>
                    )}
                  </div>
                  {selectedPlaylist.tracks.length === 0 ? (
                    <RpgPanel className="p-9 text-center text-sm text-[#58665F]">
                      Playlist ini masih kosong. Buka menu opsi (⋯) pada lagu mana pun untuk menambahkannya.
                    </RpgPanel>
                  ) : (
                    <div className="rpg-panel rounded-[24px] overflow-hidden divide-y divide-black/6">
                      {selectedPlaylist.tracks.map((track, idx) =>
                        renderTrackRow(track, selectedPlaylist.tracks, idx, {
                          removeLabel: 'Hapus dari playlist',
                          onRemove: () => {
                            removeTrackFromPlaylist(selectedPlaylist.id, track.videoId);
                            showToast('Lagu dihapus dari playlist.', 'info');
                          },
                        })
                      )}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {/* ======================= TAB: ANTREAN (UP NEXT) ======================= */}
          {tab === 'queue' && (
            <div className="space-y-5">
              {currentTrack && (
                <section className="space-y-2.5">
                  <h2 className="text-[16px] font-bold text-[#0D1612]">Sekarang Diputar</h2>
                  <div className="rpg-panel rounded-[22px] p-3.5 flex items-center gap-3.5">
                    <img
                      src={currentTrack.thumbnailUrl}
                      alt={currentTrack.title}
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-[12px] object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-bold text-[#0F3D2E] truncate">
                        {currentTrack.title}
                      </p>
                      <p className="text-[12.5px] text-[#58665F] truncate">
                        {currentTrack.artist}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={togglePlay}
                      className="w-10 h-10 rounded-full bg-[#0F3D2E] text-white flex items-center justify-center cursor-pointer"
                      aria-label={isPlaying ? 'Jeda' : 'Putar'}
                    >
                      {isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </button>
                  </div>
                </section>
              )}

              <section className="space-y-2.5">
                <div className="flex items-center justify-between px-0.5">
                  <h2 className="text-[16px] font-bold text-[#0D1612]">
                    Berikutnya ({upcomingEntries.length})
                  </h2>
                  {upcomingEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        clearUpcomingQueue();
                        showToast('Antrean berikutnya dikosongkan.', 'info');
                      }}
                      className="text-xs font-semibold text-[#D70015] hover:underline cursor-pointer"
                    >
                      Kosongkan
                    </button>
                  )}
                </div>

                {upcomingEntries.length === 0 ? (
                  <RpgPanel className="p-9 text-center space-y-2">
                    <ListMusic className="w-9 h-9 mx-auto text-[#18A96A]/65" />
                    <p className="text-sm font-semibold text-[#0D1612]">Antrean berikutnya kosong.</p>
                    <p className="text-xs text-[#58665F]">
                      Gunakan tombol opsi (⋯) pada lagu mana pun untuk menambahkan ke antrean.
                    </p>
                  </RpgPanel>
                ) : (
                  <div className="rpg-panel rounded-[24px] overflow-hidden divide-y divide-black/6">
                    {upcomingEntries.map(({ track, idx }) => (
                      <div
                        key={`q_${track.videoId}_${idx}`}
                        className="px-3.5 py-2.5 flex items-center gap-3"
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
                            className="w-11 h-11 rounded-[10px] object-cover shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-[13.5px] font-semibold text-[#0D1612] truncate">
                              {track.title}
                            </p>
                            <p className="text-[12px] text-[#58665F] truncate">{track.artist}</p>
                          </div>
                        </button>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={idx <= currentQueueIdx + 1}
                            onClick={() => moveQueueItem(idx, idx - 1)}
                            className="w-8 h-8 rounded-full hover:bg-black/6 flex items-center justify-center text-[#4B5A53] disabled:opacity-25 cursor-pointer"
                            aria-label="Naikkan urutan"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx >= effectiveQueue.length - 1}
                            onClick={() => moveQueueItem(idx, idx + 1)}
                            className="w-8 h-8 rounded-full hover:bg-black/6 flex items-center justify-center text-[#4B5A53] disabled:opacity-25 cursor-pointer"
                            aria-label="Turunkan urutan"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeFromQueue(track.videoId)}
                            className="w-8 h-8 rounded-full hover:bg-[#FF3B30]/10 text-[#6B7A73] hover:text-[#D70015] flex items-center justify-center cursor-pointer"
                            aria-label="Hapus dari antrean"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>

        {/* ======================= DESKTOP RIGHT APPLE MUSIC DECK ======================= */}
        <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-20">
          <div className="relative overflow-hidden rounded-[30px] bg-[#0F1B16] text-white shadow-[0_24px_56px_rgba(8,24,18,0.32)] border border-white/18">
            {activeDisplay?.thumbnailUrl && (
              <>
                <img
                  src={activeDisplay.thumbnailUrl}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="pointer-events-none absolute -inset-12 w-[calc(100%+6rem)] h-[calc(100%+6rem)] object-cover blur-[62px] opacity-65 music-ambient-drift"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/32 via-black/38 to-black/74" />
              </>
            )}

            <div className="relative z-10 p-6 flex flex-col items-center space-y-5">
              {/* Top Expand Row */}
              <div className="w-full flex items-center justify-between text-[12px] text-white/75">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  {isShowingCurrent && isPlaying && (
                    <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
                      <span className="w-[2px] h-full bg-[#6EE7B7] rounded-full music-eq-bar" />
                      <span className="w-[2px] h-full bg-[#6EE7B7] rounded-full music-eq-bar music-eq-bar-delay-1" />
                      <span className="w-[2px] h-full bg-[#6EE7B7] rounded-full music-eq-bar music-eq-bar-delay-2" />
                    </span>
                  )}
                  {isShowingCurrent && isPlaying ? 'Sedang Diputar' : 'Siap Diputar'}
                </span>
                <button
                  type="button"
                  onClick={() => setFullscreenOpen(true)}
                  className="w-8 h-8 rounded-full bg-white/12 hover:bg-white/22 flex items-center justify-center cursor-pointer"
                  aria-label="Layar penuh"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Breathing Album Artwork */}
              <button
                type="button"
                onClick={() => setFullscreenOpen(true)}
                className={`w-full max-w-[260px] aspect-square rounded-[22px] overflow-hidden bg-black/30 ring-1 ring-white/20 cursor-pointer transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isShowingCurrent && isPlaying
                    ? 'scale-100 shadow-[0_24px_48px_rgba(0,0,0,0.48)]'
                    : 'scale-[0.9] shadow-[0_12px_28px_rgba(0,0,0,0.32)]'
                }`}
              >
                {activeDisplay?.thumbnailUrl ? (
                  <img
                    src={activeDisplay.thumbnailUrl}
                    alt={activeDisplay.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Disc3 className="w-16 h-16 text-white/35" />
                  </div>
                )}
              </button>

              {/* Title + Artist + Actions */}
              <div className="w-full flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="text-[19px] font-bold leading-snug line-clamp-1 tracking-[-0.02em]">
                    {activeDisplay?.title || 'Pilih lagu untuk diputar'}
                  </h2>
                  <p className="text-[13.5px] text-white/75 truncate mt-0.5">
                    {activeDisplay?.artist || 'Katalog Musik'}
                  </p>
                </div>
                {activeDisplay && (
                  <button
                    type="button"
                    onClick={() => {
                      const added = toggleFavorite(activeDisplay);
                      showToast(
                        added ? 'Ditambahkan ke Lagu Disukai.' : 'Dihapus dari Lagu Disukai.',
                        'info'
                      );
                    }}
                    className={`w-9 h-9 rounded-full bg-white/12 hover:bg-white/22 flex items-center justify-center shrink-0 cursor-pointer ${
                      isFavorite(activeDisplay.videoId) ? 'text-[#FF4F6D]' : 'text-white/80'
                    }`}
                    aria-label="Sukai lagu"
                  >
                    <Heart
                      className={`w-4 h-4 ${isFavorite(activeDisplay.videoId) ? 'fill-current' : ''}`}
                    />
                  </button>
                )}
              </div>

              {/* Scrubber */}
              <div className="w-full space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, Math.floor(displayDuration))}
                  value={Math.min(Math.floor(displayTime), Math.max(1, Math.floor(displayDuration)))}
                  disabled={!isShowingCurrent || displayDuration <= 0}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  aria-label="Geser durasi lagu"
                  className="apple-scrubber w-full"
                  style={{
                    background: `linear-gradient(to right, rgba(255,255,255,0.92) ${progressPct}%, rgba(255,255,255,0.22) ${progressPct}%)`,
                  }}
                />
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-white/65">
                  <span>{formatMusicTime(displayTime)}</span>
                  <button
                    type="button"
                    onClick={() => setShowRemaining((v) => !v)}
                    className="hover:text-white cursor-pointer"
                  >
                    {showRemaining && displayDuration > 0
                      ? formatRemainingTime(displayTime, displayDuration)
                      : displayDuration > 0
                      ? formatMusicTime(displayDuration)
                      : activeDisplay?.durationText || '0:00'}
                  </button>
                </div>
              </div>

              {/* Transport */}
              <div className="w-full flex items-center justify-between px-1">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    shuffle ? 'bg-white/22 text-white' : 'text-white/60 hover:text-white'
                  }`}
                  aria-label="Acak urutan lagu"
                >
                  <Shuffle className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={prevTrack}
                  className="w-11 h-11 rounded-full hover:bg-white/14 flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
                  aria-label="Lagu sebelumnya"
                >
                  <SkipBack className="w-6 h-6 fill-current" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isShowingCurrent) togglePlay();
                    else if (activeDisplay) playTrack(activeDisplay, tracks);
                  }}
                  className="w-14 h-14 rounded-full bg-white text-[#0D1612] flex items-center justify-center shadow-[0_10px_28px_rgba(0,0,0,0.34)] active:scale-92 transition-transform cursor-pointer"
                  aria-label={isShowingCurrent && isPlaying ? 'Jeda' : 'Putar'}
                >
                  {isShowingCurrent && isBuffering ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : isShowingCurrent && isPlaying ? (
                    <Pause className="w-6 h-6 fill-current" />
                  ) : (
                    <Play className="w-6 h-6 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={nextTrack}
                  className="w-11 h-11 rounded-full hover:bg-white/14 flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
                  aria-label="Lagu berikutnya"
                >
                  <SkipForward className="w-6 h-6 fill-current" />
                </button>
                <button
                  type="button"
                  onClick={cycleRepeat}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    repeatMode !== 'off' ? 'bg-white/22 text-white' : 'text-white/60 hover:text-white'
                  }`}
                  aria-label="Ubah mode ulangi"
                >
                  {repeatMode === 'one' ? (
                    <Repeat1 className="w-4 h-4" />
                  ) : (
                    <Repeat className="w-4 h-4" />
                  )}
                </button>
              </div>

              {/* Volume */}
              <div className="w-full flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={toggleMute}
                  className="text-white/70 hover:text-white cursor-pointer"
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
              </div>

              {/* Quick Tools Bar */}
              <div className="w-full grid grid-cols-4 gap-1.5 pt-1 border-t border-white/12">
                <button
                  type="button"
                  onClick={() => setTab('queue')}
                  className={`h-9 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    tab === 'queue' ? 'bg-white/22 text-white' : 'text-white/75 hover:bg-white/12'
                  }`}
                >
                  <ListMusic className="w-3.5 h-3.5" />
                  <span>{upcomingEntries.length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeckPopover((p) => (p === 'timer' ? 'none' : 'timer'))}
                  className={`h-9 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    deckPopover === 'timer' || timerLabel
                      ? 'bg-white/22 text-[#6EE7B7]'
                      : 'text-white/75 hover:bg-white/12'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{timerLabel ? timerLabel.split(':')[0] + 'm' : 'Timer'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeckPopover((p) => (p === 'speed' ? 'none' : 'speed'))}
                  className={`h-9 rounded-xl text-[11px] font-semibold tabular-nums inline-flex items-center justify-center cursor-pointer transition-colors ${
                    deckPopover === 'speed' || playbackRate !== 1
                      ? 'bg-white/22 text-white'
                      : 'text-white/75 hover:bg-white/12'
                  }`}
                >
                  {playbackRate}x
                </button>
                <button
                  type="button"
                  disabled={!activeDisplay}
                  onClick={() => activeDisplay && setPlaylistModalTrack(activeDisplay)}
                  className="h-9 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center text-white/75 hover:bg-white/12 cursor-pointer disabled:opacity-40"
                  aria-label="Simpan ke playlist"
                >
                  <ListPlus className="w-4 h-4" />
                </button>
              </div>

              {deckPopover === 'timer' && (
                <div className="w-full grid grid-cols-5 gap-1.5 fx-enter">
                  {SLEEP_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setSleepTimer(preset.minutes);
                        setDeckPopover('none');
                        showToast(
                          preset.minutes
                            ? `Timer tidur ${preset.minutes} menit aktif.`
                            : 'Timer tidur dimatikan.',
                          'info'
                        );
                      }}
                      className="h-8 rounded-lg bg-white/14 hover:bg-white/26 text-[10.5px] font-semibold cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}

              {deckPopover === 'speed' && (
                <div className="w-full grid grid-cols-4 gap-1.5 fx-enter">
                  {SPEED_OPTIONS.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => {
                        setPlaybackRate(rate);
                        setDeckPopover('none');
                      }}
                      className={`h-8 rounded-lg text-[11px] font-semibold tabular-nums cursor-pointer ${
                        playbackRate === rate
                          ? 'bg-white text-[#0D1612]'
                          : 'bg-white/14 hover:bg-white/26 text-white'
                      }`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile Compact Dock Bar inside Music Page (tap to expand Apple Music fullscreen) */}
      {activeDisplay && (
        <div className="lg:hidden fixed left-3 right-3 bottom-[84px] z-30">
          <div className="relative rounded-[20px] overflow-hidden shadow-[0_14px_32px_rgba(0,0,0,0.32)] border border-white/20">
            {activeDisplay.thumbnailUrl && (
              <img
                src={activeDisplay.thumbnailUrl}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-150 blur-2xl opacity-55"
              />
            )}
            <div className="pointer-events-none absolute inset-0 bg-[#101A16]/75 backdrop-blur-2xl" />
            <div className="relative z-10 p-2 pr-2.5 flex items-center gap-2.5 text-white">
              <button
                type="button"
                onClick={() => setFullscreenOpen(true)}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
              >
                <img
                  src={activeDisplay.thumbnailUrl}
                  alt={activeDisplay.title}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-[11px] object-cover shrink-0 ring-1 ring-white/20"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold truncate">{activeDisplay.title}</p>
                  <p className="text-[11.5px] text-white/75 truncate">{activeDisplay.artist}</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isShowingCurrent) togglePlay();
                  else playTrack(activeDisplay, tracks);
                }}
                className="w-10 h-10 rounded-full bg-white text-[#0D1612] flex items-center justify-center shrink-0 cursor-pointer"
                aria-label={isShowingCurrent && isPlaying ? 'Jeda' : 'Putar'}
              >
                {isShowingCurrent && isBuffering ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isShowingCurrent && isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={nextTrack}
                className="w-9 h-9 rounded-full hover:bg-white/14 flex items-center justify-center shrink-0 cursor-pointer"
                aria-label="Lagu berikutnya"
              >
                <SkipForward className="w-4 h-4 fill-current" />
              </button>
            </div>
            <div className="relative z-10 h-[2.5px] bg-white/15">
              <div
                className="h-full bg-white/90 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Apple Music Immersion Player */}
      <MusicFullscreenPlayer
        open={fullscreenOpen}
        contextLabel={tab === 'library' && selectedPlaylist ? selectedPlaylist.name : activeGenre}
        onClose={() => setFullscreenOpen(false)}
        onAddToPlaylist={(track) => setPlaylistModalTrack(track)}
      />

      {/* Track Action Sheet */}
      {actionMenuTrack && (
        <div
          className="fixed inset-0 z-[100] bg-black/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
          onClick={() => setActionMenuTrack(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full sm:max-w-sm rounded-[28px] p-4 space-y-3 fx-sheet-enter"
          >
            <div className="flex items-center gap-3 px-1 pb-2 border-b border-black/8">
              <img
                src={actionMenuTrack.thumbnailUrl}
                alt={actionMenuTrack.title}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-[12px] object-cover shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[14.5px] font-bold text-[#0D1612] truncate">
                  {actionMenuTrack.title}
                </p>
                <p className="text-[12px] text-[#58665F] truncate">{actionMenuTrack.artist}</p>
              </div>
            </div>

            <div className="divide-y divide-black/6 rounded-[20px] bg-white/75 overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  playNextInQueue(actionMenuTrack);
                  showToast(`"${actionMenuTrack.title}" akan diputar berikutnya.`, 'success');
                  setActionMenuTrack(null);
                }}
                className="w-full px-4 h-12 flex items-center gap-3 text-sm font-medium text-[#0D1612] hover:bg-black/5 cursor-pointer"
              >
                <ListStart className="w-4 h-4 text-[#18A96A]" />
                Putar Berikutnya
              </button>
              <button
                type="button"
                onClick={() => {
                  addToQueue(actionMenuTrack);
                  showToast(`"${actionMenuTrack.title}" ditambahkan ke antrean.`, 'success');
                  setActionMenuTrack(null);
                }}
                className="w-full px-4 h-12 flex items-center gap-3 text-sm font-medium text-[#0D1612] hover:bg-black/5 cursor-pointer"
              >
                <ListMusic className="w-4 h-4 text-[#18A96A]" />
                Tambahkan ke Antrean
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaylistModalTrack(actionMenuTrack);
                  setActionMenuTrack(null);
                }}
                className="w-full px-4 h-12 flex items-center gap-3 text-sm font-medium text-[#0D1612] hover:bg-black/5 cursor-pointer"
              >
                <ListPlus className="w-4 h-4 text-[#18A96A]" />
                Simpan ke Playlist
              </button>
              <button
                type="button"
                onClick={() => {
                  const added = toggleFavorite(actionMenuTrack);
                  showToast(
                    added ? 'Ditambahkan ke Lagu Disukai.' : 'Dihapus dari Lagu Disukai.',
                    'info'
                  );
                  setActionMenuTrack(null);
                }}
                className="w-full px-4 h-12 flex items-center gap-3 text-sm font-medium text-[#0D1612] hover:bg-black/5 cursor-pointer"
              >
                <Heart
                  className={`w-4 h-4 ${
                    isFavorite(actionMenuTrack.videoId)
                      ? 'fill-current text-[#E11D48]'
                      : 'text-[#18A96A]'
                  }`}
                />
                {isFavorite(actionMenuTrack.videoId) ? 'Hapus dari Disukai' : 'Sukai Lagu'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setActionMenuTrack(null)}
              className="w-full h-11 rounded-2xl bg-white text-sm font-bold text-[#0D1612] cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Add-to-Playlist Picker Modal */}
      {playlistModalTrack && !createPlaylistOpen && (
        <div
          className="fixed inset-0 z-[105] bg-black/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
          onClick={() => setPlaylistModalTrack(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full sm:max-w-sm rounded-[28px] p-5 space-y-4 fx-sheet-enter"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[17px] font-bold text-[#0D1612]">Simpan ke Playlist</h3>
              <button
                type="button"
                onClick={() => setPlaylistModalTrack(null)}
                className="w-8 h-8 rounded-full bg-black/6 flex items-center justify-center cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setCreatePlaylistOpen(true)}
              className="w-full h-12 rounded-2xl bg-[#0F3D2E] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Buat Playlist Baru
            </button>

            <div className="max-h-60 overflow-y-auto divide-y divide-black/6 rounded-2xl bg-white/75">
              {playlists.length === 0 ? (
                <p className="p-5 text-center text-xs text-[#58665F]">
                  Belum ada playlist. Buat playlist pertamamu di atas.
                </p>
              ) : (
                playlists.map((pl) => {
                  const alreadyIn = pl.tracks.some((t) => t.videoId === playlistModalTrack.videoId);
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      disabled={alreadyIn}
                      onClick={() => {
                        const ok = addTrackToPlaylist(pl.id, playlistModalTrack);
                        if (ok) showToast(`Ditambahkan ke "${pl.name}".`, 'success');
                        setPlaylistModalTrack(null);
                      }}
                      className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-black/5 disabled:opacity-55 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#0D1612] truncate">{pl.name}</p>
                        <p className="text-xs text-[#58665F] tabular-nums">{pl.tracks.length} lagu</p>
                      </div>
                      <span className="text-xs font-semibold text-[#18A96A]">
                        {alreadyIn ? 'Sudah ada' : 'Tambah'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Playlist Modal */}
      {createPlaylistOpen && (
        <div
          className="fixed inset-0 z-[110] bg-black/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
          onClick={() => setCreatePlaylistOpen(false)}
        >
          <form
            onSubmit={handleCreatePlaylist}
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full sm:max-w-sm rounded-[28px] p-5 space-y-4 fx-sheet-enter"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[17px] font-bold text-[#0D1612]">Playlist Baru</h3>
              <button
                type="button"
                onClick={() => setCreatePlaylistOpen(false)}
                className="w-8 h-8 rounded-full bg-black/6 flex items-center justify-center cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                required
                maxLength={60}
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="Nama playlist (misal: Malam Santai)"
                className="rpg-input w-full h-11 px-4 text-sm outline-none"
              />
              <input
                maxLength={140}
                value={newPlaylistDesc}
                onChange={(e) => setNewPlaylistDesc(e.target.value)}
                placeholder="Deskripsi singkat (opsional)"
                className="rpg-input w-full h-11 px-4 text-sm outline-none"
              />
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCreatePlaylistOpen(false)}
                className="flex-1 h-11 rounded-full bg-black/8 text-sm font-semibold text-[#0D1612] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 h-11 rpg-btn-primary text-sm cursor-pointer"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
