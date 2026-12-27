import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  awardMatchCoins,
  claimDailyCoinBonus,
  creditPurchasedCoins,
  ensureWallet,
  fetchWalletTransactions,
  spendCoins,
  subscribeWallet,
} from '../lib/walletService.ts';
import { todayUtcKey } from '../lib/statsService.ts';
import type { CosmeticFrame, GameMode, WalletSummary, WalletTransaction } from '../types/game.ts';
import { useAuth } from './AuthContext.tsx';

interface WalletContextValue {
  wallet: WalletSummary | null;
  transactions: WalletTransaction[];
  walletLoading: boolean;
  dailyBonusAvailable: boolean;
  coinBanner: string | null;
  clearCoinBanner: () => void;
  refreshTransactions: () => Promise<void>;
  claimDailyBonus: () => Promise<number>;
  rewardMatch: (params: {
    mode: GameMode;
    outcome: 'win' | 'loss' | 'draw';
    slotsFound: number;
    referenceId: string;
  }) => Promise<number>;
  spend: (params: {
    cost: number;
    reason: string;
    referenceId: string;
    unlockItemId?: Exclude<CosmeticFrame, 'none'>;
  }) => Promise<void>;
  creditPurchase: (params: {
    coins: number;
    packName: string;
    referenceId: string;
  }) => Promise<void>;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const { user, needsOnboarding } = useAuth();
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [walletLoading, setWalletLoading] = useState(false);
  const [coinBanner, setCoinBanner] = useState<string | null>(null);

  const uid = user && !needsOnboarding ? user.uid : '';

  const refreshTransactions = useCallback(async () => {
    if (!uid) return;
    try {
      const rows = await fetchWalletTransactions(uid);
      setTransactions(rows);
    } catch (err) {
      console.error('Failed to load wallet transactions:', err);
    }
  }, [uid]);

  useEffect(() => {
    if (!uid) {
      setWallet(null);
      setTransactions([]);
      return;
    }

    let active = true;
    let unsub: (() => void) | null = null;
    setWalletLoading(true);

    ensureWallet(uid)
      .then((initial) => {
        if (!active) return;
        setWallet(initial);
        setWalletLoading(false);
        unsub = subscribeWallet(uid, (next) => {
          if (active) setWallet(next);
        });
        void refreshTransactions();
      })
      .catch((err) => {
        console.error('Failed to initialize wallet:', err);
        if (active) setWalletLoading(false);
      });

    return () => {
      active = false;
      unsub?.();
    };
  }, [uid, refreshTransactions]);



  const claimDailyBonus = useCallback(async () => {
    if (!uid) throw new Error('Sign in to claim your daily bonus.');
    const gained = await claimDailyCoinBonus(uid);
    await refreshTransactions();
    return gained;
  }, [uid, refreshTransactions]);

  const rewardMatch = useCallback(
    async (params: {
      mode: GameMode;
      outcome: 'win' | 'loss' | 'draw';
      slotsFound: number;
      referenceId: string;
    }) => {
      if (!uid) return 0;
      const gained = await awardMatchCoins({ userId: uid, ...params });
      if (gained > 0) void refreshTransactions();
      return gained;
    },
    [uid, refreshTransactions],
  );

  const spend = useCallback(
    async (params: {
      cost: number;
      reason: string;
      referenceId: string;
      unlockItemId?: Exclude<CosmeticFrame, 'none'>;
    }) => {
      if (!uid) throw new Error('Sign in to spend coins.');
      await spendCoins({ userId: uid, ...params });
      await refreshTransactions();
    },
    [uid, refreshTransactions],
  );


  const creditPurchase = useCallback(
    async (params: { coins: number; packName: string; referenceId: string }) => {
      if (!uid) throw new Error('Sign in required.');
      await creditPurchasedCoins({
        userId: uid,
        coins: params.coins,
        packName: params.packName,
        sessionId: params.referenceId,
      });
      await refreshTransactions();
    },
    [uid, refreshTransactions],
  );

  const dailyBonusAvailable = Boolean(
    wallet && wallet.lastDailyBonusDate !== todayUtcKey(),
  );

  return (
    <WalletContext.Provider
      value={{
        wallet,
        transactions,
        walletLoading,
        dailyBonusAvailable,
        coinBanner,
        clearCoinBanner: () => setCoinBanner(null),
        refreshTransactions,
        claimDailyBonus,
        rewardMatch,
        spend,
        creditPurchase,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error('useWallet must be used inside WalletProvider.');
  return ctx;
}
