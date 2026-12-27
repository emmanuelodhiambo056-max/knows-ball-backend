export type TriviaCategory = 'world-cup' | 'champions-league' | 'top-5-leagues' | 'mixed';
export type DifficultyLevel = 'amateur' | 'tactician' | 'legend';
export type GameMode = 'solo' | 'multiplayer' | 'daily';

export interface TenableAnswerFull {
  rank: number;
  name: string;
  aliases: string[];
  statValue: string;
  detail: string;
  hint: string;
}

export interface TenableQuestionFull {
  id: string;
  title: string;
  subtitle: string;
  category: TriviaCategory;
  statLabel: string;
  difficulty: DifficultyLevel;
  dateKey?: string;
  answers: TenableAnswerFull[];
}

export interface PublicTenableSlot {
  rank: number;
  revealed: boolean;
  name?: string;
  statValue?: string;
  detail?: string;
  hint?: string;
  hintShown: boolean;
  foundById?: string;
  foundByName?: string;
}

export interface PublicTenableBoard {
  id: string;
  title: string;
  subtitle: string;
  category: TriviaCategory;
  statLabel: string;
  difficulty: DifficultyLevel;
  dateKey?: string;
  slots: PublicTenableSlot[];
}

export interface MatchFeedEntry {
  id: string;
  actorId: string;
  actorName: string;
  guess: string;
  correct: boolean;
  rank?: number;
  matchedName?: string;
  pointsAwarded?: number;
  note?: string;
  timestamp: number;
}

export interface RoomPlayer {
  id: string;
  name: string;
  score: number;
  strikes: number;
  maxStrikes: number;
  slotsFound: number;
  guessesMade: number;
  correctGuesses: number;
  eliminated: boolean;
  connected: boolean;
  isHost: boolean;
}

export type RoomStatus = 'waiting' | 'generating' | 'playing' | 'finished';

export interface PublicRoomState {
  id: string;
  inviteId: string | null;
  status: RoomStatus;
  category: TriviaCategory;
  difficulty: DifficultyLevel;
  maxStrikes: number;
  currentTurnPlayerId: string | null;
  winnerId: string | null;
  winnerReason: string | null;
  players: RoomPlayer[];
  board: PublicTenableBoard | null;
  feed: MatchFeedEntry[];
  startedAt: number | null;
  endedAt: number | null;
  errorMessage?: string | null;
}

export interface OnlinePlayerSummary {
  id: string;
  name: string;
  inMatch: boolean;
}

export interface IncomingInvite {
  inviteId: string;
  fromId: string;
  fromName: string;
  category?: TriviaCategory;
}

export interface FriendshipRecord {
  friendshipId: string;
  userA: string;
  userB: string;
  userAName: string;
  userBName: string;
  participantIds: [string, string];
  requestedBy: string;
  status: 'pending' | 'accepted';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  totalPoints: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  soloWins: number;
  multiplayerWins: number;
  correctGuesses: number;
  totalGuesses: number;
  currentStreak: number;
  bestStreak: number;
  dailyStreak: number;
  lastDailyDate: string;
  worldCupPlayed: number;
  worldCupCorrect: number;
  clPlayed: number;
  clCorrect: number;
  top5Played: number;
  top5Correct: number;
  updatedAt?: unknown;
}

export interface MatchRecord {
  id?: string;
  userId: string;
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
  createdAt?: unknown;
}

export interface DailyAttempt {
  userId: string;
  displayName: string;
  dateKey: string;
  score: number;
  slotsFound: number;
  strikesUsed: number;
  durationSec: number;
  completedAt?: unknown;
}

export interface SoloSessionSnapshot {
  sessionId: string;
  mode: 'solo' | 'daily';
  status: 'playing' | 'finished';
  board: PublicTenableBoard;
  playerScore: number;
  playerStrikes: number;
  maxStrikes: number;
  playerGuesses: number;
  playerCorrect: number;
  playerSlotsFound: number;
  outcome: 'win' | 'loss' | 'draw' | null;
  outcomeReason: string | null;
  hintsUsed: number;
  maxHints: number;
  reviveUsed: boolean;
  feed: MatchFeedEntry[];
  startedAt: number;
  endedAt: number | null;
}

export const CATEGORY_LABELS: Record<TriviaCategory, string> = {
  'world-cup': 'World Cup',
  'champions-league': 'Champions League',
  'top-5-leagues': 'Top 5 Leagues',
  mixed: 'Mixed Classics',
};

export const DIFFICULTY_LABELS: Record<DifficultyLevel, string> = {
  amateur: 'Club Regular',
  tactician: 'Tactician',
  legend: 'Encyclopedia',
};

export type CosmeticFrame = 'none' | 'emerald' | 'gold' | 'crimson';

export interface WalletSummary {
  userId: string;
  balance: number;
  lifetimeEarned: number;
  lifetimeSpent: number;
  lastDailyBonusDate: string;
  unlockedItems: string[];
  equippedFrame: CosmeticFrame;
  updatedAt?: unknown;
}

export interface WalletTransaction {
  id?: string;
  userId: string;
  type: 'earn' | 'spend' | 'purchase' | 'bonus';
  amount: number;
  reason: string;
  referenceId: string;
  createdAt?: unknown;
}

export interface CoinPack {
  id: 'kickoff' | 'starter' | 'midfield' | 'matchday' | 'derby' | 'champion';
  name: string;
  coins: number;
  priceKes: number;
  badge?: string;
}
