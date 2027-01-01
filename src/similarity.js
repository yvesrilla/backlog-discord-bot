const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'but', 'by', 'can',
  'could', 'did', 'do', 'does', 'for', 'from', 'get', 'got', 'had', 'has',
  'have', 'he', 'her', 'here', 'him', 'his', 'how', 'i', 'if', 'in', 'into',
  'is', 'it', 'its', 'just', 'like', 'make', 'me', 'more', 'my', 'no', 'not',
  'of', 'on', 'or', 'our', 'out', 'please', 'should', 'so', 'some', 'that',
  'the', 'their', 'them', 'then', 'there', 'these', 'they', 'this', 'to',
  'too', 'up', 'us', 'use', 'very', 'was', 'we', 'were', 'what', 'when',
  'where', 'which', 'who', 'why', 'will', 'with', 'would', 'you', 'your',
  'bug', 'issue', 'suggestion', 'feature', 'request', 'add', 'fix', 'broken',
  'doesnt', 'dont', 'cant', 'wont', 'error', 'problem',
]);

function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[`*_~>#]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(text) {
  const norm = normalizeText(text);
  if (!norm) return [];
  const words = norm.split(' ').filter((w) => w.length > 1 && !STOPWORDS.has(w));
  return words.length > 0 ? words : norm.split(' ').filter(Boolean);
}

function bigrams(str) {
  const clean = normalizeText(str).replace(/\s+/g, ' ');
  if (clean.length < 2) return clean ? [clean] : [];
  const result = [];
  for (let i = 0; i < clean.length - 1; i += 1) {
    result.push(clean.slice(i, i + 2));
  }
  return result;
}

function diceCoefficient(a, b) {
  const bgA = bigrams(a);
  const bgB = bigrams(b);
  if (bgA.length === 0 || bgB.length === 0) return 0;

  const counts = new Map();
  for (const gram of bgA) {
    counts.set(gram, (counts.get(gram) || 0) + 1);
  }

  let matches = 0;
  for (const gram of bgB) {
    const count = counts.get(gram) || 0;
    if (count > 0) {
      matches += 1;
      counts.set(gram, count - 1);
    }
  }

  return (2 * matches) / (bgA.length + bgB.length);
}

function jaccardSimilarity(tokensA, tokensB) {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Computes a hybrid similarity score in [0, 1] between a candidate submission
 * and an existing suggestion/bug item. Titles are weighted more heavily than descriptions.
 */
function scoreItemSimilarity(query, candidate) {
  const queryTitle = query.title || '';
  const queryBody = query.description || '';
  const candTitle = candidate.title || '';
  const candBody = candidate.description || '';

  const qTitleTokens = tokenize(queryTitle);
  const cTitleTokens = tokenize(candTitle);
  const titleJaccard = jaccardSimilarity(qTitleTokens, cTitleTokens);
  const titleDice = diceCoefficient(queryTitle, candTitle);
  const titleScore = 0.55 * titleJaccard + 0.45 * titleDice;

  const qAllTokens = tokenize(`${queryTitle} ${queryBody}`);
  const cAllTokens = tokenize(`${candTitle} ${candBody}`);
  const fullJaccard = jaccardSimilarity(qAllTokens, cAllTokens);
  const fullDice = diceCoefficient(`${queryTitle} ${queryBody}`, `${candTitle} ${candBody}`);
  const fullScore = 0.6 * fullJaccard + 0.4 * fullDice;

  const normQTitle = normalizeText(queryTitle);
  const normCTitle = normalizeText(candTitle);
  const containmentBoost =
    normQTitle.length >= 5 &&
    normCTitle.length >= 5 &&
    (normCTitle.includes(normQTitle) || normQTitle.includes(normCTitle))
      ? 0.15
      : 0;

  return Math.min(1, 0.65 * titleScore + 0.35 * fullScore + containmentBoost);
}

function findSimilarItems(query, candidates, options = {}) {
  const { threshold = 0.34, limit = 3 } = options;

  return candidates
    .map((item) => ({
      item,
      score: scoreItemSimilarity(query, item),
    }))
    .filter((entry) => entry.score >= threshold)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

module.exports = {
  normalizeText,
  tokenize,
  diceCoefficient,
  jaccardSimilarity,
  scoreItemSimilarity,
  findSimilarItems,
};
