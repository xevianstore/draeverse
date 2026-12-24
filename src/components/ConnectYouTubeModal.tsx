import { FormEvent, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  Film,
  Loader2,
  PlayCircle,
  Search,
  Tv,
} from 'lucide-react';
import { SafeImage } from './BrandCrest';
import { useToast } from './Toast';
import { useAuth } from '../context/AuthContext';
import { useYouTube } from '../context/YouTubeContext';
import { fetchYouTubeChannelFeed } from '../lib/api';
import { YouTubeChannelFeedResponse } from '../lib/youtube';

interface ConnectYouTubeModalProps {
  initialInput?: string;
  onClose: () => void;
  onConnected?: () => void;
}

export function ConnectYouTubeModal({
  initialInput = '',
  onClose,
  onConnected,
}: ConnectYouTubeModalProps) {
  const { user, signIn } = useAuth();
  const { connectChannel } = useYouTube();
  const { showToast } = useToast();

  const [input, setInput] = useState(initialInput);
  const [lookingUp, setLookingUp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<YouTubeChannelFeedResponse | null>(null);

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) {
      setError('Masukkan link channel, @handle, atau playlist video.');
      return;
    }
    setError('');
    setPreview(null);
    setLookingUp(true);
    try {
      const feed = await fetchYouTubeChannelFeed(trimmed);
      setPreview(feed);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Tidak dapat menemukan channel tersebut.'
      );
    } finally {
      setLookingUp(false);
    }
  };

  const handleConnect = async () => {
    if (!preview) return;
    if (!user) {
      await signIn();
      return;
    }
    setSaving(true);
    setError('');
    try {
      const saved = await connectChannel(preview);
      showToast(
        `Channel "${saved.channelTitle}" terhubung! ${preview.videos.length} video & ${preview.shorts.length} Shorts siap ditonton.`,
        'success'
      );
      onConnected?.();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan channel.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] bg-black/45 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92dvh] bg-white rounded-t-[32px] sm:rounded-[32px] shadow-2xl flex flex-col overflow-hidden fx-sheet-enter"
      >
        <div className="px-4 py-3.5 flex items-center gap-3 border-b border-black/6 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#F4F5F7] hover:bg-[#EAECEF] text-[#0D1612] flex items-center justify-center cursor-pointer"
            aria-label="Kembali"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <Tv className="w-5 h-5 text-[#18A96A] shrink-0" />
            <h2 className="text-[17px] font-bold text-[#0D1612] truncate">
              Tambah Channel Resmi
            </h2>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <div className="rounded-2xl bg-[#ECFDF5] border border-[#18A96A]/20 p-3.5 text-xs text-[#0F3D2E] leading-relaxed">
            Tempel link <strong>channel video</strong> (contoh:{' '}
            <span className="font-mono">@namachannel</span>), ID channel, atau{' '}
            <strong>playlist</strong>. Koleksi video terbaru akan langsung tampil di
            DRAEVERSE.
          </div>

          <form onSubmit={handleLookup} className="flex gap-2">
            <input
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (error) setError('');
              }}
              placeholder="Tempel link channel atau @handle"
              className="flex-1 min-w-0 h-11 px-4 rounded-2xl bg-[#F4F5F7] text-[13px] text-[#0D1612] placeholder:text-[#8E95A0] outline-none focus:ring-2 focus:ring-[#18A96A]/25"
            />
            <button
              type="submit"
              disabled={lookingUp || saving}
              className="h-11 px-4 rounded-2xl bg-[#0D1612] hover:bg-[#1E2E27] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
            >
              {lookingUp ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              Cek
            </button>
          </form>

          {error && (
            <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-2xl p-3">
              {error}
            </p>
          )}

          {preview && (
            <div className="rounded-[24px] border border-black/8 bg-[#F8FAF9] p-4 space-y-4 fx-enter">
              <div className="flex items-center gap-3">
                <SafeImage
                  src={preview.avatarUrl}
                  alt={preview.channelTitle}
                  fallbackTitle={preview.channelTitle}
                  className="w-14 h-14 rounded-full object-cover ring-2 ring-[#18A96A]/25 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-bold text-[#0D1612] truncate flex items-center gap-1.5">
                    {preview.channelTitle}
                    <CheckCircle2 className="w-4 h-4 text-[#18A96A] shrink-0" />
                  </p>
                  {preview.handle && (
                    <p className="text-xs text-[#58665F] truncate">{preview.handle}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[11.5px] font-semibold text-[#0F3D2E]">
                    <span className="inline-flex items-center gap-1">
                      <PlayCircle className="w-3.5 h-3.5 text-[#18A96A]" />
                      {preview.videos.length} Video
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Film className="w-3.5 h-3.5 text-[#18A96A]" />
                      {preview.shorts.length} Klip
                    </span>
                  </div>
                </div>
              </div>

              {(preview.videos.length > 0 || preview.shorts.length > 0) && (
                <div className="grid grid-cols-3 gap-2">
                  {[...preview.videos.slice(0, 2), ...preview.shorts.slice(0, 1)]
                    .slice(0, 3)
                    .map((item) => (
                      <div
                        key={item.videoId}
                        className="rounded-xl overflow-hidden bg-black aspect-video relative"
                      >
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        {item.isShort && (
                          <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-[#0F3D2E]/90 text-[9px] font-bold text-white">
                            KLIP
                          </span>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="shrink-0 px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] bg-white border-t border-black/6">
          <button
            type="button"
            disabled={!preview || saving}
            onClick={() => void handleConnect()}
            className="w-full h-[52px] rounded-full bg-[#0F3D2E] hover:bg-[#175540] text-white text-[15px] font-bold shadow-lg active:scale-[0.98] transition-all disabled:opacity-45 cursor-pointer inline-flex items-center justify-center gap-2"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Menyimpan Channel...
              </>
            ) : (
              <>
                <Tv className="w-5 h-5" />
                Simpan Channel Ini
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
