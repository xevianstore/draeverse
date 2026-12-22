import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { getApp, getApps, initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { DecodedIdToken, getAuth as getAdminAuth } from 'firebase-admin/auth';

const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'nth-upgrade-84flp';
const BOOTSTRAPPED_ADMIN_EMAIL = 'aryaekamaulana4@gmail.com';

const adminApp = getApps().length
  ? getApp()
  : initializeAdminApp({ projectId: FIREBASE_PROJECT_ID });
const adminAuth = getAdminAuth(adminApp);

interface NetlifyEvent {
  httpMethod: string;
  path: string;
  headers: Record<string, string | undefined>;
  body: string | null;
  isBase64Encoded?: boolean;
}

interface NetlifyResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

function getEnvConfig() {
  const url = (process.env.LIVEKIT_URL || '').replace(/\s+/g, '');
  const apiKey = (process.env.LIVEKIT_API_KEY || '').replace(/\s+/g, '');
  const apiSecret = (process.env.LIVEKIT_API_SECRET || '').replace(/\s+/g, '');
  const maxLiveParticipants = Math.min(8, Math.max(2, Number(process.env.MAX_LIVE_PARTICIPANTS || 4)));
  const maxShortDurationSec = Math.min(600, Math.max(15, Number(process.env.MAX_SHORT_DURATION_SEC || 180)));
  const configured = Boolean(url && apiKey && apiSecret);
  return {
    url,
    apiKey,
    apiSecret,
    maxLiveParticipants,
    maxShortDurationSec,
    configured,
    source: configured ? ('env' as const) : ('none' as const),
  };
}

function httpUrlFromWs(wsUrl: string): string {
  if (wsUrl.startsWith('wss://')) return wsUrl.replace('wss://', 'https://');
  if (wsUrl.startsWith('ws://')) return wsUrl.replace('ws://', 'http://');
  return wsUrl;
}

function isValidSafeName(val: unknown): val is string {
  return typeof val === 'string' && val.length >= 2 && val.length <= 128 && /^[a-zA-Z0-9_\-]+$/.test(val);
}

function json(statusCode: number, data: unknown): NetlifyResponse {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(data),
  };
}

function parseBody(event: NetlifyEvent): Record<string, unknown> {
  if (!event.body) return {};
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf-8')
      : event.body;
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function getHeader(headers: Record<string, string | undefined>, name: string): string {
  const lower = name.toLowerCase();
  for (const [key, val] of Object.entries(headers || {})) {
    if (key.toLowerCase() === lower && typeof val === 'string') return val;
  }
  return '';
}

async function verifyRequestUser(event: NetlifyEvent): Promise<{ user?: DecodedIdToken; error?: NetlifyResponse }> {
  const authHeader = getHeader(event.headers, 'authorization');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { error: json(401, { error: 'UNAUTHENTICATED', message: 'Silakan masuk dengan Google terlebih dahulu.' }) };
  }
  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    return { user: decoded };
  } catch (err) {
    const code = (err as { code?: string })?.code || 'unknown';
    return {
      error: json(401, {
        error: 'INVALID_TOKEN',
        message: 'Sesi login tidak valid atau kedaluwarsa. Coba keluar lalu masuk lagi dengan Google.',
        code,
      }),
    };
  }
}

function isAdminUser(user?: DecodedIdToken): boolean {
  return Boolean(user && user.email_verified === true && user.email === BOOTSTRAPPED_ADMIN_EMAIL);
}

async function isHostInLiveKitRoom(
  client: RoomServiceClient,
  roomName: string,
  uid: string
): Promise<boolean> {
  try {
    const participants = await client.listParticipants(roomName);
    const entry = participants.find((p) => p.identity === uid);
    if (!entry || !entry.metadata) return false;
    const meta = JSON.parse(entry.metadata) as { role?: string };
    return meta.role === 'host';
  } catch {
    return false;
  }
}

function normalizeRoute(rawPath: string): string {
  let route = rawPath || '/';
  if (route.startsWith('/.netlify/functions/api')) {
    route = route.slice('/.netlify/functions/api'.length) || '/';
  }
  if (!route.startsWith('/api')) {
    route = `/api${route.startsWith('/') ? '' : '/'}${route}`;
  }
  return route.replace(/\/+$/, '') || '/';
}

export async function handler(event: NetlifyEvent): Promise<NetlifyResponse> {
  const method = (event.httpMethod || 'GET').toUpperCase();
  const route = normalizeRoute(event.path);

  if (method === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: {
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      },
      body: '',
    };
  }

  // GET /api/livekit/status
  if (method === 'GET' && route === '/api/livekit/status') {
    const cfg = getEnvConfig();
    return json(200, {
      configured: cfg.configured,
      url: cfg.configured ? cfg.url : null,
      source: cfg.source,
      maxLiveParticipants: cfg.maxLiveParticipants,
      maxShortDurationSec: cfg.maxShortDurationSec,
    });
  }

  // POST /api/livekit/token
  if (method === 'POST' && route === '/api/livekit/token') {
    const authRes = await verifyRequestUser(event);
    if (authRes.error || !authRes.user) return authRes.error!;

    const cfg = getEnvConfig();
    if (!cfg.configured) {
      return json(503, {
        error: 'LIVEKIT_NOT_CONFIGURED',
        message:
          'LIVEKIT_URL, LIVEKIT_API_KEY, dan LIVEKIT_API_SECRET belum diisi di Netlify Environment Variables.',
      });
    }

    const body = parseBody(event);
    const roomName = body.roomName;
    const displayName = body.displayName;
    const role = body.role;

    if (!isValidSafeName(roomName)) {
      return json(400, { error: 'INVALID_ROOM', message: 'Valid roomName is required.' });
    }

    const safeRole = role === 'host' || role === 'guest' ? role : 'viewer';
    const uid = authRes.user.uid;
    const safeDisplay =
      typeof displayName === 'string' && displayName.trim().length > 0
        ? displayName.trim().slice(0, 64)
        : authRes.user.name || 'Traveler';

    try {
      const token = new AccessToken(cfg.apiKey, cfg.apiSecret, {
        identity: uid,
        name: safeDisplay,
        metadata: JSON.stringify({ role: safeRole }),
        ttl: '4h',
      });
      token.addGrant({
        roomJoin: true,
        room: roomName,
        canPublish: safeRole === 'host' || safeRole === 'guest',
        canSubscribe: true,
        canPublishData: true,
        roomAdmin: safeRole === 'host',
      });
      const jwt = await token.toJwt();
      return json(200, { token: jwt, serverUrl: cfg.url, role: safeRole });
    } catch (err) {
      console.error('LiveKit token signing error:', err);
      return json(500, { error: 'TOKEN_FAILED', message: 'Gagal membuat token LiveKit.' });
    }
  }

  // POST /api/livekit/kick
  if (method === 'POST' && route === '/api/livekit/kick') {
    const authRes = await verifyRequestUser(event);
    if (authRes.error || !authRes.user) return authRes.error!;

    const cfg = getEnvConfig();
    if (!cfg.configured) {
      return json(503, { error: 'LIVEKIT_NOT_CONFIGURED', message: 'LiveKit is not configured.' });
    }

    const body = parseBody(event);
    const roomName = body.roomName;
    const targetIdentity = body.targetIdentity;
    if (!isValidSafeName(roomName) || typeof targetIdentity !== 'string' || targetIdentity.length < 1) {
      return json(400, { error: 'INVALID_REQUEST', message: 'roomName and targetIdentity are required.' });
    }

    const client = new RoomServiceClient(httpUrlFromWs(cfg.url), cfg.apiKey, cfg.apiSecret);
    const allowed =
      isAdminUser(authRes.user) || (await isHostInLiveKitRoom(client, roomName, authRes.user.uid));
    if (!allowed) {
      return json(403, { error: 'FORBIDDEN', message: 'Hanya host siaran atau admin yang dapat mengeluarkan tamu.' });
    }

    try {
      await client.removeParticipant(roomName, targetIdentity);
      return json(200, { ok: true });
    } catch (err) {
      console.error('LiveKit kick error:', err);
      return json(502, { error: 'LIVEKIT_ERROR', message: 'Gagal mengeluarkan peserta dari ruang.' });
    }
  }

  // POST /api/livekit/end
  if (method === 'POST' && route === '/api/livekit/end') {
    const authRes = await verifyRequestUser(event);
    if (authRes.error || !authRes.user) return authRes.error!;

    const body = parseBody(event);
    const roomName = body.roomName;
    if (!isValidSafeName(roomName)) {
      return json(400, { error: 'INVALID_ROOM', message: 'Valid roomName is required.' });
    }

    const cfg = getEnvConfig();
    if (!cfg.configured) {
      return json(200, { ok: true, note: 'LiveKit not configured; Firestore stream ended.' });
    }

    const client = new RoomServiceClient(httpUrlFromWs(cfg.url), cfg.apiKey, cfg.apiSecret);
    const allowed =
      isAdminUser(authRes.user) || (await isHostInLiveKitRoom(client, roomName, authRes.user.uid));
    if (!allowed) {
      return json(403, { error: 'FORBIDDEN', message: 'Hanya host siaran atau admin yang dapat mengakhiri siaran.' });
    }

    try {
      await client.deleteRoom(roomName);
      return json(200, { ok: true });
    } catch (err) {
      console.error('LiveKit deleteRoom error:', err);
      return json(200, { ok: true, warning: 'Room may already be closed.' });
    }
  }

  // GET /api/admin/livekit
  if (method === 'GET' && route === '/api/admin/livekit') {
    const authRes = await verifyRequestUser(event);
    if (authRes.error || !authRes.user) return authRes.error!;
    if (!isAdminUser(authRes.user)) {
      return json(403, { error: 'FORBIDDEN', message: 'Admin privileges required.' });
    }

    const cfg = getEnvConfig();
    return json(200, {
      configured: cfg.configured,
      url: cfg.url || '',
      apiKeyPreview: cfg.apiKey ? `${cfg.apiKey.slice(0, 4)}••••${cfg.apiKey.slice(-3)}` : '',
      hasSecret: Boolean(cfg.apiSecret),
      source: cfg.source,
      maxLiveParticipants: cfg.maxLiveParticipants,
      maxShortDurationSec: cfg.maxShortDurationSec,
    });
  }

  // PUT /api/admin/livekit
  if (method === 'PUT' && route === '/api/admin/livekit') {
    const authRes = await verifyRequestUser(event);
    if (authRes.error || !authRes.user) return authRes.error!;
    if (!isAdminUser(authRes.user)) {
      return json(403, { error: 'FORBIDDEN', message: 'Admin privileges required.' });
    }

    const body = parseBody(event);
    const hasCredInput = Boolean(
      (typeof body.apiKey === 'string' && body.apiKey.trim()) ||
        (typeof body.apiSecret === 'string' && body.apiSecret.trim())
    );
    const cfg = getEnvConfig();

    if (hasCredInput || !cfg.configured) {
      return json(400, {
        error: 'NETLIFY_ENV_REQUIRED',
        message:
          'Di Netlify, simpan LIVEKIT_URL, LIVEKIT_API_KEY, dan LIVEKIT_API_SECRET melalui dashboard Netlify → Site configuration → Environment variables lalu Trigger deploy (fungsi serverless tidak menyimpan file di disk).',
      });
    }

    return json(200, {
      ok: true,
      configured: cfg.configured,
      url: cfg.url,
      maxLiveParticipants: cfg.maxLiveParticipants,
      maxShortDurationSec: cfg.maxShortDurationSec,
    });
  }

  // POST /api/admin/livekit/test
  if (method === 'POST' && route === '/api/admin/livekit/test') {
    const authRes = await verifyRequestUser(event);
    if (authRes.error || !authRes.user) return authRes.error!;
    if (!isAdminUser(authRes.user)) {
      return json(403, { error: 'FORBIDDEN', message: 'Admin privileges required.' });
    }

    const cfg = getEnvConfig();
    if (!cfg.configured) {
      return json(400, {
        ok: false,
        message:
          'Isi LIVEKIT_URL, LIVEKIT_API_KEY, dan LIVEKIT_API_SECRET di Netlify Environment Variables lalu Trigger deploy.',
      });
    }

    try {
      const client = new RoomServiceClient(httpUrlFromWs(cfg.url), cfg.apiKey, cfg.apiSecret);
      const rooms = await client.listRooms();
      return json(200, {
        ok: true,
        roomCount: rooms.length,
        message: `Terhubung ke LiveKit! (${rooms.length} ruang aktif)`,
      });
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Unable to reach LiveKit server.';
      const isBadCreds = /invalid token|unauthorized|401|forbidden/i.test(raw);
      return json(502, {
        ok: false,
        message: isBadCreds
          ? 'LiveKit menolak kredensial (invalid token). Pastikan LIVEKIT_API_KEY & LIVEKIT_API_SECRET disalin utuh tanpa spasi dari proyek LiveKit yang SAMA dengan LIVEKIT_URL (wss://...), dan bukan JWT Token.'
          : raw,
      });
    }
  }

  return json(404, { error: 'NOT_FOUND', message: `Endpoint tidak ditemukan: ${method} ${route}` });
}
