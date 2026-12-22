import { useEffect, useState } from 'react';
import { addDoc, collection, doc, getDocs, increment, limit, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { Plus, Users } from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { RpgArtCard, RpgPanel } from '../components/RpgUi';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { BRAND_INFO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { Community, formatCount, NavRoute } from '../lib/types';

export function CommunitiesView({ onNavigate }: { onNavigate: (route: NavRoute) => void }) {
  const { user, isStaff, profile, signIn, updateProfileFields } = useAuth();
  const { showToast } = useToast();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [crestType, setCrestType] = useState<Community['crestType']>('emerald');

  const load = async () => {
    try {
      const snap = await getDocs(query(collection(db, 'communities'), where('isPublic', '==', true), limit(24)));
      setCommunities(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Community, 'id'>) })));
    } catch (err) {
      console.error('Communities error:', err);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleJoin = async (community: Community) => {
    if (!user) {
      await signIn();
      return;
    }
    try {
      await updateProfileFields({ communityId: community.id });
      await updateDoc(doc(db, 'communities', community.id), { memberCount: increment(1) });
      setCommunities((prev) =>
        prev.map((c) => (c.id === community.id ? { ...c, memberCount: c.memberCount + 1 } : c))
      );
      showToast(`Joined ${community.name}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `communities/${community.id}`);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isStaff) return;
    const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
    if (slug.length < 2) return;
    try {
      await addDoc(collection(db, 'communities'), {
        name: name.trim().slice(0, 80),
        slug,
        description: description.trim().slice(0, 600),
        crestType,
        bannerUrl: '',
        memberCount: 1,
        isFeatured: false,
        isPublic: true,
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
      });
      showToast('Community created.', 'success');
      setCreating(false);
      setName('');
      setDescription('');
      await load();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'communities');
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 md:px-8 pt-8 pb-10 space-y-8 fx-enter">
      <RpgPanel className="p-6 md:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-display tracking-[0.22em] text-[#D8B66E] uppercase">
            {BRAND_INFO.parentCompany} · Sanctuaries
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F2F7F5] mt-1">
            Official Artist Realms
          </h1>
          <p className="text-sm text-[#98AFA7] mt-1.5">
            Pledge allegiance to a realm to unlock tailored Shorts and member-only live broadcasts.
          </p>
        </div>
        {isStaff && (
          <button
            onClick={() => setCreating((v) => !v)}
            className="rpg-btn-gold inline-flex items-center gap-2 px-4 py-2.5 text-xs font-display tracking-wider uppercase cursor-pointer self-start"
          >
            <Plus className="w-4 h-4" />
            New Realm
          </button>
        )}
      </RpgPanel>

      {creating && isStaff && (
        <RpgPanel variant="gold" className="p-6">
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Realm / community name"
              className="rpg-input px-4 py-2.5 text-sm"
            />
            <select
              value={crestType}
              onChange={(e) => setCrestType(e.target.value as Community['crestType'])}
              className="rpg-input px-4 py-2.5 text-sm"
            >
              <option value="emerald">Emerald Crest</option>
              <option value="botanical">Botanical Crest</option>
              <option value="gold">Gold Crest</option>
              <option value="music">Music Crest</option>
              <option value="celestial">Celestial Crest</option>
            </select>
            <textarea
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Describe this realm..."
              className="md:col-span-2 rpg-input px-4 py-2.5 text-sm"
            />
            <div className="md:col-span-2 flex justify-end gap-3">
              <button type="button" onClick={() => setCreating(false)} className="rpg-btn-ghost px-4 py-2 text-xs font-display uppercase tracking-wider cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="rpg-btn-primary px-5 py-2 text-xs font-display uppercase tracking-wider cursor-pointer">
                Publish Realm
              </button>
            </div>
          </form>
        </RpgPanel>
      )}

      {communities.length === 0 ? (
        <RpgPanel className="p-10 text-center space-y-4">
          <p className="font-display text-2xl text-[#F2F7F5]">No Realms Published Yet</p>
          <p className="text-sm text-[#98AFA7]">
            Return Home to load the Draevens Ent starter roster, or publish a realm as staff.
          </p>
          <button onClick={() => onNavigate('home')} className="rpg-btn-primary px-5 py-2.5 text-xs font-display uppercase tracking-wider cursor-pointer">
            Go to Home
          </button>
        </RpgPanel>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {communities.map((c) => {
            const joined = profile?.communityId === c.id;
            return (
              <RpgPanel key={c.id} variant={joined ? 'gold' : 'emerald'} className="overflow-hidden flex flex-col">
                <div className="relative h-48 bg-[#050C0A] border-b border-[#34705B]/45">
                  {c.bannerUrl ? (
                    <SafeImage src={c.bannerUrl} alt={c.name} className="w-full h-full object-cover" fallbackTitle={c.name} />
                  ) : (
                    <RpgArtCard kind={c.crestType} title={c.name} subtitle={`${c.crestType} Realm`} className="w-full h-full" />
                  )}
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-display tracking-[0.18em] text-[#D8B66E] uppercase mb-1">
                      {c.crestType} realm
                    </p>
                    <h2 className="font-display text-2xl font-semibold text-[#F2F7F5]">{c.name}</h2>
                    <p className="text-sm text-[#98AFA7] mt-2 leading-relaxed">{c.description}</p>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-[#34705B]/40">
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#98AFA7] font-mono tabular-nums">
                      <Users className="w-3.5 h-3.5 text-[#67E8B8]" />
                      {formatCount(c.memberCount)} members
                    </span>
                    <button
                      onClick={() => void handleJoin(c)}
                      className={`px-4 py-2 text-xs font-display tracking-wider uppercase cursor-pointer ${
                        joined ? 'rpg-btn-gold' : 'rpg-btn-primary'
                      }`}
                    >
                      {joined ? 'Affiliated' : 'Join Realm'}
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
