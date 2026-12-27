import { Calendar, CheckCircle2, Flame, Loader2, Play } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  fetchDailyLeaderboard,
  fetchUserDailyAttempt,
  todayUtcKey,
} from '../lib/statsService.ts';
import {
  CATEGORY_LABELS,
  type DailyAttempt,
  type DifficultyLevel,
  type TriviaCategory,
} from '../types/game.ts';
import { SoloArena } from './SoloArena.tsx';

interface DailyInfo {
  dateKey: string;
  title: string;
  subtitle: string;
  category: TriviaCategory;
  statLabel: string;
  difficulty: DifficultyLevel;
}

export function DailyView({ onCompletedChange }: { onCompletedChange?: (done: boolean) => void }) {
  const { user, profile, authReady, signInWithGoogle } = useAuth();
  const [dateKey] = useState(() => todayUtcKey());
  const [info, setInfo] = useState<DailyInfo | null>(null);
  const [attempts, setAttempts] = useState<DailyAttempt[]>([]);
  const [myAttempt, setMyAttempt] = useState<DailyAttempt | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);

  const loadDailyData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [infoRes, lb] = await Promise.all([
        fetch('/api/daily/info').then(async (r) => {
          const d = await r.json();
          if (!r.ok) throw new Error(d.error || 'Could not load today’s daily board.');
          return d as DailyInfo;
        }),
        fetchDailyLeaderboard(dateKey).catch(() => [] as DailyAttempt[]),
      ]);
      setInfo(infoRes);
      setAttempts(lb);

      if (user) {
        const mine = await fetchUserDailyAttempt(dateKey, user.uid).catch(() => null);
        setMyAttempt(mine);
        onCompletedChange?.(Boolean(mine));
      } else {
        setMyAttempt(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Daily Challenge.');
    } finally {
      setLoading(false);
    }
  }, [dateKey, user, onCompletedChange]);

  useEffect(() => {
    if (authReady) {
      void loadDailyData();
    }
  }, [authReady, loadDailyData]);

  if (playing) {
    return (
      <SoloArena
        mode="daily"
        autoStart
        onExitDaily={() => {
          setPlaying(false);
          void loadDailyData();
        }}
        onMatchSaved={() => {
          onCompletedChange?.(true);
        }}
      />
    );
  }

  return (
    <div className="max-w-4xl mx-auto py-8 sm:py-10 space-y-8 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs font-mono tabular-nums text-amber-400 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5" />
            <span>Global Daily Board · {dateKey}</span>
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#f1f5f2]">
            Daily Challenge
          </h1>
        </div>
        {profile && (
          <div className="flex items-center gap-2 text-sm text-amber-300 font-mono tabular-nums">
            <Flame className="w-4 h-4 text-amber-400" />
            <span>Daily streak: {profile.dailyStreak}</span>
          </div>
        )}
      </div>

      {loading ? (
        <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-10 flex items-center justify-center gap-3 text-sm text-slate-300">
          <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
          <span>Loading today’s Daily Challenge...</span>
        </div>
      ) : error ? (
        <div className="p-5 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200 space-y-3">
          <p>{error}</p>
          <button
            onClick={() => void loadDailyData()}
            className="px-4 py-2 text-xs font-semibold bg-white/10 hover:bg-white/15 rounded-lg text-[#f1f5f2] cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : info ? (
        <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="text-xs text-slate-400">
              {CATEGORY_LABELS[info.category]} · One shot per day
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#f1f5f2] leading-tight text-balance">
              {info.title}
            </h2>
            <p className="text-sm text-slate-400">{info.subtitle}</p>
          </div>

          <div className="shrink-0">
            {myAttempt ? (
              <div className="bg-emerald-500/[0.1] border border-emerald-400/35 rounded-xl p-4 text-center min-w-[180px] space-y-1">
                <div className="text-xs font-medium text-emerald-300 flex items-center justify-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Completed
                </div>
                <div className="font-mono text-3xl font-bold tabular-nums text-[#f1f5f2]">
                  {myAttempt.score}
                </div>
                <div className="text-xs text-slate-400 font-mono tabular-nums">
                  {myAttempt.slotsFound}/10 found · {myAttempt.durationSec}s
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-center md:text-right">
                <button
                  onClick={() => setPlaying(true)}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-[#06130d] bg-amber-400 rounded-lg hover:bg-amber-300 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Play Today’s Board</span>
                </button>
                {!user && (
                  <p className="text-xs text-slate-400">
                    <button
                      onClick={() => void signInWithGoogle()}
                      className="text-amber-300 underline hover:text-amber-200 cursor-pointer"
                    >
                      Sign in
                    </button>{' '}
                    to rank on today’s table
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* Today's Global Daily Standings */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-[#f1f5f2]">Today’s Standings</h2>
        <div className="bg-[#111a21] border border-white/[0.08] rounded-xl overflow-hidden">
          {attempts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No scores submitted yet for {dateKey}. Be the first on today’s board.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-400 border-b border-white/[0.08] bg-[#0e161c]">
                    <th className="py-3 px-4 font-medium w-14">Rank</th>
                    <th className="py-3 px-4 font-medium">Player</th>
                    <th className="py-3 px-4 font-medium text-right">Score</th>
                    <th className="py-3 px-4 font-medium text-right">Found</th>
                    <th className="py-3 px-4 font-medium text-right">Strikes</th>
                    <th className="py-3 px-4 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {attempts.map((a, idx) => {
                    const isMe = user && a.userId === user.uid;
                    return (
                      <tr
                        key={a.userId}
                        className={isMe ? 'bg-emerald-500/[0.08]' : 'hover:bg-white/[0.02]'}
                      >
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-4 font-medium text-[#f1f5f2]">
                          {a.displayName} {isMe && <span className="text-xs text-emerald-400">(You)</span>}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-right font-bold text-[#f1f5f2]">
                          {a.score}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-300">
                          {a.slotsFound}/10
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-400">
                          {a.strikesUsed}/3
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-400">
                          {a.durationSec}s
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
