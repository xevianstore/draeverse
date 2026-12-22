import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { CheckCircle2, Cloud, Radio, RefreshCw, Shield, Users } from 'lucide-react';
import { RpgPanel } from '../components/RpgUi';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import {
  AdminLiveKitConfig,
  fetchAdminLiveKitConfig,
  saveAdminLiveKitConfig,
  testAdminLiveKitConnection,
} from '../lib/api';
import { BRAND_INFO } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { LiveRecording, ReportItem, UserProfile, UserRole } from '../lib/types';

export function AdminView() {
  const { user, isAdmin, isStaff, platformConfig } = useAuth();
  const { showToast } = useToast();
  const [lkConfig, setLkConfig] = useState<AdminLiveKitConfig | null>(null);
  const [lkUrl, setLkUrl] = useState('');
  const [lkKey, setLkKey] = useState('');
  const [lkSecret, setLkSecret] = useState('');
  const [maxShortSec, setMaxShortSec] = useState(180);
  const [maxGuests, setMaxGuests] = useState(4);
  const [cloudName, setCloudName] = useState(platformConfig.cloudinaryCloudName || '');
  const [uploadPreset, setUploadPreset] = useState(platformConfig.cloudinaryUploadPreset || '');
  const [savingCloud, setSavingCloud] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [recordings, setRecordings] = useState<LiveRecording[]>([]);

  const loadAdminData = async () => {
    try {
      const [uSnap, rSnap, recSnap] = await Promise.all([
        getDocs(query(collection(db, 'users'), limit(40))),
        getDocs(query(collection(db, 'reports'), limit(30))),
        getDocs(query(collection(db, 'liveRecordings'), limit(30))),
      ]);
      setUsers(uSnap.docs.map((d) => d.data() as UserProfile));
      setReports(rSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReportItem, 'id'>) })));
      setRecordings(recSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LiveRecording, 'id'>) })));

      if (isAdmin) {
        const cfg = await fetchAdminLiveKitConfig();
        setLkConfig(cfg);
        setLkUrl(cfg.url || '');
        setMaxShortSec(cfg.maxShortDurationSec || 180);
        setMaxGuests(cfg.maxLiveParticipants || 4);
      }
    } catch (err) {
      console.error('Admin load error:', err);
    }
  };

  useEffect(() => {
    setCloudName(platformConfig.cloudinaryCloudName || '');
    setUploadPreset(platformConfig.cloudinaryUploadPreset || '');
  }, [platformConfig.cloudinaryCloudName, platformConfig.cloudinaryUploadPreset]);

  useEffect(() => {
    if (isStaff) void loadAdminData();
  }, [isAdmin, isStaff]);

  if (!isStaff) {
    return (
      <div className="max-w-lg mx-auto px-4 pt-20 fx-enter">
        <RpgPanel variant="gold" className="p-8 text-center space-y-3">
          <Shield className="w-8 h-8 text-[#D8B66E] mx-auto" />
          <h1 className="font-display text-3xl font-semibold text-[#F2F7F5]">Restricted Console</h1>
          <p className="text-sm text-[#98AFA7]">
            Only authorized {BRAND_INFO.parentCompany} staff and administrators may access this page.
          </p>
        </RpgPanel>
      </div>
    );
  }

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    try {
      await saveAdminLiveKitConfig({
        url: lkUrl.trim(),
        ...(lkKey.trim() ? { apiKey: lkKey.trim() } : {}),
        ...(lkSecret.trim() ? { apiSecret: lkSecret.trim() } : {}),
        maxLiveParticipants: maxGuests,
        maxShortDurationSec: maxShortSec,
      });
      await setDoc(doc(db, 'platformConfig', 'public'), {
        maxShortDurationSec: maxShortSec,
        maxLiveParticipants: maxGuests,
        liveKitUrl: lkUrl.trim(),
        cloudinaryCloudName: cloudName.trim(),
        cloudinaryUploadPreset: uploadPreset.trim(),
        isPublic: true,
        updatedAt: serverTimestamp(),
      });
      setLkKey('');
      setLkSecret('');
      showToast('LiveKit & platform settings saved.', 'success');
      await loadAdminData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save configuration.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCloudinary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSavingCloud(true);
    try {
      await setDoc(doc(db, 'platformConfig', 'public'), {
        maxShortDurationSec: maxShortSec,
        maxLiveParticipants: maxGuests,
        liveKitUrl: lkUrl.trim() || platformConfig.liveKitUrl || '',
        cloudinaryCloudName: cloudName.trim(),
        cloudinaryUploadPreset: uploadPreset.trim(),
        isPublic: true,
        updatedAt: serverTimestamp(),
      });
      showToast('Pengaturan Cloudinary gratis berhasil disimpan!', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'platformConfig/public');
    } finally {
      setSavingCloud(false);
    }
  };

  const handleTestLiveKit = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testAdminLiveKitConnection();
      setTestResult({ ok: true, message: res.message });
    } catch (err) {
      setTestResult({ ok: false, message: err instanceof Error ? err.message : 'Connection failed.' });
    } finally {
      setTesting(false);
    }
  };

  const handleRoleChange = async (target: UserProfile, role: UserRole) => {
    if (!isAdmin) return;
    try {
      await updateDoc(doc(db, 'users', target.uid), { role, updatedAt: serverTimestamp() });
      setUsers((prev) => prev.map((u) => (u.uid === target.uid ? { ...u, role } : u)));
      showToast(`Updated ${target.displayName} to ${role}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
    }
  };

  const handleResolveReport = async (rep: ReportItem, status: ReportItem['status']) => {
    try {
      await updateDoc(doc(db, 'reports', rep.id), { status });
      setReports((prev) => prev.map((r) => (r.id === rep.id ? { ...r, status } : r)));
      showToast(`Report marked ${status}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reports/${rep.id}`);
    }
  };

  const handlePublishRecording = async (rec: LiveRecording) => {
    if (!user) return;
    const nextStatus = rec.status === 'published' ? 'draft' : 'published';
    try {
      await updateDoc(doc(db, 'liveRecordings', rec.id), {
        status: nextStatus,
        publishedByUid: user.uid,
      });
      setRecordings((prev) => prev.map((r) => (r.id === rec.id ? { ...r, status: nextStatus } : r)));
      showToast(`Recording ${nextStatus}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `liveRecordings/${rec.id}`);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-8 pt-8 pb-10 space-y-8 fx-enter">
      <RpgPanel className="p-6 md:p-8">
        <p className="text-[11px] font-display tracking-[0.22em] text-[#D8B66E] uppercase">
          {BRAND_INFO.parentCompany} · Citadel Command
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F2F7F5] mt-1">
          Admin &amp; Streaming Console
        </h1>
        <p className="text-sm text-[#98AFA7] mt-1.5">
          Configure LiveKit credentials securely on the server, adjust Shorts/Live limits, manage roles, and moderate reports.
        </p>
      </RpgPanel>

      {/* LiveKit & Platform Limits */}
      {isAdmin && (
        <RpgPanel variant="gold" className="p-6 md:p-8">
          <form onSubmit={handleSaveConfig} className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Radio className="w-5 h-5 text-[#67E8B8]" />
                <h2 className="font-display text-2xl font-semibold text-[#F2F7F5]">LiveKit Infrastructure</h2>
              </div>
              <span
                className={`text-[11px] font-display tracking-wider uppercase px-3 py-1 rounded border ${
                  lkConfig?.configured
                    ? 'bg-[#0F3124] border-[#67E8B8]/60 text-[#67E8B8]'
                    : 'bg-[#2A2213] border-[#D8B66E]/60 text-[#D8B66E]'
                }`}
              >
                {lkConfig?.configured ? `Configured (${lkConfig.source})` : 'Not Configured'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-[11px] font-display tracking-wider uppercase text-[#D8B66E] mb-1.5">
                  LiveKit WebSocket URL
                </label>
                <input
                  value={lkUrl}
                  onChange={(e) => setLkUrl(e.target.value)}
                  placeholder="wss://your-project.livekit.cloud"
                  className="rpg-input w-full px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-display tracking-wider uppercase text-[#D8B66E] mb-1.5">
                  API Key {lkConfig?.apiKeyPreview ? `(saved: ${lkConfig.apiKeyPreview})` : ''}
                </label>
                <input
                  value={lkKey}
                  onChange={(e) => setLkKey(e.target.value)}
                  placeholder="Leave blank to keep existing"
                  autoComplete="off"
                  className="rpg-input w-full px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-display tracking-wider uppercase text-[#D8B66E] mb-1.5">
                  API Secret {lkConfig?.hasSecret ? '(stored server-side)' : ''}
                </label>
                <input
                  type="password"
                  value={lkSecret}
                  onChange={(e) => setLkSecret(e.target.value)}
                  placeholder="Leave blank to keep existing"
                  autoComplete="new-password"
                  className="rpg-input w-full px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-display tracking-wider uppercase text-[#D8B66E] mb-1.5">
                  Max Short Duration (seconds)
                </label>
                <input
                  type="number"
                  min={15}
                  max={600}
                  value={maxShortSec}
                  onChange={(e) => setMaxShortSec(Number(e.target.value))}
                  className="rpg-input w-full px-3.5 py-2.5 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-display tracking-wider uppercase text-[#D8B66E] mb-1.5">
                  Max On-Screen Live Participants
                </label>
                <input
                  type="number"
                  min={2}
                  max={8}
                  value={maxGuests}
                  onChange={(e) => setMaxGuests(Number(e.target.value))}
                  className="rpg-input w-full px-3.5 py-2.5 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            {testResult && (
              <div
                className={`text-xs rounded-lg p-3 border flex items-center gap-2 ${
                  testResult.ok
                    ? 'bg-[#0C261D] border-[#67E8B8]/50 text-[#67E8B8]'
                    : 'bg-[#2C1012] border-[#F87171]/50 text-[#FCA5A5]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{testResult.message}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="rpg-btn-primary px-5 py-2.5 text-xs font-display tracking-wider uppercase cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Configuration'}
              </button>
              <button
                type="button"
                disabled={testing}
                onClick={() => void handleTestLiveKit()}
                className="rpg-btn-ghost inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-display tracking-wider uppercase cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${testing ? 'animate-spin' : ''}`} />
                Test Connection
              </button>
            </div>
          </form>
        </RpgPanel>
      )}

      {/* Penyimpanan Media Gratis (Cloudinary — Tanpa Kartu Kredit / Firebase Storage) */}
      {isAdmin && (
        <RpgPanel className="p-6 md:p-8">
          <form onSubmit={handleSaveCloudinary} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Cloud className="w-5 h-5 text-[#67E8B8]" />
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F2F7F5]">
                    Penyimpanan Media Gratis (Cloudinary)
                  </h2>
                  <p className="text-xs text-[#98AFA7] mt-0.5">
                    Alternatif gratis pengganti Firebase Storage. Tanpa kartu kredit &amp; langsung jalan di Netlify.
                  </p>
                </div>
              </div>
              <span
                className={`text-[11px] font-display tracking-wider uppercase px-3 py-1 rounded border ${
                  cloudName.trim() && uploadPreset.trim()
                    ? 'bg-[#0F3124] border-[#67E8B8]/60 text-[#67E8B8]'
                    : 'bg-[#2A2213] border-[#D8B66E]/60 text-[#D8B66E]'
                }`}
              >
                {cloudName.trim() && uploadPreset.trim() ? 'Aktif' : 'Belum Diatur'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-display tracking-wider uppercase text-[#D8B66E] mb-1.5">
                  Cloud Name
                </label>
                <input
                  value={cloudName}
                  onChange={(e) => setCloudName(e.target.value)}
                  placeholder="contoh: dxyz123abc"
                  className="rpg-input w-full px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-display tracking-wider uppercase text-[#D8B66E] mb-1.5">
                  Upload Preset (Wajib Unsigned)
                </label>
                <input
                  value={uploadPreset}
                  onChange={(e) => setUploadPreset(e.target.value)}
                  placeholder="contoh: draeverse_unsigned"
                  className="rpg-input w-full px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-[#98AFA7]">
                Daftar gratis di <span className="text-[#67E8B8] font-mono">cloudinary.com</span> → Settings → Upload → Add upload preset → Signing Mode: <strong>Unsigned</strong>.
              </p>
              <button
                type="submit"
                disabled={savingCloud}
                className="rpg-btn-primary px-5 py-2.5 text-xs font-semibold cursor-pointer"
              >
                {savingCloud ? 'Menyimpan...' : 'Simpan Cloudinary'}
              </button>
            </div>
          </form>
        </RpgPanel>
      )}

      {/* Recordings Publish Queue */}
      <RpgPanel className="p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold text-[#F2F7F5]">
          Live Recording Queue <span className="font-mono text-base text-[#D8B66E] tabular-nums">({recordings.length})</span>
        </h2>
        {recordings.length === 0 ? (
          <p className="text-sm text-[#98AFA7]">No saved broadcast recordings yet.</p>
        ) : (
          <div className="divide-y divide-[#34705B]/40">
            {recordings.map((r) => (
              <div key={r.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#F2F7F5]">{r.title}</p>
                  <p className="text-xs text-[#98AFA7] capitalize">Host: {r.hostName} · Status: {r.status}</p>
                </div>
                <button
                  onClick={() => void handlePublishRecording(r)}
                  className="rpg-btn-primary px-3.5 py-1.5 text-xs font-display tracking-wider uppercase cursor-pointer"
                >
                  {r.status === 'published' ? 'Unpublish' : 'Publish Replay'}
                </button>
              </div>
            ))}
          </div>
        )}
      </RpgPanel>

      {/* Moderation Reports */}
      <RpgPanel className="p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold text-[#F2F7F5]">
          Moderation Reports <span className="font-mono text-base text-[#D8B66E] tabular-nums">({reports.length})</span>
        </h2>
        {reports.length === 0 ? (
          <p className="text-sm text-[#98AFA7]">All clear — no reports awaiting review.</p>
        ) : (
          <div className="divide-y divide-[#34705B]/40">
            {reports.map((rep) => (
              <div key={rep.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-[#F2F7F5] capitalize">
                    {rep.targetType} · <span className="text-[#D8B66E]">{rep.status}</span>
                  </p>
                  <p className="text-xs text-[#98AFA7] mt-0.5">{rep.reason}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => void handleResolveReport(rep, 'reviewed')}
                    className="rpg-btn-ghost px-3 py-1.5 text-xs font-medium cursor-pointer"
                  >
                    Mark Reviewed
                  </button>
                  <button
                    onClick={() => void handleResolveReport(rep, 'resolved')}
                    className="rpg-btn-primary px-3 py-1.5 text-xs font-display tracking-wider uppercase cursor-pointer"
                  >
                    Resolve
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </RpgPanel>

      {/* User Roles */}
      {isAdmin && (
        <RpgPanel className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-[#67E8B8]" />
            <h2 className="font-display text-2xl font-semibold text-[#F2F7F5]">
              Member Roles <span className="font-mono text-base text-[#D8B66E] tabular-nums">({users.length})</span>
            </h2>
          </div>
          <div className="divide-y divide-[#34705B]/40">
            {users.map((u) => (
              <div key={u.uid} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#F2F7F5]">{u.displayName}</p>
                  <p className="text-xs text-[#98AFA7]">@{u.username}</p>
                </div>
                <select
                  value={u.role}
                  onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                  className="rpg-input px-3 py-1.5 text-xs capitalize"
                >
                  <option value="fan">Fan</option>
                  <option value="artist">Artist</option>
                  <option value="moderator">Moderator</option>
                  <option value="staff">Staff</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
            ))}
          </div>
        </RpgPanel>
      )}
    </div>
  );
}
