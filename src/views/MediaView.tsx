import { useEffect, useState } from 'react';
import { collection, doc, getDocs, limit, query, updateDoc, where } from 'firebase/firestore';
import { Eye, EyeOff, Film, Play, X } from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { RpgArtCard, RpgDivider, RpgPanel } from '../components/RpgUi';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { BRAND_INFO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatDuration, LiveRecording, MediaItem } from '../lib/types';

export function MediaView() {
  const { user, isStaff } = useAuth();
  const { showToast } = useToast();
  const [recordings, setRecordings] = useState<LiveRecording[]>([]);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [activeVideo, setActiveVideo] = useState<{ title: string; url: string; subtitle: string } | null>(null);

  const load = async () => {
    try {
      const recQ = isStaff
        ? query(collection(db, 'liveRecordings'), limit(30))
        : query(
            collection(db, 'liveRecordings'),
            where('status', '==', 'published'),
            where('replayEnabled', '==', true),
            limit(30)
          );
      const [recSnap, mediaSnap] = await Promise.all([
        getDocs(recQ),
        getDocs(query(collection(db, 'mediaItems'), where('isPublic', '==', true), limit(30))),
      ]);
      setRecordings(recSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LiveRecording, 'id'>) })));
      setItems(mediaSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MediaItem, 'id'>) })));
    } catch (err) {
      console.error('Media load error:', err);
    }
  };

  useEffect(() => {
    void load();
  }, [isStaff, user?.uid]);

  const handlePublishReplay = async (rec: LiveRecording) => {
    if (!user || !isStaff) return;
    try {
      await updateDoc(doc(db, 'liveRecordings', rec.id), {
        status: rec.status === 'published' ? 'draft' : 'published',
        publishedByUid: user.uid,
      });
      showToast(rec.status === 'published' ? 'Replay moved to draft.' : 'Replay published to Media Library.', 'success');
      await load();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `liveRecordings/${rec.id}`);
    }
  };

  const handleToggleAvailability = async (rec: LiveRecording) => {
    try {
      await updateDoc(doc(db, 'liveRecordings', rec.id), {
        replayEnabled: !rec.replayEnabled,
      });
      showToast(!rec.replayEnabled ? 'Replay enabled.' : 'Replay disabled.', 'info');
      await load();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `liveRecordings/${rec.id}`);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-8 pt-6 pb-10 space-y-8 fx-enter">
      <div className="rounded-3xl bg-white border border-[#E2EFE7] p-6 md:p-7 shadow-[0_6px_24px_rgba(15,61,46,0.05)]">
        <p className="text-xs font-semibold text-[#1AA266]">
          {BRAND_INFO.parentCompany} · Galeri
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0E241C] mt-1">
          Media &amp; Replay Live
        </h1>
        <p className="text-sm text-[#5F776D] mt-1">
          Tonton ulang siaran live yang telah dipublikasikan, arsip penampilan, dan dokumentasi artis.
        </p>
      </div>

      <section className="space-y-4">
        <h2 className="text-xl font-bold text-[#0E241C]">Rekaman Siaran Live</h2>
        {recordings.length === 0 ? (
          <RpgPanel className="p-8 text-sm text-[#5F776D] text-center">
            Belum ada replay live yang dipublikasikan. Host dapat menyimpan rekaman setelah mengakhiri siaran, lalu staf mempublikasikannya di sini.
          </RpgPanel>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {recordings.map((rec) => {
              const isHost = user?.uid === rec.hostUid;
              return (
                <RpgPanel key={rec.id} className="overflow-hidden flex flex-col">
                  <div className="relative aspect-video bg-[#E6F4EC]">
                    {rec.coverUrl ? (
                      <SafeImage src={rec.coverUrl} alt={rec.title} className="w-full h-full object-cover" />
                    ) : (
                      <RpgArtCard kind="live" title={rec.title} subtitle="Replay Vault" className="w-full h-full" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0B2A1F]/70 via-transparent to-transparent pointer-events-none" />
                    {rec.videoUrl && rec.replayEnabled && (
                      <button
                        onClick={() => setActiveVideo({ title: rec.title, url: rec.videoUrl!, subtitle: rec.hostName })}
                        className="absolute inset-0 flex items-center justify-center cursor-pointer group"
                        aria-label={`Putar ${rec.title}`}
                      >
                        <div className="w-12 h-12 rounded-full bg-white text-[#0F3D2E] flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        </div>
                      </button>
                    )}
                    <span className="absolute bottom-3 right-3 px-2.5 py-0.5 rounded-full bg-black/60 text-[11px] text-white font-mono tabular-nums">
                      {formatDuration(rec.durationSec)}
                    </span>
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold text-[#1AA266] capitalize">
                        {rec.status} · {rec.replayEnabled ? 'Replay aktif' : 'Replay nonaktif'}
                      </p>
                      <h3 className="text-lg font-bold text-[#0E241C] mt-0.5">{rec.title}</h3>
                      <p className="text-xs text-[#0F3D2E] font-medium mt-0.5">{rec.hostName}</p>
                      {rec.description && <p className="text-sm text-[#5F776D] mt-2 line-clamp-2">{rec.description}</p>}
                    </div>
                    {(isStaff || isHost) && (
                      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#E2EFE7]">
                        {isStaff && (
                          <button
                            onClick={() => void handlePublishReplay(rec)}
                            className="rpg-btn-primary px-3.5 py-1.5 text-xs cursor-pointer"
                          >
                            {rec.status === 'published' ? 'Tarik' : 'Publikasikan'}
                          </button>
                        )}
                        <button
                          onClick={() => void handleToggleAvailability(rec)}
                          className="rpg-btn-ghost inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs cursor-pointer"
                        >
                          {rec.replayEnabled ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          {rec.replayEnabled ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </div>
                    )}
                  </div>
                </RpgPanel>
              );
            })}
          </div>
        )}
      </section>

      {items.length > 0 && (
        <>
          <RpgDivider label="Arsip Artis" />
          <section className="space-y-4">
            <h2 className="text-xl font-bold text-[#0E241C]">Arsip Artis</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {items.map((item) => (
                <RpgPanel key={item.id} className="overflow-hidden">
                  <div className="aspect-[4/3] bg-[#E6F4EC]">
                    {item.thumbnailUrl || item.mediaUrl ? (
                      <SafeImage src={item.thumbnailUrl || item.mediaUrl} alt={item.title} className="w-full h-full object-cover" />
                    ) : (
                      <RpgArtCard kind="celestial" title={item.title} compact className="w-full h-full" />
                    )}
                  </div>
                  <div className="p-3.5">
                    <p className="text-sm font-bold text-[#0E241C] truncate">{item.title}</p>
                    <p className="text-xs text-[#5F776D] mt-0.5 inline-flex items-center gap-1">
                      <Film className="w-3 h-3 text-[#1AA266]" /> {item.artistName}
                    </p>
                  </div>
                </RpgPanel>
              ))}
            </div>
          </section>
        </>
      )}

      {activeVideo && (
        <div className="fixed inset-0 z-[75] bg-[#0F3D2E]/50 backdrop-blur-sm flex items-center justify-center p-4">
          <RpgPanel variant="gold" className="w-full max-w-4xl overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-[#E2EFE7] flex items-center justify-between">
              <div>
                <h3 className="text-lg sm:text-xl font-bold text-[#0E241C]">{activeVideo.title}</h3>
                <p className="text-xs text-[#1AA266] font-medium">{activeVideo.subtitle}</p>
              </div>
              <button
                onClick={() => setActiveVideo(null)}
                className="p-2 rounded-full text-[#5F776D] hover:text-[#0E241C] hover:bg-[#EFF7F2] cursor-pointer"
                aria-label="Tutup pemutar replay"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-black aspect-video">
              <video src={activeVideo.url} controls autoPlay className="w-full h-full object-contain" />
            </div>
          </RpgPanel>
        </div>
      )}
    </div>
  );
}
