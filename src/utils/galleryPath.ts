/** The last part of a category's `path` (`/gallery/<slug>/`): its route and the name of its share preview. */
export const categorySlug = (path: string): string => path.split('/').filter(Boolean).at(-1) ?? '';
