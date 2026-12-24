export interface YouTubeChannelRef {
  kind: 'channelId' | 'handle' | 'playlistId' | 'custom';
  value: string;
  originalUrl: string;
}

export interface YouTubeVideoEntry {
  videoId: string;
  title: string;
  description: string;
  publishedAt: string;
  thumbnailUrl: string;
  watchUrl: string;
  isShort: boolean;
  channelId: string;
  channelTitle: string;
  durationText?: string;
  viewsText?: string;
  publishedText?: string;
}

export interface YouTubeSearchResponse {
  query: string;
  type: 'video' | 'short';
  items: YouTubeVideoEntry[];
}

export interface YouTubeChannelFeedResponse {
  channelId: string;
  channelTitle: string;
  handle: string;
  channelUrl: string;
  avatarUrl: string;
  playlistId?: string;
  videos: YouTubeVideoEntry[];
  shorts: YouTubeVideoEntry[];
}

export interface YouTubeOEmbedResponse {
  videoId: string;
  title: string;
  authorName: string;
  authorUrl: string;
  thumbnailUrl: string;
  isShort: boolean;
}

export function isValidYouTubeId(id?: string | null): boolean {
  return Boolean(id && /^[a-zA-Z0-9_-]{11}$/.test(id));
}

export function extractYouTubeId(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (isValidYouTubeId(trimmed)) return trimmed;
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=)([a-zA-Z0-9_-]{11})/,
    /(?:youtube-nocookie\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/,
  ];
  for (const re of patterns) {
    const match = trimmed.match(re);
    if (match?.[1]) return match[1];
  }
  return null;
}

export function isYouTubeShortUrl(rawUrl?: string | null): boolean {
  if (!rawUrl) return false;
  return /youtube\.com\/shorts\/[a-zA-Z0-9_-]{11}/i.test(rawUrl.trim());
}

export function extractYouTubeChannelRef(rawInput?: string | null): YouTubeChannelRef | null {
  if (!rawInput) return null;
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Bare channel ID
  if (/^UC[a-zA-Z0-9_-]{20,28}$/.test(trimmed)) {
    return {
      kind: 'channelId',
      value: trimmed,
      originalUrl: `https://www.youtube.com/channel/${trimmed}`,
    };
  }

  // Bare @handle
  if (/^@[a-zA-Z0-9._-]{2,60}$/.test(trimmed)) {
    return {
      kind: 'handle',
      value: trimmed,
      originalUrl: `https://www.youtube.com/${trimmed}`,
    };
  }

  let parsed: URL;
  try {
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(normalized);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(host)) {
    return null;
  }

  // Playlist URL
  const listId = parsed.searchParams.get('list');
  if (listId && /^[a-zA-Z0-9_-]{10,60}$/.test(listId) && parsed.pathname.includes('/playlist')) {
    return {
      kind: 'playlistId',
      value: listId,
      originalUrl: `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`,
    };
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length === 0) return null;

  if (segments[0] === 'channel' && segments[1] && /^UC[a-zA-Z0-9_-]{20,28}$/.test(segments[1])) {
    return {
      kind: 'channelId',
      value: segments[1],
      originalUrl: `https://www.youtube.com/channel/${segments[1]}`,
    };
  }

  if (segments[0].startsWith('@') && /^@[a-zA-Z0-9._-]{2,60}$/.test(segments[0])) {
    return {
      kind: 'handle',
      value: segments[0],
      originalUrl: `https://www.youtube.com/${segments[0]}`,
    };
  }

  if ((segments[0] === 'c' || segments[0] === 'user') && segments[1]) {
    const slug = segments[1].replace(/[^a-zA-Z0-9._-]/g, '');
    if (slug.length >= 2) {
      return {
        kind: 'custom',
        value: `${segments[0]}/${slug}`,
        originalUrl: `https://www.youtube.com/${segments[0]}/${slug}`,
      };
    }
  }

  // Handle plain youtube.com/HandleName
  if (
    segments.length === 1 &&
    !['watch', 'shorts', 'live', 'playlist', 'results', 'feed', 'embed'].includes(segments[0].toLowerCase()) &&
    /^[a-zA-Z0-9._-]{2,60}$/.test(segments[0])
  ) {
    return {
      kind: 'handle',
      value: `@${segments[0]}`,
      originalUrl: `https://www.youtube.com/@${segments[0]}`,
    };
  }

  return null;
}

export function getYouTubeThumb(videoId: string, quality: 'hqdefault' | 'mqdefault' | 'sddefault' | 'maxresdefault' = 'hqdefault'): string {
  if (!isValidYouTubeId(videoId)) return '';
  return `https://i.ytimg.com/vi/${videoId}/${quality}.jpg`;
}

export function getYouTubeWatchUrl(videoId: string, isShort = false): string {
  if (!isValidYouTubeId(videoId)) return '';
  return isShort
    ? `https://www.youtube.com/shorts/${videoId}`
    : `https://www.youtube.com/watch?v=${videoId}`;
}

export function getYouTubeEmbedUrl(
  videoId: string,
  options?: {
    autoplay?: boolean;
    mute?: boolean;
    loop?: boolean;
    controls?: boolean;
  }
): string {
  if (!isValidYouTubeId(videoId)) return '';
  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
    autoplay: options?.autoplay ? '1' : '0',
    mute: options?.mute ? '1' : '0',
    controls: options?.controls === false ? '0' : '1',
  });
  if (options?.loop) {
    params.set('loop', '1');
    params.set('playlist', videoId);
  }
  return `https://www.youtube.com/embed/${videoId}?${params.toString()}`;
}
