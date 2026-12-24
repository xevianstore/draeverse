import { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { Flag, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { RpgPanel } from './RpgUi';
import { useToast } from './Toast';

interface ReportModalProps {
  targetType: 'short' | 'live' | 'message' | 'user';
  targetId: string;
  targetLabel: string;
  onClose: () => void;
}

const REPORT_REASONS = [
  'Harassment or abusive behavior',
  'Spam or misleading content',
  'Inappropriate or unsafe media',
  'Copyright or impersonation concern',
  'Other community guideline issue',
];

export function ReportModal({ targetType, targetId, targetLabel, onClose }: ReportModalProps) {
  const { user, signIn } = useAuth();
  const { showToast } = useToast();
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signIn();
      return;
    }
    const text = notes.trim() ? `${reason}: ${notes.trim()}` : reason;
    setSubmitting(true);
    try {
      await addDoc(collection(db, 'reports'), {
        reporterUid: user.uid,
        targetType,
        targetId: targetId.slice(0, 128),
        reason: text.slice(0, 500),
        status: 'open',
        createdAt: serverTimestamp(),
      });
      showToast('Laporan terkirim untuk ditinjau moderator.', 'success');
      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reports');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] bg-[#0F3D2E]/40 backdrop-blur-sm flex items-center justify-center p-4">
      <RpgPanel variant="gold" className="w-full max-w-md p-6">
        <div className="flex items-start justify-between gap-4 mb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#FEF2F2] flex items-center justify-center">
              <Flag className="w-4 h-4 text-[#DC2626]" />
            </div>
            <h2 className="text-lg font-bold text-[#0E241C]">Kirim Laporan</h2>
          </div>
          <button onClick={onClose} className="p-2 rounded-full text-[#5F776D] hover:bg-[#EFF7F2] hover:text-[#0E241C] cursor-pointer" aria-label="Tutup">
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-sm text-[#5F776D] mb-4">
          Melaporkan <span className="font-semibold text-[#0E241C]">{targetLabel}</span>
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            {REPORT_REASONS.map((opt) => (
              <label
                key={opt}
                className={`flex items-center gap-3 p-3 rounded-2xl border text-sm cursor-pointer transition-colors ${
                  reason === opt
                    ? 'border-[#22B976] bg-[#E6F4EC] text-[#0E241C] font-medium'
                    : 'border-[#E2EFE7] bg-[#F4FAF6] text-[#5F776D] hover:border-[#B7DFC9]'
                }`}
              >
                <input type="radio" name="reportReason" value={opt} checked={reason === opt} onChange={() => setReason(opt)} className="accent-[#0F3D2E]" />
                <span>{opt}</span>
              </label>
            ))}
          </div>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={350}
            rows={3}
            placeholder="Tambahkan detail untuk moderator Draevens Ent..."
            className="rpg-input w-full px-3.5 py-2.5 text-sm"
          />
          <div className="flex justify-end gap-2.5 pt-1">
            <button type="button" onClick={onClose} className="rpg-btn-ghost px-4 py-2 text-xs cursor-pointer">
              Batal
            </button>
            <button type="submit" disabled={submitting} className="px-5 py-2 rounded-full bg-[#DC2626] text-white text-xs font-semibold hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer">
              {submitting ? 'Mengirim...' : 'Kirim Laporan'}
            </button>
          </div>
        </form>
      </RpgPanel>
    </div>
  );
}
