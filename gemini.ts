import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import type { TenableAnswerFull, TenableQuestionFull, TriviaCategory } from '../src/types/game.ts';

const CATEGORY_BRIEFS: Record<Exclude<TriviaCategory, 'mixed'>, string> = {
  'world-cup': 'FIFA World Cup history (men’s 1930–2026, including the 2026 tournament)',
  'champions-league': 'UEFA Champions League / European Cup history (1955–2025)',
  'top-5-leagues': 'Europe’s Top 5 leagues (Premier League, La Liga, Serie A, Bundesliga, Ligue 1)',
};

const TOPIC_INSPIRATIONS: Record<Exclude<TriviaCategory, 'mixed'>, string[]> = {
  'world-cup': [
    'All-time FIFA World Cup top goalscorers (1930–2026)',
    'Top goalscorers at the 2026 FIFA World Cup',
    'Most FIFA World Cup appearances all-time (1930–2026)',
    'Countries with the most World Cup final appearances (1930–2026)',
    'Countries with the most World Cup matches won all-time (1930–2026)',
    'Highest scoring single World Cup campaigns by a player (1930–2026)',
    'Countries with the most World Cup semifinal appearances (1930–2026)',
    'Players with the most World Cup goals in finals (1930–2026)',
    'Countries with the most World Cup titles (1930–2026)',
    'Oldest goalscorers in FIFA World Cup history (1930–2026)',
    'Players with the most World Cup assists since 1966 (through 2026)',
    'Youngest goalscorers in FIFA World Cup history (1930–2026)',
    'Goalkeepers with the most World Cup clean sheets (1930–2026)',
    'Players who played in the most FIFA World Cup tournaments (1930–2026)',
    'Countries with the most World Cup goals scored all-time (1930–2026)',
  ],
  'champions-league': [
    'All-time UEFA Champions League top goalscorers',
    'Most UEFA Champions League appearances all-time',
    'All-time UEFA Champions League top assist providers',
    'Clubs with the most UEFA Champions League / European Cup titles',
    'Players with the most UEFA Champions League hat-tricks',
    'Clubs with the most European Cup / Champions League final appearances',
    'Youngest goalscorers in UEFA Champions League history',
    'Managers with the most UEFA Champions League wins',
    'Goalkeepers with the most Champions League clean sheets',
    'Top scoring midfielders in Champions League history',
    'Players with the most Champions League knockout stage goals',
    'Most UEFA Champions League goals in a single season',
    'Players with the most UEFA Champions League titles',
    'Clubs with the most UEFA Champions League matches won all-time',
  ],
  'top-5-leagues': [
    'All-time Premier League top goalscorers',
    'All-time La Liga top goalscorers',
    'All-time Serie A top goalscorers',
    'All-time Bundesliga top goalscorers',
    'All-time Ligue 1 top goalscorers',
    'Most Premier League appearances all-time',
    'Most La Liga appearances all-time',
    'Most Serie A appearances all-time',
    'Premier League all-time top assist providers',
    'Clubs with the most Serie A titles',
    'Clubs with the most La Liga titles',
    'Clubs with the most Premier League titles',
    'Clubs with the most Bundesliga titles',
    'Clubs with the most Ligue 1 titles',
  ],
};

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function pickRandomPoolCategory(): Exclude<TriviaCategory, 'mixed'> {
  const pool: Exclude<TriviaCategory, 'mixed'>[] = [
    'world-cup',
    'champions-league',
    'top-5-leagues',
  ];
  return pickRandom(pool);
}

function parsePipeBoard(
  rawText: string,
  category: Exclude<TriviaCategory, 'mixed'>,
  dateKey?: string,
): TenableQuestionFull {
  const lines = rawText
    .replace(/```[a-z]*\n?/gi, '')
    .replace(/```/g, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let title = '';
  let subtitle = '';
  let statLabel = 'Stat';
  const answers: TenableAnswerFull[] = [];

  for (const line of lines) {
    if (line.toUpperCase().startsWith('TITLE:')) {
      title = line.slice(6).trim();
    } else if (line.toUpperCase().startsWith('SUB:')) {
      subtitle = line.slice(4).trim();
    } else if (line.toUpperCase().startsWith('UNIT:')) {
      statLabel = line.slice(5).trim();
    } else if (/^\d{1,2}\s*\|/.test(line)) {
      const parts = line.split('|').map((p) => p.trim());
      if (parts.length < 3) continue;
      const name = parts[1];
      const statValue = parts[2];
      const detail = parts[3] || '';
      const hint = parts[4] || '';
      const aliases = parts[5]
        ? parts[5]
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean)
            .slice(0, 5)
        : [];
      if (!name) continue;
      answers.push({
        rank: answers.length + 1,
        name,
        aliases,
        statValue,
        detail: detail.slice(0, 80),
        hint: hint.slice(0, 100),
      });
    }
  }

  if (answers.length < 10) {
    throw new Error(`Incomplete trivia board received (${answers.length}/10 rows).`);
  }

  return {
    id: crypto.randomBytes(6).toString('hex'),
    title: (title || 'Top 10 Football Challenge').slice(0, 160),
    subtitle: (subtitle || CATEGORY_BRIEFS[category]).slice(0, 160),
    category,
    statLabel: (statLabel || 'Stat').slice(0, 24),
    difficulty: 'tactician',
    ...(dateKey ? { dateKey } : {}),
    answers: answers.slice(0, 10).map((a, idx) => ({ ...a, rank: idx + 1 })),
  };
}

export async function generateTenableQuestion(options?: {
  category?: Exclude<TriviaCategory, 'mixed'>;
  dateKey?: string;
  avoidTitles?: string[];
}): Promise<TenableQuestionFull> {
  const ai = getClient();
  const category = options?.category ?? pickRandomPoolCategory();
  const dateKey = options?.dateKey;
  const avoidTitles = options?.avoidTitles ?? [];

  const topicLine = dateKey
    ? `Daily Global Challenge (${dateKey}) from ${CATEGORY_BRIEFS[category]}. Choose an iconic, undisputed Top 10 football record.`
    : `Topic: ${pickRandom(TOPIC_INSPIRATIONS[category])} (from ${CATEGORY_BRIEFS[category]}).`;

  const avoidLine =
    avoidTitles.length > 0 ? `Avoid repeating: ${avoidTitles.slice(-10).join('; ')}.` : '';

  const isWorldCup = category === 'world-cup';
  const prompt = [
    `Return ONE factually accurate football Tenable Top 10 trivia board in exact pipe-delimited plain text (NO markdown, NO code fences, NO extra commentary):`,
    topicLine,
    `Strictly keep the board within: ${CATEGORY_BRIEFS[category]}. Do not mix in stats from other competitions.`,
    avoidLine,
    `Exact output format:`,
    `TITLE: Crisp Top 10 title`,
    `SUB: Short scope note`,
    `UNIT: Metric unit (e.g. Goals, Apps, Titles)`,
    `1|Canonical Name|Stat|Short detail (max 42 chars)|Short non-spoiler clue (max 58 chars)|alias1,alias2`,
    `...through rank 10 (highest/best at 1, 10th at 10).`,
    isWorldCup
      ? `Use verified real FIFA World Cup stats through the completed 2026 tournament (include 2026 results and player totals).`
      : `Use accurate real football stats through 2025.`,
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: prompt,
    system_instruction:
      'You are an accurate football historian outputting compact pipe-delimited Tenable Top 10 quiz boards. Output only the requested header lines and 10 numbered rows.',
    generation_config: {
      thinking_level: 'minimal',
    },
    store: false,
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response while generating the trivia board.');
  }

  return parsePipeBoard(rawText, category, dateKey);
}
