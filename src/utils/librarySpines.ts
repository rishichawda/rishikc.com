/** Narrowest and widest a spine gets, in px: one line of title plus a little padding, and the thickest book. */
export const SPINE_MIN = 30;
export const SPINE_MAX = 72;

/**
 * Each book's spine width in px. Books spread linearly between `min` and `max` by their page count,
 * relative to the shortest and the longest book in the list. When every book has the same count, all get `min`.
 */
export function spineWidths(pages: number[], min = SPINE_MIN, max = SPINE_MAX): number[] {
  if (pages.length === 0) return [];
  const fewest = Math.min(...pages);
  const most = Math.max(...pages);
  if (most === fewest) return pages.map(() => min);
  return pages.map((count) => Math.round(min + ((count - fewest) / (most - fewest)) * (max - min)));
}

/** Spine height in px by position on the shelf: a repeating seven-step pattern, so neighbours differ. */
export function spineHeight(index: number): number {
  return 210 + ((index * 37) % 7) * 13;
}

export type ShelfGroup<T> = { id: string; label: string; books: T[] };

/** Books grouped by genre, the largest group first and equal groups by label. Throws when a genre id has no label. */
export function groupShelf<T extends { genre: string }>(books: T[], labels: Record<string, string>): ShelfGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const book of books) {
    if (!(book.genre in labels)) throw new Error(`Library: genre "${book.genre}" is not in libraryGenres.`);
    groups.set(book.genre, [...(groups.get(book.genre) ?? []), book]);
  }
  return [...groups]
    .map(([id, members]) => ({ id, label: labels[id], books: members }))
    .sort((a, b) => b.books.length - a.books.length || a.label.localeCompare(b.label));
}

/** The title as printed on a spine: the part before a colon (a long subtitle does not fit), or the whole title. */
export function spineTitle(title: string): string {
  const head = title.split(':')[0].trim();
  return head === '' ? title : head;
}
