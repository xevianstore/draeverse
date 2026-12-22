import { useEffect, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { Film, Radio, Search, Shield, Users } from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { RpgArtCard, RpgDivider, RpgPanel } from '../components/RpgUi';
import { BRAND_INFO } from '../lib/assets';
import { db } from '../lib/firebase';
import { Artist, Community, formatCount, LiveStream, NavRoute, ShortVideo } from '../lib/types';

export function DiscoverView({ onNavigate }: { onNavigate: (route: NavRoute, refId?: string) => void }) {
  const [search, setSearch] = useState('');
  const [shorts, setShorts] = useState<ShortVideo[]>([]);
  const [lives, setLives] = useState<LiveStream[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);

  useEffect(() => {
    void (async () => {
      try {
        const [sh, lv, ar, cm] = await Promise.all([
          getDocs(query(collection(db, 'shortVideos'), where('visibility', '==', 'public'), limit(24))),
          getDocs(query(collection(db, 'liveStreams'), where('visibility', '==', 'public'), limit(12))),
          getDocs(query(collection(db, 'artists'), where('isPublic', '==', true), limit(16))),
          getDocs(query(collection(db, 'communities'), where('isPublic', '==', true), limit(12))),
        ]);
        setShorts(sh.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ShortVideo, 'id'>) })));
        setLives(lv.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LiveStream, 'id'>) })).filter((x) => x.status === 'live'));
        setArtists(ar.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Artist, 'id'>) })));
        setCommunities(cm.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Community, 'id'>) })));
      } catch (err) {
        console.error('Discover load error:', err);
      }
    })();
  }, []);

  const term = search.trim().toLowerCase();
  const matchShorts = shorts.filter(
    (s) =>
      !term ||
      s.title.toLowerCase().includes(term) ||
      (s.caption || '').toLowerCase().includes(term) ||
      (s.hashtags || []).some((h) => h.toLowerCase().includes(term)) ||
      s.category.toLowerCase().includes(term)
  );
  const matchLives = lives.filter(
    (l) => !term || l.title.toLowerCase().includes(term) || l.hostName.toLowerCase().includes(term)
  );
  const matchArtists = artists.filter(
    (a) => !term || a.stageName.toLowerCase().includes(term) || a.handle.toLowerCase().includes(term)
  );
  const matchCommunities = communities.filter(
    (c) => !term || c.name.toLowerCase().includes(term) || c.description.toLowerCase().includes(term)
  );

  return (
    <div className="max-w-[1440px] mx-auto px-4 md:px-8 pt-8 pb-10 space-y-10 fx-enter">
      <RpgPanel className="p-6 md:p-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <p className="text-[11px] font-display tracking-[0.22em] text-[#D8B66E] uppercase">
            {BRAND_INFO.parentCompany} · Realm Directory
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F2F7F5] mt-1">
            Discover DRAEVERSE
          </h1>
          <p className="text-sm text-[#98AFA7] mt-1.5">
            Search Shorts, hashtags, live chambers, official artists, and sanctuaries under {BRAND_INFO.parentCompany}.
          </p>
        </div>
        <div className="relative w-full md:w-96 shrink-0">
          <Search className="w-4 h-4 text-[#67E8B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search videos, #hashtags, artists..."
            className="rpg-input w-full pl-10 pr-4 py-2.5 text-sm"
          />
        </div>
      </RpgPanel>

      {/* Mobile quick links to secondary destinations */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 md:hidden">
        {(['communities', 'artists', 'media', 'notices'] as NavRoute[]).map((dest) => (
          <button
            key={dest}
            onClick={() => onNavigate(dest)}
            className="rpg-btn-ghost min-h-[44px] text-xs font-display tracking-wider uppercase cursor-pointer"
          >
            {dest}
          </button>
        ))}
      </div>

      {matchLives.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-[#F87171]" />
            <h2 className="font-display text-2xl font-semibold text-[#F2F7F5]">Live Chambers</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {matchLives.map((live) => (
              <button
                key={live.id}
                onClick={() => onNavigate('live', live.id)}
                className="text-left rpg-panel rounded-xl overflow-hidden hover:border-[#67E8B8] transition-colors cursor-pointer group"
              >
                <div className="relative aspect-video bg-[#040A08] overflow-hidden">
                  {live.coverUrl ? (
                    <SafeImage src={live.coverUrl} alt={live.title} className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform" />
                  ) : (
                    <RpgArtCard kind="live" title={live.title} subtitle="Live Now" className="w-full h-full" />
                  )}
                  <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#B42318]/90 border border-[#F87171]/60 text-[10px] font-display tracking-widest text-white uppercase">
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                    LIVE
                  </span>
                </div>
                <div className="p-4">
                  <p className="font-display text-lg font-semibold text-[#F2F7F5] truncate">{live.title}</p>
                  <p className="text-xs text-[#98AFA7] mt-1 font-mono tabular-nums">
                    {live.hostName} · {formatCount(live.viewerCount)} watching
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Film className="w-4 h-4 text-[#67E8B8]" />
          <h2 className="font-display text-2xl font-semibold text-[#F2F7F5]">
            Shorts <span className="font-mono text-base text-[#D8B66E] tabular-nums">({matchShorts.length})</span>
          </h2>
        </div>
        {matchShorts.length === 0 ? (
          <RpgPanel className="p-8 text-center text-sm text-[#98AFA7]">
            No matching Shorts found yet.
          </RpgPanel>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {matchShorts.map((v) => (
              <button
                key={v.id}
                onClick={() => onNavigate('shorts', v.id)}
                className="text-left relative aspect-[9/16] rounded-xl overflow-hidden border border-[#34705B]/60 bg-[#071410] hover:border-[#D8B66E] transition-colors cursor-pointer group"
              >
                {v.thumbnailUrl ? (
                  <SafeImage
                    src={v.thumbnailUrl}
                    alt={v.title}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                  />
                ) : (
                  <RpgArtCard kind="short" title={v.title} subtitle={v.category} className="w-full h-full" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#030806]/90 via-transparent to-transparent pointer-events-none" />
                <div className="absolute bottom-3 left-3 right-3">
                  <p className="text-xs font-semibold text-[#F2F7F5] line-clamp-2">{v.title}</p>
                  <p className="text-[10px] text-[#D8B66E] mt-0.5 tracking-wide">{v.category}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <RpgDivider label="Roster & Realms" />

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <RpgPanel className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#D8B66E]" />
            <h2 className="font-display text-xl font-semibold text-[#F2F7F5]">
              Draevens Ent Roster <span className="font-mono text-sm text-[#67E8B8] tabular-nums">({matchArtists.length})</span>
            </h2>
          </div>
          {matchArtists.length === 0 ? (
            <p className="text-sm text-[#98AFA7]">No artists matched your search.</p>
          ) : (
            <div className="space-y-3">
              {matchArtists.map((a) => (
                <button
                  key={a.id}
                  onClick={() => onNavigate('artists')}
                  className="w-full text-left flex items-center gap-4 p-3 rounded-lg border border-[#34705B]/45 bg-[#071511]/80 hover:border-[#D8B66E] transition-colors cursor-pointer"
                >
                  <SafeImage
                    src={a.avatarUrl}
                    alt={a.stageName}
                    className="w-12 h-12 rounded-full object-cover border border-[#D8B66E]/60 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="font-display text-base font-semibold text-[#F2F7F5] truncate">{a.stageName}</p>
                    <p className="text-xs text-[#98AFA7] font-mono tabular-nums">
                      @{a.handle} · {formatCount(a.followerCount)} followers
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </RpgPanel>

        <RpgPanel className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#67E8B8]" />
            <h2 className="font-display text-xl font-semibold text-[#F2F7F5]">
              Communities <span className="font-mono text-sm text-[#D8B66E] tabular-nums">({matchCommunities.length})</span>
            </h2>
          </div>
          {matchCommunities.length === 0 ? (
            <p className="text-sm text-[#98AFA7]">No communities matched your search.</p>
          ) : (
            <div className="space-y-3">
              {matchCommunities.map((c) => (
                <button
                  key={c.id}
                  onClick={() => onNavigate('communities')}
                  className="w-full text-left p-4 rounded-lg border border-[#34705B]/45 bg-[#071511]/80 hover:border-[#67E8B8] transition-colors cursor-pointer"
                >
                  <p className="font-display text-lg font-semibold text-[#F2F7F5]">{c.name}</p>
                  <p className="text-xs text-[#98AFA7] mt-1 line-clamp-2">{c.description}</p>
                </button>
              ))}
            </div>
          )}
        </RpgPanel>
      </section>
    </div>
  );
}
