import { getEntry } from 'astro:content';
import type { Maturity } from './maturity';
import { getRecentlyTended } from './recentlyTended';

export type StreamItem = {
  kind: 'essay' | 'note' | 'link' | 'pattern' | 'quote';
  title: string;
  href: string;
  // A quote has no date of its own.
  date?: Date;
  maturity?: Maturity;
  attribution?: string;
};

const QUOTE_SLOT = 4;
const QUOTES_PAGE = '/reads/';

type Quote = { quote: string; info?: string };

/**
 * The home page stream: the newest-tended dated items with one quote among them. The quote is picked from the
 * newest item's day, so it stays put between builds until something new is published.
 */
export async function getStream(limit = 8): Promise<StreamItem[]> {
  const quotes = ((await getEntry('quotes', 'quotes'))?.data ?? []) as unknown as Quote[];
  if (!Array.isArray(quotes) || quotes.length === 0) {
    return (await getRecentlyTended(limit)).map(({ tended, ...item }) => ({ ...item, date: tended }));
  }
  const tended = await getRecentlyTended(limit - 1);
  const items: StreamItem[] = tended.map(({ tended: date, ...item }) => ({ ...item, date }));
  const day = tended[0] ? Math.floor(tended[0].tended.getTime() / 86_400_000) : 0;
  const { quote, info } = quotes[day % quotes.length];
  items.splice(Math.min(QUOTE_SLOT, items.length), 0, { kind: 'quote', title: quote, href: QUOTES_PAGE, attribution: info });
  return items;
}
