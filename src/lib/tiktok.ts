export interface TikTokShortEntry {
  videoId: string;
  title: string;
  authorHandle: string;
  coverUrl: string;
  watchUrl: string;
  playCount: number;
  width?: number;
  height?: number;
}

export interface TikTokFeedResponse {
  tag: string;
  items: TikTokShortEntry[];
}

export interface TikTokResolveResponse {
  videoId: string;
  title: string;
  authorName: string;
  authorUrl: string;
  thumbnailUrl: string;
  watchUrl: string;
}

export function isValidTikTokId(id?: string | null): boolean {
  return Boolean(id && /^\d{15,22}$/.test(id.trim()));
}

export function isTikTokUrl(rawUrl?: string | null): boolean {
  if (!rawUrl) return false;
  try {
    const u = new URL(rawUrl.trim());
    const h = u.hostname.toLowerCase();
    return (
      h === 'tiktok.com' ||
      h.endsWith('.tiktok.com')
    );
  } catch {
    return false;
  }
}

export function extractTikTokVideoId(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (isValidTikTokId(trimmed)) return trimmed;
  const patterns = [
    /tiktok\.com\/@[^/]+\/video\/(\d{15,22})/i,
    /tiktok\.com\/embed\/v2\/(\d{15,22})/i,
    /tiktok\.com\/player\/v1\/(\d{15,22})/i,
    /tiktok\.com\/v\/(\d{15,22})/i,
    /\/video\/(\d{15,22})/i,
  ];
  for (const re of patterns) {
    const m = trimmed.match(re);
    if (m?.[1] && isValidTikTokId(m[1])) return m[1];
  }
  return null;
}

export function getTikTokPlayerUrl(
  videoId: string,
  options?: { autoplay?: boolean; muted?: boolean; loop?: boolean }
): string {
  if (!isValidTikTokId(videoId)) return '';
  const params = new URLSearchParams({
    music_info: '1',
    description: '1',
    controls: '1',
    autoplay: options?.autoplay ? '1' : '0',
    muted: options?.muted ? '1' : '0',
    loop: options?.loop === false ? '0' : '1',
    rel: '0',
  });
  return `https://www.tiktok.com/player/v1/${videoId}?${params.toString()}`;
}

export function getTikTokWatchUrl(videoId: string, authorHandle?: string): string {
  if (!isValidTikTokId(videoId)) return '';
  const cleanHandle = (authorHandle || '').replace(/^@/, '').replace(/[^a-zA-Z0-9._-]/g, '');
  return cleanHandle
    ? `https://www.tiktok.com/@${cleanHandle}/video/${videoId}`
    : `https://www.tiktok.com/video/${videoId}`;
}
