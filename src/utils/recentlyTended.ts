import { getCollection } from 'astro:content';
import { isMaturity, type Maturity } from './maturity';

export type TendedItem = {
  kind: 'essay' | 'note' | 'link' | 'pattern';
  title: string;
  href: string;
  tended: Date;
  maturity?: Maturity;
};

export type Tendable = {
  id: string;
  data: {
    title: string;
    path: string;
    date: Date;
    dateModified?: Date;
    kind?: string;
    maturity?: unknown;
    description?: string;
    tags?: string[];
    link?: { url: string; title: string; author?: string };
  };
};

// A failing collection stays a build error: an empty list would hide the real problem.
export async function entriesOf(collection: 'articles' | 'bits' | 'patterns'): Promise<Tendable[]> {
  return (await getCollection(collection)) as unknown as Tendable[];
}

function toItem(kind: TendedItem['kind'], entry: Tendable): TendedItem {
  const { data } = entry;
  return {
    kind,
    title: data.title,
    href: data.path,
    // Never-revised content is "tended" on the day it was written.
    tended: data.dateModified ?? data.date,
    maturity: isMaturity(data.maturity) ? data.maturity : undefined,
  };
}

/** The newest-tended items across essays, notes, links and patterns, newest first. */
export async function getRecentlyTended(limit = 4): Promise<TendedItem[]> {
  const [articles, bits, patterns] = await Promise.all([entriesOf('articles'), entriesOf('bits'), entriesOf('patterns')]);
  return [
    ...articles.map((entry) => toItem('essay', entry)),
    ...bits.map((entry) => toItem(entry.data.kind === 'link' ? 'link' : 'note', entry)),
    ...patterns.map((entry) => toItem('pattern', entry)),
  ]
    .sort((a, b) => b.tended.getTime() - a.tended.getTime())
    .slice(0, limit);
}
