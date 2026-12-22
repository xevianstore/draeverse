import { auth } from './firebase';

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

async function getAuthHeaders(): Promise<HeadersInit> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchLiveKitStatus(): Promise<LiveKitStatus> {
  const res = await fetch('/api/livekit/status');
  if (!res.ok) throw new Error('Unable to check LiveKit status.');
  return (await res.json()) as LiveKitStatus;
}

export async function requestLiveKitToken(payload: {
  roomName: string;
  displayName: string;
  role: 'host' | 'guest' | 'viewer';
}): Promise<{ token: string; serverUrl: string; role: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/livekit/token', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.message || 'Unable to connect to LiveKit.');
    (err as Error & { code?: string }).code = data.error;
    throw err;
  }
  return data as { token: string; serverUrl: string; role: string };
}

export async function kickLiveKitParticipant(roomName: string, targetIdentity: string): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/livekit/kick', {
    method: 'POST',
    headers,
    body: JSON.stringify({ roomName, targetIdentity }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || 'Failed to remove participant from room.');
  }
}

export async function endLiveKitRoom(roomName: string): Promise<void> {
  const headers = await getAuthHeaders();
  await fetch('/api/livekit/end', {
    method: 'POST',
    headers,
    body: JSON.stringify({ roomName }),
  });
}

export async function fetchAdminLiveKitConfig(): Promise<AdminLiveKitConfig> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/livekit', { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Unable to load LiveKit settings.');
  return data as AdminLiveKitConfig;
}

export async function saveAdminLiveKitConfig(payload: {
  url?: string;
  apiKey?: string;
  apiSecret?: string;
  maxLiveParticipants?: number;
  maxShortDurationSec?: number;
  clearCredentials?: boolean;
}): Promise<{ ok: boolean; configured?: boolean }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/livekit', {
    method: 'PUT',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Unable to save configuration.');
  return data as { ok: boolean; configured?: boolean };
}

export async function testAdminLiveKitConnection(): Promise<{ ok: boolean; message: string; roomCount?: number }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/livekit/test', {
    method: 'POST',
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'LiveKit connection test failed.');
  return data as { ok: boolean; message: string; roomCount?: number };
}
