import { auth } from './firebase';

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
