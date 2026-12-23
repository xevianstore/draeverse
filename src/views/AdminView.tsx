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
  const [lkFeedback, setLkFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [cloudFeedback, setCloudFeedback] = useState<{ ok: boolean; message: string } | null>(null);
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
        try {
          const cfg = await fetchAdminLiveKitConfig();
          setLkConfig(cfg);
          setLkUrl(cfg.url || '');
          setMaxShortSec(cfg.maxShortDurationSec || 180);
          setMaxGuests(cfg.maxLiveParticipants || 4);
        } catch (cfgErr) {
          const msg = cfgErr instanceof Error ? cfgErr.message : 'Gagal memuat status LiveKit dari server.';
          setLkFeedback({ ok: false, message: msg });
        }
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
          <div className="w-12 h-12 rounded-2xl bg-[#E6F4EC] flex items-center justify-center mx-auto">
            <Shield className="w-6 h-6 text-[#0F3D2E]" />
          </div>
          <h1 className="text-2xl font-bold text-[#0E241C]">Akses Terbatas</h1>
          <p className="text-sm text-[#5F776D]">
            Hanya staf dan admin resmi {BRAND_INFO.parentCompany} yang dapat mengakses halaman ini.
          </p>
        </RpgPanel>
      </div>
    );
  }

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setLkFeedback(null);
    const trimmedUrl = lkUrl.replace(/\s+/g, '');
    const cleanKey = lkKey.replace(/\s+/g, '');
    const cleanSecret = lkSecret.replace(/\s+/g, '');
    if (trimmedUrl && !/^wss?:\/\/.+/i.test(trimmedUrl)) {
      setLkFeedback({
        ok: false,
        message: 'LiveKit WebSocket URL wajib diawali wss:// (contoh: wss://draeverse-xxxx.livekit.cloud), bukan https://.',
      });
      setSaving(false);
      return;
    }
    try {
      await saveAdminLiveKitConfig({
        url: trimmedUrl,
        ...(cleanKey ? { apiKey: cleanKey } : {}),
        ...(cleanSecret ? { apiSecret: cleanSecret } : {}),
        maxLiveParticipants: maxGuests,
        maxShortDurationSec: maxShortSec,
      });
      await setDoc(
        doc(db, 'platformConfig', 'public'),
        {
          maxShortDurationSec: maxShortSec,
          maxLiveParticipants: maxGuests,
          liveKitUrl: trimmedUrl,
          cloudinaryCloudName: cloudName.trim() || platformConfig.cloudinaryCloudName || '',
          cloudinaryUploadPreset: uploadPreset.trim() || platformConfig.cloudinaryUploadPreset || '',
          isPublic: true,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setLkKey('');
      setLkSecret('');
      setLkFeedback({
        ok: true,
        message: 'Tersimpan! Kolom API Key & API Secret sengaja dikosongkan demi keamanan. Klik "Test Connection" untuk mengecek koneksi.',
      });
      showToast('LiveKit berhasil disimpan!', 'success');
      await loadAdminData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi LiveKit.';
      setLkFeedback({ ok: false, message: msg });
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCloudinary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSavingCloud(true);
    setCloudFeedback(null);
    try {
      await setDoc(
        doc(db, 'platformConfig', 'public'),
        {
          maxShortDurationSec: maxShortSec,
          maxLiveParticipants: maxGuests,
          liveKitUrl: lkUrl.trim() || platformConfig.liveKitUrl || '',
          cloudinaryCloudName: cloudName.trim(),
          cloudinaryUploadPreset: uploadPreset.trim(),
          isPublic: true,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setCloudFeedback({
        ok: true,
        message: 'Tersimpan ke database! Sekarang tab Upload File (Cloudinary Gratis) sudah aktif di form Shorts & Live.',
      });
      showToast('Pengaturan Cloudinary gratis berhasil disimpan!', 'success');
    } catch (err) {
      setCloudFeedback({
        ok: false,
        message: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan Cloudinary.',
      });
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
    <div className="max-w-5xl mx-auto px-4 md:px-8 pt-6 pb-10 space-y-6 fx-enter">
      <div className="rounded-3xl bg-gradient-to-br from-[#0F3D2E] via-[#13533D] to-[#22B976] p-6 md:p-8 text-white shadow-[0_14px_34px_rgba(15,61,46,0.18)]">
        <p className="text-xs font-semibold text-white/75">
          {BRAND_INFO.parentCompany} · Panel Pengelola
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold mt-1">
          Admin &amp; Streaming Console
        </h1>
        <p className="text-sm text-white/80 mt-1.5 max-w-2xl">
          Atur kredensial LiveKit, Cloudinary gratis, batas Shorts/Live, peran anggota, dan moderasi laporan.
        </p>
      </div>

      {/* LiveKit & Platform Limits */}
      {isAdmin && (
        <RpgPanel variant="gold" className="p-6 md:p-7">
          <form onSubmit={handleSaveConfig} className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#E6F4EC] flex items-center justify-center shrink-0">
                  <Radio className="w-5 h-5 text-[#0F3D2E]" />
                </div>
                <h2 className="text-lg sm:text-xl font-bold text-[#0E241C]">Infrastruktur LiveKit</h2>
              </div>
              <span
                className={`text-xs font-semibold px-3 py-1 rounded-full border ${
                  lkConfig?.configured
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                    : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                }`}
              >
                {lkConfig?.configured ? `Aktif (${lkConfig.source})` : 'Belum Diatur'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-[#0F3D2E] mb-1.5">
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
                <label className="block text-xs font-semibold text-[#0F3D2E] mb-1.5">
                  API Key {lkConfig?.apiKeyPreview ? `(tersimpan: ${lkConfig.apiKeyPreview})` : ''}
                </label>
                <input
                  value={lkKey}
                  onChange={(e) => setLkKey(e.target.value)}
                  placeholder="Kosongkan untuk mempertahankan yang lama"
                  autoComplete="off"
                  className="rpg-input w-full px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F3D2E] mb-1.5">
                  API Secret {lkConfig?.hasSecret ? '(tersimpan di server)' : ''}
                </label>
                <input
                  type="password"
                  value={lkSecret}
                  onChange={(e) => setLkSecret(e.target.value)}
                  placeholder="Kosongkan untuk mempertahankan yang lama"
                  autoComplete="new-password"
                  className="rpg-input w-full px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F3D2E] mb-1.5">
                  Maks Durasi Short (detik)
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
                <label className="block text-xs font-semibold text-[#0F3D2E] mb-1.5">
                  Maks Peserta Live di Layar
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

            {lkConfig?.configured && !lkFeedback && (
              <div className="text-xs rounded-2xl p-3.5 border bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]">
                LiveKit aktif ({lkConfig.source}). API Key tersimpan: <span className="font-mono font-semibold">{lkConfig.apiKeyPreview}</span>. Kolom API Key &amp; Secret dikosongkan demi keamanan — isi ulang hanya jika ingin menggantinya.
              </div>
            )}

            {lkFeedback && (
              <div
                className={`text-xs rounded-2xl p-3.5 border flex items-center gap-2 ${
                  lkFeedback.ok
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                    : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{lkFeedback.message}</span>
              </div>
            )}

            {testResult && (
              <div
                className={`text-xs rounded-2xl p-3.5 border flex items-center gap-2 ${
                  testResult.ok
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                    : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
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
                className="rpg-btn-primary px-5 py-2.5 text-xs cursor-pointer"
              >
                {saving ? 'Menyimpan...' : 'Simpan Konfigurasi'}
              </button>
              <button
                type="button"
                disabled={testing}
                onClick={() => void handleTestLiveKit()}
                className="rpg-btn-ghost inline-flex items-center gap-1.5 px-4 py-2.5 text-xs cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${testing ? 'animate-spin' : ''}`} />
                Test Connection
              </button>
            </div>
          </form>
        </RpgPanel>
      )}

      {/* Penyimpanan Media Gratis (Cloudinary) */}
      {isAdmin && (
        <RpgPanel className="p-6 md:p-7">
          <form onSubmit={handleSaveCloudinary} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#E6F4EC] flex items-center justify-center shrink-0">
                  <Cloud className="w-5 h-5 text-[#0F3D2E]" />
                </div>
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-[#0E241C]">
                    Penyimpanan Media Gratis (Cloudinary)
                  </h2>
                  <p className="text-xs text-[#5F776D] mt-0.5">
                    Alternatif gratis pengganti Firebase Storage. Tanpa kartu kredit.
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-semibold px-3 py-1 rounded-full border ${
                  cloudName.trim() && uploadPreset.trim()
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                    : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                }`}
              >
                {cloudName.trim() && uploadPreset.trim() ? 'Aktif' : 'Belum Diatur'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F3D2E] mb-1.5">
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
                <label className="block text-xs font-semibold text-[#0F3D2E] mb-1.5">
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

            {cloudFeedback && (
              <div
                className={`text-xs rounded-2xl p-3.5 border flex items-center gap-2 ${
                  cloudFeedback.ok
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                    : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{cloudFeedback.message}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-[#5F776D]">
                Daftar gratis di <span className="text-[#0F3D2E] font-mono font-semibold">cloudinary.com</span> → Settings → Upload → Add upload preset → Signing Mode: <strong>Unsigned</strong>.
              </p>
              <button
                type="submit"
                disabled={savingCloud}
                className="rpg-btn-primary px-5 py-2.5 text-xs cursor-pointer"
              >
                {savingCloud ? 'Menyimpan...' : 'Simpan Cloudinary'}
              </button>
            </div>
          </form>
        </RpgPanel>
      )}

      {/* Recordings Publish Queue */}
      <RpgPanel className="p-6 space-y-4">
        <h2 className="text-lg font-bold text-[#0E241C]">
          Antrean Rekaman Live <span className="font-mono text-sm text-[#1AA266] tabular-nums">({recordings.length})</span>
        </h2>
        {recordings.length === 0 ? (
          <p className="text-sm text-[#5F776D]">Belum ada rekaman siaran yang tersimpan.</p>
        ) : (
          <div className="divide-y divide-[#E2EFE7]">
            {recordings.map((r) => (
              <div key={r.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#0E241C]">{r.title}</p>
                  <p className="text-xs text-[#5F776D] capitalize">Host: {r.hostName} · Status: {r.status}</p>
                </div>
                <button
                  onClick={() => void handlePublishRecording(r)}
                  className="rpg-btn-primary px-4 py-1.5 text-xs cursor-pointer"
                >
                  {r.status === 'published' ? 'Batalkan Publikasi' : 'Publikasikan Replay'}
                </button>
              </div>
            ))}
          </div>
        )}
      </RpgPanel>

      {/* Moderation Reports */}
      <RpgPanel className="p-6 space-y-4">
        <h2 className="text-lg font-bold text-[#0E241C]">
          Laporan Moderasi <span className="font-mono text-sm text-[#1AA266] tabular-nums">({reports.length})</span>
        </h2>
        {reports.length === 0 ? (
          <p className="text-sm text-[#5F776D]">Semua aman — belum ada laporan yang menunggu tinjauan.</p>
        ) : (
          <div className="divide-y divide-[#E2EFE7]">
            {reports.map((rep) => (
              <div key={rep.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#0E241C] capitalize">
                    {rep.targetType} · <span className="text-[#1AA266]">{rep.status}</span>
                  </p>
                  <p className="text-xs text-[#5F776D] mt-0.5">{rep.reason}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => void handleResolveReport(rep, 'reviewed')}
                    className="rpg-btn-ghost px-3.5 py-1.5 text-xs cursor-pointer"
                  >
                    Ditinjau
                  </button>
                  <button
                    onClick={() => void handleResolveReport(rep, 'resolved')}
                    className="rpg-btn-primary px-3.5 py-1.5 text-xs cursor-pointer"
                  >
                    Selesai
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
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#E6F4EC] flex items-center justify-center">
              <Users className="w-4 h-4 text-[#0F3D2E]" />
            </div>
            <h2 className="text-lg font-bold text-[#0E241C]">
              Peran Anggota <span className="font-mono text-sm text-[#1AA266] tabular-nums">({users.length})</span>
            </h2>
          </div>
          <div className="divide-y divide-[#E2EFE7]">
            {users.map((u) => (
              <div key={u.uid} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#0E241C]">{u.displayName}</p>
                  <p className="text-xs text-[#5F776D]">@{u.username}</p>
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
