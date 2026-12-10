/**
 * After the build (and after @playform/compress, so the fingerprints are of the HTML that ships), gives
 * every sitemap URL a `lastmod` from the page's fingerprint and writes `page-dates.json`. The deploy
 * reads the previous deploy's `page-dates.json` from the live site (PAGE_DATES_BASELINE) to tell which
 * pages changed. With no PAGE_DATES_BASELINE (local and CI builds) the sitemap keeps the dates the
 * sitemap integration gave it from the content files. The first deploy has no manifest on the live
 * site yet; it starts from .github/page-dates-seed.json, dates worked out from earlier deploys. Delete
 * that file once a deploy has published page-dates.json.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { lastModified } from '../utils/lastmod.ts';
import { applyLastmod, fingerprint, parseManifest, resolvePageDates, sitemapPaths, type PageDates } from '../utils/pageDates.ts';

/** The previous deploy's dates. A missing manifest (404, or no such file) is the first deploy; any other failure stops the build. */
export async function loadBaseline(source: string, { attempts = 3, delayMs = 2000 } = {}): Promise<PageDates | null> {
  if (!/^https?:\/\//.test(source)) {
    try {
      return parseManifest(JSON.parse(await readFile(source, 'utf8')));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }
  let failure = '';
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(source, { signal: AbortSignal.timeout(15_000) });
      if (response.status === 404) return null;
      if (response.ok) return parseManifest(await response.json());
      failure = `HTTP ${response.status}`;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, attempt * delayMs));
  }
  throw new Error(`page dates: could not read ${source} (${failure}). Failing the build rather than resetting every lastmod.`);
}

const SEED = fileURLToPath(new URL('../../.github/page-dates-seed.json', import.meta.url));

/** Dates worked out from earlier deploys, for the one deploy that has no live manifest to compare with. No file means no seed. */
export async function loadSeed(file = SEED): Promise<PageDates | null> {
  try {
    return parseManifest(JSON.parse(await readFile(file, 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

export default function pageDates(): AstroIntegration {
  return {
    name: 'page-dates',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const source = process.env.PAGE_DATES_BASELINE;
        if (!source) return;
        const out = fileURLToPath(dir);
        const files = (await readdir(out)).filter((name) => /^sitemap-\d+\.xml$/.test(name));
        const sitemaps = new Map(await Promise.all(files.map(async (name) => [name, await readFile(join(out, name), 'utf8')] as const)));
        const hashes = new Map<string, string>();
        for (const xml of sitemaps.values()) {
          for (const path of sitemapPaths(xml)) {
            hashes.set(path, fingerprint(await readFile(join(out, path, 'index.html'), 'utf8')));
          }
        }
        const live = await loadBaseline(source);
        const baseline = live ?? (await loadSeed());
        const dates = resolvePageDates({ hashes, sourceDates: lastModified(), baseline, now: new Date().toISOString() });
        for (const [name, xml] of sitemaps) await writeFile(join(out, name), applyLastmod(xml, dates));
        await writeFile(join(out, 'page-dates.json'), `${JSON.stringify({ version: 1, pages: dates }, null, 2)}\n`);
        const changed = baseline ? Object.keys(dates).filter((path) => baseline[path] && baseline[path].hash !== dates[path].hash).length : 0;
        const added = baseline ? Object.keys(dates).filter((path) => !baseline[path]).length : Object.keys(dates).length;
        logger.info(`${Object.keys(dates).length} pages dated: ${changed} changed, ${added} new${live ? '' : baseline ? ' (no manifest on the live site: started from the seed file)' : ' (no manifest and no seed: first deploy)'}`);
      },
    },
  };
}
