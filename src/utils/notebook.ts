import { render, type CollectionEntry } from 'astro:content';
import { isMaturity, type Maturity } from './maturity';
import { entriesOf } from './recentlyTended';

export type NotebookItem = {
  kind: 'note' | 'link' | 'pattern';
  title: string;
  description: string;
  href: string;
  date: Date;
  tended: Date;
  maturity?: Maturity;
  /** Minutes to read, set for patterns only: a pattern can run as long as an essay, and a note stays short. */
  readMinutes?: number;
  link?: { url: string; title: string; author?: string };
};

/** Notes, link posts and patterns, newest-tended first: everything the Notebook page lays out. */
export async function getNotebookItems(): Promise<NotebookItem[]> {
  const [bits, patterns] = await Promise.all([entriesOf('bits'), entriesOf('patterns')]);
  const toItem = (kind: NotebookItem['kind'], { data }: (typeof bits)[number]): NotebookItem => ({
    kind,
    title: data.title,
    description: data.description ?? '',
    href: data.path,
    date: data.date,
    tended: data.dateModified ?? data.date,
    maturity: isMaturity(data.maturity) ? data.maturity : undefined,
    link: kind === 'link' ? data.link : undefined,
  });
  const patternItems = await Promise.all(
    patterns.map(async (entry) => {
      // The remark plugin writes the reading time on every render; a missing value counts as one minute, never as "undefined".
      const { remarkPluginFrontmatter } = await render(entry as unknown as CollectionEntry<'patterns'>);
      return { ...toItem('pattern', entry), readMinutes: Math.max(1, Number(remarkPluginFrontmatter.readingMinutes) || 1) };
    }),
  );
  return [
    ...bits.map((entry) => toItem(entry.data.kind === 'link' ? 'link' : 'note', entry)),
    ...patternItems,
  ].sort((a, b) => b.tended.getTime() - a.tended.getTime());
}
