const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
  'from', 'up', 'about', 'into', 'over', 'after', 'is', 'was', 'are', 'were', 'be', 'been',
  'it', 'its', 'this', 'that', 'these', 'those', 'my', 'your', 'our', 'their', 'i', 'me',
  'lost', 'found', 'item', 'thing', 'object', 'near', 'around', 'inside', 'outside', 'left',
  'dropped', 'misplaced', 'picked', 'looks', 'like', 'very', 'some', 'has', 'have', 'had',
]);

function stemToken(token: string): string {
  if (token.length <= 3) return token;
  if (token.endsWith('ies') && token.length > 4) return token.slice(0, -3) + 'y';
  if (token.endsWith('ing') && token.length > 5) return token.slice(0, -3);
  if (token.endsWith('ed') && token.length > 4) return token.slice(0, -2);
  if (token.endsWith('es') && token.length > 4) return token.slice(0, -2);
  if (token.endsWith('s') && !token.endsWith('ss') && token.length > 3) return token.slice(0, -1);
  return token;
}

export function tokenizeText(text: string): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t))
    .map(stemToken);
}

/**
 * Computes TF-IDF cosine similarity between queryText and each document in corpusTexts.
 * Returns an array of scores in [0, 1] aligned with corpusTexts.
 */
export function computeTfIdfCosineBatch(queryText: string, corpusTexts: string[]): number[] {
  if (corpusTexts.length === 0) return [];

  const queryTokens = tokenizeText(queryText);
  if (queryTokens.length === 0) return corpusTexts.map(() => 0);

  const docTokenLists = corpusTexts.map((txt) => tokenizeText(txt));
  const allDocs = [queryTokens, ...docTokenLists];
  const numDocs = allDocs.length;

  // Document frequency across query + candidate docs
  const df = new Map<string, number>();
  for (const tokens of allDocs) {
    const unique = new Set(tokens);
    for (const term of unique) {
      df.set(term, (df.get(term) || 0) + 1);
    }
  }

  const buildTfIdfVector = (tokens: string[]): Map<string, number> => {
    const tf = new Map<string, number>();
    for (const t of tokens) {
      tf.set(t, (tf.get(t) || 0) + 1);
    }
    const vec = new Map<string, number>();
    const len = tokens.length || 1;
    for (const [term, count] of tf.entries()) {
      const termFreq = count / len;
      const docFreq = df.get(term) || 1;
      // Smooth IDF so shared terms across small candidate sets retain positive weight
      const idf = Math.log((numDocs + 1) / (docFreq + 0.5)) + 1;
      vec.set(term, termFreq * idf);
    }
    return vec;
  };

  const queryVec = buildTfIdfVector(queryTokens);

  const cosine = (a: Map<string, number>, b: Map<string, number>): number => {
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (const val of a.values()) normA += val * val;
    for (const val of b.values()) normB += val * val;
    if (normA === 0 || normB === 0) return 0;

    for (const [term, valA] of a.entries()) {
      const valB = b.get(term);
      if (valB !== undefined) {
        dot += valA * valB;
      }
    }
    return Math.min(1, Math.max(0, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
  };

  return docTokenLists.map((tokens) => {
    if (tokens.length === 0) return 0;
    const docVec = buildTfIdfVector(tokens);
    return cosine(queryVec, docVec);
  });
}

export function computeTokenJaccard(textA: string, textB: string): number {
  const setA = new Set(tokenizeText(textA));
  const setB = new Set(tokenizeText(textB));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

const COLOUR_FAMILIES: Record<string, string[]> = {
  black: ['black', 'charcoal', 'ebony', 'onyx', 'obsidian', 'dark', 'matte black', 'jet'],
  white: ['white', 'ivory', 'cream', 'off-white', 'pearl', 'snow'],
  grey: ['grey', 'gray', 'silver', 'slate', 'graphite', 'ash', 'metallic'],
  brown: ['brown', 'tan', 'khaki', 'beige', 'camel', 'chestnut', 'walnut', 'chocolate', 'leather'],
  blue: ['blue', 'navy', 'cobalt', 'royal', 'sky', 'denim', 'teal', 'cyan', 'turquoise'],
  red: ['red', 'crimson', 'maroon', 'burgundy', 'scarlet', 'wine', 'ruby'],
  green: ['green', 'olive', 'emerald', 'forest', 'sage', 'mint', 'lime'],
  yellow: ['yellow', 'gold', 'mustard', 'amber'],
  orange: ['orange', 'coral', 'peach', 'rust', 'copper'],
  purple: ['purple', 'violet', 'lavender', 'plum', 'lilac'],
  pink: ['pink', 'rose', 'magenta', 'blush'],
};

function getColourFamily(raw: string): string | null {
  const norm = raw.toLowerCase();
  for (const [family, words] of Object.entries(COLOUR_FAMILIES)) {
    if (words.some((w) => norm.includes(w))) {
      return family;
    }
  }
  return null;
}

export function computeColourSimilarity(colourA: string, colourB: string): number {
  const a = colourA.trim().toLowerCase();
  const b = colourB.trim().toLowerCase();
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.9;

  const famA = getColourFamily(a);
  const famB = getColourFamily(b);
  if (famA && famB) {
    if (famA === famB) return 0.85;
    // Adjacent neutral pairs (black/grey/brown slightly closer than black/pink)
    if (
      (famA === 'black' && famB === 'grey') ||
      (famA === 'grey' && famB === 'black')
    ) {
      return 0.45;
    }
    return 0;
  }

  return computeTokenJaccard(a, b);
}

export function computeLocationSimilarity(locA: string, locB: string): number {
  const a = locA.trim().toLowerCase();
  const b = locB.trim().toLowerCase();
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.85;
  const jaccard = computeTokenJaccard(a, b);
  return Math.min(1, jaccard * 1.15);
}

function parseApproxMinutes(timeStr?: string): number | null {
  if (!timeStr) return null;
  const trimmed = timeStr.trim().toLowerCase();
  const match24 = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    const h = Number(match24[1]);
    const m = Number(match24[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return h * 60 + m;
  }
  const match12 = trimmed.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/);
  if (match12) {
    let h = Number(match12[1]);
    const m = Number(match12[2] || 0);
    const ampm = match12[3];
    if (ampm === 'pm' && h < 12) h += 12;
    if (ampm === 'am' && h === 12) h = 0;
    return h * 60 + m;
  }
  if (trimmed.includes('morning')) return 9 * 60 + 30;
  if (trimmed.includes('afternoon')) return 14 * 60;
  if (trimmed.includes('evening')) return 18 * 60 + 30;
  if (trimmed.includes('night')) return 21 * 60;
  return null;
}

export function computeDateTimeSimilarity(
  lostDate: Date,
  foundDate: Date,
  lostTime?: string,
  foundTime?: string
): number {
  const dayMs = 24 * 60 * 60 * 1000;
  // Normalize to calendar days
  const lostDay = Math.floor(lostDate.getTime() / dayMs);
  const foundDay = Math.floor(foundDate.getTime() / dayMs);
  const diffDays = foundDay - lostDay;

  // A found report logged way before the lost date is unlikely (allow 1 day clock/timezone grace)
  if (diffDays < -1) return 0;

  let dayScore = 0;
  if (diffDays <= 0) dayScore = 1;
  else if (diffDays === 1) dayScore = 0.92;
  else if (diffDays <= 3) dayScore = 0.8;
  else if (diffDays <= 7) dayScore = 0.65;
  else if (diffDays <= 14) dayScore = 0.45;
  else if (diffDays <= 30) dayScore = 0.25;
  else dayScore = 0.1;

  if (Math.abs(diffDays) <= 1) {
    const minsA = parseApproxMinutes(lostTime);
    const minsB = parseApproxMinutes(foundTime);
    if (minsA !== null && minsB !== null) {
      const hourDiff = Math.abs(minsA - minsB) / 60;
      const timeBoost = Math.max(0, 1 - hourDiff / 12);
      return Number((0.7 * dayScore + 0.3 * timeBoost).toFixed(4));
    }
  }

  return dayScore;
}
