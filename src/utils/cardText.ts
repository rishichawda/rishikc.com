/**
 * Text rules for the share cards, kept free of Astro and I/O so a plain `node --test` can run them.
 * The layout code in cards.ts and cardLayouts.ts calls these; card copy itself is data in
 * content/about/share-cards.json.
 */

export type CardKind = 'article' | 'hub' | 'series' | 'bit' | 'pattern' | 'project' | 'photo';

/** Title font sizes in px: the first row whose `max` is at least the title length wins; the last row has no limit. */
const SIZES: Record<CardKind, [max: number, size: number][]> = {
  article: [[40, 76], [70, 64], [110, 52], [Infinity, 44]],
  hub: [[7, 190], [10, 170], [Infinity, 120]],
  series: [[28, 88], [40, 72], [70, 60], [Infinity, 48]],
  bit: [[24, 120], [50, 96], [Infinity, 72]],
  pattern: [[32, 104], [60, 84], [Infinity, 64]],
  project: [[8, 160], [14, 128], [20, 96], [Infinity, 72]],
  photo: [[14, 40], [50, 27], [Infinity, 22]],
};

/** The title font size for a card kind, stepped down as the title gets longer. */
export const titleSize = (kind: CardKind, title: string): number => SIZES[kind].find(([max]) => title.length <= max)![1];

const dateFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });

/** A date as `June 25, 2025`, read in UTC so a late-evening UTC timestamp keeps its calendar day. */
export const formatCardDate = (date: Date | string): string => dateFormat.format(new Date(date));

/** Replace each `{key}` in a template with its value; an unknown key throws. */
export const fillTemplate = (template: string, values: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => {
    if (!(key in values)) throw new Error(`No value for {${key}} in "${template}"`);
    return String(values[key]);
  });

/** A count with its singular or plural label, such as `1 part` or `3 parts`. `forms` are templates that use `{n}`. */
export const countLabel = (n: number, forms: { one: string; other: string }): string => fillTemplate(n === 1 ? forms.one : forms.other, { n });
