// Related content for an essay: which other essays, notes, links and patterns to point a reader to.
// The score rewards shared tags and keywords (rare ones count more) and a shared category. Items of the same
// series are left out: the series list on the page already shows them.
// Lead-cluster tags lift a candidate that is already related. Ties go to body-text similarity, then newest.

export type RelatedType = 'essay' | 'note' | 'link' | 'pattern';

export interface RelatedItem {
  path: string;
  type: RelatedType;
  title: string;
  date: Date;
  tags: string[];
  keywords: string[];
  category?: string;
  series?: string;
  /** Plain text of the body, as `plainText` returns it. */
  body: string;
}

export const CATEGORY_WEIGHT = 1;
export const LEAD_TAG_BOOST = 2;
// The lead-tag boost needs a topical overlap: shared tags and keywords worth this much together.
// ln(N / df) is 2 for a term on about a seventh of the items: "ai" or "testing" qualify, "web development" (about
// a third of the essays, notes and patterns) and "frontend" do not.
export const LEAD_TAG_MIN_OVERLAP = 2;
export const LIMIT = 3;

const lower = (list: string[]) => list.map((entry) => entry.trim().toLowerCase()).filter(Boolean);
const termsOf = (item: RelatedItem) => new Set(lower([...item.tags, ...item.keywords]));
const wordsOf = (text: string, stop: Set<string>) => (text.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((word) => !stop.has(word));

type Vector = { weights: Map<string, number>; norm: number };

function bodyVectors(corpus: RelatedItem[], stop: Set<string>): Map<RelatedItem, Vector> {
  const counts = corpus.map((item) => {
    const tally = new Map<string, number>();
    for (const word of wordsOf(item.body, stop)) tally.set(word, (tally.get(word) ?? 0) + 1);
    return tally;
  });
  const frequency = new Map<string, number>();
  for (const tally of counts) for (const word of tally.keys()) frequency.set(word, (frequency.get(word) ?? 0) + 1);
  const size = corpus.length;
  const vectors = new Map<RelatedItem, Vector>();
  corpus.forEach((item, index) => {
    const weights = new Map<string, number>();
    let sum = 0;
    for (const [word, count] of counts[index]) {
      const df = frequency.get(word)!;
      // A word held by one item cannot relate two items; a word held by more than half of them separates nothing.
      if (df < 2 || df > size / 2) continue;
      const weight = (1 + Math.log(count)) * Math.log(size / df);
      weights.set(word, weight);
      sum += weight * weight;
    }
    vectors.set(item, { weights, norm: Math.sqrt(sum) });
  });
  return vectors;
}

function cosine(a: Vector, b: Vector): number {
  if (a.norm === 0 || b.norm === 0) return 0;
  let dot = 0;
  for (const [word, weight] of a.weights) dot += weight * (b.weights.get(word) ?? 0);
  return dot / (a.norm * b.norm);
}

const cents = (value: number) => Math.round(value * 1e6);

/**
 * Builds the related-content function for one corpus. The returned function gives the best matches for an
 * item of that corpus, best first: at most `LIMIT`, and none that share nothing with it. `stopWords` are left
 * out when bodies are compared. A lead tag that no item carries is an error: it would silently do nothing.
 */
export function createRelated(corpus: RelatedItem[], leadTags: string[], stopWords: string[]): (current: RelatedItem) => RelatedItem[] {
  const size = corpus.length;
  const termSets = new Map(corpus.map((item) => [item, termsOf(item)] as const));
  const frequency = new Map<string, number>();
  for (const terms of termSets.values()) for (const term of terms) frequency.set(term, (frequency.get(term) ?? 0) + 1);
  const vectors = bodyVectors(corpus, new Set(lower(stopWords)));
  const lead = new Set(lower(leadTags));
  for (const tag of lead) {
    if (!corpus.some((item) => lower(item.tags).includes(tag))) throw new Error(`The lead tag "${tag}" is carried by no item; check content/about/lead-cluster.json.`);
  }

  return (current) => {
    const mine = termSets.get(current) ?? termsOf(current);
    const myVector = vectors.get(current) ?? { weights: new Map(), norm: 0 };
    const scored = corpus
      // The siblings in the essay's own series are already listed on the page, so they are not repeated here.
      .filter((candidate) => candidate !== current && candidate.path !== current.path && !(current.series && current.series === candidate.series))
      .map((candidate) => {
        let overlap = 0;
        for (const term of termSets.get(candidate) ?? termsOf(candidate)) {
          if (mine.has(term)) overlap += Math.log(size / (frequency.get(term) ?? size));
        }
        let score = overlap;
        if (current.category && current.category === candidate.category) score += CATEGORY_WEIGHT;
        if (score > 0 && overlap >= LEAD_TAG_MIN_OVERLAP && lower(candidate.tags).some((tag) => lead.has(tag))) score += LEAD_TAG_BOOST;
        const similarity = cosine(myVector, vectors.get(candidate) ?? { weights: new Map(), norm: 0 });
        return { candidate, score, similarity };
      })
      .filter((entry) => entry.score > 0);
    scored.sort(
      (a, b) =>
        cents(b.score) - cents(a.score) ||
        cents(b.similarity) - cents(a.similarity) ||
        b.candidate.date.getTime() - a.candidate.date.getTime() ||
        a.candidate.path.localeCompare(b.candidate.path),
    );
    return scored.slice(0, LIMIT).map((entry) => entry.candidate);
  };
}
