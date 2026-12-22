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
      showToast('Report submitted for moderation review.', 'success');
      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reports');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <RpgPanel variant="gold" className="w-full max-w-md p-6">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="flex items-center gap-2.5">
            <Flag className="w-4 h-4 text-[#E5484D]" />
            <h2 className="font-display text-xl font-bold text-[#F2F7F5]">Submit Report</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-[#98AFA7] hover:bg-[#142D24] cursor-pointer" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-sm text-[#98AFA7] mb-5">
          Reporting <span className="font-medium text-[#F2F7F5]">{targetLabel}</span>
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            {REPORT_REASONS.map((opt) => (
              <label
                key={opt}
                className={`flex items-center gap-3 p-3 rounded-lg border text-sm cursor-pointer transition-colors ${
                  reason === opt
                    ? 'border-[#67E8B8]/70 bg-[#143328] text-[#F2F7F5]'
                    : 'border-[#1F4437] bg-[#07120E] text-[#98AFA7] hover:border-[#D8B66E]/50'
                }`}
              >
                <input type="radio" name="reportReason" value={opt} checked={reason === opt} onChange={() => setReason(opt)} className="accent-[#67E8B8]" />
                <span>{opt}</span>
              </label>
            ))}
          </div>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={350}
            rows={3}
            placeholder="Additional details for Draevens Ent moderators..."
            className="rpg-input w-full rounded-lg px-3.5 py-2.5 text-sm"
          />
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="rpg-btn-ghost px-4 py-2 rounded-lg text-xs cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="px-5 py-2 rounded-lg bg-[#E5484D] text-white text-xs font-display font-semibold tracking-wider uppercase hover:bg-[#c9383d] disabled:opacity-60 cursor-pointer">
              {submitting ? 'Sending...' : 'Send Report'}
            </button>
          </div>
        </form>
      </RpgPanel>
    </div>
  );
}
