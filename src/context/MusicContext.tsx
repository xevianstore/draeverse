import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { searchMusic } from '../lib/api';
import { MusicPlaylist, MusicTrack, PlaybackRate, RepeatMode } from '../lib/music';

interface MusicContextValue {
  tracks: MusicTrack[];
  loadingTracks: boolean;
  searchError: string;
  activeQuery: string;
  queue: MusicTrack[];
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  playbackRate: PlaybackRate;
  sleepTimerEndsAt: number | null;
  favorites: MusicTrack[];
  recentlyPlayed: MusicTrack[];
  playlists: MusicPlaylist[];
  isFavorite: (videoId?: string) => boolean;
  searchTracks: (q: string, force?: boolean) => Promise<void>;
  playTrack: (track: MusicTrack, customQueue?: MusicTrack[]) => void;
  playQueueShuffled: (list: MusicTrack[]) => void;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (sec: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setPlaybackRate: (rate: PlaybackRate) => void;
  setSleepTimer: (minutes: number | null) => void;
  playNextInQueue: (track: MusicTrack) => void;
  addToQueue: (track: MusicTrack) => void;
  removeFromQueue: (videoId: string) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  clearUpcomingQueue: () => void;
  toggleFavorite: (track: MusicTrack) => boolean;
  createPlaylist: (name: string, description?: string) => MusicPlaylist | null;
  deletePlaylist: (id: string) => void;
  renamePlaylist: (id: string, name: string) => void;
  addTrackToPlaylist: (playlistId: string, track: MusicTrack) => boolean;
  removeTrackFromPlaylist: (playlistId: string, videoId: string) => void;
  closePlayer: () => void;
}

const MusicContext = createContext<MusicContextValue>({
  tracks: [],
  loadingTracks: false,
  searchError: '',
  activeQuery: '',
  queue: [],
  currentTrack: null,
  isPlaying: false,
  isBuffering: false,
  currentTime: 0,
  duration: 0,
  volume: 80,
  shuffle: false,
  repeatMode: 'off',
  playbackRate: 1,
  sleepTimerEndsAt: null,
  favorites: [],
  recentlyPlayed: [],
  playlists: [],
  isFavorite: () => false,
  searchTracks: async () => {},
  playTrack: () => {},
  playQueueShuffled: () => {},
  togglePlay: () => {},
  nextTrack: () => {},
  prevTrack: () => {},
  seekTo: () => {},
  setVolume: () => {},
  toggleMute: () => {},
  toggleShuffle: () => {},
  cycleRepeat: () => {},
  setPlaybackRate: () => {},
  setSleepTimer: () => {},
  playNextInQueue: () => {},
  addToQueue: () => {},
  removeFromQueue: () => {},
  moveQueueItem: () => {},
  clearUpcomingQueue: () => {},
  toggleFavorite: () => false,
  createPlaylist: () => null,
  deletePlaylist: () => {},
  renamePlaylist: () => {},
  addTrackToPlaylist: () => false,
  removeTrackFromPlaylist: () => {},
  closePlayer: () => {},
});

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          height?: string | number;
          width?: string | number;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
            onError?: () => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  loadVideoById: (id: string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  setPlaybackRate: (rate: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  destroy: () => void;
}

let ytApiPromise: Promise<void> | null = null;
function loadAudioEngine(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise<void>((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    const existing = document.querySelector('script[data-audio-engine="1"]');
    if (!existing) {
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      s.dataset.audioEngine = '1';
      document.head.appendChild(s);
    }
  });
  return ytApiPromise;
}

const DEFAULT_MUSIC_QUERY = 'pop indonesia terbaru';
const CACHE_TTL_MS = 10 * 60 * 1000;

const STORAGE_KEYS = {
  favorites: 'draeverse_music_favorites_v1',
  recent: 'draeverse_music_recent_v1',
  playlists: 'draeverse_music_playlists_v1',
  volume: 'draeverse_music_volume_v1',
} as const;

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

export function MusicProvider({ children }: { children: ReactNode }) {
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(true);
  const [searchError, setSearchError] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [queue, setQueue] = useState<MusicTrack[]>([]);
  const [currentTrack, setCurrentTrack] = useState<MusicTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState<number>(() => {
    const saved = readStorage<number>(STORAGE_KEYS.volume, 80);
    return Number.isFinite(saved) ? Math.min(100, Math.max(0, saved)) : 80;
  });
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [playbackRate, setPlaybackRateState] = useState<PlaybackRate>(1);
  const [sleepTimerEndsAt, setSleepTimerEndsAt] = useState<number | null>(null);

  const [favorites, setFavorites] = useState<MusicTrack[]>(() =>
    readStorage<MusicTrack[]>(STORAGE_KEYS.favorites, [])
  );
  const [recentlyPlayed, setRecentlyPlayed] = useState<MusicTrack[]>(() =>
    readStorage<MusicTrack[]>(STORAGE_KEYS.recent, [])
  );
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>(() =>
    readStorage<MusicPlaylist[]>(STORAGE_KEYS.playlists, [])
  );

  const lastNonZeroVolumeRef = useRef<number>(volume > 0 ? volume : 80);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const playerReadyRef = useRef(false);
  const pendingTrackIdRef = useRef<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cacheRef = useRef<Map<string, { fetchedAt: number; items: MusicTrack[] }>>(new Map());
  const stateRef = useRef({ queue, currentTrack, shuffle, repeatMode, volume, playbackRate });
  stateRef.current = { queue, currentTrack, shuffle, repeatMode, volume, playbackRate };

  // Persist user library locally
  useEffect(() => {
    writeStorage(STORAGE_KEYS.favorites, favorites);
  }, [favorites]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.recent, recentlyPlayed);
  }, [recentlyPlayed]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.playlists, playlists);
  }, [playlists]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.volume, volume);
    if (volume > 0) lastNonZeroVolumeRef.current = volume;
  }, [volume]);

  const recordRecent = useCallback((track: MusicTrack) => {
    setRecentlyPlayed((prev) => {
      const next = [track, ...prev.filter((t) => t.videoId !== track.videoId)];
      return next.slice(0, 20);
    });
  }, []);

  const searchTracks = useCallback(async (rawQuery: string, force = false) => {
    const trimmed = rawQuery.trim().slice(0, 100);
    const effective = trimmed || DEFAULT_MUSIC_QUERY;
    const key = effective.toLowerCase();
    setActiveQuery(trimmed);

    const cached = cacheRef.current.get(key);
    if (!force && cached && cached.items.length > 0 && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      setTracks(cached.items);
      setLoadingTracks(false);
      return;
    }

    setLoadingTracks(true);
    try {
      const res = await searchMusic(effective, 24);
      if (res.items.length > 0) {
        cacheRef.current.set(key, { fetchedAt: Date.now(), items: res.items });
      }
      setTracks(res.items);
      setSearchError(res.items.length > 0 ? '' : 'Tidak ada lagu ditemukan untuk kata kunci ini.');
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Gagal memuat daftar musik.');
    } finally {
      setLoadingTracks(false);
    }
  }, []);

  useEffect(() => {
    void searchTracks('', false);
  }, [searchTracks]);

  const loadVideoIntoPlayer = useCallback(
    (videoId: string) => {
      if (playerReadyRef.current && playerRef.current) {
        try {
          playerRef.current.loadVideoById(videoId, 0);
          playerRef.current.setVolume(stateRef.current.volume);
          playerRef.current.setPlaybackRate?.(stateRef.current.playbackRate);
          playerRef.current.playVideo();
        } catch {
          // ignore transient player error
        }
        return;
      }
      pendingTrackIdRef.current = videoId;
      void loadAudioEngine().then(() => {
        if (!containerRef.current || playerRef.current || !window.YT?.Player) return;
        const mount = document.createElement('div');
        containerRef.current.innerHTML = '';
        containerRef.current.appendChild(mount);
        playerRef.current = new window.YT.Player(mount, {
          height: '1',
          width: '1',
          videoId: pendingTrackIdRef.current || videoId,
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            fs: 0,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
          },
          events: {
            onReady: (e) => {
              playerReadyRef.current = true;
              e.target.setVolume(stateRef.current.volume);
              e.target.setPlaybackRate?.(stateRef.current.playbackRate);
              if (pendingTrackIdRef.current) {
                e.target.loadVideoById(pendingTrackIdRef.current, 0);
                pendingTrackIdRef.current = null;
              }
              e.target.playVideo();
            },
            onStateChange: (e) => {
              const st = window.YT?.PlayerState;
              if (!st) return;
              if (e.data === st.PLAYING) {
                setIsPlaying(true);
                setIsBuffering(false);
                const d = e.target.getDuration?.() || 0;
                if (d > 0) setDuration(d);
              } else if (e.data === st.PAUSED) {
                setIsPlaying(false);
                setIsBuffering(false);
              } else if (e.data === st.BUFFERING) {
                setIsBuffering(true);
              } else if (e.data === st.ENDED) {
                const cur = stateRef.current;
                if (cur.repeatMode === 'one' && cur.currentTrack) {
                  e.target.seekTo(0, true);
                  e.target.playVideo();
                } else if (cur.queue.length > 0 && cur.currentTrack) {
                  const idx = cur.queue.findIndex((t) => t.videoId === cur.currentTrack?.videoId);
                  let nextIdx = idx + 1;
                  if (cur.shuffle && cur.queue.length > 1) {
                    do {
                      nextIdx = Math.floor(Math.random() * cur.queue.length);
                    } while (nextIdx === idx);
                  } else if (nextIdx >= cur.queue.length) {
                    if (cur.repeatMode === 'all') {
                      nextIdx = 0;
                    } else {
                      setIsPlaying(false);
                      return;
                    }
                  }
                  const next = cur.queue[nextIdx];
                  if (next) {
                    setCurrentTrack(next);
                    recordRecent(next);
                    setCurrentTime(0);
                    setDuration(next.durationSec || 0);
                    setIsBuffering(true);
                    e.target.loadVideoById(next.videoId, 0);
                    e.target.setPlaybackRate?.(cur.playbackRate);
                    e.target.playVideo();
                  }
                } else {
                  setIsPlaying(false);
                }
              }
            },
            onError: () => {
              setIsBuffering(false);
              const cur = stateRef.current;
              if (cur.queue.length > 1 && cur.currentTrack) {
                const idx = cur.queue.findIndex((t) => t.videoId === cur.currentTrack?.videoId);
                const next = cur.queue[(idx + 1) % cur.queue.length];
                if (next && next.videoId !== cur.currentTrack.videoId) {
                  setCurrentTrack(next);
                  recordRecent(next);
                  setCurrentTime(0);
                  setDuration(next.durationSec || 0);
                  try {
                    playerRef.current?.loadVideoById(next.videoId, 0);
                  } catch {
                    // ignore
                  }
                }
              }
            },
          },
        });
      });
    },
    [recordRecent]
  );

  // Poll playback progress while playing
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      const p = playerRef.current;
      if (!p || !playerReadyRef.current) return;
      try {
        const t = p.getCurrentTime?.() || 0;
        const d = p.getDuration?.() || 0;
        if (Number.isFinite(t)) setCurrentTime(t);
        if (Number.isFinite(d) && d > 0) setDuration(d);
      } catch {
        // ignore
      }
    }, 450);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  // Sleep timer countdown enforcement
  useEffect(() => {
    if (!sleepTimerEndsAt) return;
    const remainingMs = Math.max(0, sleepTimerEndsAt - Date.now());
    const timeout = window.setTimeout(() => {
      setSleepTimerEndsAt(null);
      try {
        playerRef.current?.pauseVideo();
      } catch {
        // ignore
      }
      setIsPlaying(false);
    }, remainingMs);
    return () => window.clearTimeout(timeout);
  }, [sleepTimerEndsAt]);

  const playTrack = useCallback(
    (track: MusicTrack, customQueue?: MusicTrack[]) => {
      if (customQueue && customQueue.length > 0) {
        setQueue(customQueue);
      } else {
        setQueue((prev) => {
          if (prev.some((t) => t.videoId === track.videoId)) return prev;
          if (prev.length > 0) return [track, ...prev];
          return tracks.length > 0 ? tracks : [track];
        });
      }
      setCurrentTrack(track);
      recordRecent(track);
      setCurrentTime(0);
      setDuration(track.durationSec || 0);
      setIsBuffering(true);
      setIsPlaying(true);
      loadVideoIntoPlayer(track.videoId);
    },
    [tracks, loadVideoIntoPlayer, recordRecent]
  );

  const playQueueShuffled = useCallback(
    (list: MusicTrack[]) => {
      if (list.length === 0) return;
      const copy = [...list];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      setShuffle(true);
      playTrack(copy[0], copy);
    },
    [playTrack]
  );

  const togglePlay = useCallback(() => {
    if (!currentTrack) {
      if (tracks.length > 0) playTrack(tracks[0], tracks);
      return;
    }
    const p = playerRef.current;
    if (!p || !playerReadyRef.current) {
      loadVideoIntoPlayer(currentTrack.videoId);
      return;
    }
    try {
      if (isPlaying) {
        p.pauseVideo();
        setIsPlaying(false);
      } else {
        p.playVideo();
        setIsPlaying(true);
      }
    } catch {
      // ignore
    }
  }, [currentTrack, tracks, isPlaying, playTrack, loadVideoIntoPlayer]);

  const nextTrack = useCallback(() => {
    const list = queue.length > 0 ? queue : tracks;
    if (list.length === 0) return;
    if (!currentTrack) {
      playTrack(list[0], list);
      return;
    }
    const idx = list.findIndex((t) => t.videoId === currentTrack.videoId);
    let nextIdx = (idx + 1) % list.length;
    if (shuffle && list.length > 1) {
      do {
        nextIdx = Math.floor(Math.random() * list.length);
      } while (nextIdx === idx);
    }
    playTrack(list[nextIdx], list);
  }, [queue, tracks, currentTrack, shuffle, playTrack]);

  const prevTrack = useCallback(() => {
    if (currentTime > 4) {
      try {
        playerRef.current?.seekTo(0, true);
        setCurrentTime(0);
      } catch {
        // ignore
      }
      return;
    }
    const list = queue.length > 0 ? queue : tracks;
    if (list.length === 0) return;
    const idx = list.findIndex((t) => t.videoId === currentTrack?.videoId);
    const prevIdx = idx <= 0 ? list.length - 1 : idx - 1;
    playTrack(list[prevIdx], list);
  }, [queue, tracks, currentTrack, currentTime, playTrack]);

  const seekTo = useCallback((sec: number) => {
    const clamped = Math.max(0, sec);
    setCurrentTime(clamped);
    try {
      playerRef.current?.seekTo(clamped, true);
    } catch {
      // ignore
    }
  }, []);

  const setVolume = useCallback((vol: number) => {
    const v = Math.min(100, Math.max(0, Math.round(vol)));
    setVolumeState(v);
    try {
      playerRef.current?.setVolume(v);
    } catch {
      // ignore
    }
  }, []);

  const toggleMute = useCallback(() => {
    if (volume > 0) {
      lastNonZeroVolumeRef.current = volume;
      setVolume(0);
    } else {
      setVolume(lastNonZeroVolumeRef.current || 80);
    }
  }, [volume, setVolume]);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  const setPlaybackRate = useCallback((rate: PlaybackRate) => {
    setPlaybackRateState(rate);
    try {
      playerRef.current?.setPlaybackRate?.(rate);
    } catch {
      // ignore
    }
  }, []);

  const setSleepTimer = useCallback((minutes: number | null) => {
    if (!minutes || minutes <= 0) {
      setSleepTimerEndsAt(null);
      return;
    }
    setSleepTimerEndsAt(Date.now() + minutes * 60 * 1000);
  }, []);

  const playNextInQueue = useCallback(
    (track: MusicTrack) => {
      setQueue((prev) => {
        const cleaned = prev.filter((t) => t.videoId !== track.videoId);
        if (!currentTrack) return [track, ...cleaned];
        const curIdx = cleaned.findIndex((t) => t.videoId === currentTrack.videoId);
        if (curIdx === -1) return [currentTrack, track, ...cleaned];
        const next = [...cleaned];
        next.splice(curIdx + 1, 0, track);
        return next;
      });
    },
    [currentTrack]
  );

  const addToQueue = useCallback(
    (track: MusicTrack) => {
      setQueue((prev) => {
        const base = prev.length > 0 ? prev : currentTrack ? [currentTrack] : [];
        if (base.some((t) => t.videoId === track.videoId)) return base;
        return [...base, track];
      });
    },
    [currentTrack]
  );

  const removeFromQueue = useCallback((videoId: string) => {
    setQueue((prev) => prev.filter((t) => t.videoId !== videoId));
  }, []);

  const moveQueueItem = useCallback((fromIndex: number, toIndex: number) => {
    setQueue((prev) => {
      if (fromIndex < 0 || toIndex < 0 || fromIndex >= prev.length || toIndex >= prev.length) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }, []);

  const clearUpcomingQueue = useCallback(() => {
    setQueue((prev) => {
      if (!currentTrack) return [];
      const curIdx = prev.findIndex((t) => t.videoId === currentTrack.videoId);
      if (curIdx === -1) return [currentTrack];
      return prev.slice(0, curIdx + 1);
    });
  }, [currentTrack]);

  const isFavorite = useCallback(
    (videoId?: string) => Boolean(videoId && favorites.some((t) => t.videoId === videoId)),
    [favorites]
  );

  const toggleFavorite = useCallback((track: MusicTrack) => {
    let added = false;
    setFavorites((prev) => {
      const exists = prev.some((t) => t.videoId === track.videoId);
      if (exists) {
        added = false;
        return prev.filter((t) => t.videoId !== track.videoId);
      }
      added = true;
      return [track, ...prev];
    });
    return added;
  }, []);

  const createPlaylist = useCallback((rawName: string, rawDesc?: string): MusicPlaylist | null => {
    const name = rawName.trim().slice(0, 60);
    if (!name) return null;
    const now = Date.now();
    const created: MusicPlaylist = {
      id: `pl_${now}_${Math.random().toString(36).slice(2, 7)}`,
      name,
      description: rawDesc?.trim().slice(0, 140) || undefined,
      tracks: [],
      createdAt: now,
      updatedAt: now,
    };
    setPlaylists((prev) => [created, ...prev]);
    return created;
  }, []);

  const deletePlaylist = useCallback((id: string) => {
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const renamePlaylist = useCallback((id: string, rawName: string) => {
    const name = rawName.trim().slice(0, 60);
    if (!name) return;
    setPlaylists((prev) =>
      prev.map((p) => (p.id === id ? { ...p, name, updatedAt: Date.now() } : p))
    );
  }, []);

  const addTrackToPlaylist = useCallback((playlistId: string, track: MusicTrack): boolean => {
    let added = false;
    setPlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== playlistId) return p;
        if (p.tracks.some((t) => t.videoId === track.videoId)) return p;
        added = true;
        return {
          ...p,
          tracks: [...p.tracks, track],
          updatedAt: Date.now(),
        };
      })
    );
    return added;
  }, []);

  const removeTrackFromPlaylist = useCallback((playlistId: string, videoId: string) => {
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === playlistId
          ? {
              ...p,
              tracks: p.tracks.filter((t) => t.videoId !== videoId),
              updatedAt: Date.now(),
            }
          : p
      )
    );
  }, []);

  const closePlayer = useCallback(() => {
    try {
      playerRef.current?.pauseVideo();
    } catch {
      // ignore
    }
    setCurrentTrack(null);
    setIsPlaying(false);
    setIsBuffering(false);
    setCurrentTime(0);
    setSleepTimerEndsAt(null);
  }, []);

  // Wire OS lock-screen / headphone Media Session controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentTrack) {
      return;
    }
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || 'DRAEVERSE Musik',
        artwork: currentTrack.thumbnailUrl
          ? [{ src: currentTrack.thumbnailUrl, sizes: '512x512', type: 'image/jpeg' }]
          : [],
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', togglePlay);
      navigator.mediaSession.setActionHandler('pause', togglePlay);
      navigator.mediaSession.setActionHandler('nexttrack', nextTrack);
      navigator.mediaSession.setActionHandler('previoustrack', prevTrack);
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') seekTo(details.seekTime);
      });
    } catch {
      // ignore browsers with partial MediaSession support
    }
  }, [currentTrack, isPlaying, togglePlay, nextTrack, prevTrack, seekTo]);

  return (
    <MusicContext.Provider
      value={{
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
        toggleShuffle: () => setShuffle((s) => !s),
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
        renamePlaylist,
        addTrackToPlaylist,
        removeTrackFromPlaylist,
        closePlayer,
      }}
    >
      {children}
      {/* Single persistent hidden audio host so music plays seamlessly across tabs */}
      <div
        ref={containerRef}
        aria-hidden="true"
        className="fixed -left-[9999px] -top-[9999px] w-px h-px overflow-hidden pointer-events-none"
      />
    </MusicContext.Provider>
  );
}

export function useMusic() {
  return useContext(MusicContext);
}
