import { getEntry } from "astro:content";

// The collections whose pages a link in prose can point to, by the first segment of the route.
const COLLECTIONS = { articles: "articles", bits: "bits", patterns: "patterns" } as const;

/**
 * The title of the essay, bit or pattern an internal link points to, for the hover tooltip.
 * Anchors, other routes (the index pages, Contact, the gallery) and unknown slugs have none.
 */
export async function internalLinkTitle(href: string | undefined): Promise<string | undefined> {
  const match = href?.match(/^\/([a-z]+)\/([^/#?]+)\/?(?:[#?].*)?$/);
  if (!match) return undefined;
  const collection = COLLECTIONS[match[1] as keyof typeof COLLECTIONS];
  if (!collection) return undefined;
  return (await getEntry(collection, match[2]))?.data.title;
}
