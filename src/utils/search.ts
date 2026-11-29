// What the search page needs in the browser: the index payload served at /api/search-index.json and the
// highlighting of matches. Ranking lives in searchEngine.ts, which the build shares.
import { splitMarks, type SearchItem } from './searchEngine';

export type { SearchHit, SearchItem, SearchType } from './searchEngine';

/** What /api/search-engine.json holds: the item records, the serialised search index over them, and the stop words it was built with. */
export interface SearchEngineData {
    items: SearchItem[];
    index: object;
    stopWords: string[];
}

/** `text` as DOM nodes with each word that matched wrapped in <mark>. Built from text nodes, so nothing in `text` is read as HTML. */
export function highlight(text: string, terms: string[]): DocumentFragment {
    const fragment = document.createDocumentFragment();
    for (const piece of splitMarks(text, terms)) {
        if (piece.mark) {
            const mark = document.createElement('mark');
            mark.textContent = piece.text;
            fragment.append(mark);
        } else {
            fragment.append(piece.text);
        }
    }
    return fragment;
}
