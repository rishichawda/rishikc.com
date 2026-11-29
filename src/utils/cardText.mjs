/**
 * Text rules for the share cards, kept free of Astro and I/O so a plain `node --test` can run them.
 * The layout code in cards.ts and cardLayouts.ts calls these; card copy itself is data in
 * content/about/share-cards.json.
 */

/** Title font sizes in px: the first row whose `max` is at least the title length wins; the last row has no limit. */
const SIZES = {
  article: [[40, 76], [70, 64], [110, 52], [Infinity, 44]],
  hub: [[7, 190], [10, 170], [Infinity, 120]],
  series: [[28, 88], [40, 72], [70, 60], [Infinity, 48]],
  bit: [[24, 120], [50, 96], [Infinity, 72]],
  pattern: [[32, 104], [60, 84], [Infinity, 64]],
  photo: [[14, 40], [50, 27], [Infinity, 22]],
};

/**
 * The title font size for a card kind, stepped down as the title gets longer.
 * @param {'article'|'hub'|'series'|'bit'|'pattern'|'photo'} kind
 * @param {string} title
 * @returns {number}
 */
export const titleSize = (kind, title) => SIZES[kind].find(([max]) => title.length <= max)[1];

const dateFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });

/**
 * A date as `June 25, 2025`, read in UTC so a late-evening UTC timestamp keeps its calendar day.
 * @param {Date | string} date
 * @returns {string}
 */
export const formatCardDate = (date) => dateFormat.format(new Date(date));

/**
 * Replace each `{key}` in a template with its value; an unknown key throws.
 * @param {string} template
 * @param {Record<string, string | number>} values
 * @returns {string}
 */
export const fillTemplate = (template, values) =>
  template.replace(/\{(\w+)\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`No value for {${key}} in "${template}"`);
    return String(values[key]);
  });

/**
 * A count with its singular or plural label, such as `1 part` or `3 parts`.
 * @param {number} n
 * @param {{ one: string; other: string }} forms templates that use `{n}`
 * @returns {string}
 */
export const countLabel = (n, forms) => fillTemplate(n === 1 ? forms.one : forms.other, { n });
