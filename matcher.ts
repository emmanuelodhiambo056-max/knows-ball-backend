import type { TenableAnswerFull } from '../src/types/game.ts';

export function normalizeText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`.]/g, '')
    .replace(/[-_]/g, ' ')
    .replace(/\b(fc|cf|sc|ac|as|afc|ssc|cd|ud|sl|fk|rc)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function isFuzzyMatch(guessNorm: string, candidateNorm: string): boolean {
  if (!guessNorm || !candidateNorm) return false;
  if (guessNorm === candidateNorm) return true;

  // Allow safe 1-char typo for strings length >= 5, 2-char typo for length >= 9
  const maxDist = candidateNorm.length >= 9 ? 2 : candidateNorm.length >= 5 ? 1 : 0;
  if (maxDist > 0 && Math.abs(guessNorm.length - candidateNorm.length) <= maxDist) {
    if (levenshtein(guessNorm, candidateNorm) <= maxDist) return true;
  }

  // Allow matching surname for multi-word player names when surname is >= 4 chars
  const parts = candidateNorm.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    const last = parts[parts.length - 1];
    if (last.length >= 4 && guessNorm === last) return true;
    if (last.length >= 6 && Math.abs(guessNorm.length - last.length) <= 1 && levenshtein(guessNorm, last) <= 1) {
      return true;
    }
    // Also match compound surnames like "de bruyne", "van dijk", "el shaarawy"
    if (parts.length >= 3) {
      const lastTwo = parts.slice(-2).join(' ');
      if (guessNorm === lastTwo) return true;
    }
  }

  return false;
}

export function findMatchingAnswer(
  guess: string,
  answers: TenableAnswerFull[],
  alreadyRevealedRanks: Set<number>,
): { match: TenableAnswerFull | null; alreadyFound: TenableAnswerFull | null } {
  const guessNorm = normalizeText(guess);
  if (guessNorm.length < 2) {
    return { match: null, alreadyFound: null };
  }

  for (const ans of answers) {
    const candidates = [ans.name, ...(ans.aliases || [])].map(normalizeText).filter(Boolean);
    const matched = candidates.some((c) => isFuzzyMatch(guessNorm, c));
    if (matched) {
      if (alreadyRevealedRanks.has(ans.rank)) {
        return { match: null, alreadyFound: ans };
      }
      return { match: ans, alreadyFound: null };
    }
  }

  return { match: null, alreadyFound: null };
}
