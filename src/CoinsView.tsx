import {
  CheckCircle2,
  Coins,
  Gift,
  Heart,
  HelpCircle,
  Loader2,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { useWallet } from '../context/WalletContext.tsx';
import {
  COIN_HINT_COST,
  DAILY_LOGIN_BONUS_COINS,
  EXTRA_LIFE_COST,
  MAX_EXTRA_LIVES_PER_GAME,
  MAX_HINTS_PER_GAME,
} from '../lib/walletService.ts';
import {
  formatMpesaDisplay,
  getMpesaPhoneError,
  normalizeKenyanMsisdn,
} from '../lib/validation.ts';
import type { CoinPack } from '../types/game.ts';

function formatKes(amount: number): string {
  return `KSh ${amount.toLocaleString('en-KE')}`;
}

function formatTxDate(value: unknown): string {
  if (!value) return 'Just now';
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    return (value as { toDate: () => Date }).toDate().toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  }
  const d = new Date(String(value));
  return Number.isNaN(d.getTime())
    ? 'Just now'
    : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

interface ActiveMpesaPrompt {
  accountNo: string;
  packName: string;
  coins: number;
  amountKes: number;
  msisdn: string;
}

export function CoinsView() {
  const { user, account, updateMpesaPhone } = useAuth();
  const {
    wallet,
    transactions,
    walletLoading,
    dailyBonusAvailable,
    coinBanner,
    clearCoinBanner,
    claimDailyBonus,
    creditPurchase,
  } = useWallet();

  const [packs, setPacks] = useState<CoinPack[]>([]);
  const [checkoutEnabled, setCheckoutEnabled] = useState(false);
  const [packsLoading, setPacksLoading] = useState(true);
  const [phone, setPhone] = useState('');
  const [activePrompt, setActivePrompt] = useState<ActiveMpesaPrompt | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const pollCountRef = useRef(0);
  const prefilledPhoneRef = useRef(false);

  useEffect(() => {
    if (prefilledPhoneRef.current) return;
    if (account?.mpesaPhone) {
      setPhone(formatMpesaDisplay(account.mpesaPhone));
      prefilledPhoneRef.current = true;
    }
  }, [account?.mpesaPhone]);

  useEffect(() => {
    let active = true;
    fetch('/api/coins/packs')
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setPacks((data.packs || []) as CoinPack[]);
        setCheckoutEnabled(Boolean(data.checkoutEnabled));
      })
      .catch(() => {
        if (active) setError('Could not load coin packs.');
      })
      .finally(() => {
        if (active) setPacksLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Poll payment status while waiting for the player to enter their M-Pesa PIN
  useEffect(() => {
    if (!activePrompt || !user) return;
    pollCountRef.current = 0;

    const checkStatus = async () => {
      pollCountRef.current += 1;
      try {
        const res = await fetch('/api/coins/tinypesa/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            accountNo: activePrompt.accountNo,
            userId: user.uid,
          }),
        });
        const data = (await res.json()) as {
          status?: string;
          coins?: number;
          packName?: string;
          receipt?: string;
          reason?: string;
        };

        if (data.status === 'paid' && data.coins) {
          if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
          await creditPurchase({
            coins: Number(data.coins),
            packName: `${data.packName || activePrompt.packName}${data.receipt ? ` (${data.receipt})` : ''}`,
            referenceId: data.receipt || activePrompt.accountNo,
          });
          setMessage(
            `M-Pesa confirmed! +${data.coins.toLocaleString()} coins added${data.receipt ? ` (Receipt: ${data.receipt})` : ''}.`,
          );
          setActivePrompt(null);
          return;
        }

        if (data.status === 'already_credited') {
          if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
          setActivePrompt(null);
          return;
        }

        if (data.status === 'failed') {
          if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
          setError(data.reason || 'M-Pesa payment was canceled or declined.');
          setActivePrompt(null);
          return;
        }
      } catch {
        // Keep polling briefly on transient network hiccups
      }

      if (pollCountRef.current >= 30) {
        if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
        setError(
          'Still waiting for confirmation. If you completed the M-Pesa payment, click "Check Status" below in a moment.',
        );
      }
    };

    pollTimerRef.current = window.setInterval(() => {
      void checkStatus();
    }, 3000);

    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    };
  }, [activePrompt, user, creditPurchase]);

  async function handleClaimDaily() {
    setBusyKey('daily');
    setError(null);
    setMessage(null);
    try {
      const gained = await claimDailyBonus();
      setMessage(`Claimed +${gained} daily bonus coins!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not claim bonus.');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleBuyPack(pack: CoinPack) {
    if (!user || !checkoutEnabled || activePrompt) return;
    const trimmed = phone.trim();
    const phoneErr = getMpesaPhoneError(trimmed);
    if (phoneErr) {
      setError(phoneErr);
      return;
    }
    const normalized = normalizeKenyanMsisdn(trimmed);
    if (normalized && normalized !== account?.mpesaPhone) {
      void updateMpesaPhone(trimmed).catch(() => {});
    }

    setBusyKey(pack.id);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch('/api/coins/tinypesa/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packId: pack.id,
          userId: user.uid,
          phone: trimmed,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not send M-Pesa prompt.');
      }
      setActivePrompt({
        accountNo: String(data.accountNo),
        packName: String(data.packName),
        coins: Number(data.coins),
        amountKes: Number(data.amountKes),
        msisdn: String(data.msisdn),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start M-Pesa payment.');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleManualRecheck() {
    if (!activePrompt || !user) return;
    setBusyKey('recheck');
    setError(null);
    try {
      const res = await fetch('/api/coins/tinypesa/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountNo: activePrompt.accountNo,
          userId: user.uid,
        }),
      });
      const data = await res.json();
      if (data.status === 'paid' && data.coins) {
        await creditPurchase({
          coins: Number(data.coins),
          packName: `${data.packName || activePrompt.packName}${data.receipt ? ` (${data.receipt})` : ''}`,
          referenceId: data.receipt || activePrompt.accountNo,
        });
        setMessage(
          `M-Pesa confirmed! +${Number(data.coins).toLocaleString()} coins added${data.receipt ? ` (Receipt: ${data.receipt})` : ''}.`,
        );
        setActivePrompt(null);
      } else if (data.status === 'failed') {
        setError(data.reason || 'M-Pesa payment was canceled.');
        setActivePrompt(null);
      } else {
        setError('Payment not received yet. Confirm you entered your M-Pesa PIN.');
      }
    } catch {
      setError('Could not check payment status right now.');
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="max-w-5xl mx-auto py-8 sm:py-10 space-y-8 pb-16">
      {/* Header */}
      <div className="space-y-2">
        <div className="text-xs font-medium text-amber-400 flex items-center gap-1.5">
          <Coins className="w-3.5 h-3.5" />
          <span>Coin Wallet &amp; Store</span>
        </div>
        <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#f1f5f2]">
          Coins
        </h1>
        <p className="text-sm text-slate-400">
          Earn coins by winning matches and claiming daily bonuses, or top up via M-Pesa (KES).
          Spend them on penalty-free hints and Solo extra lives.
        </p>
      </div>

      {coinBanner && (
        <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-sm text-emerald-200 flex items-center justify-between gap-3">
          <span>{coinBanner}</span>
          <button
            onClick={clearCoinBanner}
            className="text-xs text-emerald-300 underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}
      {message && (
        <div className="p-3.5 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-sm text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Balance Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#111a21] border border-amber-400/30 rounded-xl p-5">
          <div className="text-xs text-slate-400">Available Balance</div>
          <div className="font-mono text-4xl font-bold tabular-nums text-amber-300 mt-1 flex items-center gap-2">
            <Coins className="w-7 h-7" />
            <span>{walletLoading ? '—' : (wallet?.balance ?? 0).toLocaleString()}</span>
          </div>
        </div>
        <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-5">
          <div className="text-xs text-slate-400">Lifetime Earned</div>
          <div className="font-mono text-3xl font-bold tabular-nums text-emerald-400 mt-1">
            {(wallet?.lifetimeEarned ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-5">
          <div className="text-xs text-slate-400">Lifetime Spent</div>
          <div className="font-mono text-3xl font-bold tabular-nums text-slate-200 mt-1">
            {(wallet?.lifetimeSpent ?? 0).toLocaleString()}
          </div>
        </div>
      </div>

      {/* Earn Coins Section */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-6 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-emerald-400 text-sm font-semibold">
              <Gift className="w-4 h-4" />
              <span>Daily Login Bonus</span>
            </div>
            <h2 className="font-display text-2xl font-bold text-[#f1f5f2]">
              Claim +{DAILY_LOGIN_BONUS_COINS} free coins every day
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Resets daily at midnight UTC. Come back each day to build your balance for hints and
              extra lives.
            </p>
          </div>
          <button
            onClick={() => void handleClaimDaily()}
            disabled={!dailyBonusAvailable || busyKey === 'daily' || walletLoading}
            className="w-full py-2.5 text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed bg-emerald-400 text-[#06130d] hover:bg-emerald-300 disabled:bg-white/10 disabled:text-slate-400"
          >
            {busyKey === 'daily'
              ? 'Claiming...'
              : dailyBonusAvailable
                ? `Claim +${DAILY_LOGIN_BONUS_COINS} Coins`
                : 'Claimed Today'}
          </button>
        </div>

        <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-6 space-y-3">
          <div className="text-sm font-semibold text-[#f1f5f2]">Earn from Matches</div>
          <ul className="space-y-2 text-xs text-slate-300">
            <li className="flex justify-between">
              <span>Daily Challenge win</span>
              <span className="font-mono tabular-nums text-amber-300">+25 coins</span>
            </li>
            <li className="flex justify-between">
              <span>Solo or Multiplayer win</span>
              <span className="font-mono tabular-nums text-amber-300">+20 coins</span>
            </li>
            <li className="flex justify-between">
              <span>Perfect 10/10 board bonus</span>
              <span className="font-mono tabular-nums text-emerald-400">+15 coins</span>
            </li>
            <li className="flex justify-between">
              <span>Match draw / finishing with 1+ pick</span>
              <span className="font-mono tabular-nums text-slate-300">+10 / +5 coins</span>
            </li>
          </ul>
          <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <HelpCircle className="w-3.5 h-3.5 text-amber-300" />
              {COIN_HINT_COST} coins = Clue (max {MAX_HINTS_PER_GAME}/game)
            </span>
            <span className="inline-flex items-center gap-1">
              <Heart className="w-3.5 h-3.5 text-rose-400" />
              {EXTRA_LIFE_COST} coins = Solo extra life ({MAX_EXTRA_LIVES_PER_GAME}/game)
            </span>
          </div>
        </div>
      </section>

      {/* Buy Coin Packs via TinyPesa M-Pesa (KES) */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl font-bold text-[#f1f5f2]">
              Buy Coin Packs (M-Pesa)
            </h2>
            <p className="text-xs text-slate-400">
              Instant M-Pesa Express (STK Push) in Kenyan Shillings via TinyPesa. Coins are for
              entertainment perks only and have no cash value.
            </p>
          </div>
          {!packsLoading && !checkoutEnabled && (
            <span className="inline-flex items-center gap-1.5 text-xs text-amber-300 bg-amber-500/10 border border-amber-400/30 px-3 py-1.5 rounded-lg shrink-0">
              <ShieldCheck className="w-3.5 h-3.5" />
              TinyPesa not connected yet
            </span>
          )}
        </div>

        {/* M-Pesa Phone Input */}
        <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-2 text-sm text-slate-200 shrink-0">
            <Smartphone className="w-4 h-4 text-emerald-400" />
            <label htmlFor="kb-mpesa-phone" className="font-medium">
              M-Pesa Number
            </label>
          </div>
          <input
            id="kb-mpesa-phone"
            type="tel"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              setError(null);
            }}
            placeholder="0712 345 678"
            disabled={Boolean(activePrompt)}
            className="flex-1 max-w-xs px-3.5 py-2 text-sm font-mono bg-[#0a1116] border border-white/15 rounded-lg text-[#f1f5f2] placeholder:text-slate-500 focus:outline-none focus:border-emerald-400 disabled:opacity-60"
          />
          <span className="text-xs text-slate-500">
            Pre-filled from your account. Kept private and only used for M-Pesa prompts.
          </span>
        </div>

        {/* Active STK Push waiting card */}
        {activePrompt && (
          <div className="p-5 rounded-xl bg-emerald-500/[0.1] border border-emerald-400/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Loader2 className="w-5 h-5 animate-spin text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-sm font-semibold text-[#f1f5f2]">
                  Check {activePrompt.msisdn} and enter your M-Pesa PIN
                </div>
                <p className="text-xs text-slate-300">
                  Paying <strong className="text-emerald-300">{formatKes(activePrompt.amountKes)}</strong>{' '}
                  for <strong>{activePrompt.coins.toLocaleString()} coins</strong> ({activePrompt.packName}) · Ref:{' '}
                  <span className="font-mono">{activePrompt.accountNo}</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleManualRecheck()}
                disabled={busyKey === 'recheck'}
                className="px-3.5 py-2 text-xs font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 disabled:opacity-60 cursor-pointer"
              >
                {busyKey === 'recheck' ? 'Checking...' : 'Check Status'}
              </button>
              <button
                type="button"
                onClick={() => setActivePrompt(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-300 bg-white/10 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {packsLoading ? (
            <div className="col-span-full p-8 flex items-center justify-center gap-2 text-sm text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
              <span>Loading packs...</span>
            </div>
          ) : (
            packs.map((pack) => (
              <div
                key={pack.id}
                className="bg-[#111a21] border border-white/[0.08] rounded-xl p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-400">{pack.name}</span>
                    {pack.badge && (
                      <span className="text-[11px] font-semibold text-amber-300">{pack.badge}</span>
                    )}
                  </div>
                  <div className="font-mono text-4xl font-bold tabular-nums text-[#f1f5f2] flex items-center gap-2">
                    <Coins className="w-6 h-6 text-amber-400" />
                    <span>{pack.coins.toLocaleString()}</span>
                  </div>
                  <div className="text-sm font-semibold text-emerald-400">
                    {formatKes(pack.priceKes)}
                  </div>
                </div>
                <button
                  onClick={() => void handleBuyPack(pack)}
                  disabled={!checkoutEnabled || busyKey === pack.id || Boolean(activePrompt)}
                  className="w-full py-2.5 text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed bg-emerald-400 text-[#06130d] hover:bg-emerald-300 disabled:bg-white/10 disabled:text-slate-400"
                >
                  {busyKey === pack.id
                    ? 'Sending Prompt...'
                    : checkoutEnabled
                      ? `Pay ${formatKes(pack.priceKes)} (M-Pesa)`
                      : 'Coming Soon'}
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Immutable Wallet Ledger */}
      <section className="space-y-3">
        <h2 className="font-display text-2xl font-bold text-[#f1f5f2]">Wallet Activity</h2>
        <div className="bg-[#111a21] border border-white/[0.08] rounded-xl overflow-hidden">
          {transactions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No coin activity yet. Play a match or claim your daily bonus to start earning.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {transactions.map((tx) => (
                <div
                  key={tx.id}
                  className="px-5 py-3 flex items-center justify-between gap-4 text-sm"
                >
                  <div className="min-w-0">
                    <div className="text-[#f1f5f2] truncate">{tx.reason}</div>
                    <div className="text-[11px] text-slate-500">
                      {formatTxDate(tx.createdAt)} · {tx.type}
                    </div>
                  </div>
                  <span
                    className={`font-mono font-bold tabular-nums shrink-0 ${
                      tx.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
