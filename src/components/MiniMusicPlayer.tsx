import { Heart, Loader2, Music2, Pause, Play, SkipForward, X } from 'lucide-react';
import { useMusic } from '../context/MusicContext';
import { NavRoute } from '../lib/types';

interface MiniMusicPlayerProps {
  route: NavRoute;
  onNavigate: (route: NavRoute) => void;
}

export function MiniMusicPlayer({ route, onNavigate }: MiniMusicPlayerProps) {
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    isFavorite,
    toggleFavorite,
    togglePlay,
    nextTrack,
    closePlayer,
  } = useMusic();

  // Hide mini bar when already inside full Music view or Shorts immersive view
  if (!currentTrack || route === 'music' || route === 'shorts') return null;

  const pct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const liked = isFavorite(currentTrack.videoId);

  return (
    <div className="fixed left-3 right-3 md:left-auto md:right-6 md:w-[392px] bottom-[84px] md:bottom-5 z-30 pointer-events-none">
      <div className="pointer-events-auto relative rounded-[22px] overflow-hidden shadow-[0_18px_42px_rgba(0,0,0,0.34)] border border-white/22 fx-enter">
        {/* Dynamic artwork ambient glass backdrop */}
        {currentTrack.thumbnailUrl && (
          <img
            src={currentTrack.thumbnailUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover scale-150 blur-2xl opacity-55 pointer-events-none"
          />
        )}
        <div className="absolute inset-0 bg-[#101815]/74 backdrop-blur-2xl pointer-events-none" />

        <div className="relative z-10 p-2.5 pr-3 text-white">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('music')}
              className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
            >
              <div className="relative w-11 h-11 rounded-[12px] overflow-hidden shrink-0 ring-1 ring-white/25 bg-black/40">
                {currentTrack.thumbnailUrl ? (
                  <img
                    src={currentTrack.thumbnailUrl}
                    alt={currentTrack.title}
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover transition-transform duration-300 ${
                      isPlaying ? 'scale-105' : 'scale-100'
                    }`}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Music2 className="w-5 h-5 text-white/60" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold truncate leading-tight group-hover:underline">
                  {currentTrack.title}
                </p>
                <p className="text-[11.5px] text-white/75 truncate mt-0.5 flex items-center gap-1.5">
                  {isPlaying && (
                    <span className="inline-flex items-end gap-[1.5px] h-2.5 shrink-0" aria-hidden="true">
                      <span className="w-[2px] h-full bg-[#4CE39F] rounded-full music-eq-bar" />
                      <span className="w-[2px] h-full bg-[#4CE39F] rounded-full music-eq-bar music-eq-bar-delay-1" />
                      <span className="w-[2px] h-full bg-[#4CE39F] rounded-full music-eq-bar music-eq-bar-delay-2" />
                    </span>
                  )}
                  <span className="truncate">{currentTrack.artist}</span>
                </p>
              </div>
            </button>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => toggleFavorite(currentTrack)}
                className={`w-9 h-9 rounded-full hover:bg-white/14 flex items-center justify-center transition-colors cursor-pointer ${
                  liked ? 'text-[#FF4F6D]' : 'text-white/75 hover:text-white'
                }`}
                aria-label={liked ? 'Hapus dari favorit' : 'Sukai lagu'}
              >
                <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
              </button>
              <button
                type="button"
                onClick={togglePlay}
                className="w-9 h-9 rounded-full bg-white text-[#0D1612] flex items-center justify-center shadow-sm active:scale-92 transition-transform cursor-pointer"
                aria-label={isPlaying ? 'Jeda musik' : 'Putar musik'}
              >
                {isBuffering ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={nextTrack}
                className="w-9 h-9 rounded-full hover:bg-white/14 flex items-center justify-center text-white/90 cursor-pointer"
                aria-label="Lagu berikutnya"
              >
                <SkipForward className="w-4 h-4 fill-current" />
              </button>
              <button
                type="button"
                onClick={closePlayer}
                className="w-8 h-8 rounded-full hover:bg-white/14 flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
                aria-label="Tutup pemutar musik"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-2 h-[3px] rounded-full bg-white/18 overflow-hidden">
            <div
              className="h-full bg-white/90 transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
