import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadBaseline, loadSeed } from '../../src/integrations/page-dates.ts';
import { applyLastmod, fingerprint, isAuthorDated, parseManifest, resolvePageDates, sitemapPaths } from '../../src/utils/pageDates.ts';

const page = ({ body = '<h1>Title</h1><p>Some words.</p>', link = '/a/', ld = '{"@type":"WebPage","name":"Name","dateModified":"2026-01-01T00:00:00.000Z"}', nav = '<a href="/nav/">Nav</a>', asset = 'logo.AbCd1234.webp' } = {}) =>
  `<html><head><script type="application/ld+json">${ld}</script></head><body><header>${nav}</header><main>${body}<a href="${link}">go</a><img src="/_astro/${asset}"></main><footer>2026</footer></body></html>`;

test('the fingerprint changes when text, a link or structured data changes', () => {
  const base = fingerprint(page());
  assert.notEqual(fingerprint(page({ body: '<h1>Title</h1><p>Other words.</p>' })), base);
  assert.notEqual(fingerprint(page({ link: '/b/' })), base);
  assert.notEqual(fingerprint(page({ ld: '{"@type":"WebPage","name":"Other","dateModified":"2026-01-01T00:00:00.000Z"}' })), base);
});

test('the fingerprint ignores navigation, build file hashes and dateModified', () => {
  const base = fingerprint(page());
  assert.equal(fingerprint(page({ nav: '<a href="/elsewhere/">Else</a>' })), base);
  assert.equal(fingerprint(page({ asset: 'logo.ZyXw9876.webp' })), base);
  // Images carry a content hash and a transform hash, which changes when the image tool does.
  const photo = (hash) => page({ ld: `{"@type":"WebPage","image":"https://rishikc.com/_astro/me.${hash}.jpg"}` });
  assert.equal(fingerprint(photo('CAAo7JlJ_Z1cB6s3')), fingerprint(photo('CAAo7JlJ_ZDO5vY')));
  assert.equal(fingerprint(photo('D7Euf7k__2rYvAx')), fingerprint(photo('D7Euf7k__9zzzzz')));
  assert.notEqual(fingerprint(photo('CAAo7JlJ_Z1cB6s3')), fingerprint(page({ ld: '{"@type":"WebPage","image":"https://rishikc.com/_astro/you.CAAo7JlJ_Z1cB6s3.jpg"}' })));
  assert.equal(fingerprint(page({ ld: '{"@type":"WebPage","name":"Name","dateModified":"2030-05-05T00:00:00.000Z"}' })), base);
});

test('a page with no <main> is an error, not a silent hash of nothing', () => {
  assert.throws(() => fingerprint('<html><body>stub</body></html>'), /no <main>/);
});

const NOW = '2026-12-10T10:00:00.000Z';
const resolve = (hashes, baseline, sourceDates = {}) =>
  resolvePageDates({ hashes: new Map(Object.entries(hashes)), sourceDates: new Map(Object.entries(sourceDates)), baseline, now: NOW });

test('an unchanged fingerprint keeps its baseline date; a changed one gets now', () => {
  const baseline = { '/a/': { hash: 'h1', lastmod: '2026-11-01T00:00:00.000Z' }, '/b/': { hash: 'h2', lastmod: '2026-11-02T00:00:00.000Z' } };
  const dates = resolve({ '/a/': 'h1', '/b/': 'changed' }, baseline);
  assert.equal(dates['/a/'].lastmod, '2026-11-01T00:00:00.000Z');
  assert.equal(dates['/b/'].lastmod, NOW);
  assert.equal(dates['/b/'].hash, 'changed');
});

test('first deploy: an author-dated page keeps its own date, any other page gets now', () => {
  const dates = resolve({ '/articles/x/': 'h', '/library/': 'h', '/about/': 'h' }, null, {
    '/articles/x/': '2026-04-09T00:00:00.000Z',
    '/library/': '2026-11-28T00:00:00.000Z',
  });
  assert.equal(dates['/articles/x/'].lastmod, '2026-04-09T00:00:00.000Z');
  assert.equal(dates['/library/'].lastmod, NOW);
  assert.equal(dates['/about/'].lastmod, NOW);
});

test('a page missing from the baseline is new: author-dated keeps its date, other pages get now', () => {
  const dates = resolve({ '/bits/new/': 'h', '/projects/new/': 'h' }, {}, { '/bits/new/': '2026-12-01T00:00:00.000Z' });
  assert.equal(dates['/bits/new/'].lastmod, '2026-12-01T00:00:00.000Z');
  assert.equal(dates['/projects/new/'].lastmod, NOW);
});

test('a date the author sets later than the tracked one still wins', () => {
  const baseline = { '/articles/x/': { hash: 'h', lastmod: '2026-05-01T00:00:00.000Z' } };
  const dates = resolve({ '/articles/x/': 'h' }, baseline, { '/articles/x/': '2026-09-09T00:00:00.000Z' });
  assert.equal(dates['/articles/x/'].lastmod, '2026-09-09T00:00:00.000Z');
});

test('only essays, notes and patterns are author-dated', () => {
  for (const path of ['/articles/a/', '/bits/a/', '/patterns/a/']) assert.equal(isAuthorDated(path), true, path);
  for (const path of ['/', '/articles/', '/articles/series/', '/articles/series/a/', '/bits/', '/patterns/', '/projects/a/', '/gallery/stories/a/', '/about/']) {
    assert.equal(isAuthorDated(path), false, path);
  }
});

test('the manifest from the live site is checked before it is trusted', () => {
  assert.deepEqual(parseManifest({ version: 1, pages: { '/a/': { hash: 'h', lastmod: NOW } } }), { '/a/': { hash: 'h', lastmod: NOW } });
  assert.throws(() => parseManifest({ version: 2, pages: {} }), /expected/);
  assert.throws(() => parseManifest(null), /expected/);
  assert.throws(() => parseManifest({ version: 1, pages: { '/a/': { hash: 'h', lastmod: 'not a date' } } }), /bad entry/);
});

const SITEMAP =
  '<?xml version="1.0" encoding="UTF-8"?><urlset><url><loc>https://rishikc.com/</loc><lastmod>2026-01-01T00:00:00.000Z</lastmod></url><url><loc>https://rishikc.com/about/</loc></url></urlset>';

test('every sitemap URL gets the date for its page, replacing an old one', () => {
  assert.deepEqual(sitemapPaths(SITEMAP), ['/', '/about/']);
  const out = applyLastmod(SITEMAP, { '/': { hash: 'a', lastmod: NOW }, '/about/': { hash: 'b', lastmod: NOW } });
  assert.equal(out.match(/<lastmod>/g).length, 2);
  assert.ok(!out.includes('2026-01-01'));
  assert.ok(out.includes(`<loc>https://rishikc.com/about/</loc><lastmod>${NOW}</lastmod>`));
});

test('a sitemap URL with no date is an error', () => {
  assert.throws(() => applyLastmod(SITEMAP, { '/': { hash: 'a', lastmod: NOW } }), /no date for sitemap URL \/about\//);
});

const serve = async (handler) => {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}/page-dates.json`, close: () => server.close() };
};

test('the baseline: 404 is the first deploy, 200 is read, any other failure stops the build', async () => {
  const manifest = { version: 1, pages: { '/a/': { hash: 'h', lastmod: NOW } } };
  let hits = 0;
  const live = await serve((req, res) => {
    hits += 1;
    res.statusCode = req.url === '/page-dates.json' ? 200 : 404;
    res.end(JSON.stringify(manifest));
  });
  assert.deepEqual(await loadBaseline(live.url, { delayMs: 1 }), manifest.pages);
  assert.equal(await loadBaseline(live.url.replace('page-dates', 'missing'), { delayMs: 1 }), null);
  live.close();
  const broken = await serve((req, res) => {
    hits += 1;
    res.statusCode = 503;
    res.end('down');
  });
  hits = 0;
  await assert.rejects(loadBaseline(broken.url, { attempts: 3, delayMs: 1 }), /could not read .* \(HTTP 503\)/);
  assert.equal(hits, 3);
  broken.close();
  const garbled = await serve((req, res) => res.end('{"version":2}'));
  await assert.rejects(loadBaseline(garbled.url, { attempts: 1, delayMs: 1 }), /could not read|expected/);
  garbled.close();
});

test('a baseline file that does not exist is the first deploy; a broken one stops the build', async () => {
  assert.equal(await loadBaseline('/nonexistent/path/page-dates.json'), null);
  const file = join(mkdtempSync(join(tmpdir(), 'page-dates-')), 'page-dates.json');
  writeFileSync(file, '{ not json');
  await assert.rejects(loadBaseline(file));
});

test('the seed file: read when it exists, none when it does not, an error when it is broken', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'page-dates-seed-'));
  assert.equal(await loadSeed(join(dir, 'missing.json')), null);
  const good = join(dir, 'seed.json');
  writeFileSync(good, JSON.stringify({ version: 1, pages: { '/a/': { hash: 'h', lastmod: NOW } } }));
  assert.deepEqual(await loadSeed(good), { '/a/': { hash: 'h', lastmod: NOW } });
  const bad = join(dir, 'bad.json');
  writeFileSync(bad, '{"version":2}');
  await assert.rejects(loadSeed(bad), /expected/);
});

test('a seeded first deploy: unchanged pages keep their seed date, changed pages and new pages get now', () => {
  const seed = { '/about/': { hash: 'same', lastmod: '2026-11-29T00:00:00.000Z' }, '/privacy/': { hash: 'old', lastmod: '2026-12-02T00:00:00.000Z' } };
  const dates = resolve({ '/about/': 'same', '/privacy/': 'new', '/projects/x/': 'h', '/articles/e/': 'h' }, seed, { '/articles/e/': '2026-04-09T00:00:00.000Z' });
  assert.equal(dates['/about/'].lastmod, '2026-11-29T00:00:00.000Z');
  assert.equal(dates['/privacy/'].lastmod, NOW);
  assert.equal(dates['/projects/x/'].lastmod, NOW);
  assert.equal(dates['/articles/e/'].lastmod, '2026-04-09T00:00:00.000Z');
});
