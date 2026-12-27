import { Check, Loader2, Pencil } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext.tsx';
import { fetchUserMatches } from '../lib/statsService.ts';
import { getUsernameError } from '../lib/validation.ts';
import { CATEGORY_LABELS, type MatchRecord } from '../types/game.ts';

export function StatsView() {
  const { user, profile, authReady, signingIn, signInWithGoogle, renamePlayer } = useAuth();
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady || !user) {
      setMatches([]);
      return;
    }
    let active = true;
    setLoading(true);
    fetchUserMatches(user.uid)
      .then((rows) => {
        if (active) setMatches(rows);
      })
      .catch((err) => console.error('Failed to load match history:', err))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authReady, user]);

  const categoryChartData = useMemo(() => {
    if (!profile) return [];
    const pct = (c: number, p: number) => (p > 0 ? Math.round((c / p) * 100) : 0);
    return [
      {
        name: 'World Cup',
        accuracy: pct(profile.worldCupCorrect, profile.worldCupPlayed),
        guesses: profile.worldCupPlayed,
      },
      {
        name: 'Champions League',
        accuracy: pct(profile.clCorrect, profile.clPlayed),
        guesses: profile.clPlayed,
      },
      {
        name: 'Top 5 Leagues',
        accuracy: pct(profile.top5Correct, profile.top5Played),
        guesses: profile.top5Played,
      },
    ];
  }, [profile]);

  const scoreTrendData = useMemo(() => {
    return [...matches]
      .reverse()
      .slice(-12)
      .map((m, idx) => ({
        game: `G${idx + 1}`,
        score: m.playerScore,
        slots: m.slotsFound,
      }));
  }, [matches]);

  async function handleSaveName(e: FormEvent) {
    e.preventDefault();
    const err = getUsernameError(draftName);
    if (err) {
      setNameError(err);
      return;
    }
    setSavingName(true);
    setNameError(null);
    try {
      await renamePlayer(draftName);
      setEditingName(false);
    } catch (saveErr) {
      setNameError(saveErr instanceof Error ? saveErr.message : 'Could not update username.');
    } finally {
      setSavingName(false);
    }
  }

  if (!authReady) {
    return (
      <div className="py-16 flex items-center justify-center gap-3 text-sm text-slate-400">
        <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
        <span>Loading profile...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-5">
        <h1 className="font-display text-4xl font-bold text-[#f1f5f2]">Player Statistics</h1>
        <p className="text-sm text-slate-400 leading-relaxed">
          Sign in with Google to track your win rate, category accuracy across Champions League,
          World Cup, and Top 5 Leagues, daily streaks, and complete match history.
        </p>
        <button
          onClick={() => void signInWithGoogle()}
          disabled={signingIn}
          className="px-6 py-3 text-sm font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 transition-colors cursor-pointer"
        >
          {signingIn ? 'Signing in...' : 'Sign in with Google'}
        </button>
      </div>
    );
  }

  const winRate =
    profile && profile.gamesPlayed > 0
      ? Math.round((profile.wins / profile.gamesPlayed) * 100)
      : 0;
  const accuracy =
    profile && profile.totalGuesses > 0
      ? Math.round((profile.correctGuesses / profile.totalGuesses) * 100)
      : 0;

  return (
    <div className="max-w-5xl mx-auto py-8 sm:py-10 space-y-8 pb-16">
      {/* Header & Handle Edit */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="text-xs text-slate-400">Detailed Form & History</div>
          {editingName ? (
            <form onSubmit={handleSaveName} className="space-y-1.5">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => {
                    setDraftName(e.target.value);
                    setNameError(null);
                  }}
                  maxLength={20}
                  autoFocus
                  className="px-3 py-1.5 text-lg font-semibold bg-[#0d151b] border border-emerald-400 rounded-lg text-[#f1f5f2] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={savingName || Boolean(getUsernameError(draftName))}
                  className="p-2 bg-emerald-400 text-[#06130d] rounded-lg hover:bg-emerald-300 disabled:opacity-50 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-400">
                {nameError || 'Letters and numbers only (3–20 chars)'}
              </p>
            </form>
          ) : (
            <div className="flex items-center gap-3">
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#f1f5f2]">
                {profile?.displayName || user.displayName || 'Player'}
              </h1>
              <button
                onClick={() => {
                  setDraftName(profile?.displayName || user.displayName || '');
                  setEditingName(true);
                }}
                aria-label="Edit display name"
                className="p-1.5 text-slate-400 hover:text-emerald-400 transition-colors cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
        <div className="text-xs text-slate-400 font-mono tabular-nums">
          {profile?.soloWins ?? 0} solo wins · {profile?.multiplayerWins ?? 0} multiplayer wins ·{' '}
          {profile?.dailyStreak ?? 0}d daily streak
        </div>
      </div>

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-5">
          <div className="text-xs text-slate-400">Total Points</div>
          <div className="font-mono text-3xl font-bold tabular-nums text-[#f1f5f2] mt-1">
            {(profile?.totalPoints ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-5">
          <div className="text-xs text-slate-400">Win Rate</div>
          <div className="font-mono text-3xl font-bold tabular-nums text-emerald-400 mt-1">
            {winRate}%
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
            {profile?.wins ?? 0}W · {profile?.losses ?? 0}L · {profile?.draws ?? 0}D
          </div>
        </div>
        <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-5">
          <div className="text-xs text-slate-400">Guess Accuracy</div>
          <div className="font-mono text-3xl font-bold tabular-nums text-[#f1f5f2] mt-1">
            {accuracy}%
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
            {profile?.correctGuesses ?? 0}/{profile?.totalGuesses ?? 0} picks
          </div>
        </div>
        <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-5">
          <div className="text-xs text-slate-400">Best Win Streak</div>
          <div className="font-mono text-3xl font-bold tabular-nums text-amber-300 mt-1">
            {profile?.bestStreak ?? 0}
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
            Current: {profile?.currentStreak ?? 0}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#f1f5f2]">Accuracy by Category</h2>
            <p className="text-xs text-slate-400">Percentage of correct Top-10 picks</p>
          </div>
          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryChartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0e161c',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="accuracy" fill="#34d399" radius={[6, 6, 0, 0]} maxBarSize={52} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#f1f5f2]">Recent Score Trend</h2>
            <p className="text-xs text-slate-400">Points scored across your last 12 matches</p>
          </div>
          {scoreTrendData.length === 0 ? (
            <div className="h-[230px] flex items-center justify-center text-xs text-slate-500">
              Complete a match to plot your scoring form.
            </div>
          ) : (
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={scoreTrendData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#fbbf24" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#fbbf24" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis dataKey="game" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0e161c',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="score"
                    stroke="#fbbf24"
                    strokeWidth={2}
                    fill="url(#scoreGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Match History Table */}
      <section className="space-y-3">
        <h2 className="font-display text-2xl font-bold text-[#f1f5f2]">Match History</h2>
        <div className="bg-[#111a21] border border-white/[0.08] rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-10 flex items-center justify-center gap-2 text-sm text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
              <span>Loading history...</span>
            </div>
          ) : matches.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No completed matches yet. Finish a Solo, Multiplayer, or Daily board to log it here.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-400 border-b border-white/[0.08] bg-[#0e161c]">
                    <th className="py-3 px-4 font-medium">Mode</th>
                    <th className="py-3 px-4 font-medium">Competition</th>
                    <th className="py-3 px-4 font-medium">Board</th>
                    <th className="py-3 px-4 font-medium text-right">Result</th>
                    <th className="py-3 px-4 font-medium text-right">Score</th>
                    <th className="py-3 px-4 font-medium text-right">Found</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {matches.map((m) => (
                    <tr key={m.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4 capitalize text-slate-300">{m.mode}</td>
                      <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                        {CATEGORY_LABELS[m.category]}
                      </td>
                      <td className="py-3 px-4 text-[#f1f5f2] max-w-[260px] truncate">
                        {m.questionTitle}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-medium capitalize ${
                          m.outcome === 'win'
                            ? 'text-emerald-400'
                            : m.outcome === 'draw'
                              ? 'text-amber-300'
                              : 'text-red-400'
                        }`}
                      >
                        {m.outcome}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#f1f5f2]">
                        {m.playerScore}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-400">
                        {m.slotsFound}/{m.totalSlots}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
