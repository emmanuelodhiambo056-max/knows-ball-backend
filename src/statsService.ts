import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  DailyAttempt,
  GameMode,
  LeaderboardEntry,
  MatchRecord,
  TriviaCategory,
} from '../types/game.ts';
import { CURRENT_TERMS_VERSION } from '../data/legal.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { getMpesaPhoneError, getUsernameError, normalizeKenyanMsisdn } from './validation.ts';

export interface UserAccountRecord {
  userId: string;
  email: string;
  displayName: string;
  mpesaPhone?: string;
  ageConfirmed18Plus?: boolean;
  termsAccepted?: boolean;
  privacyAccepted?: boolean;
  termsVersion?: string;
  termsAcceptedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function todayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function yesterdayUtcKey(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export async function fetchExistingAccount(userId: string): Promise<UserAccountRecord | null> {
  const userPath = `users/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'users', userId));
    return snap.exists() ? (snap.data() as UserAccountRecord) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }
}

export async function fetchExistingProfile(userId: string): Promise<LeaderboardEntry | null> {
  const lbPath = `leaderboard/${userId}`;
  try {
    const lbSnap = await getDoc(doc(db, 'leaderboard', userId));
    return lbSnap.exists() ? (lbSnap.data() as LeaderboardEntry) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, lbPath);
  }
}

export async function saveUserWithUsername(params: {
  uid: string;
  email: string;
  username: string;
  mpesaPhone: string;
  acceptedLegal: boolean;
}): Promise<{ profile: LeaderboardEntry; account: UserAccountRecord }> {
  const errMsg = getUsernameError(params.username);
  if (errMsg) throw new Error(errMsg);
  const phoneErr = getMpesaPhoneError(params.mpesaPhone);
  if (phoneErr) throw new Error(phoneErr);
  const normalizedPhone = normalizeKenyanMsisdn(params.mpesaPhone);
  if (!normalizedPhone) throw new Error('Enter a valid Kenyan M-Pesa phone number.');
  if (!params.acceptedLegal) {
    throw new Error('Please confirm you are 18+ and accept the Terms, Privacy Policy, and Fair Play Guidelines.');
  }

  const safeEmail = params.email.trim().slice(0, 254);
  if (!safeEmail) {
    throw new Error('A verified Google email address is required.');
  }
  const userPath = `users/${params.uid}`;
  const userRef = doc(db, 'users', params.uid);

  const consentFields = {
    mpesaPhone: normalizedPhone,
    ageConfirmed18Plus: true,
    termsAccepted: true,
    privacyAccepted: true,
    termsVersion: CURRENT_TERMS_VERSION,
    termsAcceptedAt: serverTimestamp(),
  };

  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        userId: params.uid,
        email: safeEmail,
        displayName: params.username,
        ...consentFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = userSnap.data() as Record<string, unknown>;
      const patch: Record<string, unknown> = {
        displayName: params.username,
        email: safeEmail,
        ...consentFields,
        updatedAt: serverTimestamp(),
      };
      if (!('createdAt' in existingData)) {
        patch.createdAt = serverTimestamp();
      }
      if ('countryCode' in existingData) {
        patch.countryCode = deleteField();
      }
      if ('currencyCode' in existingData) {
        patch.currencyCode = deleteField();
      }
      await updateDoc(userRef, patch);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  const savedAccount: UserAccountRecord = {
    userId: params.uid,
    email: safeEmail,
    displayName: params.username,
    mpesaPhone: normalizedPhone,
    ageConfirmed18Plus: true,
    termsAccepted: true,
    privacyAccepted: true,
    termsVersion: CURRENT_TERMS_VERSION,
    termsAcceptedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const lbPath = `leaderboard/${params.uid}`;
  const lbRef = doc(db, 'leaderboard', params.uid);
  try {
    const lbSnap = await getDoc(lbRef);
    if (lbSnap.exists()) {
      await updateDoc(lbRef, {
        displayName: params.username,
        updatedAt: serverTimestamp(),
      });
      return {
        profile: {
          ...(lbSnap.data() as LeaderboardEntry),
          displayName: params.username,
          updatedAt: new Date().toISOString(),
        },
        account: savedAccount,
      };
    }

    const initial: LeaderboardEntry = {
      userId: params.uid,
      displayName: params.username,
      totalPoints: 0,
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      soloWins: 0,
      multiplayerWins: 0,
      correctGuesses: 0,
      totalGuesses: 0,
      currentStreak: 0,
      bestStreak: 0,
      dailyStreak: 0,
      lastDailyDate: '',
      worldCupPlayed: 0,
      worldCupCorrect: 0,
      clPlayed: 0,
      clCorrect: 0,
      top5Played: 0,
      top5Correct: 0,
      updatedAt: serverTimestamp(),
    };
    await setDoc(lbRef, initial);
    return {
      profile: { ...initial, updatedAt: new Date().toISOString() },
      account: savedAccount,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, lbPath);
  }
}

export async function updateUserDisplayName(
  userId: string,
  email: string,
  newUsername: string,
): Promise<string> {
  const errMsg = getUsernameError(newUsername);
  if (errMsg) throw new Error(errMsg);
  const safeEmail = email.slice(0, 254);

  try {
    await updateDoc(doc(db, 'users', userId), {
      displayName: newUsername,
      email: safeEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
  }

  try {
    await updateDoc(doc(db, 'leaderboard', userId), {
      displayName: newUsername,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `leaderboard/${userId}`);
  }
  return newUsername;
}

export async function updateUserMpesaPhone(userId: string, rawPhone: string): Promise<string> {
  const errMsg = getMpesaPhoneError(rawPhone);
  if (errMsg) throw new Error(errMsg);
  const normalized = normalizeKenyanMsisdn(rawPhone);
  if (!normalized) throw new Error('Enter a valid Kenyan M-Pesa number.');
  try {
    await updateDoc(doc(db, 'users', userId), {
      mpesaPhone: normalized,
      updatedAt: serverTimestamp(),
    });
    return normalized;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
  }
}

export async function recordCompletedMatch(params: {
  userId: string;
  displayName: string;
  mode: GameMode;
  category: TriviaCategory;
  questionTitle: string;
  outcome: 'win' | 'loss' | 'draw';
  playerScore: number;
  opponentScore: number;
  opponentName: string;
  slotsFound: number;
  totalSlots: number;
  correctGuesses: number;
  totalGuesses: number;
  strikesUsed: number;
  durationSec: number;
  dateKey?: string;
}): Promise<LeaderboardEntry | null> {
  const errMsg = getUsernameError(params.displayName);
  if (errMsg) throw new Error(errMsg);

  const clampedSlots = Math.max(0, Math.min(10, Math.round(params.slotsFound)));
  const clampedCorrect = Math.max(clampedSlots, Math.min(10, Math.round(params.correctGuesses)));
  const clampedTotalGuesses = Math.max(
    clampedCorrect,
    Math.min(20, Math.round(params.totalGuesses)),
  );
  const clampedScore = Math.max(
    0,
    Math.min(Math.min(550, clampedSlots * 100), Math.round(params.playerScore)),
  );
  const clampedOppScore = Math.max(0, Math.min(550, Math.round(params.opponentScore)));
  const clampedTotalSlots = 10;
  const clampedStrikes = Math.max(0, Math.min(3, Math.round(params.strikesUsed)));
  const clampedDuration = Math.max(1, Math.min(3600, Math.round(params.durationSec)));
  const safeTitle = params.questionTitle.trim().slice(0, 180) || 'Top 10 Football Board';
  const safeOppName = params.opponentName.trim().slice(0, 40) || 'Board';

  const matchId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const matchPath = `users/${params.userId}/matches/${matchId}`;

  try {
    await setDoc(doc(db, 'users', params.userId, 'matches', matchId), {
      userId: params.userId,
      mode: params.mode,
      category: params.category,
      questionTitle: safeTitle.length >= 4 ? safeTitle : 'Top 10 Board',
      outcome: params.outcome,
      playerScore: clampedScore,
      opponentScore: clampedOppScore,
      opponentName: safeOppName,
      slotsFound: clampedSlots,
      totalSlots: clampedTotalSlots,
      correctGuesses: clampedCorrect,
      totalGuesses: clampedTotalGuesses,
      strikesUsed: clampedStrikes,
      durationSec: clampedDuration,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, matchPath);
  }

  if (params.mode === 'daily' && params.dateKey) {
    const attemptPath = `dailyChallenges/${params.dateKey}/attempts/${params.userId}`;
    const attemptRef = doc(db, 'dailyChallenges', params.dateKey, 'attempts', params.userId);
    try {
      const existingAttempt = await getDoc(attemptRef);
      if (!existingAttempt.exists()) {
        await setDoc(attemptRef, {
          userId: params.userId,
          displayName: params.displayName,
          dateKey: params.dateKey,
          score: clampedScore,
          slotsFound: clampedSlots,
          strikesUsed: Math.min(3, clampedStrikes),
          durationSec: clampedDuration,
          completedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, attemptPath);
    }
  }

  const lbPath = `leaderboard/${params.userId}`;
  const lbRef = doc(db, 'leaderboard', params.userId);
  try {
    const lbSnap = await getDoc(lbRef);
    const prev = lbSnap.exists() ? (lbSnap.data() as LeaderboardEntry) : null;

    const prevStreak = prev?.currentStreak ?? 0;
    const nextStreak = params.outcome === 'win' ? prevStreak + 1 : 0;
    const nextBest = Math.max(prev?.bestStreak ?? 0, nextStreak);

    let nextDailyStreak = prev?.dailyStreak ?? 0;
    let nextLastDaily = prev?.lastDailyDate ?? '';
    if (params.mode === 'daily' && params.dateKey) {
      if (nextLastDaily !== params.dateKey) {
        nextDailyStreak =
          nextLastDaily === yesterdayUtcKey(params.dateKey) ? nextDailyStreak + 1 : 1;
        nextLastDaily = params.dateKey;
      }
    }

    const wcPlayedDelta = params.category === 'world-cup' ? clampedTotalGuesses : 0;
    const wcCorrectDelta = params.category === 'world-cup' ? clampedCorrect : 0;
    const clPlayedDelta = params.category === 'champions-league' ? clampedTotalGuesses : 0;
    const clCorrectDelta = params.category === 'champions-league' ? clampedCorrect : 0;
    const t5PlayedDelta = params.category === 'top-5-leagues' ? clampedTotalGuesses : 0;
    const t5CorrectDelta = params.category === 'top-5-leagues' ? clampedCorrect : 0;

    const updatedPayload = {
      userId: params.userId,
      displayName: params.displayName,
      totalPoints: (prev?.totalPoints ?? 0) + clampedScore,
      gamesPlayed: (prev?.gamesPlayed ?? 0) + 1,
      wins: (prev?.wins ?? 0) + (params.outcome === 'win' ? 1 : 0),
      losses: (prev?.losses ?? 0) + (params.outcome === 'loss' ? 1 : 0),
      draws: (prev?.draws ?? 0) + (params.outcome === 'draw' ? 1 : 0),
      soloWins: (prev?.soloWins ?? 0) + (params.mode === 'solo' && params.outcome === 'win' ? 1 : 0),
      multiplayerWins:
        (prev?.multiplayerWins ?? 0) +
        (params.mode === 'multiplayer' && params.outcome === 'win' ? 1 : 0),
      correctGuesses: (prev?.correctGuesses ?? 0) + clampedCorrect,
      totalGuesses: (prev?.totalGuesses ?? 0) + clampedTotalGuesses,
      currentStreak: nextStreak,
      bestStreak: nextBest,
      dailyStreak: nextDailyStreak,
      lastDailyDate: nextLastDaily,
      worldCupPlayed: (prev?.worldCupPlayed ?? 0) + wcPlayedDelta,
      worldCupCorrect: (prev?.worldCupCorrect ?? 0) + wcCorrectDelta,
      clPlayed: (prev?.clPlayed ?? 0) + clPlayedDelta,
      clCorrect: (prev?.clCorrect ?? 0) + clCorrectDelta,
      top5Played: (prev?.top5Played ?? 0) + t5PlayedDelta,
      top5Correct: (prev?.top5Correct ?? 0) + t5CorrectDelta,
      updatedAt: serverTimestamp(),
    };

    if (prev) {
      await updateDoc(lbRef, updatedPayload);
    } else {
      await setDoc(lbRef, updatedPayload);
    }

    return { ...updatedPayload, updatedAt: new Date().toISOString() };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, lbPath);
  }
}

export async function fetchGlobalLeaderboard(): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard';
  try {
    const q = query(
      collection(db, path),
      where('totalPoints', '>=', 0),
      orderBy('totalPoints', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as LeaderboardEntry);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchDailyLeaderboard(dateKey: string): Promise<DailyAttempt[]> {
  const path = `dailyChallenges/${dateKey}/attempts`;
  try {
    const q = query(
      collection(db, 'dailyChallenges', dateKey, 'attempts'),
      where('score', '>=', 0),
      orderBy('score', 'desc'),
      limit(25),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DailyAttempt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchUserDailyAttempt(
  dateKey: string,
  userId: string,
): Promise<DailyAttempt | null> {
  const path = `dailyChallenges/${dateKey}/attempts/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'dailyChallenges', dateKey, 'attempts', userId));
    return snap.exists() ? (snap.data() as DailyAttempt) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function fetchUserMatches(userId: string): Promise<MatchRecord[]> {
  const path = `users/${userId}/matches`;
  try {
    const q = query(
      collection(db, 'users', userId, 'matches'),
      orderBy('createdAt', 'desc'),
      limit(40),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<MatchRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
