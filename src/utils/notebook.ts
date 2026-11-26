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
  return [
    ...bits.map((entry) => toItem(entry.data.kind === 'link' ? 'link' : 'note', entry)),
    ...patterns.map((entry) => toItem('pattern', entry)),
  ].sort((a, b) => b.tended.getTime() - a.tended.getTime());
}
