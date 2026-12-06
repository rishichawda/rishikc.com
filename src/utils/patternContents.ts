/** A pattern page shows a contents list from this many `h2` headings, and from this many minutes of reading. */
export const MIN_HEADINGS = 3;
export const MIN_MINUTES = 5;

/**
 * Whether a pattern page is long and sectioned enough to need a contents list and a reading-progress box.
 * Both conditions must hold: a short page with three headings stays a plain column. `headings` are the
 * headings Astro read from the entry; `readingMinutes` is the reading time the remark plugin wrote.
 */
export function hasContents(headings: { depth: number }[], readingMinutes: number | undefined): boolean {
  const sections = headings.filter((heading) => heading.depth === 2).length;
  return sections >= MIN_HEADINGS && (readingMinutes ?? 0) >= MIN_MINUTES;
}
