import { Swords } from 'lucide-react';
import { usePresence } from '../context/PresenceContext.tsx';
import { CATEGORY_LABELS } from '../types/game.ts';

export function ChallengeBanner() {
  const { incomingChallenge, acceptChallenge, declineChallenge } = usePresence();

  if (!incomingChallenge) return null;

  const categoryText =
    incomingChallenge.category && incomingChallenge.category !== 'mixed'
      ? CATEGORY_LABELS[incomingChallenge.category]
      : 'Random Mix';

  return (
    <div className="fixed bottom-5 right-5 z-50 w-[min(360px,calc(100vw-2rem))] p-4 rounded-xl bg-[#132029] border border-amber-400/50 shadow-2xl space-y-3 animate-fade-in-up">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-amber-400/15 text-amber-300 flex items-center justify-center shrink-0">
          <Swords className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="text-[11px] font-medium text-amber-300">Friend Challenge</div>
          <div className="text-sm font-semibold text-[#f1f5f2] truncate">
            {incomingChallenge.fromName} wants to play
          </div>
          <div className="text-xs text-slate-400">{categoryText} · Turn-based</div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={() => acceptChallenge(incomingChallenge.inviteId)}
          className="flex-1 py-2 text-xs font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 transition-colors cursor-pointer"
        >
          Accept
        </button>
        <button
          onClick={declineChallenge}
          className="flex-1 py-2 text-xs font-medium text-slate-300 bg-white/10 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
        >
          Decline
        </button>
      </div>
    </div>
  );
}
