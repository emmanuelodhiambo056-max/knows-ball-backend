import { Check, HelpCircle } from 'lucide-react';
import { CATEGORY_LABELS, type PublicTenableBoard } from '../types/game.ts';

interface TenableBoardProps {
  board: PublicTenableBoard;
  finished?: boolean;
  highlightRank?: number | null;
  currentPlayerId?: string;
}

export function TenableBoard({
  board,
  finished = false,
  highlightRank = null,
  currentPlayerId,
}: TenableBoardProps) {
  const foundCount = board.slots.filter((s) => s.revealed && s.foundByName).length;

  return (
    <div className="bg-[#111a21] border border-white/[0.08] rounded-xl overflow-hidden">
      {/* Board header */}
      <div className="px-5 py-4 border-b border-white/[0.08] bg-[#142029]">
        <div className="flex items-center justify-between gap-4 text-xs text-slate-400 mb-1.5">
          <div className="flex items-center gap-2 min-w-0 truncate">
            <span>{CATEGORY_LABELS[board.category]}</span>
            {board.dateKey && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-amber-400">{board.dateKey}</span>
              </>
            )}
          </div>
          <span className="font-mono tabular-nums text-slate-300 whitespace-nowrap shrink-0">
            {foundCount}/10 found
          </span>
        </div>
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#f1f5f2] leading-tight text-balance">
          {board.title}
        </h2>
        <p className="text-xs sm:text-sm text-slate-400 mt-1">{board.subtitle}</p>
      </div>

      {/* Column headers */}
      <div className="grid grid-cols-[44px_1fr_auto] items-center px-5 py-2.5 text-[11px] font-medium text-slate-400 border-b border-white/[0.06] bg-[#0e161c]">
        <span>Rank</span>
        <span>Answer</span>
        <span className="text-right">{board.statLabel}</span>
      </div>

      {/* 10 Tenable Ranked Tower Rows */}
      <div className="divide-y divide-white/[0.06]">
        {board.slots.map((slot) => {
          const claimedByPlayer = Boolean(slot.foundByName);
          const isMine =
            claimedByPlayer &&
            (slot.foundById === 'player' ||
              (currentPlayerId && slot.foundById === currentPlayerId));
          const isJustRevealed = highlightRank === slot.rank;
          const isMissed = finished && !claimedByPlayer && slot.revealed;

          return (
            <div
              key={slot.rank}
              className={`grid grid-cols-[44px_1fr_auto] items-center gap-3 px-5 py-3 min-h-[54px] transition-colors ${
                isJustRevealed ? 'animate-slot-reveal' : ''
              } ${
                claimedByPlayer
                  ? isMine
                    ? 'bg-emerald-500/[0.11]'
                    : 'bg-amber-500/[0.09]'
                  : isMissed
                    ? 'bg-white/[0.02]'
                    : 'bg-transparent'
              }`}
            >
              {/* Rank number */}
              <div
                className={`font-mono text-base font-bold tabular-nums w-8 h-8 rounded-md flex items-center justify-center ${
                  slot.rank === 1
                    ? 'bg-amber-400/20 text-amber-300'
                    : claimedByPlayer
                      ? isMine
                        ? 'bg-emerald-400/20 text-emerald-300'
                        : 'bg-amber-400/20 text-amber-300'
                      : 'bg-white/[0.05] text-slate-400'
                }`}
              >
                {slot.rank}
              </div>

              {/* Answer slot / Clue / Hidden */}
              <div className="min-w-0">
                {slot.revealed ? (
                  <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-2 min-w-0">
                    <span
                      className={`font-semibold text-sm sm:text-[15px] truncate ${
                        claimedByPlayer ? 'text-[#f1f5f2]' : 'text-slate-300'
                      }`}
                    >
                      {slot.name}
                    </span>
                    {slot.detail && (
                      <span className="text-xs text-slate-400 truncate">
                        {slot.detail}
                      </span>
                    )}
                    <span className="text-[11px] font-medium shrink-0 mt-0.5 sm:mt-0 sm:ml-auto sm:pr-2 flex items-center gap-1">
                      {claimedByPlayer ? (
                        <span className={isMine ? 'text-emerald-400' : 'text-amber-400'}>
                          <Check className="w-3 h-3 inline mr-0.5 -mt-0.5" />
                          {slot.foundByName}
                        </span>
                      ) : (
                        <span className="text-slate-500">Missed</span>
                      )}
                    </span>
                  </div>
                ) : slot.hintShown && slot.hint ? (
                  <div className="flex items-start gap-2 text-xs sm:text-sm text-amber-200/90">
                    <HelpCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span className="leading-snug">{slot.hint}</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    <div className="h-2.5 w-28 sm:w-40 rounded-full bg-white/[0.07]" />
                    <span className="text-xs text-slate-500 hidden sm:inline">Hidden</span>
                  </div>
                )}
              </div>

              {/* Stat value */}
              <div className="text-right font-mono text-sm font-bold tabular-nums whitespace-nowrap">
                {slot.revealed ? (
                  <span className={claimedByPlayer ? 'text-[#f1f5f2]' : 'text-slate-400'}>
                    {slot.statValue}
                  </span>
                ) : (
                  <span className="text-slate-600">—</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
