import { useEffect, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { CheckCircle2, Film, Radio } from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { RpgArtCard, RpgPanel } from '../components/RpgUi';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { BRAND_INFO } from '../lib/assets';
import { db } from '../lib/firebase';
import { Artist, formatCount, NavRoute } from '../lib/types';

export function ArtistsView({ onNavigate }: { onNavigate: (route: NavRoute, refId?: string) => void }) {
  const { user, signIn, followedUids, toggleFollow } = useAuth();
  const { showToast } = useToast();
  const [artists, setArtists] = useState<Artist[]>([]);
  const [filter, setFilter] = useState<'all' | 'artist' | 'group'>('all');

  useEffect(() => {
    void (async () => {
      try {
        const snap = await getDocs(query(collection(db, 'artists'), where('isPublic', '==', true), limit(30)));
        setArtists(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Artist, 'id'>) })));
      } catch (err) {
        console.error('Artists load error:', err);
      }
    })();
  }, []);

  const filtered = artists.filter((a) => filter === 'all' || a.kind === filter);

  const handleFollow = async (artist: Artist) => {
    if (!user) {
      await signIn();
      return;
    }
    try {
      const added = await toggleFollow(artist.ownerUid, artist.stageName);
      showToast(added ? `Now following ${artist.stageName}` : `Unfollowed ${artist.stageName}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update follow.', 'error');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-8 pt-6 pb-10 space-y-6 fx-enter">
      <div className="rounded-3xl bg-white border border-[#E2EFE7] p-6 md:p-7 shadow-[0_6px_24px_rgba(15,61,46,0.05)] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#1AA266]">
            {BRAND_INFO.parentCompany} · Artis Resmi
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0E241C] mt-1">
            Artis &amp; Grup
          </h1>
          <p className="text-sm text-[#5F776D] mt-1">
            Vokalis, penari, dan unit resmi yang bernaung di bawah {BRAND_INFO.parentCompany}.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-full bg-[#EFF7F2] self-start">
          {([
            ['all', 'Semua'],
            ['artist', 'Solo'],
            ['group', 'Grup'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                filter === key
                  ? 'bg-[#0F3D2E] text-white shadow-sm'
                  : 'text-[#5F776D] hover:text-[#0E241C]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <RpgPanel className="p-10 text-center text-sm text-[#5F776D]">
          Belum ada artis yang dipublikasikan pada kategori ini.
        </RpgPanel>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((artist) => {
            const isFollowing = followedUids.has(artist.ownerUid);
            return (
              <RpgPanel key={artist.id} variant={artist.kind === 'group' ? 'gold' : 'emerald'} className="overflow-hidden flex flex-col">
                <div className="relative h-36 bg-[#E6F4EC]">
                  {artist.bannerUrl ? (
                    <SafeImage src={artist.bannerUrl} alt={artist.stageName} className="w-full h-full object-cover" />
                  ) : (
                    <RpgArtCard
                      kind={artist.kind === 'group' ? 'gold' : 'music'}
                      compact
                      className="w-full h-full"
                    />
                  )}
                </div>
                <div className="p-5 flex-1 flex flex-col gap-4 -mt-11 relative z-10">
                  <div className="flex items-end justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onNavigate('profile', artist.ownerUid)}
                      className="p-1 rounded-full bg-white shadow-md cursor-pointer"
                      aria-label={`Lihat profil ${artist.stageName}`}
                    >
                      <SafeImage
                        src={artist.avatarUrl}
                        alt={artist.stageName}
                        className="w-18 h-18 rounded-full object-cover"
                      />
                    </button>
                    <button
                      onClick={() => void handleFollow(artist)}
                      className={`px-4 py-2 text-xs cursor-pointer ${
                        isFollowing ? 'rpg-btn-gold' : 'rpg-btn-primary'
                      }`}
                    >
                      {isFollowing ? 'Mengikuti' : 'Ikuti'}
                    </button>
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={() => onNavigate('profile', artist.ownerUid)}
                      className="flex items-center gap-1.5 text-left group cursor-pointer"
                    >
                      <h2 className="text-xl font-bold text-[#0E241C] group-hover:underline">{artist.stageName}</h2>
                      {artist.isVerified && <CheckCircle2 className="w-4 h-4 text-[#22B976]" />}
                    </button>
                    <p className="text-xs text-[#5F776D] font-mono tabular-nums mt-0.5">
                      @{artist.handle} · {artist.communityName || BRAND_INFO.parentCompany} · {formatCount(artist.followerCount)} pengikut
                    </p>
                    {artist.bio && <p className="text-sm text-[#2A4238] mt-3 leading-relaxed">{artist.bio}</p>}
                  </div>
                  <div className="mt-auto pt-3 border-t border-[#E2EFE7] flex items-center gap-5 text-xs font-semibold text-[#0F3D2E]">
                    <button onClick={() => onNavigate('shorts')} className="inline-flex items-center gap-1.5 hover:text-[#22B976] cursor-pointer">
                      <Film className="w-3.5 h-3.5" /> Shorts
                    </button>
                    <button onClick={() => onNavigate('live')} className="inline-flex items-center gap-1.5 hover:text-[#22B976] cursor-pointer">
                      <Radio className="w-3.5 h-3.5" /> Live &amp; Replay
                    </button>
                  </div>
                </div>
              </RpgPanel>
            );
          })}
        </div>
      )}
    </div>
  );
}
