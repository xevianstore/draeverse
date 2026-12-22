import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { initializeApp as initializeAdminApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth, DecodedIdToken } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  projectId: string;
};

// Initialize Firebase Admin ONLY for verifyIdToken (requires no IAM role)
const adminApp = getApps().length
  ? getApp()
  : initializeAdminApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAdminAuth(adminApp);

const BOOTSTRAPPED_ADMIN_EMAIL = 'aryaekamaulana4@gmail.com';
const LIVEKIT_CONFIG_FILE = path.resolve(__dirname, '.livekit-config.json');

interface LiveKitServerConfig {
  url: string;
  apiKey: string;
  apiSecret: string;
  maxLiveParticipants: number;
  maxShortDurationSec: number;
}

function readStoredConfig(): Partial<LiveKitServerConfig> {
  try {
    if (!fs.existsSync(LIVEKIT_CONFIG_FILE)) return {};
    return JSON.parse(fs.readFileSync(LIVEKIT_CONFIG_FILE, 'utf-8')) as Partial<LiveKitServerConfig>;
  } catch {
    return {};
  }
}

function writeStoredConfig(cfg: Partial<LiveKitServerConfig>): void {
  fs.writeFileSync(LIVEKIT_CONFIG_FILE, JSON.stringify(cfg, null, 2), { mode: 0o600 });
}

function getEffectiveLiveKitConfig(): LiveKitServerConfig & { configured: boolean; source: 'env' | 'admin' | 'none' } {
  const stored = readStoredConfig();
  const envUrl = (process.env.LIVEKIT_URL || '').trim();
  const envKey = (process.env.LIVEKIT_API_KEY || '').trim();
  const envSecret = (process.env.LIVEKIT_API_SECRET || '').trim();

  const url = stored.url?.trim() || envUrl;
  const apiKey = stored.apiKey?.trim() || envKey;
  const apiSecret = stored.apiSecret?.trim() || envSecret;
  const maxLiveParticipants = Math.min(8, Math.max(2, Number(stored.maxLiveParticipants || 4)));
  const maxShortDurationSec = Math.min(600, Math.max(15, Number(stored.maxShortDurationSec || 180)));

  const configured = Boolean(url && apiKey && apiSecret);
  const source: 'env' | 'admin' | 'none' =
    stored.url && stored.apiKey && stored.apiSecret
      ? 'admin'
      : envUrl && envKey && envSecret
      ? 'env'
      : 'none';

  return { url, apiKey, apiSecret, maxLiveParticipants, maxShortDurationSec, configured, source };
}

function httpUrlFromWs(wsUrl: string): string {
  if (wsUrl.startsWith('wss://')) return wsUrl.replace('wss://', 'https://');
  if (wsUrl.startsWith('ws://')) return wsUrl.replace('ws://', 'http://');
  return wsUrl;
}

interface AuthedRequest extends Request {
  user?: DecodedIdToken;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'UNAUTHENTICATED', message: 'Sign in required.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    req.user = decoded;
    next();
  } catch (err) {
    const code = (err as { code?: string })?.code || 'unknown';
    const detail = err instanceof Error ? err.message : String(err);
    console.error('Firebase verifyIdToken error:', code, detail);
    res.status(401).json({
      error: 'INVALID_TOKEN',
      message: 'Sesi login tidak valid atau kedaluwarsa. Coba keluar lalu Masuk lagi dengan Google.',
      code,
    });
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const user = req.user;
  if (!user || user.email_verified !== true || user.email !== BOOTSTRAPPED_ADMIN_EMAIL) {
    res.status(403).json({ error: 'FORBIDDEN', message: 'Admin privileges required.' });
    return;
  }
  next();
}

function isValidSafeName(val: unknown): val is string {
  return typeof val === 'string' && val.length >= 2 && val.length <= 128 && /^[a-zA-Z0-9_\-]+$/.test(val);
}

const activeRoomHosts = new Map<string, string>();

function isRoomHostOrAdmin(req: AuthedRequest, roomName: string): boolean {
  const uid = req.user?.uid;
  if (!uid) return false;
  if (req.user?.email_verified === true && req.user?.email === BOOTSTRAPPED_ADMIN_EMAIL) return true;
  const hostUid = activeRoomHosts.get(roomName);
  return hostUid === uid;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const allowedOrigins = new Set(
    [
      'https://draeverse.netlify.app',
      'http://localhost:3000',
      'http://localhost:5173',
      ...(process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()),
    ].filter(Boolean)
  );

  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Public non-secret LiveKit & platform status
  app.get('/api/livekit/status', (_req: Request, res: Response) => {
    const cfg = getEffectiveLiveKitConfig();
    res.json({
      configured: cfg.configured,
      url: cfg.configured ? cfg.url : null,
      source: cfg.source,
      maxLiveParticipants: cfg.maxLiveParticipants,
      maxShortDurationSec: cfg.maxShortDurationSec,
    });
  });

  // Issue scoped LiveKit access token
  app.post('/api/livekit/token', requireAuth, async (req: AuthedRequest, res: Response) => {
    const cfg = getEffectiveLiveKitConfig();
    if (!cfg.configured) {
      res.status(503).json({
        error: 'LIVEKIT_NOT_CONFIGURED',
        message: 'LiveKit streaming credentials are not configured. An admin can configure LiveKit in the Admin Console or environment variables.',
      });
      return;
    }

    const { roomName, displayName, role } = req.body as {
      roomName?: unknown;
      displayName?: unknown;
      role?: unknown;
    };

    if (!isValidSafeName(roomName)) {
      res.status(400).json({ error: 'INVALID_ROOM', message: 'Valid roomName is required.' });
      return;
    }

    const safeRole = role === 'host' || role === 'guest' ? role : 'viewer';
    const uid = req.user!.uid;
    if (safeRole === 'host' && !activeRoomHosts.has(roomName)) {
      activeRoomHosts.set(roomName, uid);
    }
    const safeDisplay =
      typeof displayName === 'string' && displayName.trim().length > 0
        ? displayName.trim().slice(0, 64)
        : req.user!.name || 'Traveler';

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
      res.json({ token: jwt, serverUrl: cfg.url, role: safeRole });
    } catch (err) {
      console.error('LiveKit token signing error:', err);
      res.status(500).json({ error: 'TOKEN_FAILED', message: 'Failed to generate LiveKit access token.' });
    }
  });

  // Remove a guest participant from a live room
  app.post('/api/livekit/kick', requireAuth, async (req: AuthedRequest, res: Response) => {
    const cfg = getEffectiveLiveKitConfig();
    if (!cfg.configured) {
      res.status(503).json({ error: 'LIVEKIT_NOT_CONFIGURED', message: 'LiveKit is not configured.' });
      return;
    }
    const { roomName, targetIdentity } = req.body as { roomName?: unknown; targetIdentity?: unknown };
    if (!isValidSafeName(roomName) || typeof targetIdentity !== 'string' || targetIdentity.length < 1) {
      res.status(400).json({ error: 'INVALID_REQUEST', message: 'roomName and targetIdentity are required.' });
      return;
    }
    if (!isRoomHostOrAdmin(req, roomName)) {
      res.status(403).json({ error: 'FORBIDDEN', message: 'Only the broadcast host or an admin can remove guests.' });
      return;
    }
    try {
      const client = new RoomServiceClient(httpUrlFromWs(cfg.url), cfg.apiKey, cfg.apiSecret);
      await client.removeParticipant(roomName, targetIdentity);
      res.json({ ok: true });
    } catch (err) {
      console.error('LiveKit kick error:', err);
      res.status(502).json({ error: 'LIVEKIT_ERROR', message: 'Unable to remove participant from room.' });
    }
  });

  // End/close a LiveKit room
  app.post('/api/livekit/end', requireAuth, async (req: AuthedRequest, res: Response) => {
    const { roomName } = req.body as { roomName?: unknown };
    if (!isValidSafeName(roomName)) {
      res.status(400).json({ error: 'INVALID_ROOM', message: 'Valid roomName is required.' });
      return;
    }
    if (activeRoomHosts.has(roomName) && !isRoomHostOrAdmin(req, roomName)) {
      res.status(403).json({ error: 'FORBIDDEN', message: 'Only the broadcast host or an admin can end this room.' });
      return;
    }
    activeRoomHosts.delete(roomName);
    const cfg = getEffectiveLiveKitConfig();
    if (!cfg.configured) {
      res.json({ ok: true, note: 'LiveKit not configured; Firestore stream ended.' });
      return;
    }
    try {
      const client = new RoomServiceClient(httpUrlFromWs(cfg.url), cfg.apiKey, cfg.apiSecret);
      await client.deleteRoom(roomName);
      res.json({ ok: true });
    } catch (err) {
      console.error('LiveKit deleteRoom error:', err);
      res.json({ ok: true, warning: 'Room may already be closed.' });
    }
  });

  // Admin-only: read masked LiveKit configuration status
  app.get('/api/admin/livekit', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    const cfg = getEffectiveLiveKitConfig();
    res.json({
      configured: cfg.configured,
      url: cfg.url || '',
      apiKeyPreview: cfg.apiKey ? `${cfg.apiKey.slice(0, 4)}••••${cfg.apiKey.slice(-3)}` : '',
      hasSecret: Boolean(cfg.apiSecret),
      source: cfg.source,
      maxLiveParticipants: cfg.maxLiveParticipants,
      maxShortDurationSec: cfg.maxShortDurationSec,
    });
  });

  // Admin-only: save LiveKit configuration securely server-side
  app.put('/api/admin/livekit', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      url?: string;
      apiKey?: string;
      apiSecret?: string;
      maxLiveParticipants?: number;
      maxShortDurationSec?: number;
      clearCredentials?: boolean;
    };

    const existing = readStoredConfig();
    if (body.clearCredentials) {
      writeStoredConfig({
        maxLiveParticipants: Number(body.maxLiveParticipants ?? existing.maxLiveParticipants ?? 4),
        maxShortDurationSec: Number(body.maxShortDurationSec ?? existing.maxShortDurationSec ?? 180),
      });
      res.json({ ok: true, cleared: true });
      return;
    }

    const nextUrl = typeof body.url === 'string' && body.url.trim()
      ? body.url.replace(/\s+/g, '')
      : existing.url;
    if (nextUrl && !/^wss?:\/\/.+/i.test(nextUrl)) {
      res.status(400).json({ error: 'INVALID_URL', message: 'LiveKit URL wajib diawali wss:// atau ws://.' });
      return;
    }

    const cleanKey = typeof body.apiKey === 'string' ? body.apiKey.replace(/\s+/g, '') : '';
    const cleanSecret = typeof body.apiSecret === 'string' ? body.apiSecret.replace(/\s+/g, '') : '';

    const next: Partial<LiveKitServerConfig> = {
      ...existing,
      url: nextUrl,
      apiKey: cleanKey || existing.apiKey,
      apiSecret: cleanSecret || existing.apiSecret,
      maxLiveParticipants: Math.min(8, Math.max(2, Number(body.maxLiveParticipants ?? existing.maxLiveParticipants ?? 4))),
      maxShortDurationSec: Math.min(600, Math.max(15, Number(body.maxShortDurationSec ?? existing.maxShortDurationSec ?? 180))),
    };

    writeStoredConfig(next);
    const effective = getEffectiveLiveKitConfig();
    res.json({
      ok: true,
      configured: effective.configured,
      url: effective.url,
      maxLiveParticipants: effective.maxLiveParticipants,
      maxShortDurationSec: effective.maxShortDurationSec,
    });
  });

  // Admin-only: verify real LiveKit connectivity
  app.post('/api/admin/livekit/test', requireAuth, requireAdmin, async (_req: AuthedRequest, res: Response) => {
    const cfg = getEffectiveLiveKitConfig();
    if (!cfg.configured) {
      res.status(400).json({ ok: false, message: 'LiveKit URL, API Key, and API Secret are required.' });
      return;
    }
    try {
      const client = new RoomServiceClient(httpUrlFromWs(cfg.url), cfg.apiKey, cfg.apiSecret);
      const rooms = await client.listRooms();
      res.json({ ok: true, roomCount: rooms.length, message: `Terhubung ke LiveKit! (${rooms.length} ruang aktif)` });
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Unable to reach LiveKit server.';
      const isBadCreds = /invalid token|unauthorized|401|forbidden/i.test(raw);
      res.status(502).json({
        ok: false,
        message: isBadCreds
          ? 'LiveKit menolak kredensial (invalid token). Pastikan API Key & API Secret disalin utuh tanpa spasi dari proyek LiveKit yang SAMA dengan WebSocket URL (wss://...), posisi Key dan Secret tidak tertukar, dan bukan JWT Token.'
          : raw,
      });
    }
  });

  // Vite dev middleware vs production static serve
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`DRAEVERSE server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start DRAEVERSE server:', err);
  process.exit(1);
});
