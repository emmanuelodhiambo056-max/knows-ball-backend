import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { generateTenableQuestion, pickRandomPoolCategory } from './server/gemini.ts';
import { findMatchingAnswer } from './server/matcher.ts';
import type {
  CoinPack,
  MatchFeedEntry,
  OnlinePlayerSummary,
  PublicRoomState,
  PublicTenableBoard,
  RoomPlayer,
  SoloSessionSnapshot,
  TenableQuestionFull,
  TriviaCategory,
} from './src/types/game.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Server-authoritative KES Coin Store catalog (never trust prices/coin amounts from client)
const COIN_PACKS: CoinPack[] = [
  { id: 'kickoff', name: 'Kickoff Pack', coins: 40, priceKes: 50 },
  { id: 'starter', name: 'Starter Pack', coins: 95, priceKes: 100 },
  { id: 'midfield', name: 'Midfield Pack', coins: 155, priceKes: 150 },
  { id: 'matchday', name: 'Matchday Pack', coins: 275, priceKes: 250, badge: 'Popular' },
  { id: 'derby', name: 'Derby Pack', coins: 410, priceKes: 350 },
  { id: 'champion', name: 'Champion Pack', coins: 600, priceKes: 500, badge: 'Best Value' },
];

interface PendingTinyPesaPayment {
  accountNo: string;
  requestId: string;
  merchantRequestId: string | null;
  checkoutRequestId: string | null;
  userId: string;
  packId: CoinPack['id'];
  packName: string;
  coins: number;
  amountKes: number;
  msisdn: string;
  status: 'pending' | 'paid' | 'failed';
  receipt: string | null;
  failReason: string | null;
  credited: boolean;
  createdAt: number;
}

const pendingTinyPesaPayments = new Map<string, PendingTinyPesaPayment>();

function getConfiguredTinyPesa(): { apiKey: string; username: string } | null {
  const apiKey = (process.env.TINYPESA_API_KEY || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim();
  const rawUser = (process.env.TINYPESA_USERNAME || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim();
  const username = rawUser
    .replace(/^https?:\/\/(?:www\.)?tinypesa\.com\//i, '')
    .replace(/^(?:www\.)?tinypesa\.com\//i, '')
    .replace(/^@+/, '')
    .replace(/\/+$/, '')
    .split('/')[0]
    ?.split('?')[0]
    ?.trim() || '';

  if (
    !apiKey ||
    !username ||
    apiKey.includes('MY_TINYPESA_API_KEY') ||
    username.includes('MY_TINYPESA_LINK_SLUG')
  ) {
    return null;
  }
  return { apiKey, username };
}

function tinypesaRequest(options: {
  method: 'GET' | 'POST';
  path: string;
  apiKey: string;
  body?: string;
}): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string | number> = {
      Accept: 'application/json',
      Apikey: options.apiKey,
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(options.body);
    }
    const req = https.request(
      {
        hostname: 'api.tinypesa.com',
        port: 443,
        path: options.path,
        method: options.method,
        headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            text: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.setTimeout(15000, () => {
      req.destroy(new Error('TinyPesa request timed out.'));
    });
    req.on('error', reject);
    if (options.body !== undefined) req.write(options.body);
    req.end();
  });
}

function normalizeKenyanMsisdn(raw: string): string | null {
  const digits = raw.replace(/[^\d]/g, '');
  if (/^254(7|1)\d{8}$/.test(digits)) return digits;
  if (/^0(7|1)\d{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^(7|1)\d{8}$/.test(digits)) return `254${digits}`;
  return null;
}
const QUEUE_TARGET_PER_CATEGORY = 2;
type PoolCategory = Exclude<TriviaCategory, 'mixed'>;
const POOL_CATEGORIES: PoolCategory[] = ['world-cup', 'champions-league', 'top-5-leagues'];

function parsePoolCategory(val: unknown): PoolCategory | undefined {
  if (val === 'world-cup' || val === 'champions-league' || val === 'top-5-leagues') {
    return val;
  }
  return undefined;
}

function sanitizeName(val: unknown, fallback = 'Player'): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.trim().replace(/\s+/g, ' ').slice(0, 32);
  return cleaned.length >= 2 ? cleaned : fallback;
}

function todayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function rankPoints(rank: number): number {
  return rank * 10;
}

function hintPenalty(rank: number): number {
  return rank * 5;
}

function buildPublicBoard(
  question: TenableQuestionFull,
  revealedMap: Map<number, { foundById?: string; foundByName?: string }>,
  hintRanks: Set<number>,
  revealAll = false,
): PublicTenableBoard {
  return {
    id: question.id,
    title: question.title,
    subtitle: question.subtitle,
    category: question.category,
    statLabel: question.statLabel,
    difficulty: question.difficulty,
    ...(question.dateKey ? { dateKey: question.dateKey } : {}),
    slots: question.answers.map((ans) => {
      const found = revealedMap.get(ans.rank);
      const isRevealed = Boolean(found) || revealAll;
      const showHint = !isRevealed && hintRanks.has(ans.rank);
      return {
        rank: ans.rank,
        revealed: isRevealed,
        ...(isRevealed
          ? {
              name: ans.name,
              statValue: ans.statValue,
              detail: ans.detail,
              foundById: found?.foundById,
              foundByName: found?.foundByName,
            }
          : {}),
        hintShown: showHint,
        ...(showHint ? { hint: ans.hint } : {}),
      };
    }),
  };
}

// ---- Per-category recent generated titles to avoid repetition ----
const recentTitlesByCategory: Record<PoolCategory, string[]> = {
  'world-cup': [],
  'champions-league': [],
  'top-5-leagues': [],
};

function trackTitle(category: PoolCategory, title: string) {
  const list = recentTitlesByCategory[category];
  list.push(title);
  if (list.length > 20) list.shift();
}

// ---- Per-Category Pre-Warmed AI Question Queues for Instant Starts ----
const categoryQueues: Record<PoolCategory, TenableQuestionFull[]> = {
  'world-cup': [],
  'champions-league': [],
  'top-5-leagues': [],
};
const inFlightByCategory: Record<PoolCategory, number> = {
  'world-cup': 0,
  'champions-league': 0,
  'top-5-leagues': 0,
};
let queueRefillInFlight = 0;
let lastRefillErrorAt = 0;
let lastRefillError: string | null = null;

function totalQueuedBoards(): number {
  return POOL_CATEGORIES.reduce((sum, cat) => sum + categoryQueues[cat].length, 0);
}

function triggerQueueRefill() {
  if (!process.env.GEMINI_API_KEY) return;
  if (Date.now() - lastRefillErrorAt < 8_000) return;

  while (queueRefillInFlight < 2) {
    // Always top up the category with the fewest ready + in-flight boards
    const needing = POOL_CATEGORIES.filter(
      (cat) => categoryQueues[cat].length + inFlightByCategory[cat] < QUEUE_TARGET_PER_CATEGORY,
    ).sort(
      (a, b) =>
        categoryQueues[a].length +
        inFlightByCategory[a] -
        (categoryQueues[b].length + inFlightByCategory[b]),
    );

    const category = needing[0];
    if (!category) break;

    queueRefillInFlight += 1;
    inFlightByCategory[category] += 1;
    void generateTenableQuestion({
      category,
      avoidTitles: recentTitlesByCategory[category],
    })
      .then((q) => {
        trackTitle(category, q.title);
        categoryQueues[category].push(q);
        lastRefillError = null;
      })
      .catch((err) => {
        lastRefillErrorAt = Date.now();
        lastRefillError = err instanceof Error ? err.message : String(err);
        console.warn(`Background board generation paused (${category}):`, lastRefillError);
      })
      .finally(() => {
        queueRefillInFlight -= 1;
        inFlightByCategory[category] -= 1;
        if (
          POOL_CATEGORIES.some((c) => categoryQueues[c].length < QUEUE_TARGET_PER_CATEGORY) &&
          Date.now() - lastRefillErrorAt >= 8_000
        ) {
          setTimeout(triggerQueueRefill, 300);
        }
      });
  }
}

async function getNextBoard(preferredCategory?: PoolCategory): Promise<TenableQuestionFull> {
  if (preferredCategory) {
    const ready = categoryQueues[preferredCategory].shift();
    if (ready) {
      triggerQueueRefill();
      return ready;
    }
    const generated = await generateTenableQuestion({
      category: preferredCategory,
      avoidTitles: recentTitlesByCategory[preferredCategory],
    });
    trackTitle(preferredCategory, generated.title);
    triggerQueueRefill();
    return generated;
  }

  // Random mix across categories — prefer categories that already have a board ready
  const readyCategories = POOL_CATEGORIES.filter((cat) => categoryQueues[cat].length > 0);
  if (readyCategories.length > 0) {
    const chosen = readyCategories[Math.floor(Math.random() * readyCategories.length)];
    const ready = categoryQueues[chosen].shift()!;
    triggerQueueRefill();
    return ready;
  }

  const fallbackCat = pickRandomPoolCategory();
  const generated = await generateTenableQuestion({
    category: fallbackCat,
    avoidTitles: recentTitlesByCategory[fallbackCat],
  });
  trackTitle(fallbackCat, generated.title);
  triggerQueueRefill();
  return generated;
}

// ---- Daily Challenge shared cache (one generated question per UTC date) ----
const dailyQuestionCache = new Map<string, Promise<TenableQuestionFull>>();

function getDailyQuestion(dateKey: string): Promise<TenableQuestionFull> {
  const existing = dailyQuestionCache.get(dateKey);
  if (existing) return existing;

  const cats: Exclude<TriviaCategory, 'mixed'>[] = [
    'world-cup',
    'champions-league',
    'top-5-leagues',
  ];
  const dayNum = Math.floor(Date.parse(dateKey) / 86400000);
  const category = cats[Math.abs(dayNum) % cats.length];

  const promise = generateTenableQuestion({ category, dateKey }).catch((err) => {
    dailyQuestionCache.delete(dateKey);
    throw err;
  });
  dailyQuestionCache.set(dateKey, promise);
  return promise;
}

// ---- Server-authoritative Pure Solo & Daily sessions ----
interface SoloSession {
  id: string;
  mode: 'solo' | 'daily';
  status: 'playing' | 'finished';
  question: TenableQuestionFull;
  revealed: Map<number, { foundById: string; foundByName: string }>;
  hintsUsedRanks: Set<number>;
  playerScore: number;
  playerStrikes: number;
  maxStrikes: number;
  playerGuesses: number;
  playerCorrect: number;
  playerSlotsFound: number;
  outcome: 'win' | 'loss' | 'draw' | null;
  outcomeReason: string | null;
  feed: MatchFeedEntry[];
  startedAt: number;
  endedAt: number | null;
  reviveUsed: boolean;
}

const soloSessions = new Map<string, SoloSession>();

const MAX_HINTS_PER_GAME = 3;

function snapshotSolo(session: SoloSession): SoloSessionSnapshot {
  return {
    sessionId: session.id,
    mode: session.mode,
    status: session.status,
    board: buildPublicBoard(
      session.question,
      session.revealed,
      session.hintsUsedRanks,
      session.status === 'finished',
    ),
    playerScore: session.playerScore,
    playerStrikes: session.playerStrikes,
    maxStrikes: session.maxStrikes,
    playerGuesses: session.playerGuesses,
    playerCorrect: session.playerCorrect,
    playerSlotsFound: session.playerSlotsFound,
    outcome: session.outcome,
    outcomeReason: session.outcomeReason,
    hintsUsed: session.hintsUsedRanks.size,
    maxHints: MAX_HINTS_PER_GAME,
    reviveUsed: session.reviveUsed,
    feed: session.feed.slice(-16),
    startedAt: session.startedAt,
    endedAt: session.endedAt,
  };
}

function finalizeSoloIfDone(session: SoloSession): boolean {
  if (session.status === 'finished') return true;
  const allRevealed = session.revealed.size >= session.question.answers.length;
  const playerOut = session.playerStrikes >= session.maxStrikes;

  if (allRevealed) {
    session.status = 'finished';
    session.endedAt = Date.now();
    session.outcome = 'win';
    session.outcomeReason = 'Perfect 10! You cleared the entire board.';
    return true;
  }

  if (playerOut) {
    session.status = 'finished';
    session.endedAt = Date.now();
    session.outcome = session.playerSlotsFound >= 7 ? 'win' : 'loss';
    session.outcomeReason =
      session.playerSlotsFound >= 7
        ? `Strong finish! ${session.playerSlotsFound}/10 found before striking out.`
        : `Out of lives with ${session.playerSlotsFound}/10 found.`;
    return true;
  }

  return false;
}

setInterval(() => {
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const [id, session] of soloSessions) {
    if (session.startedAt < cutoff) soloSessions.delete(id);
  }
}, 15 * 60 * 1000);

// ---- Real-Time WebSocket Multiplayer (Random Matchmaking + Friend Invites, NO timers/codes) ----
interface ConnectedClient {
  ws: WebSocket;
  playerId: string;
  playerName: string;
  roomId: string | null;
}

interface ServerRoom {
  id: string;
  inviteId: string | null;
  status: 'waiting' | 'generating' | 'playing' | 'finished';
  category: TriviaCategory;
  difficulty: 'tactician';
  maxStrikes: number;
  players: Map<string, RoomPlayer>;
  playerOrder: string[];
  currentTurnIdx: number;
  question: TenableQuestionFull | null;
  revealed: Map<number, { foundById: string; foundByName: string }>;
  hintsUsedRanks: Set<number>;
  feed: MatchFeedEntry[];
  winnerId: string | null;
  winnerReason: string | null;
  startedAt: number | null;
  endedAt: number | null;
  errorMessage: string | null;
  sockets: Map<string, WebSocket>;
}

const clients = new Map<string, ConnectedClient>();
const rooms = new Map<string, ServerRoom>();
const inviteToRoom = new Map<string, string>();
let randomQueue: string[] = [];

function broadcastPresence() {
  const online: OnlinePlayerSummary[] = [...clients.values()].map((c) => ({
    id: c.playerId,
    name: c.playerName,
    inMatch: Boolean(c.roomId && rooms.get(c.roomId)?.status === 'playing'),
  }));
  const payload = JSON.stringify({
    type: 'presence:update',
    online,
    queueCount: randomQueue.length,
  });
  for (const c of clients.values()) {
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

function publicRoom(room: ServerRoom): PublicRoomState {
  const players = room.playerOrder
    .map((id) => room.players.get(id))
    .filter((p): p is RoomPlayer => p !== undefined);

  const currentTurnPlayerId =
    room.status === 'playing' && room.playerOrder.length > 0
      ? room.playerOrder[room.currentTurnIdx % room.playerOrder.length] ?? null
      : null;

  return {
    id: room.id,
    inviteId: room.inviteId,
    status: room.status,
    category: room.category,
    difficulty: room.difficulty,
    maxStrikes: room.maxStrikes,
    currentTurnPlayerId,
    winnerId: room.winnerId,
    winnerReason: room.winnerReason,
    players,
    board: room.question
      ? buildPublicBoard(
          room.question,
          room.revealed,
          room.hintsUsedRanks,
          room.status === 'finished',
        )
      : null,
    feed: room.feed.slice(-20),
    startedAt: room.startedAt,
    endedAt: room.endedAt,
    errorMessage: room.errorMessage,
  };
}

function broadcastRoom(room: ServerRoom) {
  const payload = JSON.stringify({
    type: 'room:state',
    state: publicRoom(room),
  });
  for (const ws of room.sockets.values()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function finishRoom(room: ServerRoom, reason: string) {
  room.status = 'finished';
  room.endedAt = Date.now();
  room.winnerReason = reason;

  const sorted = [...room.players.values()].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.slotsFound - a.slotsFound;
  });

  if (
    sorted.length >= 2 &&
    sorted[0].score === sorted[1].score &&
    sorted[0].slotsFound === sorted[1].slotsFound
  ) {
    room.winnerId = 'draw';
  } else {
    room.winnerId = sorted[0]?.id ?? null;
  }
  broadcastRoom(room);
  broadcastPresence();
}

function advanceRoomTurn(room: ServerRoom) {
  if (room.status !== 'playing' || !room.question) return;

  if (room.revealed.size >= room.question.answers.length) {
    finishRoom(room, 'All 10 answers revealed!');
    return;
  }

  const activePlayers = room.playerOrder
    .map((id) => room.players.get(id))
    .filter((p): p is RoomPlayer => p !== undefined && !p.eliminated);

  if (activePlayers.length === 0) {
    finishRoom(room, 'All players struck out.');
    return;
  }

  if (room.players.size >= 2 && activePlayers.length === 1) {
    const survivor = activePlayers[0];
    const highestOther = Math.max(
      ...[...room.players.values()].filter((p) => p.id !== survivor.id).map((p) => p.score),
    );
    if (survivor.score >= highestOther) {
      finishRoom(room, `${survivor.name} wins — opponent struck out!`);
      return;
    }
  }

  let attempts = 0;
  do {
    room.currentTurnIdx = (room.currentTurnIdx + 1) % room.playerOrder.length;
    attempts++;
    const nextId = room.playerOrder[room.currentTurnIdx];
    const nextPlayer = room.players.get(nextId);
    if (nextPlayer && !nextPlayer.eliminated) break;
  } while (attempts <= room.playerOrder.length);

  broadcastRoom(room);
}

async function startRoomMatch(room: ServerRoom) {
  room.status = 'generating';
  room.errorMessage = null;
  room.revealed.clear();
  room.hintsUsedRanks.clear();
  room.feed = [];
  room.winnerId = null;
  room.winnerReason = null;
  room.endedAt = null;
  for (const p of room.players.values()) {
    p.score = 0;
    p.strikes = 0;
    p.maxStrikes = room.maxStrikes;
    p.slotsFound = 0;
    p.guessesMade = 0;
    p.correctGuesses = 0;
    p.eliminated = false;
  }
  broadcastRoom(room);
  broadcastPresence();

  try {
    const preferredCat = parsePoolCategory(room.category);
    const question = await getNextBoard(preferredCat);
    room.question = question;
    room.category = question.category;
    room.status = 'playing';
    room.startedAt = Date.now();
    room.currentTurnIdx = 0;
    broadcastRoom(room);
    broadcastPresence();
  } catch (err) {
    room.status = 'waiting';
    room.errorMessage = err instanceof Error ? err.message : 'Failed to load trivia board.';
    broadcastRoom(room);
    broadcastPresence();
  }
}

function createRoomWithHost(host: ConnectedClient, inviteId: string | null): ServerRoom {
  const roomId = crypto.randomBytes(6).toString('hex');
  const room: ServerRoom = {
    id: roomId,
    inviteId,
    status: 'waiting',
    category: 'mixed',
    difficulty: 'tactician',
    maxStrikes: 3,
    players: new Map([
      [
        host.playerId,
        {
          id: host.playerId,
          name: host.playerName,
          score: 0,
          strikes: 0,
          maxStrikes: 3,
          slotsFound: 0,
          guessesMade: 0,
          correctGuesses: 0,
          eliminated: false,
          connected: true,
          isHost: true,
        },
      ],
    ]),
    playerOrder: [host.playerId],
    currentTurnIdx: 0,
    question: null,
    revealed: new Map(),
    hintsUsedRanks: new Set(),
    feed: [],
    winnerId: null,
    winnerReason: null,
    startedAt: null,
    endedAt: null,
    errorMessage: null,
    sockets: new Map([[host.playerId, host.ws]]),
  };
  rooms.set(roomId, room);
  if (inviteId) inviteToRoom.set(inviteId, roomId);
  host.roomId = roomId;
  return room;
}

function removePlayerFromQueue(playerId: string) {
  randomQueue = randomQueue.filter((id) => id !== playerId);
}

function leaveCurrentRoom(client: ConnectedClient) {
  const roomId = client.roomId;
  if (!roomId) return;
  client.roomId = null;
  const room = rooms.get(roomId);
  if (!room) return;

  room.sockets.delete(client.playerId);
  const p = room.players.get(client.playerId);
  if (room.status === 'waiting') {
    room.players.delete(client.playerId);
    room.playerOrder = room.playerOrder.filter((id) => id !== client.playerId);
    if (p?.isHost && room.playerOrder.length > 0) {
      const nextHost = room.players.get(room.playerOrder[0]);
      if (nextHost) nextHost.isHost = true;
    }
  } else if (p) {
    p.connected = false;
  }

  if (room.sockets.size === 0) {
    if (room.inviteId) inviteToRoom.delete(room.inviteId);
    rooms.delete(room.id);
  } else {
    broadcastRoom(room);
  }
}

async function tryPairRandomQueue() {
  randomQueue = randomQueue.filter((id) => {
    const c = clients.get(id);
    return Boolean(c && c.ws.readyState === WebSocket.OPEN && !c.roomId);
  });

  while (randomQueue.length >= 2) {
    const p1Id = randomQueue.shift()!;
    const p2Id = randomQueue.shift()!;
    const c1 = clients.get(p1Id);
    const c2 = clients.get(p2Id);
    if (!c1 || !c2) continue;

    const room = createRoomWithHost(c1, null);
    room.players.set(c2.playerId, {
      id: c2.playerId,
      name: c2.playerName,
      score: 0,
      strikes: 0,
      maxStrikes: 3,
      slotsFound: 0,
      guessesMade: 0,
      correctGuesses: 0,
      eliminated: false,
      connected: true,
      isHost: false,
    });
    room.playerOrder.push(c2.playerId);
    room.sockets.set(c2.playerId, c2.ws);
    c2.roomId = room.id;

    c1.ws.send(JSON.stringify({ type: 'room:joined', state: publicRoom(room) }));
    c2.ws.send(JSON.stringify({ type: 'room:joined', state: publicRoom(room) }));
    await startRoomMatch(room);
  }
  broadcastPresence();
}

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      queuedBoards: totalQueuedBoards(),
      queuesByCategory: {
        'world-cup': categoryQueues['world-cup'].length,
        'champions-league': categoryQueues['champions-league'].length,
        'top-5-leagues': categoryQueues['top-5-leagues'].length,
      },
      inFlight: queueRefillInFlight,
      queueError: lastRefillError ? lastRefillError.slice(0, 120) : null,
      time: new Date().toISOString(),
    });
  });

  app.get('/api/daily/info', async (_req, res) => {
    const dateKey = todayUtcKey();
    try {
      const q = await getDailyQuestion(dateKey);
      res.json({
        dateKey,
        title: q.title,
        subtitle: q.subtitle,
        category: q.category,
        statLabel: q.statLabel,
        difficulty: q.difficulty,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Could not load today’s daily challenge.',
      });
    }
  });

  app.post('/api/session/start', async (req, res) => {
    try {
      const mode = req.body?.mode === 'daily' ? 'daily' : 'solo';
      const requestedCategory = parsePoolCategory(req.body?.category);
      const question =
        mode === 'daily'
          ? await getDailyQuestion(todayUtcKey())
          : await getNextBoard(requestedCategory);

      const sessionId = crypto.randomBytes(10).toString('hex');
      const session: SoloSession = {
        id: sessionId,
        mode,
        status: 'playing',
        question,
        revealed: new Map(),
        hintsUsedRanks: new Set(),
        playerScore: 0,
        playerStrikes: 0,
        maxStrikes: 3,
        playerGuesses: 0,
        playerCorrect: 0,
        playerSlotsFound: 0,
        outcome: null,
        outcomeReason: null,
        feed: [],
        startedAt: Date.now(),
        endedAt: null,
        reviveUsed: false,
      };
      soloSessions.set(sessionId, session);
      res.json(snapshotSolo(session));
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to generate trivia question.',
      });
    }
  });

  app.post('/api/session/:id/guess', (req, res) => {
    const session = soloSessions.get(req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Session not found or expired.' });
      return;
    }
    if (session.status !== 'playing') {
      res.json(snapshotSolo(session));
      return;
    }

    const rawGuess = typeof req.body?.guess === 'string' ? req.body.guess.trim().slice(0, 60) : '';
    if (rawGuess.length < 2) {
      res.status(400).json({ error: 'Enter at least 2 characters.' });
      return;
    }

    const revealedRanks = new Set(session.revealed.keys());
    const { match, alreadyFound } = findMatchingAnswer(
      rawGuess,
      session.question.answers,
      revealedRanks,
    );

    if (alreadyFound) {
      res.json({
        snapshot: snapshotSolo(session),
        duplicate: true,
        message: `${alreadyFound.name} is already on the board (#${alreadyFound.rank}). Try another!`,
      });
      return;
    }

    session.playerGuesses += 1;

    if (match) {
      const pts = rankPoints(match.rank);
      session.revealed.set(match.rank, { foundById: 'player', foundByName: 'You' });
      session.playerScore += pts;
      session.playerCorrect += 1;
      session.playerSlotsFound += 1;
      session.feed.push({
        id: crypto.randomBytes(4).toString('hex'),
        actorId: 'player',
        actorName: 'You',
        guess: rawGuess,
        correct: true,
        rank: match.rank,
        matchedName: match.name,
        pointsAwarded: pts,
        timestamp: Date.now(),
      });
    } else {
      session.playerStrikes += 1;
      session.feed.push({
        id: crypto.randomBytes(4).toString('hex'),
        actorId: 'player',
        actorName: 'You',
        guess: rawGuess,
        correct: false,
        timestamp: Date.now(),
      });
    }

    finalizeSoloIfDone(session);

    res.json({
      snapshot: snapshotSolo(session),
      correct: Boolean(match),
      rank: match?.rank,
      matchedName: match?.name,
    });
  });

  app.post('/api/session/:id/hint', (req, res) => {
    const session = soloSessions.get(req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (session.status !== 'playing') {
      res.json(snapshotSolo(session));
      return;
    }
    if (session.hintsUsedRanks.size >= MAX_HINTS_PER_GAME) {
      res.status(400).json({ error: `Limit reached: you can only use ${MAX_HINTS_PER_GAME} hints per game.` });
      return;
    }
    const unrevealed = session.question.answers.filter(
      (a) => !session.revealed.has(a.rank) && !session.hintsUsedRanks.has(a.rank),
    );
    if (unrevealed.length === 0) {
      res.json(snapshotSolo(session));
      return;
    }
    const target = unrevealed[Math.floor(Math.random() * unrevealed.length)];
    const paidWithCoins = req.body?.paidWithCoins === true;
    const penalty = paidWithCoins ? 0 : hintPenalty(target.rank);
    session.hintsUsedRanks.add(target.rank);
    if (penalty > 0) {
      session.playerScore = Math.max(0, session.playerScore - penalty);
    }
    session.feed.push({
      id: crypto.randomBytes(4).toString('hex'),
      actorId: 'system',
      actorName: paidWithCoins ? 'Coin Hint' : 'Hint',
      guess: `Clue revealed for #${target.rank}`,
      correct: true,
      note: target.hint,
      pointsAwarded: -penalty,
      timestamp: Date.now(),
    });
    res.json(snapshotSolo(session));
  });

  app.post('/api/session/:id/revive', (req, res) => {
    const session = soloSessions.get(req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (session.mode !== 'solo') {
      res.status(400).json({ error: 'Extra Life is only available in Solo mode.' });
      return;
    }
    if (session.reviveUsed) {
      res.status(400).json({ error: 'Extra Life already used in this match.' });
      return;
    }
    if (session.playerStrikes < session.maxStrikes) {
      res.status(400).json({ error: 'Extra Life can only be used after striking out.' });
      return;
    }
    if (session.revealed.size >= session.question.answers.length) {
      res.status(400).json({ error: 'Board is already complete.' });
      return;
    }
    session.reviveUsed = true;
    session.maxStrikes += 1;
    session.status = 'playing';
    session.outcome = null;
    session.outcomeReason = null;
    session.endedAt = null;
    session.feed.push({
      id: crypto.randomBytes(4).toString('hex'),
      actorId: 'system',
      actorName: 'Extra Life',
      guess: '+1 Strike granted',
      correct: true,
      note: 'Revived with 30 coins — keep chasing the Top 10!',
      pointsAwarded: 0,
      timestamp: Date.now(),
    });
    res.json(snapshotSolo(session));
  });

  app.post('/api/session/:id/forfeit', (req, res) => {
    const session = soloSessions.get(req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (session.status === 'playing') {
      session.status = 'finished';
      session.endedAt = Date.now();
      session.outcome = 'loss';
      session.outcomeReason = 'Full time called early.';
    }
    res.json(snapshotSolo(session));
  });

  // ---- Coin Store & TinyPesa M-Pesa Express (STK Push) Routes ----
  app.get('/api/coins/packs', (_req, res) => {
    res.json({
      checkoutEnabled: Boolean(getConfiguredTinyPesa()),
      currency: 'KES',
      packs: COIN_PACKS,
    });
  });

  app.post('/api/coins/tinypesa/initiate', async (req, res) => {
    const cfg = getConfiguredTinyPesa();
    if (!cfg) {
      res.status(503).json({
        error:
          'M-Pesa checkout is not connected yet. Add TINYPESA_API_KEY and TINYPESA_USERNAME in Secrets to enable STK Push.',
      });
      return;
    }

    const packId = typeof req.body?.packId === 'string' ? req.body.packId.trim() : '';
    const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';

    const pack = COIN_PACKS.find((p) => p.id === packId);
    if (!pack) {
      res.status(400).json({ error: 'Invalid coin pack selected.' });
      return;
    }
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(userId)) {
      res.status(401).json({ error: 'You must be signed in to buy coins.' });
      return;
    }
    const msisdn = normalizeKenyanMsisdn(rawPhone);
    if (!msisdn) {
      res.status(400).json({
        error: 'Enter a valid Kenyan M-Pesa number (e.g. 0712 345 678 or 254712345678).',
      });
      return;
    }

    const accountNo = `KB${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

    try {
      const tpRes = await tinypesaRequest({
        method: 'POST',
        path: `/api/v1/express/initialize/?username=${encodeURIComponent(cfg.username)}`,
        apiKey: cfg.apiKey,
        body: JSON.stringify({
          amount: pack.priceKes,
          msisdn,
          account_no: accountNo,
        }),
      });
      let data: {
        success?: boolean;
        request_id?: string;
        message?: string;
        error?: string;
      } = {};
      try {
        data = JSON.parse(tpRes.text || '{}');
      } catch {
        data = {};
      }
      if (tpRes.status < 200 || tpRes.status >= 300 || !data.success || !data.request_id) {
        const msg = data.message || data.error || 'TinyPesa could not send the M-Pesa prompt.';
        console.warn(`TinyPesa initiate failed (HTTP ${tpRes.status}): ${msg}`);
        res.status(tpRes.status === 401 ? 401 : 502).json({
          error:
            tpRes.status === 401
              ? `${msg} — check that TINYPESA_USERNAME is the short-link slug (not your email) and TINYPESA_API_KEY is that link's API key.`
              : msg,
        });
        return;
      }

      pendingTinyPesaPayments.set(accountNo, {
        accountNo,
        requestId: String(data.request_id),
        merchantRequestId: null,
        checkoutRequestId: null,
        userId,
        packId: pack.id,
        packName: pack.name,
        coins: pack.coins,
        amountKes: pack.priceKes,
        msisdn,
        status: 'pending',
        receipt: null,
        failReason: null,
        credited: false,
        createdAt: Date.now(),
      });

      res.json({
        ok: true,
        accountNo,
        requestId: String(data.request_id),
        amountKes: pack.priceKes,
        coins: pack.coins,
        packName: pack.name,
        msisdn,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Could not reach TinyPesa.',
      });
    }
  });

  // TinyPesa Webhook Callback (configure this URL on your TinyPesa link dashboard)
  app.post('/api/coins/tinypesa/callback', (req, res) => {
    try {
      const stk = req.body?.Body?.stkCallback;
      if (!stk) {
        res.status(200).json({ received: true });
        return;
      }
      const checkoutId = typeof stk.CheckoutRequestID === 'string' ? stk.CheckoutRequestID : '';
      const merchantId = typeof stk.MerchantRequestID === 'string' ? stk.MerchantRequestID : '';
      const externalRef =
        typeof stk.ExternalReference === 'string'
          ? stk.ExternalReference
          : typeof req.body?.external_reference === 'string'
            ? req.body.external_reference
            : '';

      let pending: PendingTinyPesaPayment | undefined;
      if (externalRef) pending = pendingTinyPesaPayments.get(externalRef);
      if (!pending && (checkoutId || merchantId)) {
        for (const p of pendingTinyPesaPayments.values()) {
          if (
            (checkoutId && (p.checkoutRequestId === checkoutId || p.requestId === checkoutId)) ||
            (merchantId && p.merchantRequestId === merchantId)
          ) {
            pending = p;
            break;
          }
        }
      }

      if (pending && pending.status === 'pending') {
        const resultCode = Number(stk.ResultCode);
        if (resultCode === 0) {
          const items = Array.isArray(stk.CallbackMetadata?.Item) ? stk.CallbackMetadata.Item : [];
          const amountItem = items.find((i: { Name?: string }) => i?.Name === 'Amount');
          const receiptItem = items.find((i: { Name?: string }) => i?.Name === 'MpesaReceiptNumber');
          const paidAmount = Number(amountItem?.Value ?? 0);
          if (paidAmount >= pending.amountKes) {
            pending.status = 'paid';
            pending.receipt = receiptItem?.Value ? String(receiptItem.Value) : null;
          }
        } else {
          pending.status = 'failed';
          pending.failReason =
            typeof stk.ResultDesc === 'string' ? stk.ResultDesc : 'Payment was canceled.';
        }
      }
    } catch (err) {
      console.error('TinyPesa callback error:', err);
    }
    res.status(200).json({ received: true });
  });

  // Authoritative status poll: checks webhook result AND TinyPesa get_status API directly
  app.post('/api/coins/tinypesa/status', async (req, res) => {
    const accountNo = typeof req.body?.accountNo === 'string' ? req.body.accountNo.trim() : '';
    const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';

    if (!/^KB[A-F0-9]{12}$/.test(accountNo) || !/^[a-zA-Z0-9_-]{1,128}$/.test(userId)) {
      res.status(400).json({ error: 'Invalid payment reference.' });
      return;
    }

    const pending = pendingTinyPesaPayments.get(accountNo);
    if (!pending) {
      res.status(404).json({ error: 'Payment session not found or expired.' });
      return;
    }
    if (pending.userId !== userId) {
      res.status(403).json({ error: 'This payment does not belong to your account.' });
      return;
    }
    if (pending.credited) {
      res.json({ status: 'already_credited' });
      return;
    }

    // Check directly against TinyPesa get_status API if webhook hasn't already confirmed payment
    if (pending.status === 'pending') {
      const cfg = getConfiguredTinyPesa();
      if (cfg) {
        try {
          const stRes = await tinypesaRequest({
            method: 'GET',
            path: `/api/v1/express/get_status/${encodeURIComponent(accountNo)}/?username=${encodeURIComponent(cfg.username)}`,
            apiKey: cfg.apiKey,
          });
          const rawText = stRes.text;
          if (stRes.status >= 200 && stRes.status < 300 && rawText.trim()) {
            const st = JSON.parse(rawText) as {
              is_complete?: boolean;
              amount?: string | number;
              ref_no?: string;
              merchant_request_id?: string;
              checkout_request_id?: string;
            };
            if (st.merchant_request_id) pending.merchantRequestId = st.merchant_request_id;
            if (st.checkout_request_id) pending.checkoutRequestId = st.checkout_request_id;
            if (st.is_complete === true && Number(st.amount ?? 0) >= pending.amountKes) {
              pending.status = 'paid';
              pending.receipt = st.ref_no ? String(st.ref_no) : pending.receipt;
            }
          }
        } catch (err) {
          console.error('TinyPesa get_status check failed:', err);
        }
      }
    }

    if (pending.status === 'paid') {
      pending.credited = true;
      res.json({
        status: 'paid',
        accountNo: pending.accountNo,
        coins: pending.coins,
        packName: pending.packName,
        receipt: pending.receipt || pending.accountNo,
      });
      return;
    }
    if (pending.status === 'failed') {
      res.json({
        status: 'failed',
        reason: pending.failReason || 'M-Pesa payment was canceled or declined.',
      });
      return;
    }
    res.json({ status: 'pending' });
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let client: ConnectedClient | null = null;

    ws.on('message', async (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'presence:register') {
        const playerId =
          typeof msg.playerId === 'string' && msg.playerId.trim()
            ? msg.playerId.trim().slice(0, 64)
            : '';
        const playerName = sanitizeName(msg.playerName, 'Player');
        if (!playerId) return;

        // Clean up older stale socket for same user
        const prev = clients.get(playerId);
        if (prev && prev.ws !== ws) {
          removePlayerFromQueue(playerId);
        }

        client = { ws, playerId, playerName, roomId: null };
        clients.set(playerId, client);
        broadcastPresence();
        return;
      }

      if (!client) return;

      if (type === 'queue:join') {
        leaveCurrentRoom(client);
        removePlayerFromQueue(client.playerId);
        randomQueue.push(client.playerId);
        ws.send(JSON.stringify({ type: 'queue:status', searching: true, queueCount: randomQueue.length }));
        await tryPairRandomQueue();
        return;
      }

      if (type === 'queue:leave') {
        removePlayerFromQueue(client.playerId);
        ws.send(JSON.stringify({ type: 'queue:status', searching: false, queueCount: randomQueue.length }));
        broadcastPresence();
        return;
      }

      if (type === 'invite:send') {
        const targetId = String(msg.targetPlayerId || '').trim();
        const target = clients.get(targetId);
        if (!target || target.playerId === client.playerId) {
          ws.send(JSON.stringify({ type: 'room:error', message: 'That friend is currently offline.' }));
          return;
        }
        if (target.roomId && rooms.get(target.roomId)?.status === 'playing') {
          ws.send(JSON.stringify({ type: 'room:error', message: `${target.playerName} is currently in a match.` }));
          return;
        }
        leaveCurrentRoom(client);
        removePlayerFromQueue(client.playerId);
        const requestedCategory = parsePoolCategory(msg.category);
        const inviteId = crypto.randomBytes(10).toString('hex');
        const room = createRoomWithHost(client, inviteId);
        room.category = requestedCategory ?? 'mixed';
        ws.send(JSON.stringify({ type: 'room:joined', state: publicRoom(room) }));
        target.ws.send(
          JSON.stringify({
            type: 'invite:received',
            invite: {
              inviteId,
              fromId: client.playerId,
              fromName: client.playerName,
              category: room.category,
            },
          }),
        );
        broadcastPresence();
        return;
      }

      if (type === 'invite:decline') {
        const inviteId = String(msg.inviteId || '').trim();
        const roomId = inviteToRoom.get(inviteId);
        const room = roomId ? rooms.get(roomId) : null;
        if (room && room.status === 'waiting') {
          const declinedBy = client.playerName;
          for (const [hostId, hostWs] of room.sockets.entries()) {
            const hostClient = clients.get(hostId);
            if (hostClient && hostClient.roomId === room.id) {
              hostClient.roomId = null;
            }
            if (hostWs.readyState === WebSocket.OPEN) {
              hostWs.send(
                JSON.stringify({
                  type: 'invite:declined',
                  message: `${declinedBy} declined your challenge.`,
                }),
              );
            }
          }
          inviteToRoom.delete(inviteId);
          rooms.delete(room.id);
          broadcastPresence();
        }
        return;
      }

      if (type === 'invite:accept') {
        const inviteId = String(msg.inviteId || '').trim();
        const roomId = inviteToRoom.get(inviteId);
        const room = roomId ? rooms.get(roomId) : null;
        if (!room || room.status !== 'waiting') {
          ws.send(
            JSON.stringify({ type: 'room:error', message: 'This invite has expired or already started.' }),
          );
          return;
        }
        if (room.players.size >= 4) {
          ws.send(JSON.stringify({ type: 'room:error', message: 'This match is already full.' }));
          return;
        }

        leaveCurrentRoom(client);
        removePlayerFromQueue(client.playerId);
        room.players.set(client.playerId, {
          id: client.playerId,
          name: client.playerName,
          score: 0,
          strikes: 0,
          maxStrikes: room.maxStrikes,
          slotsFound: 0,
          guessesMade: 0,
          correctGuesses: 0,
          eliminated: false,
          connected: true,
          isHost: false,
        });
        if (!room.playerOrder.includes(client.playerId)) {
          room.playerOrder.push(client.playerId);
        }
        room.sockets.set(client.playerId, client.ws);
        client.roomId = room.id;

        ws.send(JSON.stringify({ type: 'room:joined', state: publicRoom(room) }));
        // Auto-start immediately when the invited friend joins a 2-player duel!
        if (room.players.size >= 2) {
          await startRoomMatch(room);
        } else {
          broadcastRoom(room);
        }
        broadcastPresence();
        return;
      }

      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      if (!room) return;
      const player = room.players.get(client.playerId);
      if (!player) return;

      if (type === 'room:rematch' && (room.status === 'finished' || (player.isHost && room.status === 'waiting'))) {
        await startRoomMatch(room);
        return;
      }

      if (type === 'room:guess' && room.status === 'playing' && room.question) {
        const currentTurnId = room.playerOrder[room.currentTurnIdx % room.playerOrder.length];
        if (currentTurnId !== client.playerId || player.eliminated) {
          ws.send(JSON.stringify({ type: 'room:error', message: 'Wait for your turn.' }));
          return;
        }
        const rawGuess = typeof msg.guess === 'string' ? msg.guess.trim().slice(0, 60) : '';
        if (rawGuess.length < 2) return;

        const revealedRanks = new Set(room.revealed.keys());
        const { match, alreadyFound } = findMatchingAnswer(
          rawGuess,
          room.question.answers,
          revealedRanks,
        );

        if (alreadyFound) {
          ws.send(
            JSON.stringify({
              type: 'room:notice',
              message: `${alreadyFound.name} is already revealed at #${alreadyFound.rank}.`,
            }),
          );
          return;
        }

        player.guessesMade += 1;
        if (match) {
          const pts = rankPoints(match.rank);
          room.revealed.set(match.rank, { foundById: player.id, foundByName: player.name });
          player.score += pts;
          player.slotsFound += 1;
          player.correctGuesses += 1;
          room.feed.push({
            id: crypto.randomBytes(4).toString('hex'),
            actorId: player.id,
            actorName: player.name,
            guess: rawGuess,
            correct: true,
            rank: match.rank,
            matchedName: match.name,
            pointsAwarded: pts,
            timestamp: Date.now(),
          });
        } else {
          player.strikes += 1;
          if (player.strikes >= player.maxStrikes) {
            player.eliminated = true;
          }
          room.feed.push({
            id: crypto.randomBytes(4).toString('hex'),
            actorId: player.id,
            actorName: player.name,
            guess: rawGuess,
            correct: false,
            note: player.eliminated ? `${player.name} is eliminated!` : undefined,
            timestamp: Date.now(),
          });
        }

        advanceRoomTurn(room);
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom(client);
        broadcastPresence();
      }
    });

    ws.on('close', () => {
      if (!client) return;
      removePlayerFromQueue(client.playerId);
      leaveCurrentRoom(client);
      if (clients.get(client.playerId)?.ws === ws) {
        clients.delete(client.playerId);
      }
      broadcastPresence();
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Knows Ball server listening on http://localhost:${PORT}`);
    triggerQueueRefill();
    void getDailyQuestion(todayUtcKey()).catch(() => {});
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start Knows Ball server:', err);
  process.exit(1);
});
