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

// --- Safe YouTube RSS & oEmbed helpers (no API key required) ---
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

function parseYouTubeRssXml(xml: string, forceShort: boolean | null): {
  channelTitle: string;
  channelId: string;
  items: ParsedYtItem[];
} {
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

const YT_FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; DRAEVERSE/1.0)',
  'Accept-Language': 'id,en;q=0.8',
};

async function fetchYtText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: YT_FETCH_HEADERS,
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

  // Fetch channel HTML page to obtain channelId (if needed) + title + avatar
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

  const longPlaylist = `UULF${channelId.slice(2)}`;
  const shortsPlaylist = `UUSH${channelId.slice(2)}`;

  const [uulfXml, uushXml, allXml] = await Promise.all([
    fetchYtText(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(longPlaylist)}`),
    fetchYtText(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(shortsPlaylist)}`),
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

// --- Live YouTube Search (zero API key, strict allowlist, 10-min TTL cache) ---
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

  // Extract videoRenderer entries for long-form videos, or as fallback if Shorts shelf had few items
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
          if (type === 'short' && sec > 180) {
            // Skip long videos in Shorts fallback
          } else {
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

// --- TikTok Official Embed Tag Feed & Resolve (zero API key, strict allowlist, 10-min cache) ---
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
  const cacheKey = `${primaryTag}`;
  const cached = tiktokFeedCache.get(cacheKey);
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
    tiktokFeedCache.set(cacheKey, { expiresAt: Date.now() + TIKTOK_FEED_TTL_MS, items });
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

  // Resolve short vt.tiktok.com / vm.tiktok.com redirect safely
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
        // ignore invalid redirect
      }
    }
  }

  if (!videoId) {
    throw new Error('ID video TikTok tidak ditemukan dari tautan tersebut.');
  }

  // Try official TikTok oEmbed for title & author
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
    // Fallback gracefully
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

// --- Music Search Helper (Official Song Search, zero API key, 10-min cache) ---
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

          // Filter out view/play count segments like "3,1 jt x ditonton" or "274 jt pemutaran"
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

  // Primary: fast GET music.youtube.com/search HTML initialData (returns official Lagu + square album art)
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

  // Fallback: standard search endpoint if music catalog returned too few tracks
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

  // Public live Shorts feed (TikTok official embed tags, zero API key)
  app.get('/api/shorts/feed', async (req: Request, res: Response) => {
    const tag = typeof req.query.tag === 'string' ? req.query.tag.trim().slice(0, 40) : 'indonesia';
    const rawLimit = Number(req.query.limit || 18);
    const maxItems = Number.isFinite(rawLimit) ? Math.min(24, Math.max(1, Math.floor(rawLimit))) : 18;
    try {
      const result = await fetchTikTokTagFeed(tag, maxItems);
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: 'SHORTS_FEED_ERROR',
        message: err instanceof Error ? err.message : 'Gagal memuat Shorts saat ini.',
      });
    }
  });

  // Public TikTok short link resolver & oEmbed metadata lookup
  app.get('/api/shorts/resolve', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 400) {
      res.status(400).json({ error: 'INVALID_URL', message: 'Masukkan tautan video yang valid.' });
      return;
    }
    try {
      const info = await resolveTikTokUrl(rawUrl);
      res.json(info);
    } catch (err) {
      res.status(400).json({
        error: 'SHORTS_RESOLVE_ERROR',
        message: err instanceof Error ? err.message : 'Tidak dapat membaca info video.',
      });
    }
  });

  // Public Music search endpoint (zero API key, 10-min cache)
  app.get('/api/music/search', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const rawLimit = Number(req.query.limit || 20);
    const maxItems = Number.isFinite(rawLimit) ? Math.min(24, Math.max(1, Math.floor(rawLimit))) : 20;
    try {
      const items = await searchMusicTracks(q, maxItems);
      res.json({ query: q, items });
    } catch (err) {
      res.status(502).json({
        error: 'MUSIC_SEARCH_ERROR',
        message: err instanceof Error ? err.message : 'Gagal memuat katalog musik.',
      });
    }
  });

  // Public live YouTube search (zero API key required, strict allowlist)
  app.get('/api/youtube/search', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const type = req.query.type === 'short' ? 'short' : 'video';
    const rawLimit = Number(req.query.limit || 18);
    const maxItems = Number.isFinite(rawLimit) ? Math.min(24, Math.max(1, Math.floor(rawLimit))) : 18;
    try {
      const items = await searchYouTubePublic(q, type, maxItems);
      res.json({ query: q, type, items });
    } catch (err) {
      res.status(502).json({
        error: 'YOUTUBE_SEARCH_ERROR',
        message: err instanceof Error ? err.message : 'Gagal memuat video dari YouTube.',
      });
    }
  });

  // Public YouTube oEmbed metadata lookup (strictly allowlisted YouTube IDs)
  app.get('/api/youtube/oembed', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const videoId = ytExtractVideoId(rawUrl);
    if (!videoId) {
      res.status(400).json({ error: 'INVALID_YOUTUBE_URL', message: 'Link video YouTube tidak valid.' });
      return;
    }
    const isShort = /youtube\.com\/shorts\/[a-zA-Z0-9_-]{11}/i.test(rawUrl);
    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${videoId}`
      )}&format=json`;
      const upstream = await fetch(oembedUrl, {
        headers: YT_FETCH_HEADERS,
        signal: AbortSignal.timeout(7000),
      });
      if (!upstream.ok) {
        res.status(404).json({ error: 'YOUTUBE_NOT_FOUND', message: 'Video YouTube tidak ditemukan atau bersifat privat.' });
        return;
      }
      const data = (await upstream.json()) as {
        title?: string;
        author_name?: string;
        author_url?: string;
        thumbnail_url?: string;
      };
      res.json({
        videoId,
        title: (data.title || '').slice(0, 120),
        authorName: (data.author_name || '').slice(0, 80),
        authorUrl: data.author_url || '',
        thumbnailUrl: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        isShort,
      });
    } catch {
      res.status(502).json({ error: 'YOUTUBE_FETCH_FAILED', message: 'Gagal mengambil info video YouTube.' });
    }
  });

  // Public YouTube channel / playlist RSS feed sync (zero API key required)
  app.get('/api/youtube/channel', async (req: Request, res: Response) => {
    const input = typeof req.query.input === 'string' ? req.query.input.trim() : '';
    if (!input || input.length > 300) {
      res.status(400).json({ error: 'INVALID_INPUT', message: 'Masukkan URL channel, @handle, atau playlist YouTube.' });
      return;
    }
    try {
      const result = await resolveYouTubeChannelFeed(input);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: 'YOUTUBE_CHANNEL_ERROR',
        message: err instanceof Error ? err.message : 'Gagal membaca channel YouTube.',
      });
    }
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
