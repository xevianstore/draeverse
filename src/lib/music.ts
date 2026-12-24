export type RepeatMode = 'off' | 'all' | 'one';

export type PlaybackRate = 0.75 | 1 | 1.25 | 1.5;

export interface MusicTrack {
  videoId: string;
  title: string;
  artist: string;
  album?: string;
  durationText: string;
  durationSec: number;
  thumbnailUrl: string;
}

export interface MusicPlaylist {
  id: string;
  name: string;
  description?: string;
  tracks: MusicTrack[];
  createdAt: number;
  updatedAt: number;
}

export interface MusicSearchResponse {
  query: string;
  items: MusicTrack[];
}

export function parseMusicDuration(text?: string): number {
  if (!text) return 0;
  const parts = text
    .trim()
    .split(/[:.]/)
    .map((p) => Number(p));
  if (parts.some((p) => !Number.isFinite(p) || p < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

export function formatMusicTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatRemainingTime(currentSec: number, durationSec: number): string {
  const remaining = Math.max(0, Math.floor(durationSec - currentSec));
  return `-${formatMusicTime(remaining)}`;
}

export function formatTimerRemaining(endsAt: number | null, nowMs: number): string {
  if (!endsAt) return '';
  const diffSec = Math.max(0, Math.ceil((endsAt - nowMs) / 1000));
  if (diffSec <= 0) return '';
  const m = Math.floor(diffSec / 60);
  const s = diffSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
