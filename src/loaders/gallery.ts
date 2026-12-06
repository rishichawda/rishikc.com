import type { Loader } from 'astro/loaders';
import { relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGalleryData, type Entry } from '../utils/galleryRecords.ts';

/**
 * Inline loaders for the `gallery` and `photo_stories` collections. The data comes from the photograph
 * records, the category files and the story files (src/utils/galleryRecords.ts); each entry is parsed
 * against its file, so `image()` resolves the paths written relative to it.
 */
const loader = (name: string, pick: (data: ReturnType<typeof readGalleryData>) => Entry<Record<string, unknown>>[]): Loader => ({
  name,
  async load({ store, parseData, watcher, config }) {
    const galleryDir = fileURLToPath(new URL('content/gallery', config.root));
    const sync = async () => {
      const entries = pick(readGalleryData(galleryDir));
      store.clear();
      for (const { id, filePath, data } of entries) {
        const parsed = await parseData({ id, data, filePath });
        store.set({ id, data: parsed, filePath: relative(fileURLToPath(config.root), filePath).split(sep).join('/') });
      }
    };
    await sync();
    if (!watcher) return;
    watcher.add(galleryDir);
    const changed = (path: string) => path.startsWith(galleryDir) && path.endsWith('.json') && sync();
    for (const event of ['add', 'change', 'unlink']) watcher.on(event, changed);
  },
});

export const galleryLoader = () => loader('gallery-records', (data) => data.galleries);
export const storyLoader = () => loader('story-records', (data) => data.stories);
