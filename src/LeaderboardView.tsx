import { Loader2, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { usePresence } from '../context/PresenceContext.tsx';
import { fetchGlobalLeaderboard } from '../lib/statsService.ts';
import type { LeaderboardEntry } from '../types/game.ts';

type SortKey = 'totalPoints' | 'wins' | 'accuracy' | 'dailyStreak';

const SORT_TABS: { id: SortKey; label: string }[] = [
  { id: 'totalPoints', label: 'Points' },
  { id: 'wins', label: 'Wins' },
  { id: 'accuracy', label: 'Accuracy' },
  { id: 'dailyStreak', label: 'Daily Streak' },
];

export function LeaderboardView() {
  const { user } = useAuth();
  const { onlineById } = usePresence();
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('totalPoints');

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchGlobalLeaderboard()
      .then((rows) => {
        if (active) setEntries(rows);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load leaderboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const sorted = useMemo(() => {
    return [...entries].sort((a, b) => {
      if (sortKey === 'accuracy') {
        const accA = a.totalGuesses > 0 ? a.correctGuesses / a.totalGuesses : 0;
        const accB = b.totalGuesses > 0 ? b.correctGuesses / b.totalGuesses : 0;
        if (accB !== accA) return accB - accA;
        return b.totalPoints - a.totalPoints;
      }
      return (b[sortKey] ?? 0) - (a[sortKey] ?? 0);
    });
  }, [entries, sortKey]);

  return (
    <div className="max-w-5xl mx-auto py-8 sm:py-10 space-y-7 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5" />
            <span>Global Rankings</span>
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#f1f5f2]">
            Leaderboard
          </h1>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-[#111a21] border border-white/[0.08] rounded-lg">
          {SORT_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSortKey(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sortKey === tab.id
                  ? 'bg-emerald-400 text-[#06130d]'
                  : 'text-slate-400 hover:text-[#f1f5f2]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-[#111a21] border border-white/[0.08] rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-12 flex items-center justify-center gap-3 text-sm text-slate-300">
            <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
            <span>Loading standings...</span>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-sm text-red-300">{error}</div>
        ) : sorted.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <div className="font-display text-2xl font-bold text-[#f1f5f2]">
              The table is wide open
            </div>
            <p className="text-sm text-slate-400">
              Sign in and finish a Solo, Multiplayer, or Daily board to claim the #1 spot.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-400 border-b border-white/[0.08] bg-[#0e161c]">
                  <th className="py-3.5 px-4 font-medium w-14">Rank</th>
                  <th className="py-3.5 px-4 font-medium">Player</th>
                  <th className="py-3.5 px-4 font-medium text-right">Points</th>
                  <th className="py-3.5 px-4 font-medium text-right">W–L–D</th>
                  <th className="py-3.5 px-4 font-medium text-right">Accuracy</th>
                  <th className="py-3.5 px-4 font-medium text-right">Best Streak</th>
                  <th className="py-3.5 px-4 font-medium text-right">Daily</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {sorted.map((entry, idx) => {
                  const isMe = user && entry.userId === user.uid;
                  const accuracy =
                    entry.totalGuesses > 0
                      ? Math.round((entry.correctGuesses / entry.totalGuesses) * 100)
                      : 0;
                  return (
                    <tr
                      key={entry.userId}
                      className={isMe ? 'bg-emerald-500/[0.08]' : 'hover:bg-white/[0.02]'}
                    >
                      <td className="py-3.5 px-4 font-mono tabular-nums font-bold text-slate-300">
                        <span className={idx === 0 ? 'text-amber-300' : ''}>{idx + 1}</span>
                      </td>
                      <td className="py-3.5 px-4 font-medium text-[#f1f5f2]">
                        <div className="flex items-center gap-2">
                          <span
                            title={
                              onlineById[entry.userId]
                                ? onlineById[entry.userId].inMatch
                                  ? 'In match'
                                  : 'Online'
                                : 'Offline'
                            }
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              onlineById[entry.userId]
                                ? onlineById[entry.userId].inMatch
                                  ? 'bg-amber-400'
                                  : 'bg-emerald-400'
                                : 'bg-slate-600'
                            }`}
                          />
                          <span>{entry.displayName}</span>
                          {isMe && <span className="text-xs text-emerald-400">(You)</span>}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-right font-bold text-[#f1f5f2]">
                        {entry.totalPoints.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-right text-slate-300">
                        {entry.wins}-{entry.losses}-{entry.draws}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-right text-slate-300">
                        {accuracy}%
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-right text-slate-400">
                        {entry.bestStreak}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-right text-amber-300">
                        {entry.dailyStreak}d
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
