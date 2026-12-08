// The search engine behind /search/. The build indexes with it (src/pages/api/search-index.json.ts) and the
// browser loads and queries with it, so both sides use the same options: fields, boosts and term processing.
import MiniSearch from 'minisearch';
import { stemmer } from 'stemmer';

export type SearchType = 'essay' | 'note' | 'link' | 'pattern' | 'book' | 'photo' | 'quote' | 'project';

export interface SearchItem {
  /** The page path; `book:<title>` for a book; `quote:<first 60 characters>` for a quote. */
  id: string;
  type: SearchType;
  title: string;
  description: string;
  href: string;
  date?: string;
  tags: string[];
}

/** What the index holds for one item. `id` is the item's position in the items list, as a string. */
export interface IndexedDocument {
  id: string;
  title: string;
  tagsText: string;
  description: string;
  /** Title, description, keywords, tags and category as one lower-case string. */
  rest: string;
  /** Plain text of the body; empty for items with no body page. */
  body: string;
}

export interface SearchHit {
  item: SearchItem;
  /** The index terms (stems) that matched, for marking the text. */
  terms: string[];
}

const BOOST = { title: 5, tagsText: 3, description: 2, rest: 1, body: 0.3 };
const ALL_FIELDS = Object.keys(BOOST);
const METADATA_FIELDS = ALL_FIELDS.filter((field) => field !== 'body');
const FUZZY = 0.2;
const MAX_QUERY_LENGTH = 200;

// A word is a run of letters and digits; every other character, symbols included, separates words. The index,
// the query and splitMarks all cut text this way, so what is searched is what is marked.
const WORD = /[\p{L}\p{N}]+/gu;
const tokenize = (text: string) => text.match(WORD) ?? [];

// The stop words each index was built with, which the fuzzy passes need to drop them from the query too.
const stopWordsOf = new WeakMap<MiniSearch, Set<string>>();

function optionsFor(stopWords: string[]) {
  const stop = new Set(stopWords.map((word) => word.toLowerCase()));
  // Indexed twice, as typed and as a stem, so a partly typed word is a prefix of what the index holds.
  const processTerm = (term: string): string | string[] | null => {
    const word = term.toLowerCase();
    if (stop.has(word)) return null;
    const stem = stemmer(word);
    return stem === word ? word : [word, stem];
  };
  // A query word is stemmed: "tests" finds "testing". A one-letter word is never a prefix, or "c" would mean every c-word.
  const queryTerm = (term: string) => (stop.has(term.toLowerCase()) ? null : stemmer(term.toLowerCase()));
  return { stop, options: { fields: ALL_FIELDS, tokenize, processTerm, searchOptions: { tokenize, processTerm: queryTerm, prefix: (term: string) => term.length > 1 } } };
}

/** Builds the index. `stopWords` are the words left out of the index and out of queries. */
export function buildIndex(documents: IndexedDocument[], stopWords: string[]): MiniSearch {
  const { stop, options } = optionsFor(stopWords);
  const index = new MiniSearch(options);
  index.addAll(documents);
  stopWordsOf.set(index, stop);
  return index;
}

/** Loads an index that `buildIndex` made and `JSON.stringify` wrote, with the stop words it was built with. */
export function loadIndex(serialised: object, stopWords: string[]): MiniSearch {
  const { stop, options } = optionsFor(stopWords);
  const index = MiniSearch.loadJS(serialised as Parameters<typeof MiniSearch.loadJS>[0], options);
  stopWordsOf.set(index, stop);
  return index;
}

/**
 * Items whose text holds every word of the query as a word start, best first. The passes run in order and the
 * first one that finds anything answers: the metadata (title, tags, description), then the metadata and the
 * body together, then the same two within a typo or two, matching the words as typed. A word repeated in a
 * body never outranks a match in the metadata, and the long tail of body mentions only shows when nothing
 * better exists. With `types`, only items of those types count, in every pass: a page that lists one type
 * gets its own answer, not the answer for the whole site with the other types cut out afterwards.
 */
export function search(index: MiniSearch, items: SearchItem[], query: string, options: { types?: SearchType[] } = {}): SearchHit[] {
  const text = query.slice(0, MAX_QUERY_LENGTH).trim();
  if (!text) return [];
  const { types } = options;
  const filter = types ? (result: { id: unknown }) => types.includes(items[Number(result.id)]?.type) : undefined;
  const stop = stopWordsOf.get(index) ?? new Set<string>();
  const asTyped = (term: string) => (stop.has(term.toLowerCase()) ? null : term.toLowerCase());
  const passes: [fields: string[], fuzzy: boolean][] = [
    [METADATA_FIELDS, false],
    [ALL_FIELDS, false],
    [METADATA_FIELDS, true],
    [ALL_FIELDS, true],
  ];
  for (const [fields, fuzzy] of passes) {
    const results = index.search(text, { boost: BOOST, fields, filter, combineWith: 'AND', ...(fuzzy ? { fuzzy: FUZZY, processTerm: asTyped } : {}) });
    if (results.length === 0) continue;
    return results.flatMap((result) => {
      const item = items[Number(result.id)];
      return item ? [{ item, terms: result.terms }] : [];
    });
  }
  return [];
}

/** `text` cut into pieces, each marked when its word, as typed or as a stem, is one of `terms`; the pieces join back into `text`. */
export function splitMarks(text: string, terms: string[]): { text: string; mark: boolean }[] {
  const wanted = new Set(terms);
  const pieces: { text: string; mark: boolean }[] = [];
  const push = (piece: string, mark: boolean) => {
    if (!piece) return;
    const last = pieces.at(-1);
    if (last && last.mark === mark) last.text += piece;
    else pieces.push({ text: piece, mark });
  };
  let cursor = 0;
  for (const match of text.matchAll(WORD)) {
    const word = match[0].toLowerCase();
    push(text.slice(cursor, match.index), false);
    push(match[0], wanted.has(word) || wanted.has(stemmer(word)));
    cursor = match.index + match[0].length;
  }
  push(text.slice(cursor), false);
  return pieces;
}
