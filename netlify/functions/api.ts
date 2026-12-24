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
  queryStringParameters?: Record<string, string | undefined> | null;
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

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => {
      const code = parseInt(h, 16);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&');
}

function ytExtractVideoId(raw: string): string | null {
  const t = raw.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(t)) return t;
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=)([a-zA-Z0-9_-]{11})/,
    /(?:youtube-nocookie\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/,
  ];
  for (const re of patterns) {
    const m = t.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

interface ParsedYtItem {
  videoId: string;
  title: string;
  description: string;
  publishedAt: string;
  thumbnailUrl: string;
  watchUrl: string;
  isShort: boolean;
  channelId: string;
  channelTitle: string;
}

function parseYouTubeRssXml(xml: string, forceShort: boolean | null) {
  const feedTitleMatch = xml.match(/<feed[^>]*>[\s\S]*?<title>([^<]*)<\/title>/);
  const feedChanMatch = xml.match(/<yt:channelId>([^<]+)<\/yt:channelId>/);
  const channelTitle = feedTitleMatch ? decodeXmlEntities(feedTitleMatch[1].trim()) : '';
  const channelId = feedChanMatch ? feedChanMatch[1].trim() : '';

  const entryMatches = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
  const items: ParsedYtItem[] = [];
  for (const entry of entryMatches) {
    const vidMatch = entry.match(/<yt:videoId>([a-zA-Z0-9_-]{11})<\/yt:videoId>/);
    if (!vidMatch?.[1]) continue;
    const videoId = vidMatch[1];
    const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/);
    const pubMatch = entry.match(/<published>([^<]+)<\/published>/);
    const descMatch = entry.match(/<media:description>([\s\S]*?)<\/media:description>/);
    const authorMatch = entry.match(/<author>\s*<name>([\s\S]*?)<\/name>/);
    const chanMatch = entry.match(/<yt:channelId>([^<]+)<\/yt:channelId>/);
    const linkMatch = entry.match(/<link[^>]+href="([^"]+)"/);

    const title = titleMatch ? decodeXmlEntities(titleMatch[1].trim()) : 'YouTube Video';
    const description = descMatch ? decodeXmlEntities(descMatch[1].trim()).slice(0, 400) : '';
    const linkHref = linkMatch ? linkMatch[1] : '';
    const isShort =
      forceShort !== null
        ? forceShort
        : /\/shorts\//i.test(linkHref) || /#shorts?\b/i.test(`${title} ${description}`);

    items.push({
      videoId,
      title: title.slice(0, 120),
      description,
      publishedAt: pubMatch ? pubMatch[1].trim() : new Date().toISOString(),
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      watchUrl: isShort
        ? `https://www.youtube.com/shorts/${videoId}`
        : `https://www.youtube.com/watch?v=${videoId}`,
      isShort,
      channelId: chanMatch ? chanMatch[1].trim() : channelId,
      channelTitle: authorMatch ? decodeXmlEntities(authorMatch[1].trim()) : channelTitle,
    });
  }
  return { channelTitle, channelId, items };
}

function parseSafeYouTubeTarget(rawInput: string):
  | { kind: 'channelId'; value: string; pageUrl: string }
  | { kind: 'playlistId'; value: string; pageUrl: string }
  | { kind: 'handle'; value: string; pageUrl: string }
  | { kind: 'custom'; value: string; pageUrl: string }
  | null {
  const trimmed = rawInput.trim();
  if (/^UC[a-zA-Z0-9_-]{20,28}$/.test(trimmed)) {
    return { kind: 'channelId', value: trimmed, pageUrl: `https://www.youtube.com/channel/${trimmed}` };
  }
  if (/^@[a-zA-Z0-9._-]{2,60}$/.test(trimmed)) {
    return { kind: 'handle', value: trimmed, pageUrl: `https://www.youtube.com/${trimmed}` };
  }
  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(host)) return null;

  const listId = parsed.searchParams.get('list');
  if (listId && /^[a-zA-Z0-9_-]{10,60}$/.test(listId) && parsed.pathname.includes('/playlist')) {
    return {
      kind: 'playlistId',
      value: listId,
      pageUrl: `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`,
    };
  }

  const segs = parsed.pathname.split('/').filter(Boolean);
  if (segs[0] === 'channel' && segs[1] && /^UC[a-zA-Z0-9_-]{20,28}$/.test(segs[1])) {
    return { kind: 'channelId', value: segs[1], pageUrl: `https://www.youtube.com/channel/${segs[1]}` };
  }
  if (segs[0]?.startsWith('@') && /^@[a-zA-Z0-9._-]{2,60}$/.test(segs[0])) {
    return { kind: 'handle', value: segs[0], pageUrl: `https://www.youtube.com/${segs[0]}` };
  }
  if ((segs[0] === 'c' || segs[0] === 'user') && segs[1]) {
    const slug = segs[1].replace(/[^a-zA-Z0-9._-]/g, '');
    if (slug.length >= 2) {
      return { kind: 'custom', value: `${segs[0]}/${slug}`, pageUrl: `https://www.youtube.com/${segs[0]}/${slug}` };
    }
  }
  if (
    segs.length === 1 &&
    !['watch', 'shorts', 'live', 'playlist', 'results', 'feed', 'embed'].includes(segs[0].toLowerCase()) &&
    /^[a-zA-Z0-9._-]{2,60}$/.test(segs[0])
  ) {
    return { kind: 'handle', value: `@${segs[0]}`, pageUrl: `https://www.youtube.com/@${segs[0]}` };
  }
  return null;
}

async function fetchYtText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; DRAEVERSE/1.0)',
        'Accept-Language': 'id,en;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function resolveYouTubeChannelFeed(rawInput: string) {
  const target = parseSafeYouTubeTarget(rawInput);
  if (!target) {
    throw new Error('Link channel atau playlist YouTube tidak valid. Contoh: https://www.youtube.com/@namachannel');
  }

  let channelId = target.kind === 'channelId' ? target.value : '';
  let channelTitle = '';
  let avatarUrl = '';
  let handle = target.kind === 'handle' ? target.value : '';

  if (target.kind === 'playlistId') {
    const xml = await fetchYtText(
      `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(target.value)}`
    );
    if (!xml) throw new Error('Playlist YouTube tidak ditemukan atau bersifat privat.');
    const parsed = parseYouTubeRssXml(xml, null);
    const sorted = parsed.items.sort(
      (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    );
    return {
      channelId: parsed.channelId || target.value,
      channelTitle: parsed.channelTitle || 'YouTube Playlist',
      handle: '',
      channelUrl: target.pageUrl,
      avatarUrl: sorted[0]?.thumbnailUrl || '',
      playlistId: target.value,
      videos: sorted.filter((i) => !i.isShort).slice(0, 15),
      shorts: sorted.filter((i) => i.isShort).slice(0, 15),
    };
  }

  const html = await fetchYtText(target.pageUrl);
  if (html) {
    if (!channelId) {
      const mExt = html.match(/"externalId":"(UC[a-zA-Z0-9_-]{20,28})"/);
      const mMeta = html.match(/itemprop="identifier"[^>]*content="(UC[a-zA-Z0-9_-]{20,28})"/);
      const mRss = html.match(/feeds\/videos\.xml\?channel_id=(UC[a-zA-Z0-9_-]{20,28})/);
      channelId = mExt?.[1] || mMeta?.[1] || mRss?.[1] || '';
    }
    const mTitle = html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i);
    if (mTitle?.[1]) channelTitle = decodeXmlEntities(mTitle[1].trim());
    const mAvatar = html.match(/<meta\s+property="og:image"\s+content="(https:\/\/[^"]+)"/i);
    if (mAvatar?.[1]) avatarUrl = decodeXmlEntities(mAvatar[1].trim());
    if (!handle) {
      const mHandle = html.match(/"vanityChannelUrl":"https?:\/\/www\.youtube\.com\/(@[a-zA-Z0-9._-]+)"/);
      if (mHandle?.[1]) handle = mHandle[1];
    }
  }

  if (!channelId) {
    throw new Error('Channel YouTube tidak ditemukan. Coba gunakan link lengkap https://www.youtube.com/channel/UC... atau @handle.');
  }

  const [uulfXml, uushXml, allXml] = await Promise.all([
    fetchYtText(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(`UULF${channelId.slice(2)}`)}`),
    fetchYtText(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(`UUSH${channelId.slice(2)}`)}`),
    fetchYtText(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`),
  ]);

  if (!uulfXml && !uushXml && !allXml) {
    throw new Error('Gagal membaca daftar video dari channel YouTube tersebut.');
  }

  const videoMap = new Map<string, ParsedYtItem>();
  const shortMap = new Map<string, ParsedYtItem>();

  if (uulfXml) {
    const parsed = parseYouTubeRssXml(uulfXml, false);
    if (!channelTitle && parsed.channelTitle) channelTitle = parsed.channelTitle;
    parsed.items.forEach((it) => videoMap.set(it.videoId, it));
  }
  if (uushXml) {
    const parsed = parseYouTubeRssXml(uushXml, true);
    if (!channelTitle && parsed.channelTitle) channelTitle = parsed.channelTitle;
    parsed.items.forEach((it) => shortMap.set(it.videoId, it));
  }
  if (allXml) {
    const parsed = parseYouTubeRssXml(allXml, null);
    if (!channelTitle && parsed.channelTitle) channelTitle = parsed.channelTitle;
    parsed.items.forEach((it) => {
      if (shortMap.has(it.videoId) || videoMap.has(it.videoId)) return;
      if (it.isShort) shortMap.set(it.videoId, it);
      else videoMap.set(it.videoId, it);
    });
  }

  const videos = Array.from(videoMap.values())
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
    .slice(0, 15);
  const shorts = Array.from(shortMap.values())
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
    .slice(0, 15);

  return {
    channelId,
    channelTitle: channelTitle || handle || 'YouTube Channel',
    handle,
    channelUrl: `https://www.youtube.com/channel/${channelId}`,
    avatarUrl: avatarUrl || videos[0]?.thumbnailUrl || shorts[0]?.thumbnailUrl || '',
    videos,
    shorts,
  };
}

const ytSearchCache = new Map<string, { expiresAt: number; items: (ParsedYtItem & { durationText?: string; viewsText?: string; publishedText?: string })[] }>();
const YT_SEARCH_TTL_MS = 10 * 60 * 1000;

function extractRunsText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const n = node as { simpleText?: string; runs?: { text?: string }[]; content?: string };
  if (typeof n.simpleText === 'string') return n.simpleText;
  if (typeof n.content === 'string') return n.content;
  if (Array.isArray(n.runs)) return n.runs.map((r) => r?.text || '').join('');
  return '';
}

function parseLengthToSec(text: string): number {
  const parts = text.trim().split(/[:.]/).map((p) => Number(p));
  if (parts.some((p) => !Number.isFinite(p))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function extractYtInitialData(html: string): Record<string, unknown> | null {
  const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!m?.[1]) return null;
  try {
    return JSON.parse(m[1]) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function searchYouTubePublic(
  rawQuery: string,
  type: 'video' | 'short',
  maxItems = 20
): Promise<(ParsedYtItem & { durationText?: string; viewsText?: string; publishedText?: string })[]> {
  const cleanQuery = rawQuery.trim().slice(0, 100);
  const queryText =
    cleanQuery || (type === 'short' ? 'shorts viral musik hiburan indonesia' : 'musik hiburan indonesia terbaru');
  const effectiveQuery =
    type === 'short' && !/\bshorts?\b/i.test(queryText) ? `${queryText} #shorts` : queryText;

  const cacheKey = `${type}:${effectiveQuery.toLowerCase()}`;
  const cached = ytSearchCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.items.slice(0, maxItems);
  }

  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(effectiveQuery)}&hl=id&gl=ID`;
  const res = await fetch(searchUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error('Tidak dapat terhubung ke pencarian YouTube saat ini.');
  }
  const html = await res.text();
  const data = extractYtInitialData(html);
  if (!data) {
    throw new Error('Format respons YouTube berubah. Coba lagi nanti.');
  }

  const seen = new Set<string>();
  const items: (ParsedYtItem & { durationText?: string; viewsText?: string; publishedText?: string })[] = [];

  if (type === 'short') {
    const walkShorts = (node: unknown) => {
      if (!node || typeof node !== 'object' || items.length >= 24) return;
      if (Array.isArray(node)) {
        for (const x of node) walkShorts(x);
        return;
      }
      const obj = node as Record<string, unknown>;
      if (obj.shortsLockupViewModel && typeof obj.shortsLockupViewModel === 'object') {
        const s = obj.shortsLockupViewModel as Record<string, any>;
        const vid = String(s?.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId || '');
        if (/^[a-zA-Z0-9_-]{11}$/.test(vid) && !seen.has(vid)) {
          seen.add(vid);
          const title = String(s?.overlayMetadata?.primaryText?.content || 'YouTube Short').slice(0, 120);
          const viewsText = String(s?.overlayMetadata?.secondaryText?.content || '').slice(0, 40);
          items.push({
            videoId: vid,
            title,
            description: '',
            publishedAt: new Date().toISOString(),
            thumbnailUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            watchUrl: `https://www.youtube.com/shorts/${vid}`,
            isShort: true,
            channelId: '',
            channelTitle: 'YouTube Shorts',
            viewsText: viewsText || undefined,
          });
        }
      }
      if (obj.reelItemRenderer && typeof obj.reelItemRenderer === 'object') {
        const r = obj.reelItemRenderer as Record<string, any>;
        const vid = String(r?.videoId || '');
        if (/^[a-zA-Z0-9_-]{11}$/.test(vid) && !seen.has(vid)) {
          seen.add(vid);
          const title = extractRunsText(r?.headline) || 'YouTube Short';
          items.push({
            videoId: vid,
            title: title.slice(0, 120),
            description: '',
            publishedAt: new Date().toISOString(),
            thumbnailUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            watchUrl: `https://www.youtube.com/shorts/${vid}`,
            isShort: true,
            channelId: '',
            channelTitle: 'YouTube Shorts',
          });
        }
      }
      for (const k of Object.keys(obj)) walkShorts(obj[k]);
    };
    walkShorts(data);
  }

  if (type === 'video' || items.length < 6) {
    const walkVideos = (node: unknown) => {
      if (!node || typeof node !== 'object' || items.length >= 24) return;
      if (Array.isArray(node)) {
        for (const x of node) walkVideos(x);
        return;
      }
      const obj = node as Record<string, unknown>;
      if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
        const vr = obj.videoRenderer as Record<string, any>;
        const vid = String(vr?.videoId || '');
        if (/^[a-zA-Z0-9_-]{11}$/.test(vid) && !seen.has(vid)) {
          const durationText = extractRunsText(vr?.lengthText).trim();
          const sec = durationText ? parseLengthToSec(durationText) : 0;
          if (!(type === 'short' && sec > 180)) {
            seen.add(vid);
            const title = extractRunsText(vr?.title) || 'YouTube Video';
            const channelTitle = extractRunsText(vr?.ownerText) || extractRunsText(vr?.longBylineText) || 'YouTube';
            const viewsText = extractRunsText(vr?.shortViewCountText) || extractRunsText(vr?.viewCountText);
            const publishedText = extractRunsText(vr?.publishedTimeText);
            const desc = Array.isArray(vr?.detailedMetadataSnippets)
              ? extractRunsText(vr.detailedMetadataSnippets[0]?.snippetText)
              : '';
            items.push({
              videoId: vid,
              title: title.slice(0, 120),
              description: desc.slice(0, 300),
              publishedAt: new Date().toISOString(),
              thumbnailUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
              watchUrl:
                type === 'short'
                  ? `https://www.youtube.com/shorts/${vid}`
                  : `https://www.youtube.com/watch?v=${vid}`,
              isShort: type === 'short',
              channelId: String(vr?.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || ''),
              channelTitle: channelTitle.slice(0, 80),
              durationText: durationText || undefined,
              viewsText: viewsText ? viewsText.slice(0, 40) : undefined,
              publishedText: publishedText ? publishedText.slice(0, 40) : undefined,
            });
          }
        }
      }
      for (const k of Object.keys(obj)) walkVideos(obj[k]);
    };
    walkVideos(data);
  }

  ytSearchCache.set(cacheKey, { expiresAt: Date.now() + YT_SEARCH_TTL_MS, items });
  if (ytSearchCache.size > 60) {
    const oldestKey = ytSearchCache.keys().next().value;
    if (oldestKey) ytSearchCache.delete(oldestKey);
  }
  return items.slice(0, maxItems);
}

interface TikTokShortParsed {
  videoId: string;
  title: string;
  authorHandle: string;
  coverUrl: string;
  watchUrl: string;
  playCount: number;
  width?: number;
  height?: number;
}

const tiktokFeedCache = new Map<string, { expiresAt: number; items: TikTokShortParsed[] }>();
const TIKTOK_FEED_TTL_MS = 10 * 60 * 1000;

const TIKTOK_TAG_MAP: Record<string, string> = {
  all: 'indonesia',
  indonesia: 'indonesia',
  fyp: 'fyp',
  viral: 'viral',
  trending: 'trending',
  musik: 'music',
  music: 'music',
  dance: 'dance',
  'dance challenge': 'dance',
  komedi: 'comedy',
  comedy: 'comedy',
  hiburan: 'entertainment',
  entertainment: 'entertainment',
  gaming: 'gaming',
  vlog: 'vlog',
  'artist moments': 'music',
  'behind the scenes': 'bts',
  'vocal covers': 'singing',
  'daily life': 'dailyvlog',
  'fan content': 'fyp',
};

function sanitizeTikTokTag(raw?: string): string {
  const clean = (raw || '').trim().toLowerCase();
  if (TIKTOK_TAG_MAP[clean]) return TIKTOK_TAG_MAP[clean];
  const slug = clean.replace(/^#/, '').replace(/[^a-z0-9]/g, '').slice(0, 32);
  return slug.length >= 2 ? slug : 'indonesia';
}

async function fetchTikTokTagFeed(rawTag?: string, maxItems = 18): Promise<{ tag: string; items: TikTokShortParsed[] }> {
  const primaryTag = sanitizeTikTokTag(rawTag);
  const cached = tiktokFeedCache.get(primaryTag);
  if (cached && Date.now() < cached.expiresAt) {
    return { tag: primaryTag, items: cached.items.slice(0, maxItems) };
  }

  const tagsToFetch =
    primaryTag === 'indonesia'
      ? ['indonesia', 'music', 'dance']
      : [primaryTag, 'viral'];

  const results = await Promise.allSettled(
    tagsToFetch.map(async (tag) => {
      const url = `https://www.tiktok.com/embed/tag/${encodeURIComponent(tag)}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return [];
      const html = await res.text();
      const m = html.match(/<script id="__FRONTITY_CONNECT_STATE__"[^>]*>([\s\S]*?)<\/script>/);
      if (!m?.[1]) return [];
      const parsed = JSON.parse(m[1]) as Record<string, any>;
      const dataObj = parsed?.source?.data || {};
      const entry = dataObj[`/embed/tag/${tag}`] || Object.values(dataObj).find((v: any) => Array.isArray(v?.videoList));
      const list = Array.isArray(entry?.videoList) ? entry.videoList : [];
      const out: TikTokShortParsed[] = [];
      for (const v of list) {
        const vid = String(v?.id || '');
        if (!/^\d{15,22}$/.test(vid) || v?.privateItem) continue;
        const author = String(v?.authorUniqueId || 'creator').replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 40) || 'creator';
        const cover = String(v?.coverUrl || v?.originCoverUrl || '');
        out.push({
          videoId: vid,
          title: String(v?.desc || 'Video Pendek').trim().slice(0, 140) || 'Video Pendek',
          authorHandle: author,
          coverUrl: /^https:\/\//i.test(cover) ? cover : '',
          watchUrl: `https://www.tiktok.com/@${author}/video/${vid}`,
          playCount: Number(v?.playCount || 0) || 0,
          width: Number(v?.width || 0) || undefined,
          height: Number(v?.height || 0) || undefined,
        });
      }
      return out;
    })
  );

  const seen = new Set<string>();
  const items: TikTokShortParsed[] = [];
  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    for (const item of r.value) {
      if (seen.has(item.videoId)) continue;
      seen.add(item.videoId);
      items.push(item);
    }
  }

  if (items.length > 0) {
    tiktokFeedCache.set(primaryTag, { expiresAt: Date.now() + TIKTOK_FEED_TTL_MS, items });
    if (tiktokFeedCache.size > 40) {
      const oldest = tiktokFeedCache.keys().next().value;
      if (oldest) tiktokFeedCache.delete(oldest);
    }
  }
  return { tag: primaryTag, items: items.slice(0, maxItems) };
}

function isAllowedTikTokHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'tiktok.com' || h.endsWith('.tiktok.com');
}

function extractTikTokIdServer(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^\d{15,22}$/.test(trimmed)) return trimmed;
  const patterns = [
    /tiktok\.com\/@[^/]+\/video\/(\d{15,22})/i,
    /tiktok\.com\/embed\/v2\/(\d{15,22})/i,
    /tiktok\.com\/player\/v1\/(\d{15,22})/i,
    /\/video\/(\d{15,22})/i,
  ];
  for (const re of patterns) {
    const m = trimmed.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

async function resolveTikTokUrl(rawUrl: string) {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Link video pendek tidak valid.');
  }
  if (!['https:', 'http:'].includes(parsed.protocol) || !isAllowedTikTokHost(parsed.hostname)) {
    throw new Error('Gunakan tautan resmi TikTok (tiktok.com / vt.tiktok.com).');
  }
  let canonicalUrl = parsed.toString();
  let videoId = extractTikTokIdServer(canonicalUrl);
  if (!videoId) {
    const hop = await fetch(canonicalUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; DRAEVERSE/1.0)' },
      signal: AbortSignal.timeout(6000),
    });
    const loc = hop.headers.get('location') || '';
    if (loc) {
      try {
        const nextUrl = new URL(loc, canonicalUrl);
        if (isAllowedTikTokHost(nextUrl.hostname)) {
          canonicalUrl = nextUrl.toString();
          videoId = extractTikTokIdServer(canonicalUrl);
        }
      } catch {
        // ignore
      }
    }
  }
  if (!videoId) throw new Error('ID video TikTok tidak ditemukan dari tautan tersebut.');

  let title = '';
  let authorName = '';
  let authorUrl = '';
  let thumbnailUrl = '';
  try {
    const oeRes = await fetch(
      `https://www.tiktok.com/oembed?url=${encodeURIComponent(canonicalUrl)}`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (oeRes.ok) {
      const oe = (await oeRes.json()) as {
        title?: string;
        author_name?: string;
        author_url?: string;
        thumbnail_url?: string;
      };
      title = (oe.title || '').slice(0, 120);
      authorName = (oe.author_name || '').slice(0, 80);
      authorUrl = oe.author_url || '';
      thumbnailUrl = oe.thumbnail_url || '';
    }
  } catch {
    // ignore
  }
  return {
    videoId,
    title: title || 'Short Video',
    authorName,
    authorUrl,
    thumbnailUrl,
    watchUrl: canonicalUrl,
  };
}

interface MusicTrackParsed {
  videoId: string;
  title: string;
  artist: string;
  album?: string;
  durationText: string;
  durationSec: number;
  thumbnailUrl: string;
}

const musicSearchCache = new Map<string, { expiresAt: number; items: MusicTrackParsed[] }>();
const MUSIC_TTL_MS = 10 * 60 * 1000;

function decodeJsEscapedJsonString(escaped: string): string {
  // Let JSON.parse handle \uXXXX escapes natively; decoding \u beforehand corrupts escaped quotes/backslashes.
  return escaped
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\'/g, "'")
    .replace(/\\\\/g, '\\');
}

function parseMusicTracksFromData(data: Record<string, any>): {
  songs: MusicTrackParsed[];
  videos: MusicTrackParsed[];
} {
  const seen = new Set<string>();
  const songs: MusicTrackParsed[] = [];
  const videos: MusicTrackParsed[] = [];

  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object' || songs.length + videos.length >= 40) return;
    if (Array.isArray(node)) {
      for (const entry of node) walk(entry);
      return;
    }
    const obj = node as Record<string, any>;
    const m = obj.musicResponsiveListItemRenderer;
    if (m && typeof m === 'object') {
      const vid = String(
        m?.playlistItemData?.videoId ||
          m?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
            ?.playNavigationEndpoint?.watchEndpoint?.videoId ||
          ''
      );
      if (/^[a-zA-Z0-9_-]{11}$/.test(vid) && !seen.has(vid)) {
        const titleRuns =
          m?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
        const title = titleRuns.map((r: any) => String(r?.text || '')).join('').trim();
        if (title) {
          const subRuns =
            m?.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
          const rawSub = subRuns.map((r: any) => String(r?.text || '')).join('').trim();
          const segments = rawSub
            .split(/\s*[•·]\s*/)
            .map((s: string) => s.trim())
            .filter(Boolean);

          const firstLower = (segments[0] || '').toLowerCase();
          const isSong = firstLower === 'lagu' || firstLower === 'song';
          const isVideoType = firstLower === 'video';
          const bodySegments = isSong || isVideoType ? segments.slice(1) : segments;
          const nonMetric = bodySegments.filter(
            (s: string) => !/(ditonton|views?|pemutaran|plays?)$/i.test(s)
          );

          const lastSeg = nonMetric[nonMetric.length - 1] || '';
          const hasDuration = /^\d{1,2}[:.]\d{2}(?:[:.]\d{2})?$/.test(lastSeg);
          const durationText = hasDuration ? lastSeg.replace(/\./g, ':') : '';
          const durationSec = durationText ? parseLengthToSec(durationText) : 0;

          const artist = nonMetric[0] || 'Artis';
          const album =
            hasDuration && nonMetric.length >= 3
              ? nonMetric[nonMetric.length - 2]
              : !hasDuration && nonMetric.length >= 2
              ? nonMetric[1]
              : undefined;

          const thumbs = m?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
          const rawThumb = String(thumbs[thumbs.length - 1]?.url || '');
          const thumbnailUrl = rawThumb
            ? rawThumb.replace(/=w\d+-h\d+/, '=w544-h544')
            : `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;

          seen.add(vid);
          const track: MusicTrackParsed = {
            videoId: vid,
            title: title.slice(0, 120),
            artist: artist.slice(0, 80),
            album: album && album !== artist ? album.slice(0, 80) : undefined,
            durationText,
            durationSec,
            thumbnailUrl,
          };

          if (isSong) songs.push(track);
          else videos.push(track);
        }
      }
    }
    for (const key of Object.keys(obj)) {
      walk(obj[key]);
    }
  };

  walk(data);
  return { songs, videos };
}

async function searchMusicTracks(rawQuery: string, maxItems = 20): Promise<MusicTrackParsed[]> {
  const cleanQuery = rawQuery.trim().slice(0, 100) || 'pop indonesia terbaru';
  const cacheKey = cleanQuery.toLowerCase();
  const cached = musicSearchCache.get(cacheKey);
  if (cached && cached.items.length > 0 && Date.now() < cached.expiresAt) {
    return cached.items.slice(0, maxItems);
  }

  let items: MusicTrackParsed[] = [];

  try {
    const res = await fetch(
      `https://music.youtube.com/search?q=${encodeURIComponent(cleanQuery)}`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8',
        },
        signal: AbortSignal.timeout(9000),
      }
    );
    if (res.ok) {
      const html = await res.text();
      const matches = html.matchAll(/data:\s*'((?:\\.|[^'\\])*)'/g);
      const collectedSongs: MusicTrackParsed[] = [];
      const collectedVideos: MusicTrackParsed[] = [];
      for (const m of matches) {
        if (!m[1] || m[1].length < 5000) continue;
        try {
          const decoded = decodeJsEscapedJsonString(m[1]);
          if (!decoded.includes('musicResponsiveListItemRenderer')) continue;
          const parsed = JSON.parse(decoded) as Record<string, any>;
          const { songs, videos } = parseMusicTracksFromData(parsed);
          collectedSongs.push(...songs);
          collectedVideos.push(...videos);
        } catch {
          // skip non-JSON chunk
        }
      }
      const dedup = new Set<string>();
      for (const t of [...collectedSongs, ...collectedVideos]) {
        if (dedup.has(t.videoId)) continue;
        dedup.add(t.videoId);
        items.push(t);
        if (items.length >= 24) break;
      }
    }
  } catch (err) {
    console.error('YT Music HTML search warning:', err);
  }

  if (items.length < 4) {
    try {
      const fallback = await searchYouTubePublic(`${cleanQuery} official audio`, 'video', 24);
      const dedup = new Set(items.map((t) => t.videoId));
      for (const v of fallback) {
        if (dedup.has(v.videoId)) continue;
        dedup.add(v.videoId);
        items.push({
          videoId: v.videoId,
          title: v.title.slice(0, 120),
          artist: (v.channelTitle || 'Artis').slice(0, 80),
          durationText: v.durationText || '',
          durationSec: v.durationText ? parseLengthToSec(v.durationText) : 0,
          thumbnailUrl: v.thumbnailUrl || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
        });
        if (items.length >= 24) break;
      }
    } catch (err) {
      console.error('Music fallback search warning:', err);
    }
  }

  if (items.length > 0) {
    musicSearchCache.set(cacheKey, { expiresAt: Date.now() + MUSIC_TTL_MS, items });
    if (musicSearchCache.size > 60) {
      const oldest = musicSearchCache.keys().next().value;
      if (oldest) musicSearchCache.delete(oldest);
    }
  }
  return items.slice(0, maxItems);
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

    // GET /api/shorts/feed
    if (method === 'GET' && route === '/api/shorts/feed') {
      let tag = event.queryStringParameters?.tag || '';
      let rawLimit = event.queryStringParameters?.limit || '';
      if ((!tag || !rawLimit) && event.rawUrl) {
        try {
          const sp = new URL(event.rawUrl).searchParams;
          if (!tag) tag = sp.get('tag') || '';
          if (!rawLimit) rawLimit = sp.get('limit') || '';
        } catch {
          // ignore
        }
      }
      const numLimit = Number(rawLimit || 18);
      const maxItems = Number.isFinite(numLimit) ? Math.min(24, Math.max(1, Math.floor(numLimit))) : 18;
      try {
        const result = await fetchTikTokTagFeed(tag || 'indonesia', maxItems);
        return json(200, result);
      } catch (err) {
        return json(502, {
          error: 'SHORTS_FEED_ERROR',
          message: err instanceof Error ? err.message : 'Gagal memuat Shorts saat ini.',
        });
      }
    }

    // GET /api/shorts/resolve
    if (method === 'GET' && route === '/api/shorts/resolve') {
      let rawUrl = event.queryStringParameters?.url || '';
      if (!rawUrl && event.rawUrl) {
        try {
          rawUrl = new URL(event.rawUrl).searchParams.get('url') || '';
        } catch {
          rawUrl = '';
        }
      }
      if (!rawUrl || rawUrl.length > 400) {
        return json(400, { error: 'INVALID_URL', message: 'Masukkan tautan video yang valid.' });
      }
      try {
        const info = await resolveTikTokUrl(rawUrl);
        return json(200, info);
      } catch (err) {
        return json(400, {
          error: 'SHORTS_RESOLVE_ERROR',
          message: err instanceof Error ? err.message : 'Tidak dapat membaca info video.',
        });
      }
    }

    // GET /api/music/search
    if (method === 'GET' && route === '/api/music/search') {
      let q = event.queryStringParameters?.q || '';
      let rawLimit = event.queryStringParameters?.limit || '';
      if ((!q || !rawLimit) && event.rawUrl) {
        try {
          const sp = new URL(event.rawUrl).searchParams;
          if (!q) q = sp.get('q') || '';
          if (!rawLimit) rawLimit = sp.get('limit') || '';
        } catch {
          // ignore
        }
      }
      const numLimit = Number(rawLimit || 20);
      const maxItems = Number.isFinite(numLimit) ? Math.min(24, Math.max(1, Math.floor(numLimit))) : 20;
      try {
        const items = await searchMusicTracks(q.trim().slice(0, 100), maxItems);
        return json(200, { query: q.trim().slice(0, 100), items });
      } catch (err) {
        return json(502, {
          error: 'MUSIC_SEARCH_ERROR',
          message: err instanceof Error ? err.message : 'Gagal memuat katalog musik.',
        });
      }
    }

    // GET /api/youtube/search
    if (method === 'GET' && route === '/api/youtube/search') {
      let q = event.queryStringParameters?.q || '';
      let rawType = event.queryStringParameters?.type || '';
      let rawLimit = event.queryStringParameters?.limit || '';
      if ((!q || !rawType) && event.rawUrl) {
        try {
          const sp = new URL(event.rawUrl).searchParams;
          if (!q) q = sp.get('q') || '';
          if (!rawType) rawType = sp.get('type') || '';
          if (!rawLimit) rawLimit = sp.get('limit') || '';
        } catch {
          // ignore
        }
      }
      const type = rawType === 'short' ? 'short' : 'video';
      const numLimit = Number(rawLimit || 18);
      const maxItems = Number.isFinite(numLimit) ? Math.min(24, Math.max(1, Math.floor(numLimit))) : 18;
      try {
        const items = await searchYouTubePublic(q.trim().slice(0, 100), type, maxItems);
        return json(200, { query: q.trim().slice(0, 100), type, items });
      } catch (err) {
        return json(502, {
          error: 'YOUTUBE_SEARCH_ERROR',
          message: err instanceof Error ? err.message : 'Gagal memuat video dari YouTube.',
        });
      }
    }

    // GET /api/youtube/oembed
    if (method === 'GET' && route === '/api/youtube/oembed') {
      let rawUrl = event.queryStringParameters?.url || '';
      if (!rawUrl && event.rawUrl) {
        try {
          rawUrl = new URL(event.rawUrl).searchParams.get('url') || '';
        } catch {
          rawUrl = '';
        }
      }
      const videoId = ytExtractVideoId(rawUrl);
      if (!videoId) {
        return json(400, { error: 'INVALID_YOUTUBE_URL', message: 'Link video YouTube tidak valid.' });
      }
      const isShort = /youtube\.com\/shorts\/[a-zA-Z0-9_-]{11}/i.test(rawUrl);
      try {
        const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
          `https://www.youtube.com/watch?v=${videoId}`
        )}&format=json`;
        const upstream = await fetch(oembedUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; DRAEVERSE/1.0)',
            'Accept-Language': 'id,en;q=0.8',
          },
          signal: AbortSignal.timeout(7000),
        });
        if (!upstream.ok) {
          return json(404, { error: 'YOUTUBE_NOT_FOUND', message: 'Video YouTube tidak ditemukan atau bersifat privat.' });
        }
        const data = (await upstream.json()) as {
          title?: string;
          author_name?: string;
          author_url?: string;
          thumbnail_url?: string;
        };
        return json(200, {
          videoId,
          title: (data.title || '').slice(0, 120),
          authorName: (data.author_name || '').slice(0, 80),
          authorUrl: data.author_url || '',
          thumbnailUrl: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          isShort,
        });
      } catch {
        return json(502, { error: 'YOUTUBE_FETCH_FAILED', message: 'Gagal mengambil info video YouTube.' });
      }
    }

    // GET /api/youtube/channel
    if (method === 'GET' && route === '/api/youtube/channel') {
      let input = event.queryStringParameters?.input || '';
      if (!input && event.rawUrl) {
        try {
          input = new URL(event.rawUrl).searchParams.get('input') || '';
        } catch {
          input = '';
        }
      }
      if (!input.trim() || input.length > 300) {
        return json(400, {
          error: 'INVALID_INPUT',
          message: 'Masukkan URL channel, @handle, atau playlist YouTube.',
        });
      }
      try {
        const result = await resolveYouTubeChannelFeed(input.trim());
        return json(200, result);
      } catch (err) {
        return json(400, {
          error: 'YOUTUBE_CHANNEL_ERROR',
          message: err instanceof Error ? err.message : 'Gagal membaca channel YouTube.',
        });
      }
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
