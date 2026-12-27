import {
  AlertCircle,
  CheckCircle2,
  Coins,
  Flag,
  Heart,
  HelpCircle,
  Loader2,
  RotateCcw,
  Send,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { useWallet } from '../context/WalletContext.tsx';
import {
  isMuted,
  playRevealSound,
  playStrikeSound,
  playWinFanfare,
  setMuted,
} from '../lib/audio.ts';
import { recordCompletedMatch } from '../lib/statsService.ts';
import {
  COIN_HINT_COST,
  EXTRA_LIFE_COST,
  MAX_HINTS_PER_GAME,
} from '../lib/walletService.ts';
import { CATEGORY_LABELS, type SoloSessionSnapshot, type TriviaCategory } from '../types/game.ts';
import { AnswerAutocomplete } from './AnswerAutocomplete.tsx';
import { TenableBoard } from './TenableBoard.tsx';

const SOLO_CATEGORY_TABS: { id: TriviaCategory; label: string }[] = [
  { id: 'mixed', label: 'All' },
  { id: 'champions-league', label: 'Champions League' },
  { id: 'world-cup', label: 'World Cup' },
  { id: 'top-5-leagues', label: 'Top 5 Leagues' },
];

interface SoloArenaProps {
  mode: 'solo' | 'daily';
  initialCategory?: TriviaCategory;
  autoStart?: boolean;
  onExitDaily?: () => void;
  onMatchSaved?: () => void;
}

export function SoloArena({
  mode,
  initialCategory = 'mixed',
  autoStart = false,
  onExitDaily,
  onMatchSaved,
}: SoloArenaProps) {
  const { user, profile, refreshProfile, signInWithGoogle } = useAuth();
  const { wallet, rewardMatch, spend } = useWallet();
  const [selectedCategory, setSelectedCategory] = useState<TriviaCategory>(initialCategory);
  const [session, setSession] = useState<SoloSessionSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [perkBusy, setPerkBusy] = useState<'hint' | 'revive' | null>(null);
  const [reviveUsed, setReviveUsed] = useState(false);
  const [reviveDeclined, setReviveDeclined] = useState(false);
  const [coinsEarned, setCoinsEarned] = useState<number | null>(null);
  const [guess, setGuess] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [highlightRank, setHighlightRank] = useState<number | null>(null);
  const [shakeBoard, setShakeBoard] = useState(false);
  const [muted, setMutedState] = useState(() => isMuted());
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'guest'>('idle');
  const savedSessionIds = useRef<Set<string>>(new Set());
  const startedOnceRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const startGame = useCallback(
    async (categoryOverride?: TriviaCategory) => {
      const activeCat = categoryOverride ?? selectedCategory;
      setLoading(true);
      setError(null);
      setNotice(null);
      setGuess('');
      setHighlightRank(null);
      setReviveUsed(false);
      setReviveDeclined(false);
      setCoinsEarned(null);
      setSaveStatus('idle');
      try {
        const res = await fetch('/api/session/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode,
            ...(mode === 'solo' && activeCat !== 'mixed' ? { category: activeCat } : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not start match.');
        }
        setSession(data as SoloSessionSnapshot);
        setTimeout(() => inputRef.current?.focus(), 60);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to generate trivia board.');
      } finally {
        setLoading(false);
      }
    },
    [mode, selectedCategory],
  );

  function handleSelectCategory(cat: TriviaCategory) {
    setSelectedCategory(cat);
    if (mode === 'solo') {
      void startGame(cat);
    }
  }

  useEffect(() => {
    if (autoStart && !startedOnceRef.current) {
      startedOnceRef.current = true;
      void startGame(initialCategory);
    }
  }, [autoStart, initialCategory, startGame]);

  const maxHints = session?.maxHints ?? MAX_HINTS_PER_GAME;
  const hintsUsed = session?.hintsUsed ?? 0;
  const hintsRemaining = Math.max(0, maxHints - hintsUsed);

  const canOfferRevive = Boolean(
    session &&
      mode === 'solo' &&
      session.status === 'finished' &&
      session.outcome === 'loss' &&
      session.playerStrikes >= session.maxStrikes &&
      session.playerSlotsFound < 10 &&
      !reviveUsed &&
      !session.reviveUsed &&
      !reviveDeclined &&
      user &&
      (wallet?.balance ?? 0) >= EXTRA_LIFE_COST,
  );

  // Persist finished match & award coins once per sessionId (defer while Extra Life offer is active)
  useEffect(() => {
    if (!session || session.status !== 'finished') return;
    if (canOfferRevive) return;
    if (savedSessionIds.current.has(session.sessionId)) return;
    savedSessionIds.current.add(session.sessionId);

    if (session.outcome === 'win') {
      playWinFanfare();
    }

    if (!user) {
      setSaveStatus('guest');
      return;
    }

    const durationSec = Math.max(
      1,
      Math.round(((session.endedAt ?? Date.now()) - session.startedAt) / 1000),
    );
    setSaveStatus('saving');
    void recordCompletedMatch({
      userId: user.uid,
      displayName: profile?.displayName || user.displayName || 'Manager',
      mode: session.mode,
      category: session.board.category,
      questionTitle: session.board.title,
      outcome: session.outcome ?? 'loss',
      playerScore: session.playerScore,
      opponentScore: 0,
      opponentName: 'Top 10 Board',
      slotsFound: session.playerSlotsFound,
      totalSlots: 10,
      correctGuesses: session.playerCorrect,
      totalGuesses: session.playerGuesses,
      strikesUsed: session.playerStrikes,
      durationSec,
      dateKey: session.board.dateKey,
    })
      .then((updated) => {
        if (updated) refreshProfile(updated);
        setSaveStatus('saved');
        onMatchSaved?.();
        return rewardMatch({
          mode: session.mode,
          outcome: session.outcome ?? 'loss',
          slotsFound: session.playerSlotsFound,
          referenceId: session.sessionId,
        });
      })
      .then((earned) => {
        if (earned > 0) setCoinsEarned(earned);
      })
      .catch((err) => {
        console.error('Failed to save match:', err);
        setSaveStatus('idle');
      });
  }, [session, canOfferRevive, user, profile, refreshProfile, onMatchSaved, rewardMatch]);

  async function submitGuessValue(raw: string) {
    if (!session || session.status !== 'playing' || submitting) return;

    const trimmed = raw.trim();
    if (trimmed.length < 2) {
      setNotice('Type at least 2 characters.');
      return;
    }

    setSubmitting(true);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch(`/api/session/${session.sessionId}/guess`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guess: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Guess rejected.');
        return;
      }

      if (data.duplicate) {
        setNotice(data.message);
        setSession(data.snapshot);
        return;
      }

      setGuess('');
      const next = data.snapshot as SoloSessionSnapshot;
      setSession(next);

      if (data.correct && data.rank) {
        setHighlightRank(data.rank);
        playRevealSound(data.rank);
      } else {
        setShakeBoard(true);
        setTimeout(() => setShakeBoard(false), 350);
        playStrikeSound();
      }
      setTimeout(() => inputRef.current?.focus(), 40);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit guess.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGuessSubmit(e: FormEvent) {
    e.preventDefault();
    await submitGuessValue(guess);
  }

  async function handleHint() {
    if (!session || session.status !== 'playing' || submitting || perkBusy) return;
    if (hintsRemaining <= 0) {
      setError(`Limit reached: you can only use ${maxHints} hints per game.`);
      return;
    }
    setSubmitting(true);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch(`/api/session/${session.sessionId}/hint`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not reveal clue.');
        return;
      }
      setSession(data);
    } finally {
      setSubmitting(false);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }

  async function handleCoinHint() {
    if (!session || session.status !== 'playing' || submitting || perkBusy || !user) return;
    if (hintsRemaining <= 0) {
      setError(`Limit reached: you can only use ${maxHints} hints per game.`);
      return;
    }
    setPerkBusy('hint');
    setNotice(null);
    setError(null);
    try {
      await spend({
        cost: COIN_HINT_COST,
        reason: 'Penalty-free clue hint',
        referenceId: session.sessionId,
      });
      const res = await fetch(`/api/session/${session.sessionId}/hint`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paidWithCoins: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not reveal clue.');
      setSession(data);
      const leftAfter = Math.max(0, (data.maxHints ?? maxHints) - (data.hintsUsed ?? hintsUsed + 1));
      setNotice(
        `Spent ${COIN_HINT_COST} coins for a penalty-free clue (${leftAfter} hint${leftAfter === 1 ? '' : 's'} left).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Not enough coins for a penalty-free hint.');
    } finally {
      setPerkBusy(null);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }

  async function handleExtraLife() {
    if (!session || !canOfferRevive || perkBusy || !user) return;
    setPerkBusy('revive');
    setError(null);
    setNotice(null);
    try {
      await spend({
        cost: EXTRA_LIFE_COST,
        reason: 'Solo Extra Life (+1 strike)',
        referenceId: session.sessionId,
      });
      const res = await fetch(`/api/session/${session.sessionId}/revive`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not revive match.');
      setReviveUsed(true);
      setSession(data as SoloSessionSnapshot);
      setNotice('Extra Life activated! You have 1 more strike.');
      setTimeout(() => inputRef.current?.focus(), 60);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not activate Extra Life.');
    } finally {
      setPerkBusy(null);
    }
  }

  async function handleForfeit() {
    if (!session || session.status !== 'playing') return;
    const res = await fetch(`/api/session/${session.sessionId}/forfeit`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) setSession(data);
  }

  function toggleMute() {
    const next = !muted;
    setMutedState(next);
    setMuted(next);
  }

  if (!session) {
    return (
      <div className="max-w-2xl mx-auto py-12 space-y-6">
        <div className="space-y-2">
          <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#f1f5f2]">
            {mode === 'daily' ? 'Daily Challenge' : 'Solo Mode'}
          </h1>
          <p className="text-sm sm:text-base text-slate-400">
            {mode === 'daily'
              ? 'Today’s shared Top 10 football board for every player.'
              : 'Pick a competition to play its dedicated Top 10 question pool, or choose All for a mix.'}
          </p>
        </div>

        {mode === 'solo' && (
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#111a21] border border-white/[0.08] rounded-lg">
            {SOLO_CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectCategory(tab.id)}
                disabled={loading}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                  selectedCategory === tab.id
                    ? 'bg-emerald-400 text-[#06130d]'
                    : 'text-slate-400 hover:text-[#f1f5f2]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="flex items-start gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-10 flex items-center justify-center gap-3 text-slate-300 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
            <span>Loading your Top 10 board...</span>
          </div>
        ) : (
          <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-sm text-slate-300">
              10 ranked answers · 3 strikes · Deeper ranks score higher points.
            </div>
            <button
              onClick={() => void startGame()}
              className="px-6 py-3 text-sm font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {error ? 'Try Again' : 'Start Board'}
            </button>
          </div>
        )}
      </div>
    );
  }

  const accuracy =
    session.playerGuesses > 0
      ? Math.round((session.playerCorrect / session.playerGuesses) * 100)
      : 0;

  return (
    <div className="space-y-6 pb-16">
      {mode === 'solo' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#111a21] border border-white/[0.08] rounded-lg w-fit">
            {SOLO_CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectCategory(tab.id)}
                disabled={loading}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                  selectedCategory === tab.id
                    ? 'bg-emerald-400 text-[#06130d]'
                    : 'text-slate-400 hover:text-[#f1f5f2]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
              <span>Loading {CATEGORY_LABELS[selectedCategory]} board...</span>
            </div>
          )}
        </div>
      )}

      {/* Finished Summary Strip */}
      {session.status === 'finished' && (
        <div
          className={`p-5 sm:p-6 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-fade-in-up ${
            session.outcome === 'win'
              ? 'bg-emerald-500/[0.1] border-emerald-400/40'
              : 'bg-white/[0.04] border-white/15'
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-medium">
              {session.outcome === 'win' ? (
                <span className="text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" /> Victory
                </span>
              ) : (
                <span className="text-red-400 flex items-center gap-1">
                  <XCircle className="w-4 h-4" /> Full Time
                </span>
              )}
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="font-mono tabular-nums text-slate-300">
                {session.playerSlotsFound}/10 found · {accuracy}% accuracy
              </span>
              {saveStatus === 'saved' && (
                <>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="text-emerald-300">Saved to stats</span>
                </>
              )}
              {coinsEarned !== null && coinsEarned > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums text-amber-300">
                    <Coins className="w-3.5 h-3.5" />+{coinsEarned} coins
                  </span>
                </>
              )}
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#f1f5f2]">
              {canOfferRevive ? 'Struck out — keep playing?' : session.outcomeReason}
            </h2>
            {canOfferRevive && (
              <p className="text-xs text-slate-300">
                Spend {EXTRA_LIFE_COST} coins for one extra strike before revealing the board, or
                finish and save your score.
              </p>
            )}
            {saveStatus === 'guest' && (
              <p className="text-xs text-slate-300">
                <button
                  onClick={() => void signInWithGoogle()}
                  className="text-emerald-400 underline hover:text-emerald-300 cursor-pointer"
                >
                  Sign in with Google
                </button>{' '}
                to record future matches on the global leaderboard.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {canOfferRevive ? (
              <>
                <button
                  onClick={() => void handleExtraLife()}
                  disabled={perkBusy === 'revive'}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-[#06130d] bg-amber-400 rounded-lg hover:bg-amber-300 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {perkBusy === 'revive' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Heart className="w-4 h-4" />
                  )}
                  <span>Extra Life ({EXTRA_LIFE_COST} coins)</span>
                </button>
                <button
                  onClick={() => setReviveDeclined(true)}
                  disabled={perkBusy === 'revive'}
                  className="px-4 py-2.5 text-sm font-medium text-slate-200 bg-white/10 border border-white/15 rounded-lg hover:bg-white/15 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Finish &amp; Reveal
                </button>
              </>
            ) : mode === 'daily' && onExitDaily ? (
              <button
                onClick={onExitDaily}
                className="px-4 py-2.5 text-sm font-semibold text-[#06130d] bg-amber-400 rounded-lg hover:bg-amber-300 transition-colors whitespace-nowrap cursor-pointer"
              >
                View Daily Standings
              </button>
            ) : (
              <button
                onClick={() => void startGame()}
                disabled={loading}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RotateCcw className="w-4 h-4" />
                )}
                <span>Next Board</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main 2-column match arena */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_0.95fr] gap-6 items-start">
        <div className={shakeBoard ? 'animate-strike-shake' : ''}>
          <TenableBoard
            board={session.board}
            finished={session.status === 'finished' && !canOfferRevive}
            highlightRank={highlightRank}
          />
        </div>

        {/* Right Column: Pure Solo Scoreboard + Guess Input + Feed */}
        <div className="space-y-5">
          <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                {session.mode === 'daily'
                  ? 'Daily Challenge'
                  : `Solo · ${CATEGORY_LABELS[selectedCategory]}`}
              </span>
              <button
                onClick={toggleMute}
                aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
                className="text-slate-400 hover:text-[#f1f5f2] transition-colors cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="p-3.5 rounded-lg bg-[#0d151b] border border-white/[0.06]">
                <div className="text-[11px] text-slate-400">Score</div>
                <div className="font-mono text-2xl font-bold tabular-nums text-[#f1f5f2] mt-0.5">
                  {session.playerScore}
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-[#0d151b] border border-white/[0.06]">
                <div className="text-[11px] text-slate-400">Found</div>
                <div className="font-mono text-2xl font-bold tabular-nums text-emerald-400 mt-0.5">
                  {session.playerSlotsFound}/10
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-[#0d151b] border border-white/[0.06]">
                <div className="text-[11px] text-slate-400">Strikes</div>
                <div
                  className={`font-mono text-2xl font-bold tabular-nums mt-0.5 ${
                    session.playerStrikes >= 2 ? 'text-red-400' : 'text-[#f1f5f2]'
                  }`}
                >
                  {session.playerStrikes}/{session.maxStrikes}
                </div>
              </div>
            </div>

            {/* Guess Form */}
            {session.status === 'playing' && (
              <form onSubmit={handleGuessSubmit} className="space-y-3 pt-1">
                <div className="flex gap-2">
                  <AnswerAutocomplete
                    inputRef={inputRef}
                    value={guess}
                    onChange={setGuess}
                    onSelectSuggestion={(name) => void submitGuessValue(name)}
                    disabled={submitting}
                    placeholder="Type a player, club, or country..."
                  />
                  <button
                    type="submit"
                    disabled={submitting || guess.trim().length < 2}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>Guess</span>
                  </button>
                </div>

                {notice && <p className="text-xs text-amber-300">{notice}</p>}
                {error && <p className="text-xs text-red-400">{error}</p>}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleHint()}
                      disabled={submitting || Boolean(perkBusy) || hintsRemaining <= 0}
                      className="inline-flex items-center gap-1.5 text-slate-300 hover:text-amber-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>
                        {hintsRemaining > 0
                          ? `Hint (-5 to -50 pts) · ${hintsRemaining}/${maxHints} left`
                          : `Hints used (${maxHints}/${maxHints})`}
                      </span>
                    </button>
                    {user && (
                      <button
                        type="button"
                        onClick={() => void handleCoinHint()}
                        disabled={
                          submitting ||
                          Boolean(perkBusy) ||
                          hintsRemaining <= 0 ||
                          (wallet?.balance ?? 0) < COIN_HINT_COST
                        }
                        title={
                          hintsRemaining > 0
                            ? `Reveal a clue with zero score penalty (${hintsRemaining} of ${maxHints} left)`
                            : `Max ${maxHints} hints per game reached`
                        }
                        className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <Coins className="w-3.5 h-3.5" />
                        <span>
                          {perkBusy === 'hint'
                            ? 'Spending...'
                            : hintsRemaining > 0
                              ? `Coin Hint (${COIN_HINT_COST})`
                              : 'Coin Hint (max reached)'}
                        </span>
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleForfeit()}
                    className="inline-flex items-center gap-1.5 text-slate-400 hover:text-red-300 transition-colors cursor-pointer"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>Give Up</span>
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Guess History Feed */}
          <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-medium">Your Guesses</span>
              <span className="font-mono tabular-nums">{accuracy}% accuracy</span>
            </div>
            {session.feed.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No guesses yet. Name any player, club, or country on the board.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                {[...session.feed].reverse().map((item) => {
                  const isHint = item.actorId === 'system';
                  return (
                    <div
                      key={item.id}
                      className="text-xs border-b border-white/[0.05] pb-2.5 last:border-b-0 last:pb-0 space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-200">
                          {isHint
                            ? item.guess
                            : item.correct
                              ? item.matchedName
                              : `Missed "${item.guess}"`}
                        </span>
                        <span
                          className={`font-mono tabular-nums shrink-0 ${
                            isHint
                              ? 'text-amber-300'
                              : item.correct
                                ? 'text-emerald-400'
                                : 'text-red-400'
                          }`}
                        >
                          {isHint
                            ? item.actorName === 'Extra Life'
                              ? '+1 Strike'
                              : item.actorName === 'Coin Hint'
                                ? '0 pts'
                                : `${item.pointsAwarded ?? ''}`
                            : item.correct
                              ? `#${item.rank} · +${item.pointsAwarded}`
                              : 'Strike'}
                        </span>
                      </div>
                      {item.note && (
                        <div className="text-slate-400 italic leading-snug">{item.note}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
