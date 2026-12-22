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

export function ArtistsView({ onNavigate }: { onNavigate: (route: NavRoute) => void }) {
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
    <div className="max-w-[1440px] mx-auto px-4 md:px-8 pt-8 pb-10 space-y-8 fx-enter">
      <RpgPanel className="p-6 md:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-display tracking-[0.22em] text-[#D8B66E] uppercase">
            {BRAND_INFO.parentCompany} · Official Talent
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F2F7F5] mt-1">
            Artists &amp; Ensembles
          </h1>
          <p className="text-sm text-[#98AFA7] mt-1.5">
            Vocalists, dancers, and units officially represented under {BRAND_INFO.parentCompany}.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg border border-[#34705B]/60 bg-[#050D0A] self-start">
          {([
            ['all', 'All'],
            ['artist', 'Solo Artists'],
            ['group', 'Groups'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`px-3.5 py-1.5 rounded text-xs font-display tracking-wider uppercase cursor-pointer transition-colors ${
                filter === key
                  ? 'bg-[#103226] text-[#67E8B8] border border-[#67E8B8]/50'
                  : 'text-[#98AFA7] hover:text-[#F2F7F5] border border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </RpgPanel>

      {filtered.length === 0 ? (
        <RpgPanel className="p-10 text-center text-sm text-[#98AFA7]">
          No artists published in this category yet.
        </RpgPanel>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((artist) => {
            const isFollowing = followedUids.has(artist.ownerUid);
            return (
              <RpgPanel key={artist.id} variant={artist.kind === 'group' ? 'gold' : 'emerald'} className="overflow-hidden flex flex-col">
                <div className="relative h-36 bg-[#050C0A] border-b border-[#34705B]/45">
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
                    <div className="p-1 rounded-full bg-gradient-to-br from-[#D8B66E] via-[#34705B] to-[#67E8B8] shadow-[0_0_20px_rgba(103,232,184,0.2)]">
                      <SafeImage
                        src={artist.avatarUrl}
                        alt={artist.stageName}
                        className="w-20 h-20 rounded-full object-cover border-2 border-[#050C0A]"
                      />
                    </div>
                    <button
                      onClick={() => void handleFollow(artist)}
                      className={`px-4 py-2 text-xs font-display tracking-wider uppercase cursor-pointer ${
                        isFollowing ? 'rpg-btn-gold' : 'rpg-btn-primary'
                      }`}
                    >
                      {isFollowing ? 'Following' : 'Follow'}
                    </button>
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h2 className="font-display text-2xl font-semibold text-[#F2F7F5]">{artist.stageName}</h2>
                      {artist.isVerified && <CheckCircle2 className="w-4 h-4 text-[#D8B66E]" />}
                    </div>
                    <p className="text-xs text-[#98AFA7] font-mono tabular-nums mt-0.5">
                      @{artist.handle} · {artist.communityName || BRAND_INFO.parentCompany} · {formatCount(artist.followerCount)} followers
                    </p>
                    {artist.bio && <p className="text-sm text-[#B7CBC3] mt-3 leading-relaxed">{artist.bio}</p>}
                  </div>
                  <div className="mt-auto pt-3 border-t border-[#34705B]/40 flex items-center gap-5 text-xs font-display tracking-wider uppercase text-[#67E8B8]">
                    <button onClick={() => onNavigate('shorts')} className="inline-flex items-center gap-1.5 hover:text-[#D8B66E] cursor-pointer">
                      <Film className="w-3.5 h-3.5" /> Shorts
                    </button>
                    <button onClick={() => onNavigate('live')} className="inline-flex items-center gap-1.5 hover:text-[#D8B66E] cursor-pointer">
                      <Radio className="w-3.5 h-3.5" /> Live &amp; Replays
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
