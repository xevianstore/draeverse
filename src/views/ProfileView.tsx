import { useEffect, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { Bell, Bookmark, Film, LogOut, Shield } from 'lucide-react';
import { SafeImage } from '../components/BrandCrest';
import { RpgArtCard, RpgDivider, RpgPanel } from '../components/RpgUi';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { BRAND_INFO, DRAEVERSE_LOGO } from '../lib/assets';
import { db } from '../lib/firebase';
import { formatCount, NavRoute, ShortVideo } from '../lib/types';

export function ProfileView({ onNavigate }: { onNavigate: (route: NavRoute, refId?: string) => void }) {
  const {
    user,
    profile,
    privateInfo,
    isStaff,
    signIn,
    signOut,
    updateProfileFields,
    updateNotificationPrefs,
  } = useAuth();
  const { showToast } = useToast();
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [myShorts, setMyShorts] = useState<ShortVideo[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setUsername(profile.username || '');
      setBio(profile.bio || '');
    }
  }, [profile]);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'shortVideos'), where('creatorUid', '==', user.uid), limit(18))
        );
        setMyShorts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ShortVideo, 'id'>) })));
      } catch (err) {
        console.error('My shorts load error:', err);
      }
    })();
  }, [user?.uid]);

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 pt-16 pb-12 fx-enter">
        <RpgPanel variant="gold" className="p-8 sm:p-10 text-center space-y-5">
          <div className="w-24 h-24 mx-auto rounded-2xl overflow-hidden border border-[#67E8B8]/50 shadow-[0_0_32px_rgba(103,232,184,0.22)]">
            <img src={DRAEVERSE_LOGO} alt="DRAEVERSE" className="w-full h-full object-cover" />
          </div>
          <p className="text-[11px] font-display tracking-[0.22em] text-[#D8B66E] uppercase">
            {BRAND_INFO.parentCompany}
          </p>
          <h1 className="font-display text-3xl font-semibold text-[#F2F7F5]">Enter Your Chamber</h1>
          <p className="text-sm text-[#98AFA7] leading-relaxed">
            Sign in with Google to upload Shorts, host or join multi-guest Live broadcasts, follow artists, save favorites, and manage live alerts.
          </p>
          <button
            onClick={() => void signIn()}
            className="rpg-btn-primary px-6 py-3 text-xs font-display tracking-[0.16em] uppercase cursor-pointer"
          >
            Sign In with Google
          </button>
        </RpgPanel>
      </div>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfileFields({
        displayName: displayName.trim().slice(0, 80),
        username: username.trim().replace(/[^a-zA-Z0-9_.]/g, '').slice(0, 40),
        bio: bio.trim().slice(0, 400),
      });
      showToast('Profile saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 md:px-8 pt-8 pb-10 space-y-10 fx-enter">
      <RpgPanel variant="gold" className="p-6 md:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-center gap-5">
          <div className="p-1 rounded-full bg-gradient-to-br from-[#D8B66E] via-[#34705B] to-[#67E8B8] shadow-[0_0_24px_rgba(216,182,110,0.22)] shrink-0">
            <SafeImage
              src={profile?.avatarUrl || user.photoURL}
              alt={profile?.displayName || 'User'}
              className="w-20 h-20 rounded-full object-cover border-2 border-[#050C0A]"
            />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F2F7F5] truncate">
              {profile?.displayName || user.displayName}
            </h1>
            <p className="text-xs text-[#98AFA7] mt-0.5">
              @{profile?.username || 'member'} ·{' '}
              <span className="capitalize text-[#D8B66E] font-display tracking-wider">{profile?.role || 'fan'}</span>
            </p>
            <div className="flex items-center gap-4 mt-2 text-xs text-[#67E8B8] font-mono tabular-nums">
              <span>{formatCount(profile?.followerCount || 0)} followers</span>
              <span>{formatCount(profile?.followingCount || 0)} following</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {isStaff && (
            <button
              onClick={() => onNavigate('admin')}
              className="rpg-btn-gold inline-flex items-center gap-1.5 px-4 py-2 text-xs font-display tracking-wider uppercase cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              Admin Console
            </button>
          )}
          <button
            onClick={() => void signOut()}
            className="rpg-btn-ghost inline-flex items-center gap-1.5 px-4 py-2 text-xs font-display tracking-wider uppercase cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </RpgPanel>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <RpgPanel className="p-6">
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <h2 className="font-display text-2xl font-semibold text-[#F2F7F5]">Identity Profile</h2>
            <div>
              <label className="block text-[11px] font-display tracking-wider uppercase text-[#D8B66E] mb-1.5">
                Display Name
              </label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={80}
                className="rpg-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-display tracking-wider uppercase text-[#D8B66E] mb-1.5">
                Username
              </label>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                maxLength={40}
                className="rpg-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-display tracking-wider uppercase text-[#D8B66E] mb-1.5">
                Bio
              </label>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={3}
                maxLength={400}
                className="rpg-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="rpg-btn-primary px-5 py-2.5 text-xs font-display tracking-wider uppercase cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </form>
        </RpgPanel>

        <RpgPanel className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#67E8B8]" />
            <h2 className="font-display text-2xl font-semibold text-[#F2F7F5]">Live Alerts</h2>
          </div>
          <p className="text-xs text-[#98AFA7]">Stored privately in your account settings.</p>
          <div className="divide-y divide-[#34705B]/40">
            {([
              ['notifyLiveStart', 'Artist starts a live broadcast', 'Notify when featured artists go live'],
              ['notifyFollowedLive', 'Followed artists go live', 'Priority alerts for artists you follow'],
              ['notifyGuestInvite', 'Multi-guest invitations', 'Receive invites to join a host stage'],
              ['notifyScheduledEvent', 'Upcoming scheduled events', 'Alerts as reminded live events approach'],
            ] as const).map(([key, title, desc]) => {
              const checked = privateInfo ? privateInfo[key] : true;
              return (
                <label key={key} className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <p className="text-sm font-medium text-[#F2F7F5]">{title}</p>
                    <p className="text-xs text-[#98AFA7]">{desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => void updateNotificationPrefs({ [key]: e.target.checked })}
                    className="w-4 h-4 accent-[#67E8B8]"
                  />
                </label>
              );
            })}
          </div>
        </RpgPanel>
      </div>

      <RpgDivider label="My Shorts" />

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-2xl font-semibold text-[#F2F7F5] inline-flex items-center gap-2">
            <Film className="w-5 h-5 text-[#67E8B8]" />
            Uploaded Shorts <span className="font-mono text-base text-[#D8B66E] tabular-nums">({myShorts.length})</span>
          </h2>
          <button
            onClick={() => onNavigate('shorts')}
            className="text-xs font-display tracking-wider uppercase text-[#67E8B8] hover:text-[#D8B66E] cursor-pointer"
          >
            Upload or browse Shorts
          </button>
        </div>
        {myShorts.length === 0 ? (
          <RpgPanel className="p-6 text-sm text-[#98AFA7] flex items-center gap-3">
            <Bookmark className="w-4 h-4 text-[#D8B66E]" />
            <span>You haven&apos;t uploaded any Shorts yet.</span>
          </RpgPanel>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {myShorts.map((s) => (
              <button
                key={s.id}
                onClick={() => onNavigate('shorts', s.id)}
                className="text-left aspect-[9/16] relative rounded-xl overflow-hidden border border-[#34705B]/60 bg-[#071410] hover:border-[#D8B66E] transition-colors cursor-pointer"
              >
                {s.thumbnailUrl ? (
                  <SafeImage src={s.thumbnailUrl} alt={s.title} className="w-full h-full object-cover" />
                ) : (
                  <RpgArtCard kind="short" title={s.title} subtitle={s.visibility} className="w-full h-full" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#030806]/90 via-transparent to-transparent pointer-events-none" />
                <div className="absolute bottom-3 left-3 right-3">
                  <p className="text-xs font-semibold text-[#F2F7F5] line-clamp-2">{s.title}</p>
                  <p className="text-[10px] text-[#D8B66E] capitalize mt-0.5">{s.visibility}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
