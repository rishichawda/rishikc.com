import { getCollection } from 'astro:content';
import { plainText } from './plainText.mjs';
import { createRelated, type RelatedItem } from './related';
import { getStopWords } from './searchEntries';

// The corpus and its scoring tables are built once per build, not once per article page.
let ready: Promise<{ corpus: RelatedItem[]; related: ReturnType<typeof createRelated> }> | undefined;

async function build() {
  const [articles, bits, patterns, lead, stopWords] = await Promise.all([
    getCollection('articles'),
    getCollection('bits'),
    getCollection('patterns'),
    getCollection('leadCluster'),
    getStopWords('related'),
  ]);
  const corpus: RelatedItem[] = [
    ...articles.map((entry): RelatedItem => ({
      path: entry.data.path,
      type: 'essay',
      title: entry.data.title,
      date: entry.data.date,
      tags: entry.data.tags,
      keywords: entry.data.keywords.split(','),
      category: entry.data.category,
      series: entry.data.series?.title,
      body: plainText(entry.body ?? ''),
    })),
    ...bits.map((entry): RelatedItem => ({
      path: entry.data.path,
      type: entry.data.kind === 'link' ? 'link' : 'note',
      title: entry.data.title,
      date: entry.data.date,
      tags: entry.data.tags ?? [],
      keywords: [],
      body: plainText(entry.body ?? ''),
    })),
    ...patterns.map((entry): RelatedItem => ({
      path: entry.data.path,
      type: 'pattern',
      title: entry.data.title,
      date: entry.data.date,
      tags: entry.data.tags ?? [],
      keywords: [],
      body: plainText(entry.body ?? ''),
    })),
  ];
  return { corpus, related: createRelated(corpus, lead.flatMap((entry) => entry.data.tags), stopWords) };
}

/** The items to point a reader to from the page at `currentPath`, best first; empty when it is not in the corpus. */
export async function getRelated(currentPath: string): Promise<RelatedItem[]> {
  // In `astro dev` the content changes under the server, so the corpus is built again for every page.
  if (import.meta.env.DEV) ready = undefined;
  const { corpus, related } = await (ready ??= build());
  const current = corpus.find((item) => item.path === currentPath);
  return current ? related(current) : [];
}
