import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Radio, Check, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { LiveInvitation } from '../lib/types';
import { RpgPanel } from './RpgUi';
import { useToast } from './Toast';

export function InviteBanner({ onAcceptStream }: { onAcceptStream: (streamId: string) => void }) {
  const { pendingInvites, user, profile } = useAuth();
  const { showToast } = useToast();

  if (!user || pendingInvites.length === 0) return null;
  const invite: LiveInvitation = pendingInvites[0];

  const handleRespond = async (status: 'accepted' | 'rejected') => {
    try {
      await updateDoc(doc(db, 'liveInvitations', invite.id), {
        status,
        respondedAt: serverTimestamp(),
      });
      if (status === 'accepted') {
        await setDoc(doc(db, 'liveParticipants', `${invite.streamId}_${user.uid}`), {
          streamId: invite.streamId,
          userId: user.uid,
          displayName: (profile?.displayName || user.displayName || 'Guest Artist').slice(0, 80),
          avatarUrl: profile?.avatarUrl || user.photoURL || '',
          role: 'guest',
          micEnabled: true,
          camEnabled: true,
          status: 'active',
          joinedAt: serverTimestamp(),
        });
        showToast(`Joined ${invite.hostName}'s live stage!`, 'success');
        onAcceptStream(invite.streamId);
      } else {
        showToast('Invitation declined.', 'info');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `liveInvitations/${invite.id}`);
    }
  };

  return (
    <div className="fixed top-16 md:top-20 left-1/2 -translate-x-1/2 z-[65] w-[calc(100%-2rem)] max-w-lg">
      <RpgPanel variant="gold" className="px-4 py-3.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-full bg-[#143328] border border-[#67E8B8]/50 flex items-center justify-center shrink-0">
            <Radio className="w-4 h-4 text-[#67E8B8]" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-display tracking-widest uppercase text-[#D8B66E]">Live Stage Summon</p>
            <p className="text-sm font-semibold text-[#F2F7F5] truncate">
              {invite.hostName} invited you to &ldquo;{invite.streamTitle}&rdquo;
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => void handleRespond('rejected')}
            className="rpg-btn-ghost p-2 rounded-lg cursor-pointer"
            aria-label="Decline invitation"
          >
            <X className="w-4 h-4" />
          </button>
          <button
            onClick={() => void handleRespond('accepted')}
            className="rpg-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-display tracking-wider uppercase cursor-pointer whitespace-nowrap"
          >
            <Check className="w-3.5 h-3.5" />
            Join
          </button>
        </div>
      </RpgPanel>
    </div>
  );
}
