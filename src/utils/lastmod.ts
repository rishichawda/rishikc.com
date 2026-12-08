import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getSeriesSlug } from './seriesUtils.ts';
import { readGalleryData } from './galleryRecords.ts';

// Last-modified dates for the sitemap, read from the frontmatter of the content files. The sitemap
// integration runs from the config file, before the content collections exist, so it cannot ask them.
const field = (text: string, key: string): string | undefined => text.match(new RegExp(`^${key}:\\s*["']?([^"'\\n]+?)["']?\\s*$`, 'm'))?.[1];
const seriesTitle = (text: string): string | undefined => {
  const raw = text.match(/^series:\s*\n\s+title:\s*(.+?)\s*$/m)?.[1];
  return raw?.replace(/^(["'])(.*)\1$/, '$2');
};
const frontmatter = (file: string): string => readFileSync(file, 'utf8').split(/^---$/m)[1] ?? '';

/** Map of URL path to ISO date for every article, bit, pattern, gallery and project page, plus the lists and series pages that hold them. */
export function lastModified(contentDir = 'content'): Map<string, string> {
  const dates = new Map<string, string>();
  const files: string[] = [];
  const articles = join(contentDir, 'articles');
  const bits = join(contentDir, 'bits');
  const patterns = join(contentDir, 'patterns');
  if (existsSync(articles)) {
    for (const entry of readdirSync(articles, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      for (const name of ['index.mdx', 'index.md']) {
        if (existsSync(join(articles, entry.name, name))) files.push(join(articles, entry.name, name));
      }
    }
  }
  if (existsSync(bits)) {
    for (const name of readdirSync(bits)) if (/\.mdx?$/.test(name)) files.push(join(bits, name));
  }
  if (existsSync(patterns)) {
    for (const name of readdirSync(patterns)) if (/\.mdx?$/.test(name)) files.push(join(patterns, name));
  }
  const newest: Record<string, number> = { '/articles/': 0, '/bits/': 0, '/patterns/': 0, '/articles/series/': 0 };
  for (const file of files) {
    const meta = frontmatter(file);
    const path = field(meta, 'path');
    const date = new Date(field(meta, 'dateModified') ?? field(meta, 'date') ?? NaN);
    if (!path || Number.isNaN(date.getTime())) continue;
    dates.set(path, date.toISOString());
    const list = file.startsWith(articles) ? '/articles/' : file.startsWith(patterns) ? '/patterns/' : '/bits/';
    newest[list] = Math.max(newest[list], date.getTime());
    // A series page is as fresh as its newest part.
    const series = list === '/articles/' && seriesTitle(meta);
    if (series) {
      const seriesPath = `/articles/series/${getSeriesSlug(series)}/`;
      newest[seriesPath] = Math.max(newest[seriesPath] ?? 0, date.getTime());
      newest['/articles/series/'] = Math.max(newest['/articles/series/'], date.getTime());
    }
  }
  // The home page lists the newest essays, notes and patterns, so it is as fresh as the newest of them.
  newest['/'] = Math.max(newest['/articles/'], newest['/bits/'], newest['/patterns/']);
  // Each gallery and the library carry a hand-kept dateModified in their data; the gallery index is as fresh as its newest category.
  const gallery = join(contentDir, 'gallery');
  if (existsSync(gallery)) {
    newest['/gallery/'] = 0;
    for (const { data } of readGalleryData(gallery).galleries) {
      const time = new Date(data.dateModified ?? NaN).getTime();
      if (!data.path || Number.isNaN(time)) continue;
      newest[data.path] = time;
      newest['/gallery/'] = Math.max(newest['/gallery/'], time);
    }
  }
  // A project page is as fresh as its latest release; /projects/ is as fresh as the newest of them.
  const projects = join(contentDir, 'projects', 'pages');
  if (existsSync(projects)) {
    newest['/projects/'] = 0;
    for (const name of readdirSync(projects).filter((file) => file.endsWith('.json'))) {
      const time = new Date(JSON.parse(readFileSync(join(projects, name), 'utf8')).dateModified ?? NaN).getTime();
      if (Number.isNaN(time)) continue;
      newest[`/projects/${name.slice(0, -5)}/`] = time;
      newest['/projects/'] = Math.max(newest['/projects/'], time);
    }
  }
  const library = join(contentDir, 'library', 'updated.json');
  if (existsSync(library)) {
    const time = new Date(JSON.parse(readFileSync(library, 'utf8')).dateModified ?? NaN).getTime();
    if (!Number.isNaN(time)) newest['/library/'] = time;
  }
  for (const [path, time] of Object.entries(newest)) if (time) dates.set(path, new Date(time).toISOString());
  return dates;
}
