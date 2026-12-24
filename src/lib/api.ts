import { auth } from './firebase';
import {
  extractYouTubeId,
  getYouTubeThumb,
  isYouTubeShortUrl,
  YouTubeChannelFeedResponse,
  YouTubeOEmbedResponse,
  YouTubeSearchResponse,
} from './youtube';
import { TikTokFeedResponse, TikTokResolveResponse } from './tiktok';
import { MusicSearchResponse } from './music';

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '').replace(/\/+$/, '');

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export interface LiveKitStatus {
  configured: boolean;
  url: string | null;
  source: 'env' | 'admin' | 'none';
  maxLiveParticipants: number;
  maxShortDurationSec: number;
}

export interface AdminLiveKitConfig {
  configured: boolean;
  url: string;
  apiKeyPreview: string;
  hasSecret: boolean;
  source: 'env' | 'admin' | 'none';
  maxLiveParticipants: number;
  maxShortDurationSec: number;
}

async function getAuthHeaders(forceRefresh = false): Promise<HeadersInit> {
  const user = auth.currentUser;
  if (!user) throw new Error('Silakan masuk dengan Google terlebih dahulu.');
  const token = await user.getIdToken(forceRefresh);
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function fetchWithAuth(url: string, init: RequestInit = {}): Promise<Response> {
  const target = apiUrl(url);
  const headers = await getAuthHeaders(false);
  let res = await fetch(target, {
    ...init,
    headers: { ...headers, ...(init.headers || {}) },
  });

  // Auto-retry once with a force-refreshed Firebase ID token if token expired/invalid
  if (res.status === 401 && auth.currentUser) {
    const freshHeaders = await getAuthHeaders(true);
    res = await fetch(target, {
      ...init,
      headers: { ...freshHeaders, ...(init.headers || {}) },
    });
  }

  return res;
}

async function readJsonSafe<T>(res: Response): Promise<T & { error?: string; message?: string }> {
  if (res.status === 405) {
    return {
      error: 'METHOD_NOT_ALLOWED',
      message:
        'Backend API (/api/*) tidak berjalan di hosting statis ini (misalnya Netlify). Pastikan netlify.toml dan netlify/functions/api.ts sudah ter-deploy.',
    } as T & { error?: string; message?: string };
  }
  const text = await res.text();
  try {
    const parsed = (text ? JSON.parse(text) : {}) as T & {
      error?: string;
      message?: string;
      errorMessage?: string;
      errorType?: string;
    };
    if (!res.ok && !parsed.message) {
      const detail = parsed.errorMessage || parsed.errorType || parsed.error;
      parsed.message = detail
        ? `${detail} (HTTP ${res.status})`
        : `Server mengembalikan error HTTP ${res.status}.`;
    }
    return parsed;
  } catch {
    const trimmed = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
    return {
      message: trimmed
        ? `${trimmed} (HTTP ${res.status})`
        : `Respons server kosong (HTTP ${res.status}).`,
    } as T & { error?: string; message?: string };
  }
}

export async function fetchLiveKitStatus(): Promise<LiveKitStatus> {
  const res = await fetch(apiUrl('/api/livekit/status'));
  if (!res.ok) throw new Error('Tidak dapat mengecek status LiveKit.');
  return (await readJsonSafe<LiveKitStatus>(res)) as LiveKitStatus;
}

export async function requestLiveKitToken(payload: {
  roomName: string;
  displayName: string;
  role: 'host' | 'guest' | 'viewer';
}): Promise<{ token: string; serverUrl: string; role: string }> {
  const res = await fetchWithAuth('/api/livekit/token', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const data = await readJsonSafe<{ token: string; serverUrl: string; role: string }>(res);
  if (!res.ok) {
    const err = new Error(data.message || 'Gagal terhubung ke LiveKit.');
    (err as Error & { code?: string }).code = data.error;
    throw err;
  }
  return data;
}

export async function kickLiveKitParticipant(roomName: string, targetIdentity: string): Promise<void> {
  const res = await fetchWithAuth('/api/livekit/kick', {
    method: 'POST',
    body: JSON.stringify({ roomName, targetIdentity }),
  });
  if (!res.ok) {
    const data = await readJsonSafe(res);
    throw new Error(data.message || 'Gagal mengeluarkan peserta dari ruang.');
  }
}

export async function endLiveKitRoom(roomName: string): Promise<void> {
  await fetchWithAuth('/api/livekit/end', {
    method: 'POST',
    body: JSON.stringify({ roomName }),
  });
}

export async function fetchAdminLiveKitConfig(): Promise<AdminLiveKitConfig> {
  const res = await fetchWithAuth('/api/admin/livekit');
  const data = await readJsonSafe<AdminLiveKitConfig>(res);
  if (!res.ok) throw new Error(data.message || 'Gagal memuat pengaturan LiveKit.');
  return data;
}

export async function saveAdminLiveKitConfig(payload: {
  url?: string;
  apiKey?: string;
  apiSecret?: string;
  maxLiveParticipants?: number;
  maxShortDurationSec?: number;
  clearCredentials?: boolean;
}): Promise<{ ok: boolean; configured?: boolean }> {
  const res = await fetchWithAuth('/api/admin/livekit', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  const data = await readJsonSafe<{ ok: boolean; configured?: boolean }>(res);
  if (!res.ok) throw new Error(data.message || 'Gagal menyimpan konfigurasi LiveKit.');
  return data;
}

export async function testAdminLiveKitConnection(): Promise<{ ok: boolean; message: string; roomCount?: number }> {
  const res = await fetchWithAuth('/api/admin/livekit/test', {
    method: 'POST',
  });
  const data = await readJsonSafe<{ ok: boolean; message: string; roomCount?: number }>(res);
  if (!res.ok) throw new Error(data.message || 'Tes koneksi LiveKit gagal.');
  return data;
}

export async function fetchYouTubeOEmbed(rawUrl: string): Promise<YouTubeOEmbedResponse> {
  const videoId = extractYouTubeId(rawUrl);
  if (!videoId) throw new Error('Link video YouTube tidak valid.');
  const isShort = isYouTubeShortUrl(rawUrl);

  // Try backend proxy first
  try {
    const res = await fetch(
      apiUrl(`/api/youtube/oembed?url=${encodeURIComponent(rawUrl.trim())}`)
    );
    if (res.ok) {
      return (await res.json()) as YouTubeOEmbedResponse;
    }
  } catch {
    // Fallback below
  }

  // Direct CORS-friendly YouTube oEmbed fallback
  const direct = await fetch(
    `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}&format=json`
  );
  if (!direct.ok) {
    throw new Error('Tidak dapat mengambil info video YouTube.');
  }
  const data = (await direct.json()) as {
    title?: string;
    author_name?: string;
    author_url?: string;
    thumbnail_url?: string;
  };
  return {
    videoId,
    title: (data.title || '').slice(0, 120),
    authorName: (data.author_name || '').slice(0, 80),
    authorUrl: data.author_url || '',
    thumbnailUrl: data.thumbnail_url || getYouTubeThumb(videoId),
    isShort,
  };
}

export async function fetchYouTubeChannelFeed(input: string): Promise<YouTubeChannelFeedResponse> {
  const res = await fetch(
    apiUrl(`/api/youtube/channel?input=${encodeURIComponent(input.trim())}`)
  );
  const data = await readJsonSafe<YouTubeChannelFeedResponse>(res);
  if (!res.ok) {
    throw new Error(data.message || 'Gagal memuat video dari channel YouTube tersebut.');
  }
  return data;
}

export async function searchYouTube(
  query: string,
  type: 'video' | 'short',
  limit = 18
): Promise<YouTubeSearchResponse> {
  const params = new URLSearchParams({
    q: query.trim().slice(0, 100),
    type,
    limit: String(limit),
  });
  const res = await fetch(apiUrl(`/api/youtube/search?${params.toString()}`));
  const data = await readJsonSafe<YouTubeSearchResponse>(res);
  if (!res.ok) {
    throw new Error(data.message || 'Gagal memuat video dari YouTube.');
  }
  return {
    query: data.query || query,
    type: data.type || type,
    items: Array.isArray(data.items) ? data.items : [],
  };
}

export async function fetchShortsFeed(
  tag = 'indonesia',
  limit = 18
): Promise<TikTokFeedResponse> {
  const params = new URLSearchParams({
    tag: tag.trim().slice(0, 40) || 'indonesia',
    limit: String(limit),
  });
  const res = await fetch(apiUrl(`/api/shorts/feed?${params.toString()}`));
  const data = await readJsonSafe<TikTokFeedResponse>(res);
  if (!res.ok) {
    throw new Error(data.message || 'Gagal memuat video pendek.');
  }
  return {
    tag: data.tag || tag,
    items: Array.isArray(data.items) ? data.items : [],
  };
}

export async function resolveShortUrl(rawUrl: string): Promise<TikTokResolveResponse> {
  const res = await fetch(
    apiUrl(`/api/shorts/resolve?url=${encodeURIComponent(rawUrl.trim())}`)
  );
  const data = await readJsonSafe<TikTokResolveResponse>(res);
  if (!res.ok) {
    throw new Error(data.message || 'Tidak dapat membaca info video pendek.');
  }
  return data;
}

export async function searchMusic(
  query: string,
  limit = 20
): Promise<MusicSearchResponse> {
  const params = new URLSearchParams({
    q: query.trim().slice(0, 100),
    limit: String(limit),
  });
  const res = await fetch(apiUrl(`/api/music/search?${params.toString()}`));
  const data = await readJsonSafe<MusicSearchResponse>(res);
  if (!res.ok) {
    throw new Error(data.message || 'Gagal memuat katalog musik.');
  }
  return {
    query: data.query || query,
    items: Array.isArray(data.items) ? data.items : [],
  };
}
