import { getCollection } from 'astro:content';

/** Singular display labels for each content type (essay, note, link, pattern, book, photo, quote), from content/about/search-types.json. */
export async function getTypeLabels(): Promise<Record<string, string>> {
  const types = await getCollection('searchTypes');
  return Object.fromEntries(types.map((type) => [type.id, type.data.label]));
}
