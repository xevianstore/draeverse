import crypto from 'node:crypto';

const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'nth-upgrade-84flp';
const BOOTSTRAPPED_ADMIN_EMAIL = 'aryaekamaulana4@gmail.com';
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface NetlifyEvent {
  httpMethod: string;
  path: string;
  rawUrl?: string;
  headers: Record<string, string | undefined>;
  body: string | null;
  isBase64Encoded?: boolean;
}

interface NetlifyResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

interface VerifiedUser {
  uid: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

// In-memory cache for Google's Firebase ID token public certificates
let cachedCerts: Record<string, string> | null = null;
let cachedCertsExpiry = 0;

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf-8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(str: string): Buffer {
  let pad = str.replace(/-/g, '+').replace(/_/g, '/');
  while (pad.length % 4) pad += '=';
  return Buffer.from(pad, 'base64');
}

function signHs256Jwt(payload: Record<string, unknown>, secret: string): string {
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const data = `${headerB64}.${payloadB64}`;
  const sig = crypto.createHmac('sha256', secret).update(data).digest();
  return `${data}.${base64UrlEncode(sig)}`;
}

async function getGoogleCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && now < cachedCertsExpiry) return cachedCerts;

  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) throw new Error(`Gagal mengambil sertifikat Google (${res.status}).`);
  const certs = (await res.json()) as Record<string, string>;

  const cc = res.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;

  cachedCerts = certs;
  cachedCertsExpiry = now + Math.max(60_000, ttlMs - 60_000);
  return certs;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedUser> {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('Format token tidak valid.');

  const header = JSON.parse(base64UrlDecode(parts[0]).toString('utf-8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Header token tidak valid.');
  }

  const certs = await getGoogleCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    cachedCertsExpiry = 0;
    const freshCerts = await getGoogleCerts();
    if (!freshCerts[header.kid]) throw new Error('Sertifikat penanda tangan token tidak ditemukan.');
    return verifyWithCert(parts, freshCerts[header.kid]);
  }
  return verifyWithCert(parts, certPem);
}

function verifyWithCert(parts: string[], certPem: string): VerifiedUser {
  const signedData = `${parts[0]}.${parts[1]}`;
  const signature = base64UrlDecode(parts[2]);

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(signedData);
  verifier.end();
  if (!verifier.verify(certPem, signature)) {
    throw new Error('Tanda tangan token tidak valid.');
  }

  const payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf-8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT_ID) throw new Error('Token audience tidak cocok.');
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Token issuer tidak cocok.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') throw new Error('Token subject kosong.');
  if (!payload.exp || payload.exp <= nowSec) throw new Error('Token sudah kedaluwarsa.');
  if (payload.iat && payload.iat > nowSec + 300) throw new Error('Token waktu tidak valid.');

  return {
    uid: payload.sub,
    email: payload.email,
    email_verified: payload.email_verified,
    name: payload.name,
  };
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
  if (wsUrl.startsWith('wss://')) return wsUrl.replace(/^wss:\/\//, 'https://').replace(/\/+$/, '');
  if (wsUrl.startsWith('ws://')) return wsUrl.replace(/^ws:\/\//, 'http://').replace(/\/+$/, '');
  return wsUrl.replace(/\/+$/, '');
}

async function callLiveKitTwirp<T>(
  cfg: ReturnType<typeof getEnvConfig>,
  methodName: string,
  body: Record<string, unknown>,
  videoGrant: Record<string, unknown>
): Promise<T> {
  const nowSec = Math.floor(Date.now() / 1000);
  const jwt = signHs256Jwt(
    {
      iss: cfg.apiKey,
      nbf: nowSec - 5,
      exp: nowSec + 60,
      video: videoGrant,
    },
    cfg.apiSecret
  );

  const endpoint = `${httpUrlFromWs(cfg.url)}/twirp/livekit.RoomService/${methodName}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${jwt}`,
    },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(text || `LiveKit HTTP ${res.status}`);
  }
  return (text ? JSON.parse(text) : {}) as T;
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

async function verifyRequestUser(event: NetlifyEvent): Promise<{ user?: VerifiedUser; error?: NetlifyResponse }> {
  const authHeader = getHeader(event.headers, 'authorization');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return {
      error: json(401, {
        error: 'UNAUTHENTICATED',
        message: 'Silakan masuk dengan Google terlebih dahulu.',
      }),
    };
  }
  try {
    const user = await verifyFirebaseIdToken(match[1]);
    return { user };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Token tidak valid.';
    return {
      error: json(401, {
        error: 'INVALID_TOKEN',
        message: `Sesi login tidak valid (${detail}). Coba keluar lalu masuk lagi dengan Google.`,
      }),
    };
  }
}

function isAdminUser(user?: VerifiedUser): boolean {
  return Boolean(user && user.email_verified === true && user.email === BOOTSTRAPPED_ADMIN_EMAIL);
}

async function isHostInLiveKitRoom(
  cfg: ReturnType<typeof getEnvConfig>,
  roomName: string,
  uid: string
): Promise<boolean> {
  try {
    const data = await callLiveKitTwirp<{ participants?: { identity?: string; metadata?: string }[] }>(
      cfg,
      'ListParticipants',
      { room: roomName },
      { roomAdmin: true, room: roomName }
    );
    const entry = (data.participants || []).find((p) => p.identity === uid);
    if (!entry || !entry.metadata) return false;
    const meta = JSON.parse(entry.metadata) as { role?: string };
    return meta.role === 'host';
  } catch {
    return false;
  }
}

function normalizeRoute(event: NetlifyEvent): string {
  let route = event.path || '/';
  if (route === '/' && event.rawUrl) {
    try {
      route = new URL(event.rawUrl).pathname;
    } catch {
      // keep route
    }
  }
  if (route.startsWith('/.netlify/functions/api')) {
    route = route.slice('/.netlify/functions/api'.length) || '/';
  }
  if (!route.startsWith('/api')) {
    route = `/api${route.startsWith('/') ? '' : '/'}${route}`;
  }
  return route.replace(/\/+$/, '') || '/';
}

export async function handler(event: NetlifyEvent): Promise<NetlifyResponse> {
  try {
    const method = (event.httpMethod || 'GET').toUpperCase();
    const route = normalizeRoute(event);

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
            'LIVEKIT_URL, LIVEKIT_API_KEY, dan LIVEKIT_API_SECRET belum terbaca di Netlify Environment Variables (pastikan sudah Trigger deploy ulang).',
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

      const nowSec = Math.floor(Date.now() / 1000);
      const jwt = signHs256Jwt(
        {
          iss: cfg.apiKey,
          sub: uid,
          name: safeDisplay,
          metadata: JSON.stringify({ role: safeRole }),
          nbf: nowSec - 5,
          exp: nowSec + 4 * 3600,
          video: {
            roomJoin: true,
            room: roomName,
            canPublish: safeRole === 'host' || safeRole === 'guest',
            canSubscribe: true,
            canPublishData: true,
            roomAdmin: safeRole === 'host',
          },
        },
        cfg.apiSecret
      );
      return json(200, { token: jwt, serverUrl: cfg.url, role: safeRole });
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

      const allowed =
        isAdminUser(authRes.user) || (await isHostInLiveKitRoom(cfg, roomName, authRes.user.uid));
      if (!allowed) {
        return json(403, {
          error: 'FORBIDDEN',
          message: 'Hanya host siaran atau admin yang dapat mengeluarkan tamu.',
        });
      }

      try {
        await callLiveKitTwirp(
          cfg,
          'RemoveParticipant',
          { room: roomName, identity: targetIdentity },
          { roomAdmin: true, room: roomName }
        );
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

      const allowed =
        isAdminUser(authRes.user) || (await isHostInLiveKitRoom(cfg, roomName, authRes.user.uid));
      if (!allowed) {
        return json(403, {
          error: 'FORBIDDEN',
          message: 'Hanya host siaran atau admin yang dapat mengakhiri siaran.',
        });
      }

      try {
        await callLiveKitTwirp(
          cfg,
          'DeleteRoom',
          { room: roomName },
          { roomCreate: true, roomAdmin: true, room: roomName }
        );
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

      if (!cfg.configured) {
        return json(400, {
          error: 'NETLIFY_ENV_REQUIRED',
          message:
            'LIVEKIT_URL, LIVEKIT_API_KEY, dan LIVEKIT_API_SECRET belum terbaca di Netlify. Pastikan ketiganya sudah disimpan di Environment Variables (scope Production) lalu klik Deploys → Trigger deploy → Clear cache and deploy site.',
        });
      }

      if (hasCredInput) {
        return json(400, {
          error: 'NETLIFY_ENV_MANAGED',
          message:
            'LiveKit sudah aktif dari Environment Variables Netlify! Untuk mengganti API Key/Secret, ubah langsung di dashboard Netlify lalu Trigger deploy ulang.',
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
            'Variabel LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET belum terbaca di Netlify. Cek nama key dan lakukan Trigger deploy ulang.',
        });
      }

      try {
        const data = await callLiveKitTwirp<{ rooms?: unknown[] }>(
          cfg,
          'ListRooms',
          {},
          { roomList: true }
        );
        const roomCount = (data.rooms || []).length;
        return json(200, {
          ok: true,
          roomCount,
          message: `Terhubung ke LiveKit! (${roomCount} ruang aktif)`,
        });
      } catch (err) {
        const raw = err instanceof Error ? err.message : 'Unable to reach LiveKit server.';
        const isBadCreds = /invalid token|unauthorized|401|forbidden|unauthenticated/i.test(raw);
        return json(502, {
          ok: false,
          message: isBadCreds
            ? 'LiveKit menolak kredensial (invalid token). Pastikan LIVEKIT_API_KEY & LIVEKIT_API_SECRET disalin utuh tanpa spasi dari proyek LiveKit yang SAMA dengan LIVEKIT_URL (wss://...), posisi Key dan Secret tidak tertukar, dan bukan JWT Token.'
            : `Gagal menghubungi LiveKit: ${raw}`,
        });
      }
    }

    return json(404, { error: 'NOT_FOUND', message: `Endpoint tidak ditemukan: ${method} ${route}` });
  } catch (err) {
    console.error('Netlify function error:', err);
    return json(500, {
      error: 'INTERNAL_ERROR',
      message: err instanceof Error ? err.message : 'Terjadi kesalahan internal server.',
    });
  }
}
