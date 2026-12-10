import { createHash } from 'node:crypto';

/**
 * Sitemap `lastmod` from what a page shows, not from a date someone has to remember to edit. Google
 * wants `lastmod` to be the last significant update (main content, structured data or links), checked
 * against the page. A page's fingerprint covers exactly those three things. A page is as new as the
 * deploy that last changed its fingerprint, measured against the manifest the previous deploy published.
 */

/** One page in the manifest: its fingerprint and the time of the deploy that last changed it. */
export interface PageDate {
  hash: string;
  lastmod: string;
}

/** Page path to its fingerprint and date. */
export type PageDates = Record<string, PageDate>;

/** The file the deploy publishes at /page-dates.json and the next deploy reads back. */
export interface PageDatesManifest {
  version: 1;
  pages: PageDates;
}

/**
 * Essays, notes and patterns carry a date the author keeps (`dateModified`, shown as "Updated" and
 * repeated in the structured data). A page like that starts at that date; every other page starts at
 * the deploy that first lists it.
 */
export const isAuthorDated = (path: string): boolean => /^\/(?:articles\/(?!series\/)|bits\/|patterns\/)[^/]+\/$/.test(path);

// The build names a file `name.<content hash>.ext` and an image `name.<content hash>_<transform hash>.ext`;
// only the name is part of what the page shows, and the transform hash moves when the image tool is updated.
const BUILD_HASH = /(\/_astro\/[^"' )?]*?)\.[A-Za-z0-9_-]{8,24}(\.[a-z0-9]+)/g;
const MODIFIED_DATE = /"dateModified":"[^"]*"/g;

/**
 * A short hash of what Google counts as a significant update: the text and the links inside `<main>`
 * and the JSON-LD. Left out on purpose: the header, footer and navigation, scripts and styles, the
 * `_astro` file hashes, and `dateModified` (it is the output this hash helps decide).
 */
export function fingerprint(html: string): string {
  const main = html.match(/<main[\s>][\s\S]*?<\/main>/)?.[0];
  if (!main) throw new Error('page has no <main>');
  const links = [...main.matchAll(/href="([^"]*)"/g)].map((match) => match[1]).join('|');
  const text = main
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
  const structured = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((match) => match[1].replace(MODIFIED_DATE, ''))
    .join('|');
  const whole = `${text}#${links}#${structured}`.replace(BUILD_HASH, '$1$2');
  return createHash('sha256').update(whole).digest('hex').slice(0, 16);
}

/** Checks a manifest read from the live site; a malformed one stops the build instead of resetting every date. */
export function parseManifest(value: unknown): PageDates {
  const pages = (value as Partial<PageDatesManifest> | null)?.pages;
  if ((value as Partial<PageDatesManifest> | null)?.version !== 1 || !pages || typeof pages !== 'object') {
    throw new Error('page dates manifest: expected { version: 1, pages: {...} }');
  }
  for (const [path, entry] of Object.entries(pages)) {
    if (typeof entry?.hash !== 'string' || Number.isNaN(new Date(entry?.lastmod).getTime())) {
      throw new Error(`page dates manifest: bad entry for ${path}`);
    }
  }
  return pages;
}

/**
 * The date for every page.
 * - Fingerprint unchanged since the baseline: keep the baseline date.
 * - Fingerprint changed: `now`.
 * - Not in the baseline (new page, or no baseline): the author's date for an author-dated page, else `now`.
 * A date the author sets later than any of these still wins, so editing `dateModified` always counts.
 * `hashes` and `sourceDates` are keyed by page path; `sourceDates` holds the dates read from the content.
 */
export function resolvePageDates(input: {
  hashes: Map<string, string>;
  sourceDates: Map<string, string>;
  baseline: PageDates | null;
  now: string;
}): PageDates {
  const { hashes, sourceDates, baseline, now } = input;
  const dates: PageDates = {};
  for (const [path, hash] of hashes) {
    const source = sourceDates.get(path) ?? '';
    const previous = baseline?.[path];
    let lastmod: string;
    if (previous && previous.hash === hash) lastmod = previous.lastmod;
    else if (previous) lastmod = now;
    else lastmod = isAuthorDated(path) && source ? source : now;
    dates[path] = { hash, lastmod: lastmod > source ? lastmod : source || lastmod };
  }
  return dates;
}

/** The page paths a sitemap file lists, in order. */
export function sitemapPaths(sitemapXml: string): string[] {
  return [...sitemapXml.matchAll(/<url>[\s\S]*?<loc>(.*?)<\/loc>[\s\S]*?<\/url>/g)].map((match) => new URL(match[1]).pathname);
}

/** Gives every `<url>` in a sitemap file the `lastmod` for its page, replacing any it has. */
export function applyLastmod(sitemapXml: string, dates: PageDates): string {
  return sitemapXml.replace(/<url>([\s\S]*?)<\/url>/g, (_block, inner: string) => {
    const path = new URL(inner.match(/<loc>(.*?)<\/loc>/)![1]).pathname;
    const entry = dates[path];
    if (!entry) throw new Error(`no date for sitemap URL ${path}`);
    const without = inner.replace(/<lastmod>.*?<\/lastmod>/, '');
    return `<url>${without.replace(/<\/loc>/, `</loc><lastmod>${entry.lastmod}</lastmod>`)}</url>`;
  });
}
