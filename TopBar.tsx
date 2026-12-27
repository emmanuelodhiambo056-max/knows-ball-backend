import { Coins, LogOut, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useWallet } from '../context/WalletContext.tsx';

export type AppView = 'home' | 'solo' | 'multiplayer' | 'daily' | 'leaderboard' | 'stats' | 'coins';

interface TopBarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
}

const NAV_ITEMS: { id: AppView; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'solo', label: 'Solo' },
  { id: 'multiplayer', label: 'Multiplayer' },
  { id: 'daily', label: 'Daily' },
  { id: 'leaderboard', label: 'Leaderboard' },
  { id: 'stats', label: 'Stats' },
];

export function TopBar({ activeView, onNavigate }: TopBarProps) {
  const { user, profile, authReady, signingIn, signInWithGoogle, signOut } = useAuth();
  const { wallet, dailyBonusAvailable } = useWallet();

  return (
    <header className="sticky top-0 z-40 h-16 bg-[#0a1116]/90 backdrop-blur-md border-b border-white/[0.08]">
      <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          onClick={() => onNavigate('home')}
          className="font-display text-2xl font-bold tracking-wide text-[#f1f5f2] hover:text-emerald-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded"
        >
          Knows Ball
        </button>

        {/* Zone 2: 5 concise single-line text nav links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded ${
                  active
                    ? 'text-[#f1f5f2]'
                    : 'text-slate-400 hover:text-[#f1f5f2]'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute left-0 right-0 -bottom-[17px] h-[2px] bg-emerald-400" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {!authReady ? (
            <div className="h-9 w-24 rounded-lg bg-white/5" />
          ) : user ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('coins')}
                title="Coin Wallet & Store"
                className={`relative flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-sm font-mono font-semibold tabular-nums rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeView === 'coins'
                    ? 'bg-amber-400/20 border-amber-400/70 text-amber-200'
                    : 'bg-[#131e26] border-amber-400/25 text-amber-300 hover:border-amber-400/60'
                }`}
              >
                <Coins className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{(wallet?.balance ?? 0).toLocaleString()}</span>
                {dailyBonusAvailable && (
                  <span
                    aria-label="Daily bonus available"
                    className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"
                  />
                )}
              </button>
              <button
                onClick={() => onNavigate('stats')}
                className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-[#f1f5f2] bg-[#131e26] border border-white/10 rounded-lg hover:border-emerald-400/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer max-w-[140px] sm:max-w-[160px]"
              >
                <User className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="truncate">{profile?.displayName || user.displayName || 'Player'}</span>
              </button>
              <button
                onClick={() => void signOut()}
                aria-label="Sign out"
                title="Sign out"
                className="p-2 text-slate-400 hover:text-[#f1f5f2] transition-colors cursor-pointer rounded-lg hover:bg-white/5 shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => void signInWithGoogle()}
              disabled={signingIn}
              className="px-4 py-2 text-sm font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {signingIn ? 'Signing in...' : 'Sign in'}
            </button>
          )}
        </div>
      </div>

      {/* Compact mobile horizontal nav row */}
      <nav className="md:hidden bg-[#0a1116] border-b border-white/[0.08] px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
        {NAV_ITEMS.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                active
                  ? 'text-emerald-400 border-b border-emerald-400'
                  : 'text-slate-400'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
