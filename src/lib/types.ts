import { Timestamp } from 'firebase/firestore';

export type NavRoute =
  | 'home'
  | 'feed'
  | 'chat'
  | 'discover'
  | 'communities'
  | 'shorts'
  | 'live'
  | 'artists'
  | 'media'
  | 'music'
  | 'notices'
  | 'friends'
  | 'profile'
  | 'admin';

export type UserRole = 'fan' | 'artist' | 'moderator' | 'staff' | 'admin';

export const SHORT_CATEGORIES = [
  'Artist Moments',
  'Behind The Scenes',
  'Dance Challenge',
  'Vocal Covers',
  'Music',
  'Daily Life',
  'Fan Content',
  'Entertainment',
] as const;

export type ShortCategory = (typeof SHORT_CATEGORIES)[number];

export const LIVE_FILTERS = ['All Live', 'Artists', 'Groups', 'Following', 'Popular'] as const;
export type LiveFilter = (typeof LIVE_FILTERS)[number];

export type LiveLayoutMode = 'single' | 'split2' | 'trio3' | 'grid4';

export const APPRECIATION_GIFTS = [
  { id: 'emerald_leaf', label: 'Emerald Leaf', emoji: '🌿', note: 'Kind blessing' },
  { id: 'champagne_star', label: 'Gold Crest', emoji: '✨', note: 'Champagne chime' },
  { id: 'camellia', label: 'White Camellia', emoji: '🤍', note: 'Conservatory bloom' },
  { id: 'royal_harp', label: 'Emerald Lyre', emoji: '🎶', note: 'Standing ovation' },
  { id: 'golden_crown', label: 'Sovereign Laurel', emoji: '👑', note: 'Grand tribute' },
] as const;

export const LIVE_EMOJIS = ['💚', '👏', '✨', '🎵', '🔥', '🤍', '👑', '🌿'] as const;

export interface UserProfile {
  uid: string;
  displayName: string;
  username: string;
  avatarUrl?: string;
  bio?: string;
  role: UserRole;
  isVerified: boolean;
  communityId?: string;
  followerCount: number;
  followingCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  notifyLiveStart: boolean;
  notifyFollowedLive: boolean;
  notifyGuestInvite: boolean;
  notifyScheduledEvent: boolean;
  blockedUserIds?: string[];
  updatedAt?: Timestamp;
}

export interface Community {
  id: string;
  name: string;
  slug: string;
  description: string;
  crestType: 'emerald' | 'gold' | 'botanical' | 'music' | 'celestial';
  bannerUrl?: string;
  memberCount: number;
  isFeatured: boolean;
  isPublic: boolean;
  createdByUid: string;
  createdAt?: Timestamp;
}

export interface Artist {
  id: string;
  ownerUid: string;
  stageName: string;
  handle: string;
  kind: 'artist' | 'group';
  communityId?: string;
  communityName?: string;
  avatarUrl?: string;
  bannerUrl?: string;
  bio?: string;
  isVerified: boolean;
  isFeatured: boolean;
  isPublic: boolean;
  followerCount: number;
  memberUids?: string[];
  createdAt?: Timestamp;
}

export interface ShortVideo {
  id: string;
  creatorUid: string;
  creatorName: string;
  creatorHandle: string;
  creatorAvatar?: string;
  communityId?: string;
  title: string;
  caption?: string;
  category: ShortCategory;
  hashtags?: string[];
  musicTitle?: string;
  videoUrl?: string;
  thumbnailUrl?: string;
  storagePath?: string;
  durationSec: number;
  visibility: 'public' | 'community' | 'private';
  isTrending: boolean;
  isFeatured: boolean;
  likesCount: number;
  commentsCount: number;
  bookmarksCount: number;
  viewsCount: number;
  createdAt?: Timestamp;
}

export interface VideoComment {
  id: string;
  videoId: string;
  authorUid: string;
  authorName: string;
  authorAvatar?: string;
  text: string;
  createdAt?: Timestamp;
}

export interface LiveStream {
  id: string;
  hostUid: string;
  hostName: string;
  hostAvatar?: string;
  hostKind: 'artist' | 'group';
  communityId?: string;
  communityName?: string;
  title: string;
  description?: string;
  coverUrl?: string;
  roomName: string;
  visibility: 'public' | 'community';
  status: 'preparing' | 'live' | 'ended';
  layoutMode: LiveLayoutMode;
  maxParticipants: number;
  slowModeSec: number;
  chatEnabled: boolean;
  allowGifts: boolean;
  allowReplay: boolean;
  pinnedMessageId?: string;
  pinnedMessageText?: string;
  moderatorUids?: string[];
  viewerCount: number;
  likesCount: number;
  createdAt?: Timestamp;
  endedAt?: Timestamp;
}

export interface LiveParticipant {
  id: string;
  streamId: string;
  userId: string;
  displayName: string;
  avatarUrl?: string;
  role: 'host' | 'guest' | 'viewer';
  micEnabled: boolean;
  camEnabled: boolean;
  status: 'active' | 'removed' | 'left';
  joinedAt?: Timestamp;
}

export interface LiveInvitation {
  id: string;
  streamId: string;
  streamTitle: string;
  hostUid: string;
  hostName: string;
  guestUid: string;
  guestName: string;
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled';
  createdAt?: Timestamp;
  respondedAt?: Timestamp;
}

export interface LiveMessage {
  id: string;
  streamId: string;
  authorUid: string;
  authorName: string;
  authorRole: UserRole;
  text: string;
  type: 'chat' | 'gift' | 'system';
  giftName?: string;
  isPinned: boolean;
  isDeleted: boolean;
  createdAt?: Timestamp;
}

export interface LiveReaction {
  id: string;
  streamId: string;
  userId: string;
  emoji: string;
  giftType?: string;
  createdAt?: Timestamp;
}

export interface LiveRecording {
  id: string;
  streamId: string;
  hostUid: string;
  hostName: string;
  title: string;
  description?: string;
  coverUrl?: string;
  videoUrl?: string;
  storagePath?: string;
  durationSec: number;
  replayEnabled: boolean;
  status: 'draft' | 'published' | 'disabled';
  publishedByUid?: string;
  createdAt?: Timestamp;
}

export interface ScheduledLive {
  id: string;
  hostUid: string;
  hostName: string;
  hostAvatar?: string;
  communityId?: string;
  communityName?: string;
  title: string;
  description?: string;
  coverUrl?: string;
  scheduledAt: Timestamp;
  reminderCount: number;
  status: 'upcoming' | 'live' | 'completed' | 'cancelled';
  isPublic: boolean;
  createdAt?: Timestamp;
}

export interface MediaItem {
  id: string;
  artistUid: string;
  artistName: string;
  title: string;
  description?: string;
  mediaType: 'video' | 'image' | 'replay';
  mediaUrl?: string;
  thumbnailUrl?: string;
  isPublic: boolean;
  createdAt?: Timestamp;
}

export interface YouTubeChannel {
  id: string;
  channelId: string;
  channelTitle: string;
  handle?: string;
  channelUrl: string;
  avatarUrl?: string;
  playlistId?: string;
  addedByUid: string;
  addedByName: string;
  isPublic: boolean;
  createdAt?: Timestamp;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  category: 'Announcement' | 'Event' | 'Release' | 'Maintenance';
  authorUid: string;
  isPinned: boolean;
  isPublic: boolean;
  createdAt?: Timestamp;
}

export interface AppNotification {
  id: string;
  recipientUid: string;
  actorUid: string;
  type:
    | 'live_start'
    | 'followed_live'
    | 'guest_invite'
    | 'scheduled_reminder'
    | 'friend_request'
    | 'friend_accepted'
    | 'follow'
    | 'like'
    | 'comment'
    | 'repost';
  title: string;
  body?: string;
  refId?: string;
  isRead: boolean;
  createdAt?: Timestamp;
}

export interface Friendship {
  id: string;
  participantUids: string[];
  requesterUid: string;
  recipientUid: string;
  requesterName: string;
  requesterAvatar?: string;
  recipientName: string;
  recipientAvatar?: string;
  status: 'pending' | 'accepted';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ReportItem {
  id: string;
  reporterUid: string;
  targetType: 'short' | 'live' | 'message' | 'user';
  targetId: string;
  reason: string;
  status: 'open' | 'reviewed' | 'resolved';
  createdAt?: Timestamp;
}

export interface PlatformPublicConfig {
  maxShortDurationSec: number;
  maxLiveParticipants: number;
  liveKitUrl?: string;
  cloudinaryCloudName?: string;
  cloudinaryUploadPreset?: string;
  isPublic: boolean;
}

export const POST_TOPICS = ['Umum', 'Artis', 'Musik', 'Acara', 'Tanya Jawab'] as const;
export type PostTopic = (typeof POST_TOPICS)[number];

export interface Post {
  id: string;
  authorUid: string;
  authorName: string;
  authorHandle: string;
  authorAvatar?: string;
  authorRole: UserRole;
  content: string;
  topic: PostTopic;
  hashtags?: string[];
  likesCount: number;
  repliesCount: number;
  repostsCount: number;
  isPinned: boolean;
  createdAt?: Timestamp;
}

export interface PostReply {
  id: string;
  postId: string;
  authorUid: string;
  authorName: string;
  authorHandle: string;
  authorAvatar?: string;
  authorRole: UserRole;
  text: string;
  createdAt?: Timestamp;
}

export type ChatAccentColor = 'emerald' | 'forest' | 'ocean' | 'sunset' | 'violet' | 'rose' | 'slate';

export interface ChatRoom {
  id: string;
  name: string;
  description: string;
  kind: 'public' | 'dm';
  topic?: string;
  avatarUrl?: string;
  bannerUrl?: string;
  accentColor?: ChatAccentColor;
  announcement?: string;
  participantUids?: string[];
  createdByUid: string;
  lastMessageText: string;
  lastMessageAt?: Timestamp;
  createdAt?: Timestamp;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  authorUid: string;
  authorName: string;
  authorAvatar?: string;
  authorRole: UserRole;
  text: string;
  createdAt?: Timestamp;
}

export const LIMITS = {
  TITLE_MAX: 120,
  CAPTION_MAX: 500,
  BIO_MAX: 400,
  COMMENT_MAX: 500,
  CHAT_MAX: 400,
  POST_MAX: 500,
  REPLY_MAX: 400,
  ROOM_MSG_MAX: 500,
  HASHTAGS_MAX: 10,
  DEFAULT_SHORT_DURATION_SEC: 180,
  DEFAULT_LIVE_PARTICIPANTS: 4,
} as const;

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
}

export function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}
