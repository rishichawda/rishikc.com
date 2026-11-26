// Client-side search over the index served at /api/search-index.json.

export type SearchType = 'essay' | 'note' | 'link' | 'pattern' | 'book' | 'photo' | 'quote';

export interface SearchItem {
    type: SearchType;
    title: string;
    description: string;
    href: string;
    date?: string;
    tags: string[];
    searchableContent: string;
}

export interface SearchIndex {
    items: SearchItem[];
}

/** The words of a query: lower-cased, split on whitespace, at most 200 characters in all. */
export function queryTerms(query: string): string[] {
    return query.toLowerCase().slice(0, 200).split(/\s+/).filter(Boolean);
}

/** Items whose text holds every term of the query, best first: a title hit before a body hit, then newest first. */
export function searchItems(items: SearchItem[], query: string): SearchItem[] {
    const terms = queryTerms(query);
    if (terms.length === 0) return [];
    const score = (item: SearchItem) => terms.filter((term) => item.title.toLowerCase().includes(term)).length;
    return items
        .filter((item) => terms.every((term) => item.searchableContent.includes(term)))
        .sort((a, b) => score(b) - score(a) || Date.parse(b.date ?? '') - Date.parse(a.date ?? '') || 0);
}

/** `text` as DOM nodes with each match of a term wrapped in <mark>. Built from text nodes, so nothing in `text` is read as HTML. */
export function highlight(text: string, terms: string[]): DocumentFragment {
    const fragment = document.createDocumentFragment();
    if (terms.length === 0) {
        fragment.append(text);
        return fragment;
    }
    const escaped = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const pattern = new RegExp(`(${escaped.join('|')})`, 'gi');
    text.split(pattern).forEach((part, index) => {
        if (index % 2 === 1) {
            const mark = document.createElement('mark');
            mark.textContent = part;
            fragment.append(mark);
        } else if (part) {
            fragment.append(part);
        }
    });
    return fragment;
}
