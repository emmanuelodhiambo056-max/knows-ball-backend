import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import type { CosmeticFrame, GameMode, WalletSummary, WalletTransaction } from '../types/game.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { todayUtcKey } from './statsService.ts';

export const WELCOME_BONUS_COINS = 100;
export const DAILY_LOGIN_BONUS_COINS = 10;
export const COIN_HINT_COST = 10;
export const EXTRA_LIFE_COST = 30;
export const MAX_HINTS_PER_GAME = 3;
export const MAX_EXTRA_LIVES_PER_GAME = 1;

function makeTxId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function calculateMatchCoinReward(params: {
  mode: GameMode;
  outcome: 'win' | 'loss' | 'draw';
  slotsFound: number;
}): { coins: number; label: string } {
  let coins = 0;
  if (params.outcome === 'win') {
    coins = params.mode === 'daily' ? 25 : 20;
  } else if (params.outcome === 'draw') {
    coins = 10;
  } else if (params.slotsFound >= 1) {
    coins = 5;
  }

  if (params.slotsFound >= 10) {
    coins += 15;
  }

  coins = Math.min(50, coins);
  const label =
    params.slotsFound >= 10
      ? `Perfect 10 ${params.mode} reward`
      : params.outcome === 'win'
        ? `${params.mode === 'daily' ? 'Daily' : params.mode === 'multiplayer' ? 'Multiplayer' : 'Solo'} win reward`
        : params.outcome === 'draw'
          ? 'Match draw reward'
          : 'Match play reward';

  return { coins, label };
}

export async function ensureWallet(userId: string): Promise<WalletSummary> {
  const walletPath = `users/${userId}/wallet/summary`;
  const walletRef = doc(db, 'users', userId, 'wallet', 'summary');

  try {
    const snap = await getDoc(walletRef);
    if (snap.exists()) return snap.data() as WalletSummary;

    const initial = {
      userId,
      balance: WELCOME_BONUS_COINS,
      lifetimeEarned: WELCOME_BONUS_COINS,
      lifetimeSpent: 0,
      lastDailyBonusDate: '',
      unlockedItems: [] as string[],
      equippedFrame: 'none' as CosmeticFrame,
      updatedAt: serverTimestamp(),
    };
    await setDoc(walletRef, initial);

    const txId = makeTxId('welcome');
    await setDoc(doc(db, 'users', userId, 'walletTransactions', txId), {
      userId,
      type: 'bonus',
      amount: WELCOME_BONUS_COINS,
      reason: 'Welcome bonus',
      referenceId: 'welcome',
      createdAt: serverTimestamp(),
    });

    return { ...initial, updatedAt: new Date().toISOString() };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, walletPath);
  }
}

export function subscribeWallet(
  userId: string,
  onChange: (wallet: WalletSummary) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const walletRef = doc(db, 'users', userId, 'wallet', 'summary');
  return onSnapshot(
    walletRef,
    (snap) => {
      if (snap.exists()) {
        onChange(snap.data() as WalletSummary);
      }
    },
    (err) => {
      if (onError) onError(err);
    },
  );
}

export async function fetchWalletTransactions(userId: string): Promise<WalletTransaction[]> {
  const path = `users/${userId}/walletTransactions`;
  try {
    const q = query(
      collection(db, 'users', userId, 'walletTransactions'),
      orderBy('createdAt', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<WalletTransaction, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function claimDailyCoinBonus(userId: string): Promise<number> {
  const today = todayUtcKey();
  const walletRef = doc(db, 'users', userId, 'wallet', 'summary');
  const txRef = doc(db, 'users', userId, 'walletTransactions', makeTxId('daily'));

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(walletRef);
      if (!snap.exists()) throw new Error('Wallet not initialized yet.');
      const cur = snap.data() as WalletSummary;
      if (cur.lastDailyBonusDate === today) {
        throw new Error('Daily coin bonus already claimed today.');
      }
      const nextEarned = cur.lifetimeEarned + DAILY_LOGIN_BONUS_COINS;
      const nextBalance = nextEarned - cur.lifetimeSpent;
      tx.update(walletRef, {
        balance: nextBalance,
        lifetimeEarned: nextEarned,
        lastDailyBonusDate: today,
        updatedAt: serverTimestamp(),
      });
      tx.set(txRef, {
        userId,
        type: 'bonus',
        amount: DAILY_LOGIN_BONUS_COINS,
        reason: 'Daily login bonus',
        referenceId: today,
        createdAt: serverTimestamp(),
      });
    });
    return DAILY_LOGIN_BONUS_COINS;
  } catch (err) {
    if (err instanceof Error && err.message.includes('already claimed')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}/wallet/summary`);
  }
}

export async function awardMatchCoins(params: {
  userId: string;
  mode: GameMode;
  outcome: 'win' | 'loss' | 'draw';
  slotsFound: number;
  referenceId: string;
}): Promise<number> {
  const { coins, label } = calculateMatchCoinReward(params);
  if (coins <= 0) return 0;

  const walletRef = doc(db, 'users', params.userId, 'wallet', 'summary');
  const txRef = doc(db, 'users', params.userId, 'walletTransactions', makeTxId('earn'));

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(walletRef);
      if (!snap.exists()) return;
      const cur = snap.data() as WalletSummary;
      const nextEarned = cur.lifetimeEarned + coins;
      tx.update(walletRef, {
        balance: nextEarned - cur.lifetimeSpent,
        lifetimeEarned: nextEarned,
        updatedAt: serverTimestamp(),
      });
      tx.set(txRef, {
        userId: params.userId,
        type: 'earn',
        amount: coins,
        reason: label,
        referenceId: params.referenceId.slice(0, 160),
        createdAt: serverTimestamp(),
      });
    });
    return coins;
  } catch (err) {
    console.error('Failed to award match coins:', err);
    return 0;
  }
}

export async function spendCoins(params: {
  userId: string;
  cost: number;
  reason: string;
  referenceId: string;
  unlockItemId?: Exclude<CosmeticFrame, 'none'>;
}): Promise<void> {
  const walletRef = doc(db, 'users', params.userId, 'wallet', 'summary');
  const txRef = doc(db, 'users', params.userId, 'walletTransactions', makeTxId('spend'));

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(walletRef);
      if (!snap.exists()) throw new Error('Wallet not ready yet.');
      const cur = snap.data() as WalletSummary;
      if (cur.balance < params.cost) {
        throw new Error(`You need ${params.cost} coins (current balance: ${cur.balance}).`);
      }
      if (params.unlockItemId && cur.unlockedItems.includes(params.unlockItemId)) {
        throw new Error('You already unlocked this frame.');
      }

      const nextSpent = cur.lifetimeSpent + params.cost;
      const nextUnlocked = params.unlockItemId
        ? [...cur.unlockedItems, params.unlockItemId].slice(0, 30)
        : cur.unlockedItems;

      tx.update(walletRef, {
        balance: cur.lifetimeEarned - nextSpent,
        lifetimeSpent: nextSpent,
        unlockedItems: nextUnlocked,
        ...(params.unlockItemId ? { equippedFrame: params.unlockItemId } : {}),
        updatedAt: serverTimestamp(),
      });
      tx.set(txRef, {
        userId: params.userId,
        type: 'spend',
        amount: -params.cost,
        reason: params.reason.slice(0, 120),
        referenceId: params.referenceId.slice(0, 160),
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('You need') || err.message.includes('already unlocked'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.userId}/wallet/summary`);
  }
}


export async function creditPurchasedCoins(params: {
  userId: string;
  coins: number;
  packName: string;
  sessionId: string;
}): Promise<void> {
  const walletRef = doc(db, 'users', params.userId, 'wallet', 'summary');
  const txRef = doc(db, 'users', params.userId, 'walletTransactions', makeTxId('buy'));

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(walletRef);
      if (!snap.exists()) throw new Error('Wallet not ready yet.');
      const cur = snap.data() as WalletSummary;
      const nextEarned = cur.lifetimeEarned + params.coins;
      tx.update(walletRef, {
        balance: nextEarned - cur.lifetimeSpent,
        lifetimeEarned: nextEarned,
        updatedAt: serverTimestamp(),
      });
      tx.set(txRef, {
        userId: params.userId,
        type: 'purchase',
        amount: params.coins,
        reason: `Purchased ${params.packName}`,
        referenceId: params.sessionId.slice(0, 160),
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.userId}/wallet/summary`);
  }
}
