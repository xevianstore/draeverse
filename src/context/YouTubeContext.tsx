import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from './AuthContext';
import { fetchShortsFeed, fetchYouTubeChannelFeed, searchYouTube } from '../lib/api';
import { db } from '../lib/firebase';
import { TikTokShortEntry } from '../lib/tiktok';
import { sanitizeId, YouTubeChannel } from '../lib/types';
import { YouTubeChannelFeedResponse, YouTubeVideoEntry } from '../lib/youtube';

interface YouTubeContextValue {
  channels: YouTubeChannel[];
  syncedVideos: YouTubeVideoEntry[];
  syncedShorts: YouTubeVideoEntry[];
  tiktokShorts: TikTokShortEntry[];
  loadingChannels: boolean;
  loadingFeeds: boolean;
  loadingDiscoverVideos: boolean;
  loadingDiscoverShorts: boolean;
  activeVideoQuery: string;
  activeShortQuery: string;
  feedErrors: Record<string, string>;
  discoverError: string;
  refreshFeeds: (force?: boolean) => Promise<void>;
  searchVideos: (rawQuery: string, force?: boolean) => Promise<void>;
  searchShorts: (rawTag: string, force?: boolean) => Promise<void>;
  connectChannel: (preview: YouTubeChannelFeedResponse) => Promise<YouTubeChannel>;
  removeChannel: (channel: YouTubeChannel) => Promise<void>;
}

const DEFAULT_VIDEO_QUERY = 'musik hiburan indonesia terbaru';
const DEFAULT_SHORT_TAG = 'indonesia';
const CACHE_TTL_MS = 5 * 60 * 1000;
const DISCOVER_TTL_MS = 10 * 60 * 1000;

const YouTubeContext = createContext<YouTubeContextValue>({
  channels: [],
  syncedVideos: [],
  syncedShorts: [],
  tiktokShorts: [],
  loadingChannels: false,
  loadingFeeds: false,
  loadingDiscoverVideos: false,
  loadingDiscoverShorts: false,
  activeVideoQuery: '',
  activeShortQuery: '',
  feedErrors: {},
  discoverError: '',
  refreshFeeds: async () => {},
  searchVideos: async () => {},
  searchShorts: async () => {},
  connectChannel: async () => {
    throw new Error('MediaContext not ready');
  },
  removeChannel: async () => {},
});

export function YouTubeProvider({ children }: { children: ReactNode }) {
  const { user, profile, isStaff } = useAuth();
  const [channels, setChannels] = useState<YouTubeChannel[]>([]);
  const [loadingChannels, setLoadingChannels] = useState(true);
  const [loadingFeeds, setLoadingFeeds] = useState(false);

  const [channelVideos, setChannelVideos] = useState<YouTubeVideoEntry[]>([]);
  const [channelShorts, setChannelShorts] = useState<YouTubeVideoEntry[]>([]);

  // Live Video discovery (for Video Hub)
  const [discoverVideos, setDiscoverVideos] = useState<YouTubeVideoEntry[]>([]);
  const [loadingDiscoverVideos, setLoadingDiscoverVideos] = useState(true);
  const [activeVideoQuery, setActiveVideoQuery] = useState('');

  // Live TikTok Shorts discovery (for Shorts & Home)
  const [tiktokShorts, setTiktokShorts] = useState<TikTokShortEntry[]>([]);
  const [loadingDiscoverShorts, setLoadingDiscoverShorts] = useState(true);
  const [activeShortQuery, setActiveShortQuery] = useState('');

  const [discoverError, setDiscoverError] = useState('');
  const [feedErrors, setFeedErrors] = useState<Record<string, string>>({});

  const cacheRef = useRef<
    Map<string, { fetchedAt: number; videos: YouTubeVideoEntry[]; shorts: YouTubeVideoEntry[] }>
  >(new Map());
  const videoCacheRef = useRef<
    Map<string, { fetchedAt: number; items: YouTubeVideoEntry[] }>
  >(new Map());
  const shortsCacheRef = useRef<
    Map<string, { fetchedAt: number; items: TikTokShortEntry[] }>
  >(new Map());

  // 1. Optional pinned official channels in Firestore
  useEffect(() => {
    const q = query(collection(db, 'youtubeChannels'), where('isPublic', '==', true), limit(25));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<YouTubeChannel, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setChannels(list);
        setLoadingChannels(false);
      },
      (err) => {
        console.error('Channels load error:', err);
        setLoadingChannels(false);
      }
    );
    return unsub;
  }, []);

  const searchVideos = useCallback(async (rawQuery: string, force = false) => {
    const trimmed = rawQuery.trim().slice(0, 100);
    const effective = trimmed || DEFAULT_VIDEO_QUERY;
    const key = effective.toLowerCase();
    setActiveVideoQuery(trimmed);

    const cached = videoCacheRef.current.get(key);
    if (!force && cached && Date.now() - cached.fetchedAt < DISCOVER_TTL_MS) {
      setDiscoverVideos(cached.items);
      setLoadingDiscoverVideos(false);
      return;
    }

    setLoadingDiscoverVideos(true);
    try {
      const res = await searchYouTube(effective, 'video', 18);
      videoCacheRef.current.set(key, { fetchedAt: Date.now(), items: res.items });
      setDiscoverVideos(res.items);
      setDiscoverError('');
    } catch (err) {
      console.error('Video fetch error:', err);
      setDiscoverError(err instanceof Error ? err.message : 'Gagal memuat video.');
    } finally {
      setLoadingDiscoverVideos(false);
    }
  }, []);

  const searchShorts = useCallback(async (rawTag: string, force = false) => {
    const trimmed = rawTag.trim().slice(0, 40);
    const effective = trimmed || DEFAULT_SHORT_TAG;
    const key = effective.toLowerCase();
    setActiveShortQuery(trimmed);

    const cached = shortsCacheRef.current.get(key);
    if (!force && cached && Date.now() - cached.fetchedAt < DISCOVER_TTL_MS) {
      setTiktokShorts(cached.items);
      setLoadingDiscoverShorts(false);
      return;
    }

    setLoadingDiscoverShorts(true);
    try {
      const res = await fetchShortsFeed(effective, 18);
      shortsCacheRef.current.set(key, { fetchedAt: Date.now(), items: res.items });
      setTiktokShorts(res.items);
      setDiscoverError('');
    } catch (err) {
      console.error('Shorts fetch error:', err);
      setDiscoverError(err instanceof Error ? err.message : 'Gagal memuat Shorts.');
    } finally {
      setLoadingDiscoverShorts(false);
    }
  }, []);

  // Auto-load both Video feed and TikTok Shorts feed immediately on mount
  useEffect(() => {
    void searchVideos('', false);
    void searchShorts('', false);
  }, [searchVideos, searchShorts]);

  const rebuildAggregates = useCallback((channelList: YouTubeChannel[]) => {
    const vidMap = new Map<string, YouTubeVideoEntry>();
    const shortMap = new Map<string, YouTubeVideoEntry>();
    for (const ch of channelList) {
      const cached = cacheRef.current.get(ch.id);
      if (!cached) continue;
      for (const v of cached.videos) {
        if (!vidMap.has(v.videoId)) {
          vidMap.set(v.videoId, { ...v, channelTitle: v.channelTitle || ch.channelTitle });
        }
      }
      for (const s of cached.shorts) {
        if (!shortMap.has(s.videoId)) {
          shortMap.set(s.videoId, { ...s, channelTitle: s.channelTitle || ch.channelTitle });
        }
      }
    }
    const sortNewest = (a: YouTubeVideoEntry, b: YouTubeVideoEntry) =>
      new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();

    setChannelVideos(Array.from(vidMap.values()).sort(sortNewest));
    setChannelShorts(Array.from(shortMap.values()).sort(sortNewest));
  }, []);

  const syncChannels = useCallback(
    async (channelList: YouTubeChannel[], force = false) => {
      if (channelList.length === 0) {
        setChannelVideos([]);
        setChannelShorts([]);
        setFeedErrors({});
        return;
      }
      const now = Date.now();
      const stale = channelList.filter((ch) => {
        if (force) return true;
        const cached = cacheRef.current.get(ch.id);
        return !cached || now - cached.fetchedAt > CACHE_TTL_MS;
      });
      if (stale.length === 0) {
        rebuildAggregates(channelList);
        return;
      }

      setLoadingFeeds(true);
      const nextErrors: Record<string, string> = {};
      await Promise.allSettled(
        stale.map(async (ch) => {
          try {
            const lookup = ch.playlistId
              ? `https://www.youtube.com/playlist?list=${ch.playlistId}`
              : ch.channelUrl || ch.channelId;
            const feed = await fetchYouTubeChannelFeed(lookup);
            cacheRef.current.set(ch.id, {
              fetchedAt: Date.now(),
              videos: feed.videos || [],
              shorts: feed.shorts || [],
            });
          } catch (err) {
            nextErrors[ch.id] =
              err instanceof Error ? err.message : 'Gagal menyinkronkan channel.';
          }
        })
      );
      setFeedErrors((prev) => {
        const merged = { ...prev };
        for (const ch of stale) {
          if (nextErrors[ch.id]) merged[ch.id] = nextErrors[ch.id];
          else delete merged[ch.id];
        }
        return merged;
      });
      rebuildAggregates(channelList);
      setLoadingFeeds(false);
    },
    [rebuildAggregates]
  );

  useEffect(() => {
    void syncChannels(channels, false);
  }, [channels, syncChannels]);

  const refreshFeeds = useCallback(
    async (force = true) => {
      await Promise.all([
        syncChannels(channels, force),
        searchVideos(activeVideoQuery, force),
        searchShorts(activeShortQuery, force),
      ]);
    },
    [channels, syncChannels, searchVideos, searchShorts, activeVideoQuery, activeShortQuery]
  );

  const syncedVideos = useMemo(() => {
    const map = new Map<string, YouTubeVideoEntry>();
    if (activeVideoQuery.trim()) {
      for (const v of discoverVideos) if (!map.has(v.videoId)) map.set(v.videoId, v);
      for (const v of channelVideos) if (!map.has(v.videoId)) map.set(v.videoId, v);
    } else {
      for (const v of channelVideos) if (!map.has(v.videoId)) map.set(v.videoId, v);
      for (const v of discoverVideos) if (!map.has(v.videoId)) map.set(v.videoId, v);
    }
    return Array.from(map.values());
  }, [channelVideos, discoverVideos, activeVideoQuery]);

  const connectChannel = useCallback(
    async (preview: YouTubeChannelFeedResponse): Promise<YouTubeChannel> => {
      if (!user) throw new Error('Silakan masuk dengan Google terlebih dahulu.');
      const docId = sanitizeId(
        preview.playlistId ? `pl_${preview.playlistId}` : preview.channelId
      );
      const existing = channels.find((c) => c.id === docId);
      if (existing) {
        cacheRef.current.set(docId, {
          fetchedAt: Date.now(),
          videos: preview.videos || [],
          shorts: preview.shorts || [],
        });
        rebuildAggregates(channels);
        return existing;
      }

      const payload: Record<string, unknown> = {
        channelId: preview.channelId.slice(0, 128),
        channelTitle: (preview.channelTitle || 'Channel Resmi').slice(0, 120),
        channelUrl: preview.channelUrl.slice(0, 500),
        addedByUid: user.uid,
        addedByName: (profile?.displayName || user.displayName || 'Anggota').slice(0, 80),
        isPublic: true,
        createdAt: serverTimestamp(),
      };
      if (preview.handle) payload.handle = preview.handle.slice(0, 80);
      if (preview.avatarUrl) payload.avatarUrl = preview.avatarUrl.slice(0, 600);
      if (preview.playlistId) payload.playlistId = preview.playlistId.slice(0, 128);

      await setDoc(doc(db, 'youtubeChannels', docId), payload);
      cacheRef.current.set(docId, {
        fetchedAt: Date.now(),
        videos: preview.videos || [],
        shorts: preview.shorts || [],
      });

      return {
        id: docId,
        channelId: preview.channelId,
        channelTitle: preview.channelTitle || 'Channel Resmi',
        handle: preview.handle || undefined,
        channelUrl: preview.channelUrl,
        avatarUrl: preview.avatarUrl || undefined,
        playlistId: preview.playlistId || undefined,
        addedByUid: user.uid,
        addedByName: (profile?.displayName || user.displayName || 'Anggota').slice(0, 80),
        isPublic: true,
      };
    },
    [user, profile, channels, rebuildAggregates]
  );

  const removeChannel = useCallback(
    async (channel: YouTubeChannel) => {
      if (!user) return;
      if (!isStaff && user.uid !== channel.addedByUid) return;
      await deleteDoc(doc(db, 'youtubeChannels', channel.id));
      cacheRef.current.delete(channel.id);
      const next = channels.filter((c) => c.id !== channel.id);
      setChannels(next);
      rebuildAggregates(next);
    },
    [user, isStaff, channels, rebuildAggregates]
  );

  return (
    <YouTubeContext.Provider
      value={{
        channels,
        syncedVideos,
        syncedShorts: channelShorts,
        tiktokShorts,
        loadingChannels,
        loadingFeeds,
        loadingDiscoverVideos,
        loadingDiscoverShorts,
        activeVideoQuery,
        activeShortQuery,
        feedErrors,
        discoverError,
        refreshFeeds,
        searchVideos,
        searchShorts,
        connectChannel,
        removeChannel,
      }}
    >
      {children}
    </YouTubeContext.Provider>
  );
}

export function useYouTube() {
  return useContext(YouTubeContext);
}
