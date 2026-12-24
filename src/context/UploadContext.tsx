import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useState,
} from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { CheckCircle2, Film, Loader2, PlayCircle, X, XCircle } from 'lucide-react';
import { useAuth } from './AuthContext';
import { db } from '../lib/firebase';
import { getCloudinarySettings, uploadToCloudinary } from '../lib/mediaUpload';
import { LIMITS, ShortCategory } from '../lib/types';

export interface UploadTask {
  id: string;
  kind: 'short' | 'media';
  title: string;
  progress: number;
  status: 'uploading' | 'saving' | 'done' | 'error';
  error?: string;
  createdId?: string;
}

export interface ShortUploadJob {
  mode: 'cloudinary' | 'url';
  videoFile: File | null;
  videoUrl: string;
  thumbFile: File | null;
  thumbUrl: string;
  durationSec: number;
  maxDuration: number;
  title: string;
  caption: string;
  category: ShortCategory;
  hashtags: string[];
  musicTitle: string;
  visibility: 'public' | 'community' | 'private';
}

export interface MediaUploadJob {
  inputMode: 'link' | 'file';
  selectedFile: File | null;
  mediaUrl: string;
  selectedThumbFile: File | null;
  thumbnailUrl: string;
  mediaType: 'video' | 'replay' | 'image';
  title: string;
  description: string;
  isPublic: boolean;
}

interface UploadContextValue {
  tasks: UploadTask[];
  lastCompletedShortAt: number;
  lastCompletedMediaAt: number;
  enqueueShortUpload: (job: ShortUploadJob) => string;
  enqueueMediaUpload: (job: MediaUploadJob) => string;
  dismissTask: (id: string) => void;
}

const UploadContext = createContext<UploadContextValue>({
  tasks: [],
  lastCompletedShortAt: 0,
  lastCompletedMediaAt: 0,
  enqueueShortUpload: () => '',
  enqueueMediaUpload: () => '',
  dismissTask: () => {},
});

function extractYouTubeId(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=)([a-zA-Z0-9_-]{11})/,
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/,
  ];
  for (const re of patterns) {
    const match = trimmed.match(re);
    if (match?.[1]) return match[1];
  }
  return null;
}

export function UploadProvider({ children }: { children: ReactNode }) {
  const { user, profile, platformConfig } = useAuth();
  const [tasks, setTasks] = useState<UploadTask[]>([]);
  const [lastCompletedShortAt, setLastCompletedShortAt] = useState(0);
  const [lastCompletedMediaAt, setLastCompletedMediaAt] = useState(0);

  const patchTask = useCallback((id: string, patch: Partial<UploadTask>) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, []);

  const dismissTask = useCallback((id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const autoClearDone = useCallback((id: string) => {
    window.setTimeout(() => {
      setTasks((prev) => prev.filter((t) => t.id !== id || t.status !== 'done'));
    }, 6500);
  }, []);

  const enqueueShortUpload = useCallback(
    (job: ShortUploadJob) => {
      const id = `short_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      if (!user) return '';

      const cloudSettings = getCloudinarySettings(platformConfig);
      const creatorName = (profile?.displayName || user.displayName || 'Kreator').slice(0, 80);
      const creatorHandle = (profile?.username || 'kreator').slice(0, 40);
      const creatorAvatar = profile?.avatarUrl || user.photoURL || '';
      const communityId = profile?.communityId || '';

      setTasks((prev) => [
        { id, kind: 'short', title: job.title.trim(), progress: 3, status: 'uploading' },
        ...prev.slice(0, 4),
      ]);

      void (async () => {
        try {
          let finalVideoUrl = '';
          let finalThumbUrl = job.thumbUrl.trim();
          let storagePath = '';
          let finalDuration = Math.max(1, job.durationSec || 15);

          if (job.mode === 'cloudinary' && job.videoFile) {
            const uploaded = await uploadToCloudinary(job.videoFile, 'video', cloudSettings, (pct) => {
              patchTask(id, { progress: Math.max(5, Math.round(pct * 0.82)), status: 'uploading' });
            });
            finalVideoUrl = uploaded.secureUrl;
            storagePath = uploaded.publicId ? `cloudinary:${uploaded.publicId}` : '';
            if (uploaded.durationSec) {
              finalDuration = Math.min(job.maxDuration, Math.max(1, uploaded.durationSec));
            }
            if (job.thumbFile) {
              patchTask(id, { progress: 88, status: 'uploading' });
              const thumbUp = await uploadToCloudinary(job.thumbFile, 'image', cloudSettings);
              finalThumbUrl = thumbUp.secureUrl;
            }
          } else {
            finalVideoUrl = job.videoUrl.trim();
            if (!finalThumbUrl) {
              const ytId = extractYouTubeId(finalVideoUrl);
              if (ytId) {
                finalThumbUrl = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
              }
            }
            patchTask(id, { progress: 65, status: 'saving' });
          }

          patchTask(id, { progress: 94, status: 'saving' });
          const docRef = await addDoc(collection(db, 'shortVideos'), {
            creatorUid: user.uid,
            creatorName,
            creatorHandle,
            creatorAvatar,
            communityId,
            title: job.title.trim().slice(0, LIMITS.TITLE_MAX),
            caption: job.caption.trim().slice(0, LIMITS.CAPTION_MAX),
            category: job.category,
            hashtags: job.hashtags.slice(0, LIMITS.HASHTAGS_MAX),
            musicTitle: job.musicTitle.trim().slice(0, 120),
            videoUrl: finalVideoUrl,
            thumbnailUrl: finalThumbUrl,
            storagePath,
            durationSec: finalDuration,
            visibility: job.visibility,
            isTrending: false,
            isFeatured: false,
            likesCount: 0,
            commentsCount: 0,
            bookmarksCount: 0,
            viewsCount: 0,
            createdAt: serverTimestamp(),
          });

          patchTask(id, { progress: 100, status: 'done', createdId: docRef.id });
          setLastCompletedShortAt(Date.now());
          autoClearDone(id);
        } catch (err) {
          patchTask(id, {
            status: 'error',
            error: err instanceof Error ? err.message : 'Gagal mengunggah Short.',
          });
        }
      })();

      return id;
    },
    [user, profile, platformConfig, patchTask, autoClearDone]
  );

  const enqueueMediaUpload = useCallback(
    (job: MediaUploadJob) => {
      const id = `media_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      if (!user) return '';

      const cloudSettings = getCloudinarySettings(platformConfig);
      const artistName = (profile?.displayName || user.displayName || 'Creator').slice(0, 80);

      setTasks((prev) => [
        { id, kind: 'media', title: job.title.trim(), progress: 3, status: 'uploading' },
        ...prev.slice(0, 4),
      ]);

      void (async () => {
        try {
          let finalMediaUrl = job.mediaUrl.trim();
          let finalThumbUrl = job.thumbnailUrl.trim();

          if (job.inputMode === 'file' && job.selectedFile) {
            const kind = job.mediaType === 'image' ? 'image' : 'video';
            const uploaded = await uploadToCloudinary(job.selectedFile, kind, cloudSettings, (pct) => {
              patchTask(id, { progress: Math.max(5, Math.round(pct * 0.82)), status: 'uploading' });
            });
            finalMediaUrl = uploaded.secureUrl;
          } else {
            patchTask(id, { progress: 60, status: 'saving' });
          }

          if (job.selectedThumbFile && cloudSettings.configured) {
            patchTask(id, { progress: 88, status: 'uploading' });
            const thumbRes = await uploadToCloudinary(job.selectedThumbFile, 'image', cloudSettings);
            finalThumbUrl = thumbRes.secureUrl;
          }

          if (!finalThumbUrl) {
            const ytId = extractYouTubeId(finalMediaUrl);
            if (ytId) {
              finalThumbUrl = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
            }
          }

          patchTask(id, { progress: 94, status: 'saving' });
          const docRef = await addDoc(collection(db, 'mediaItems'), {
            artistUid: user.uid,
            artistName,
            title: job.title.trim().slice(0, LIMITS.TITLE_MAX),
            description: job.description.trim().slice(0, 500),
            mediaType: job.mediaType,
            mediaUrl: finalMediaUrl.slice(0, 1000),
            thumbnailUrl: finalThumbUrl.slice(0, 1000),
            isPublic: job.isPublic,
            createdAt: serverTimestamp(),
          });

          patchTask(id, { progress: 100, status: 'done', createdId: docRef.id });
          setLastCompletedMediaAt(Date.now());
          autoClearDone(id);
        } catch (err) {
          patchTask(id, {
            status: 'error',
            error: err instanceof Error ? err.message : 'Gagal mengunggah video.',
          });
        }
      })();

      return id;
    },
    [user, profile, platformConfig, patchTask, autoClearDone]
  );

  return (
    <UploadContext.Provider
      value={{
        tasks,
        lastCompletedShortAt,
        lastCompletedMediaAt,
        enqueueShortUpload,
        enqueueMediaUpload,
        dismissTask,
      }}
    >
      {children}
      {tasks.length > 0 && (
        <div
          className="fixed bottom-[86px] md:bottom-5 right-3 left-3 md:left-auto md:w-[330px] z-[60] flex flex-col gap-2 pointer-events-none"
          aria-live="polite"
        >
          {tasks.slice(0, 3).map((task) => {
            const Icon = task.kind === 'short' ? Film : PlayCircle;
            return (
              <div
                key={task.id}
                className="pointer-events-auto liquid-glass-dark rounded-[20px] p-3 text-white shadow-2xl border border-white/20 fx-enter"
              >
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-white/12 flex items-center justify-center shrink-0">
                    {task.status === 'done' ? (
                      <CheckCircle2 className="w-4 h-4 text-[#4CE39F]" />
                    ) : task.status === 'error' ? (
                      <XCircle className="w-4 h-4 text-[#FF6B6B]" />
                    ) : (
                      <Loader2 className="w-4 h-4 text-[#7BE4B2] animate-spin" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[12.5px] font-bold truncate inline-flex items-center gap-1">
                        <Icon className="w-3 h-3 text-[#7BE4B2] shrink-0" />
                        <span className="truncate">{task.title}</span>
                      </p>
                      {(task.status === 'done' || task.status === 'error') && (
                        <button
                          type="button"
                          onClick={() => dismissTask(task.id)}
                          className="text-white/60 hover:text-white cursor-pointer shrink-0"
                          aria-label="Tutup status unggahan"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-white/75 mt-0.5 truncate">
                      {task.status === 'uploading' && `Mengunggah di latar belakang · ${task.progress}%`}
                      {task.status === 'saving' && 'Menyimpan ke DRAEVERSE...'}
                      {task.status === 'done' &&
                        `${task.kind === 'short' ? 'Short' : 'Video'} berhasil dipublikasikan!`}
                      {task.status === 'error' && (task.error || 'Gagal mengunggah.')}
                    </p>
                    {(task.status === 'uploading' || task.status === 'saving') && (
                      <div className="mt-1.5 h-1.5 rounded-full bg-white/15 overflow-hidden">
                        <div
                          className="h-full bg-[#4CE39F] transition-all duration-200"
                          style={{ width: `${task.progress}%` }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </UploadContext.Provider>
  );
}

export function useUploads() {
  return useContext(UploadContext);
}
