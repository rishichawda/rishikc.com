// Behavior checks for the site redesign. Run against a built, previewed site:
//   yarn preview            (in another terminal)
//   node .github/scripts/redesign-checks.mjs [--only <name>]
// Each check prints one `PASS name` or `FAIL name: reason` line. Exit code 1 on any failure.
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, webkit } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import sharp from 'sharp';
import { formatSettings } from '../../src/utils/cursorSettings.ts';
import { readGalleryData } from '../../src/utils/galleryRecords.ts';

const baseUrl = process.env.BASE_URL ?? 'http://localhost:4321';
const checks = [];

/** Register a check. `fn` receives a fresh page and throws to fail. `contextOptions` go to `browser.newContext`. */
const check = (name, fn, contextOptions = {}) => checks.push({ name, fn, contextOptions });

/** Parse a JSON file from the content folder (a path relative to the repository root). */
// The categories and stories as the collections serve them, composed from the photograph records.
const galleryData = () => readGalleryData(new URL('../../content/gallery', import.meta.url).pathname);
const readContent = async (path) => JSON.parse(await readFile(new URL(`../../${path}`, import.meta.url), 'utf8'));

const url = (path) => new URL(path, baseUrl).href;

/** The page's own headings. Playwright selectors reach into shadow roots, and the Astro dev toolbar draws four `<h1>` there. */
const H1 = 'body > :not(astro-dev-toolbar) h1';

/** Throw with `message` unless `condition` is truthy. */
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

/** Thrown by a check that cannot run against this server. The run prints `SKIP` and does not count a failure. */
class Skip extends Error {}

/** Open `path` and fail unless it answers 200. */
const open = async (page, path) => {
  const response = await page.goto(url(path), { waitUntil: 'load' });
  assert(response?.status() === 200, `${path} returned ${response?.status() ?? 'no response'}`);
  return response;
};

/** Open the site's 404 page. A static server answers `/404.html` with 200; the dev server renders the same page with status 404. */
const open404 = async (page) => {
  const response = await page.goto(url('/404.html'), { waitUntil: 'load' });
  assert([200, 404].includes(response?.status()), `/404.html returned ${response?.status() ?? 'no response'}`);
};

/** The sitemap's `<loc>` paths. The dev server does not serve the sitemap (it exists only in a build), so the checks that read it skip there. */
const sitemapPaths = async () => {
  const response = await fetch(url('/sitemap-0.xml'));
  if (response.status !== 200) throw new Skip(`/sitemap-0.xml returned ${response.status}; it exists only in a build`);
  const xml = await response.text();
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((match) => new URL(match[1]).pathname);
};

check('smoke-home', async (page) => {
  await open(page, '/');
  const count = await page.locator(H1).count();
  assert(count === 1, `expected exactly one <h1> on /, found ${count}`);
});

check('fonts-tokens', async (page) => {
  await open(page, '/');
  const family = await page.locator(H1).first().evaluate((el) => getComputedStyle(el).fontFamily);
  assert(/^"?Bricolage Grotesque/.test(family), `<h1> font-family is ${family}`);
  const mono = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-mono'));
  assert(mono.includes('IBM Plex Mono'), `--font-mono is ${mono.trim()}`);
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert((await background()) === 'rgb(243, 244, 243)', `light body background is ${await background()}`);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  // The theme change eases the background, so wait for it to settle instead of reading it mid-transition.
  await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(15, 19, 17)', undefined, { timeout: 3000 }).catch(() => {});
  assert((await background()) === 'rgb(15, 19, 17)', `dark body background is ${await background()}`);
});

const ROOMS = [
  ['Notebook', '/bits/'],
  ['Essays', '/articles/'],
  ['Bench', '/projects/'],
  ['Library', '/library/'],
  ['Darkroom', '/gallery/'],
  ['About', '/about/'],
];

check('shell-rooms', async (page) => {
  for (const path of ['/', '/articles/', '/bits/', '/gallery/', '/contact/']) {
    await open(page, path);
    const links = await page.locator('header nav a').evaluateAll((els) => els.map((el) => [el.textContent.trim(), el.getAttribute('href'), el.getAttribute('aria-current')]));
    for (const [label, href] of ROOMS) {
      assert(links.some(([text, to]) => text === label && to === href), `${path}: no header link "${label}" -> ${href}`);
    }
    const order = ROOMS.map(([label]) => links.findIndex(([text]) => text === label));
    assert(order.every((at, i) => i === 0 || at > order[i - 1]), `${path}: room links are not in the order ${ROOMS.map(([label]) => label)}`);
    assert((await page.locator('[aria-label="Quick contact"]').count()) === 0, `${path}: floating contact button is still rendered`);
    const current = links.filter(([, , aria]) => aria === 'page').map(([text]) => text);
    const expected = ROOMS.find(([, href]) => path.startsWith(href) && href !== '/')?.[0];
    assert(expected ? current.length === 1 && current[0] === expected : current.length === 0, `${path}: aria-current is [${current}], expected ${expected ?? 'none'}`);
  }
});

check('footer-line', async (page) => {
  const lines = (await readContent('content/about/footer-lines.json')).map((line) => line.text);
  assert(lines.length > 0, 'footer-lines.json has no lines');
  await open(page, '/');
  await page.waitForFunction(() => document.querySelector('[data-footer-surprise]')?.textContent.trim() !== '', undefined, { timeout: 3000 }).catch(() => {});
  const shown = (await page.locator('[data-footer-surprise]').textContent()).trim();
  assert(lines.includes(shown), `footer line "${shown}" is not in footer-lines.json`);
  assert(!/\p{Extended_Pictographic}/u.test(shown), `footer line has an emoji: ${shown}`);
});

// Reduced motion sets 0.01ms in global.css, which reads back as 1e-05s. Treat anything under 1ms as no transition.
function isInstant(computedDuration) {
  return computedDuration.split(',').every((part) => parseFloat(part) < 0.001);
}

check('reduced-motion-shell', async (page) => {
  await open(page, '/');
  const durations = await page.locator('header nav a').evaluateAll((els) => els.map((el) => getComputedStyle(el).transitionDuration));
  assert(durations.length >= ROOMS.length, `expected at least ${ROOMS.length} header links, found ${durations.length}`);
  assert(durations.every(isInstant), `header link transition-duration is ${[...new Set(durations)]}`);
}, { reducedMotion: 'reduce' });

check('tended-fallback', async (page) => {
  await open(page, '/');
  const items = await page.locator('[data-recently-tended] li').evaluateAll((els) =>
    els.map((el) => ({ text: el.textContent.replace(/\s+/g, ' ').trim(), href: el.querySelector('a')?.getAttribute('href'), time: el.querySelector('[data-tended]')?.getAttribute('data-tended'), title: el.querySelector('.tended-title')?.textContent.trim(), stamp: el.querySelector('[data-maturity]')?.textContent.trim() ?? null })),
  );
  assert(items.length === 3, `expected 3 recently tended items on the home page, found ${items.length}`);
  for (const item of items) {
    assert(item.href && item.time && item.title, `item without a link, a date or a title: ${item.text}`);
    assert(!/undefined|invalid date|null/i.test(item.text), `item text has a placeholder word: ${item.text}`);
    assert(item.stamp !== null || !/seedling|growing|evergreen/i.test(item.text), `item shows a maturity word without a stamp element: ${item.text}`);
  }
  const times = items.map((item) => Date.parse(item.time));
  assert(times.every((t, i) => i === 0 || t <= times[i - 1]), `dates are not newest first: ${items.map((i) => i.time)}`);
});

check('home-identity', async (page) => {
  const { headline } = (await readContent('content/about/profile.json')).data;
  assert(headline, 'content/about/profile.json has no data.headline');
  await open(page, '/');
  const headings = await page.locator(H1).allTextContents();
  assert(headings.length === 1, `expected one <h1>, found ${headings.length}`);
  assert(headings[0].trim() === headline, `<h1> is "${headings[0].trim()}", expected the profile headline`);
});

check('home-doors', async (page) => {
  await open(page, '/');
  const hrefs = await page.locator('[data-doors] a').evaluateAll((els) => els.map((el) => el.getAttribute('href')));
  const expected = (await readContent('content/about/doors.json')).sort((a, b) => a.order - b.order).map((door) => door.href);
  assert(JSON.stringify(hrefs) === JSON.stringify(expected), `doors link to ${JSON.stringify(hrefs)}, doors.json lists ${JSON.stringify(expected)}`);
});

check('home-bench', async (page) => {
  await open(page, '/');
  const cards = await page.locator('[data-bench-card]').evaluateAll((els) => els.map((el) => el.getAttribute('href')));
  const featured = (await Promise.all((await readdir(new URL('../../content/articles/', import.meta.url))).map(async (slug) => {
    const text = await readFile(new URL(`../../content/articles/${slug}/index.mdx`, import.meta.url), 'utf8').catch(() => '');
    return /^featured:\s*true\s*$/m.test(text.split('---')[1] ?? '');
  }))).filter(Boolean).length;
  const expectedCards = Math.min(3, featured);
  assert(cards.length === expectedCards, `expected ${expectedCards} bench cards (${featured} featured essays, at most 3), found ${cards.length}`);
  if (expectedCards === 0) assert((await page.locator('#bench-title').count()) === 0, 'the bench heading shows with no featured essay');
  assert(cards.every((href) => href?.startsWith('/articles/')), `bench cards link to ${cards}`);
});

check('home-stream', async (page) => {
  await open(page, '/');
  const kinds = await page.locator('[data-stream] li').evaluateAll((els) => els.map((el) => el.getAttribute('data-kind')));
  assert(kinds.length === 8, `expected 8 stream items, found ${kinds.length}`);
  assert(kinds.includes('quote'), `no quote in the stream: ${kinds}`);
  const text = await page.locator('[data-stream]').innerText();
  assert(!/undefined|invalid date|null/i.test(text), 'stream text has a placeholder word');
});

check('newsletter-off', async (page) => {
  await open(page, '/');
  assert((await page.locator('form[data-newsletter]').count()) === 0, 'newsletter form renders although PUBLIC_NEWSLETTER_ACTION_URL is unset');
});

/** Route of the first pattern in content/patterns, or null when there are none. Resolved from the files so a draft or a rename never needs a script edit. */
const firstPatternPath = async () => {
  const names = (await readdir(new URL('../../content/patterns/', import.meta.url))).filter((name) => /\.mdx?$/.test(name)).sort();
  return names.length > 0 ? `/patterns/${names[0].replace(/\.mdx?$/, '')}/` : null;
};

/** Route of the first note whose source holds a [!quote] callout, or null when none does. */
const firstQuoteBitPath = async () => {
  const names = (await readdir(new URL('../../content/bits/', import.meta.url))).filter((name) => /\.mdx?$/.test(name)).sort();
  for (const name of names) {
    const source = await readFile(new URL(`../../content/bits/${name}`, import.meta.url), 'utf8');
    if (/^> \[!quote\]/m.test(source)) return `/bits/${name.replace(/\.mdx?$/, '')}/`;
  }
  return null;
};

/** Paths of every essay in the sitemap: /articles/<slug>/, not the index, series pages or tag pages. */
const essayPaths = async () =>
  (await sitemapPaths()).filter((path) => /^\/articles\/[^/]+\/$/.test(path) && !path.startsWith('/articles/series/'));

check('essays-archive', async (page) => {
  const expected = await essayPaths();
  assert(expected.length > 0, 'no essay routes in the sitemap');
  await open(page, '/articles/');
  const rows = await page.locator('[data-archive] li').evaluateAll((els) =>
    els.map((el) => ({ href: el.querySelector('a')?.getAttribute('href'), time: el.querySelector('time')?.getAttribute('datetime') })),
  );
  const missing = expected.filter((path) => !rows.some((row) => row.href === path && row.time));
  assert(missing.length === 0, `archive lacks a dated row for ${missing.length} essays, e.g. ${missing[0]}`);
});

check('essays-category-filter', async (page) => {
  await open(page, '/articles/');
  const chips = page.locator('[data-category-filter] button');
  assert((await chips.count()) >= 2, 'expected an All chip and at least one category chip');
  const total = await page.locator('[data-archive] li:not([hidden])').count();
  await chips.nth(1).click();
  const shown = await page.locator('[data-archive] li:not([hidden])').count();
  assert(shown > 0 && shown < total, `a category chip should narrow ${total} rows, got ${shown}`);
  const category = await chips.nth(1).getAttribute('data-category');
  const categories = await page.locator('[data-archive] li:not([hidden])').evaluateAll((els) => els.map((el) => el.getAttribute('data-category')));
  assert(categories.every((c) => c === category), `rows outside "${category}" are still visible: ${[...new Set(categories)]}`);
});

check('essays-archive-search', async (page) => {
  await open(page, '/articles/');
  const input = page.locator('[data-archive-q]');
  const visible = () => page.locator('[data-archive] li:not([hidden])').count();
  const total = await visible();
  await input.fill('redux');
  const narrowed = await visible();
  assert(narrowed > 0 && narrowed < total, `searching "redux" should narrow ${total} rows, got ${narrowed}`);
  const texts = await page.locator('[data-archive] li:not([hidden])').evaluateAll((els) => els.map((el) => el.getAttribute('data-search')));
  assert(texts.every((text) => text.includes('redux')), 'a visible row does not contain the searched word');
  assert((await page.locator('[data-archive] li:not([hidden]) mark').count()) > 0, 'the matched word is not marked');
  const status = (await page.locator('[data-archive-status]').textContent()).trim();
  assert(status.startsWith(`${narrowed} of ${total}`), `status line is "${status}", expected it to start with "${narrowed} of ${total}"`);
  assert(new URL(page.url()).searchParams.get('q') === 'redux', 'the address does not carry ?q=redux');
  const allChip = (await page.locator('[data-category-filter] [data-category="all"] [data-chip-count]').textContent()).trim();
  assert(allChip === String(narrowed), `the All chip counts ${allChip}, expected ${narrowed}`);
  // Combined with a category chip, and a no-match search shows the way out.
  await input.fill('zzzqqq');
  assert((await visible()) === 0, 'a search with no match still shows rows');
  assert(await page.locator('#empty-state').isVisible(), 'no empty state for a search with no match');
  const site = await page.locator('[data-empty-site]').getAttribute('href');
  assert(site === '/search/?q=zzzqqq', `the site-search link is ${site}`);
  await page.locator('[data-empty-clear]').click();
  assert((await visible()) === total, 'Clear search did not restore the list');
  assert((await input.inputValue()) === '', 'Clear search left text in the field');
  await input.fill('redux');
  await input.press('Escape');
  assert((await visible()) === total && (await input.inputValue()) === '', 'Esc did not clear the search');
  assert((await page.locator('[data-archive] mark').count()) === 0, 'marks stay after the search is cleared');
  // The site-search link is its own history entry: Back returns to the archive with the search kept, a second Back to the page before it.
  await open(page, '/');
  await page.locator('header nav a[href="/articles/"]').first().click();
  await page.waitForURL('**/articles/');
  await page.locator('[data-archive-q]').fill('zzzqqq');
  await page.locator('[data-empty-site]').click();
  await page.waitForURL('**/search/?q=zzzqqq');
  await page.goBack();
  await page.waitForURL('**/articles/?q=zzzqqq', { timeout: 5000 });
  await page.locator('#empty-state').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  assert(await page.locator('#empty-state').isVisible(), 'Back from the site search does not show the archive with its no-match state');
  await page.goBack();
  await page.waitForURL((url) => url.pathname === '/', { timeout: 5000 });
  // A shared address restores the search.
  await open(page, '/articles/?q=redux');
  assert((await input.inputValue()) === 'redux' && (await visible()) === narrowed, 'opening ?q=redux does not restore the search');
});

check('essay-measure', async (page) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await open(page, '/articles/threejs-offscreencanvas-web-worker-pagespeed/');
  const width = await page.locator('.prose-content').first().evaluate((el) => el.getBoundingClientRect().width);
  assert(width <= 820, `prose column is ${Math.round(width)}px wide, expected at most 820`);
});

check('essay-callouts', async (page) => {
  await open(page, '/articles/threejs-offscreencanvas-web-worker-pagespeed/');
  const notes = page.locator('aside[data-remark-note]');
  const count = await notes.count();
  assert(count > 0, 'no callouts on the essay page');
  for (let i = 0; i < count; i++) {
    const note = notes.nth(i);
    await note.scrollIntoViewIfNeeded();
    const label = note.locator('[data-remark-part="title"]');
    assert((await label.count()) === 1 && (await label.textContent()).trim() !== '', `callout ${i} has no label text`);
    await page.waitForFunction((el) => getComputedStyle(el.querySelector('[data-remark-part="header"]')).opacity === '1', await note.elementHandle(), { timeout: 4000 }).catch(() => {});
    assert(await label.isVisible(), `callout ${i} label is not visible`);
    const font = await label.evaluate((el) => getComputedStyle(el).fontFamily);
    assert(/IBM Plex Mono/.test(font), `callout ${i} label is not set in the mono face: ${font}`);
  }
});

check('essay-callouts-quiet', async (page) => {
  await open(page, '/articles/threejs-offscreencanvas-web-worker-pagespeed/');
  await page.waitForFunction(() => [...document.querySelectorAll('aside[data-remark-note] [data-remark-part="header"]')].every((el) => getComputedStyle(el).opacity === '1'), undefined, { timeout: 6000 }).catch(() => {});
  const note = page.locator('aside[data-remark-note]').first();
  await note.scrollIntoViewIfNeeded();
  const read = () => note.evaluate((el) => {
    const header = getComputedStyle(el.querySelector('[data-remark-part="header"]'));
    const box = getComputedStyle(el);
    return { ground: box.backgroundColor, header: header.backgroundColor, transform: box.transform, shadow: box.boxShadow };
  });
  const before = await read();
  assert(!/rgba\(0, 0, 0, 0\)|transparent/.test(before.ground), `a callout has no tint: ${before.ground}`);
  assert(before.transform === 'none' && before.shadow === 'none', 'a callout lifts or casts a shadow');
  await note.hover();
  await page.waitForTimeout(300);
  assert(JSON.stringify(await read()) === JSON.stringify(before), 'a callout changes on hover');
  const loud = await page.locator('aside[data-remark-note] [data-remark-part="header"]').evaluateAll((els) =>
    els.filter((el) => { const [r, g, b, a = 1] = getComputedStyle(el).backgroundColor.match(/\d*\.?\d+/g).map(Number); return a > 0.5 && ((r > 200 && g < 140 && b < 90) || (r + g + b) / 3 < 60); }).length);
  assert(loud === 0, `${loud} callout headers are orange or solid black`);
});

check('essay-reading-progress', async (page) => {
  await open(page, '/articles/threejs-offscreencanvas-web-worker-pagespeed/');
  const bar = page.locator('#table-of-contents [role="progressbar"]');
  assert((await bar.count()) === 1, 'no reading progress box under the contents');
  const start = Number(await bar.getAttribute('aria-valuenow'));
  await page.evaluate(() => window.scrollTo(0, document.getElementById('article-body').offsetTop + document.getElementById('article-body').offsetHeight / 2));
  await page.waitForTimeout(400);
  const middle = Number(await bar.getAttribute('aria-valuenow'));
  assert(middle > start + 20, `reading progress went from ${start} to ${middle} at the middle of the article`);
  const frames = await page.locator('[data-film-frame]');
  const total = await frames.count();
  const exposed = await page.locator('[data-film-frame].is-exposed').count();
  assert(total === 12, `the film strip has ${total} frames, expected 12`);
  assert(exposed === Math.floor((middle / 100) * total), `${exposed} of ${total} frames are exposed but the value is ${middle}%`);
});

// Narrow screens: the end-of-essay message sits between the essay body and the FAQ, and its confetti plays when the block
// is on screen (at 98% it is still below the window), not out of sight. The FAQ is not part of the reading progress.
check('essay-celebration-small-screen', async (page) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, '/articles/advanced-core-web-vitals-optimization/');
  const faqInBody = await page.evaluate(() => {
    const faq = document.querySelector('section.faq');
    return faq ? document.getElementById('article-body').contains(faq) : null;
  });
  assert(faqInBody === false, `the FAQ ${faqInBody === null ? 'is missing from this essay' : 'is inside #article-body, so it counts as reading'}`);
  const progress = () => page.evaluate(() => Number(document.querySelector('[data-reading-progress] [role="progressbar"]').getAttribute('aria-valuenow')));
  for (let y = 0; (await progress()) < 98; y += 300) {
    assert(y < 60000, 'the reading progress never reached 98%');
    await page.evaluate((to) => window.scrollTo(0, to), y);
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(300);
  const placed = await page.evaluate(() => {
    const block = document.querySelector('.article-celebration');
    const faq = document.querySelector('section.faq');
    if (!block) return null;
    const body = document.getElementById('article-body').getBoundingClientRect();
    const rect = block.getBoundingClientRect();
    return {
      afterBody: rect.top >= body.bottom - 1,
      beforeFaq: Boolean(block.compareDocumentPosition(faq) & Node.DOCUMENT_POSITION_FOLLOWING),
      onScreen: rect.top < window.innerHeight && rect.bottom > 0,
      confetti: block.querySelectorAll('.read-confetti').length,
    };
  });
  assert(placed, 'no end-of-essay block once the progress reached 98%');
  assert(placed.afterBody && placed.beforeFaq, `the end-of-essay block is not between the essay body and the FAQ (${JSON.stringify(placed)})`);
  assert(placed.onScreen || placed.confetti === 0, 'the confetti played while the block was off screen');
  await page.waitForTimeout(3600);
  const kept = await page.evaluate(() => {
    const block = document.querySelector('.article-celebration');
    return block ? { text: block.textContent.trim(), opacity: getComputedStyle(block).opacity } : null;
  });
  assert(kept && kept.opacity === '1', `the block is gone or faded before the reader reached it (${JSON.stringify(kept)})`);
  await page.evaluate(() => document.querySelector('.article-celebration').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(400);
  assert((await page.locator('.article-celebration .read-confetti').count()) === 1, 'no confetti when the block scrolled into view');
  await page.waitForTimeout(2200);
  assert((await page.locator('.article-celebration .read-confetti').count()) === 0, 'the confetti did not clear');
  assert(/read the whole essay/i.test(await page.locator('.article-celebration').textContent()), 'the message went away after the burst');
});

check('gallery-folder-sheet', async (page) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await open(page, '/gallery/bird-photography/');
  assert((await page.locator(H1).count()) === 1, 'expected one <h1>');
  const sheet = page.locator('[data-contact-sheet]');
  assert((await sheet.count()) === 1, 'no contact sheet on the folder page');
  const frames = await sheet.locator('[data-frame]').evaluateAll((els) => els.map((el) => ({
    x: Math.round(el.getBoundingClientRect().left),
    number: el.querySelector('[data-frame-number]')?.textContent.trim(),
    name: el.querySelector('[data-frame-name]')?.textContent.trim(),
  })));
  assert(frames.length >= 8, `expected the folder's frames, found ${frames.length}`);
  assert(new Set(frames.map((f) => f.x)).size === 4, `the sheet has ${new Set(frames.map((f) => f.x)).size} columns, expected 4`);
  frames.forEach((f, i) => {
    assert(f.number === String(i + 1).padStart(2, '0'), `frame ${i + 1} is numbered "${f.number}"`);
    assert(/\.(jpe?g|png|webp)$/i.test(f.name ?? ''), `frame ${i + 1} is named "${f.name}"`);
  });
  const pills = await page.locator('main .tag-pill').count();
  assert(pills === 0, 'the old rounded tag pills are still on the folder page');
});

check('gallery-viewer-rail', async (page) => {
  await page.setViewportSize({ width: 1360, height: 860 });
  await open(page, '/gallery/bird-photography/');
  const total = await page.locator('[data-contact-sheet] [data-frame]').count();
  await page.locator('[data-contact-sheet] [data-frame]').first().click();
  const viewer = page.locator('#gallery-lightbox[open]');
  assert((await viewer.count()) === 1, 'the viewer did not open');
  const counter = (await page.locator('#lightbox-counter').textContent()).trim();
  assert(counter === `1 / ${total}`, `the counter reads "${counter}", expected "1 / ${total}"`);
  const rows = await page.locator('#gallery-lightbox [data-rail] dt').allTextContents();
  assert(rows.length >= 2, `the caption rail has ${rows.length} rows`);
  assert((await page.locator('#lightbox-caption').textContent()).trim().length > 5, 'the rail shows no caption');
  // The photograph is shown whole: its box keeps the file's own proportions and sits inside the window.
  await page.waitForFunction(() => document.getElementById('lightbox-image')?.complete && document.getElementById('lightbox-image').naturalWidth > 0, undefined, { timeout: 8000 });
  const fit = await page.locator('#lightbox-image').evaluate((img) => {
    const box = img.getBoundingClientRect();
    const win = document.querySelector('#gallery-lightbox [data-viewer-window]').getBoundingClientRect();
    const style = getComputedStyle(img);
    return { ratio: box.width / box.height, natural: img.naturalWidth / img.naturalHeight, fit: style.objectFit, inside: box.left >= win.left && box.right <= win.right && box.top >= win.top && box.bottom <= win.bottom };
  });
  assert(fit.inside, 'the photograph spills out of the viewer window');
  assert(fit.fit === 'contain' || Math.abs(fit.ratio - fit.natural) / fit.natural < 0.02, `the photograph is cropped: shown at ${fit.ratio.toFixed(2)}, file is ${fit.natural.toFixed(2)}`);
  await page.keyboard.press('ArrowRight');
  assert((await page.locator('#lightbox-counter').textContent()).trim() === `2 / ${total}`, 'ArrowRight did not move to frame 2');
  await page.keyboard.press('Escape');
  assert((await page.locator('#gallery-lightbox[open]').count()) === 0, 'Escape did not close the viewer');
});

check('film-frame-folder', async (page) => {
  // Every frame on a folder page is a frame on a film strip: two rows of holes, an edge code, and the photograph shown whole.
  await page.setViewportSize({ width: 1360, height: 900 });
  await open(page, '/gallery/bird-photography/');
  const frames = await page.locator('[data-contact-sheet] [data-frame]').evaluateAll((els) => els.map((el) => ({
    holes: [...el.querySelectorAll('.film-holes')].map((hole) => hole.getAttribute('aria-hidden')),
    marker: getComputedStyle(el.querySelector('[data-frame-number]'), '::before').content,
    number: el.querySelector('[data-frame-number]')?.textContent.trim(),
    edge: el.querySelector('.film-edge') ? getComputedStyle(el.querySelector('.film-edge'), '::before').content : null,
    edgeText: el.querySelector('.film-edge')?.textContent.trim(),
    edgeHidden: el.querySelector('.film-edge')?.getAttribute('aria-hidden'),
    fit: getComputedStyle(el.querySelector('img')).objectFit,
  })));
  assert(frames.length >= 8, `expected the folder's frames, found ${frames.length}`);
  frames.forEach((f, i) => {
    assert(f.holes.length === 2 && f.holes.every((value) => value === 'true'), `frame ${i + 1} has ${f.holes.length} hole rows (aria-hidden: ${f.holes})`);
    assert(f.marker.includes('▸'), `frame ${i + 1} number has no ▸ marker, content is ${f.marker}`);
    assert(f.edge === `"${f.number}A"` && f.edgeText === '' && f.edgeHidden === 'true', `frame ${i + 1} edge code is ${f.edge} with text "${f.edgeText}" (aria-hidden ${f.edgeHidden}), expected "${f.number}A" drawn by CSS and hidden`);
    assert(f.fit === 'contain', `frame ${i + 1} photograph is object-fit ${f.fit}, expected contain`);
  });
});

check('film-frame-name', async (page) => {
  // A frame's visible text must be part of its accessible name (WCAG 2.5.3), on the folder page and on the index: the edge code is drawn with CSS, so it adds no text.
  await page.setViewportSize({ width: 1360, height: 900 });
  for (const path of ['/gallery/bird-photography/', '/gallery/']) {
    await open(page, path);
    const frames = await page.locator('[data-frame]:visible').evaluateAll((els) => els.map((el) => ({
      visible: el.innerText.replace(/\s+/g, ' ').trim().toLowerCase(),
      name: (el.getAttribute('aria-label') ?? '').replace(/\s+/g, ' ').trim().toLowerCase(),
    })));
    assert(frames.length > 3, `${path}: found ${frames.length} frames`);
    frames.forEach((f, i) => assert(f.name.includes(f.visible), `${path}: frame ${i + 1} shows "${f.visible}" but is named "${f.name}"`));
  }
});

check('film-frame-index', async (page) => {
  // The Darkroom index draws its frames the same way: holes, touching frames in a row, two columns on a phone, nothing phantom in a short last row.
  const { readdir } = await import('node:fs/promises');
  await page.setViewportSize({ width: 1360, height: 900 });
  await open(page, '/gallery/');
  const visible = page.locator('[data-folder-panel]:not([hidden]) [data-frame]');
  const rows = await visible.evaluateAll((els) => els.map((el) => {
    const box = el.getBoundingClientRect();
    return { top: Math.round(box.top), left: box.left, right: box.right, holes: el.querySelectorAll('.film-holes').length, edge: el.querySelector('.film-edge') ? getComputedStyle(el.querySelector('.film-edge'), '::before').content : null, number: el.querySelector('[data-frame-number]')?.textContent.trim() };
  }));
  assert(rows.length > 3, `expected the open folder's frames, found ${rows.length}`);
  rows.forEach((f, i) => assert(f.holes === 2 && f.edge === `"${f.number}A"`, `index frame ${i + 1} has ${f.holes} hole rows and edge "${f.edge}" for number "${f.number}"`));
  const byTop = new Map();
  rows.forEach((f) => byTop.set(f.top, [...(byTop.get(f.top) ?? []), f]));
  for (const row of byTop.values()) {
    row.sort((a, b) => a.left - b.left);
    row.slice(1).forEach((f, i) => assert(Math.abs(f.left - row[i].right) <= 1, `frames in a row do not touch: gap is ${(f.left - row[i].right).toFixed(1)}px`));
  }
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const lefts = await visible.evaluateAll((els) => [...new Set(els.map((el) => Math.round(el.getBoundingClientRect().left)))]);
    assert(lefts.length === 2, `at ${width}px the frames sit in ${lefts.length} columns, expected 2`);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `the page scrolls sideways at ${width}px`);
  }
  await page.setViewportSize({ width: 1360, height: 900 });
  const odd = galleryData().galleries.map(({ data }) => data).find((data) => data.images.length % 3 !== 0);
  assert(odd, 'no folder has a frame count that leaves a short last row');
  await page.locator(`button.folder[data-folder="${odd.directory}"]`).click();
  const shown = await page.locator(`[data-folder-panel="${odd.directory}"]:not([hidden]) [data-frame]`).count();
  assert(shown === odd.images.length, `${odd.directory} shows ${shown} frames, the category has ${odd.images.length}`);
});

/** The first story in content/gallery/stories, read from disk (the dev server has no sitemap). Null when there is none. */
const allStories = async () => galleryData().stories.map(({ data }) => ({ slug: data.path.replace('/gallery/stories/', '').replace(/\/$/, ''), data }));
const firstStory = async () => (await allStories())[0] ?? null;

check('story-page-opens', async (page) => {
  const story = await firstStory();
  if (!story) throw new Skip('no story in content/gallery/stories');
  await open(page, `/gallery/stories/${story.slug}/`);
  assert((await page.locator(H1).count()) === 1, 'expected one <h1> on the story page');
});

/** How many photographs a story shows, counted from its JSON the way src/utils/storyMap.ts counts them. */
const storyFrameCount = (data) => data.sections.reduce((sum, s) => sum + (s.type === 'full-bleed' ? (s.image ? 1 : 0) : ['diptych', 'triptych', 'horizontal-scroll'].includes(s.type) ? (s.images?.length ?? 0) : 0), 0);

/** How many frames of a story's contact sheet are kept: a frame is kept when the story shows it, as a section's image or one of its images. */
const keptFrames = (data) => {
  const shown = new Set(data.sections.flatMap((s) => [s.image, ...(s.images ?? []).map((i) => i.src)]).filter(Boolean).map((src) => src.split('/').pop()));
  return data.sheet.filter((cell) => shown.has(cell.src.split('/').pop())).length;
};

check('story-roll-phone', async (page) => {
  // On a phone a story is one column of film: every frame whole and inside the screen, block bands with a title and, when the block has them, a date, a time and a place, ornaments hidden from assistive technology.
  const story = await firstStory();
  if (!story) throw new Skip('no story in content/gallery/stories');
  const blocks = story.data.sections.filter((s) => s.type === 'block');
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await open(page, `/gallery/stories/${story.slug}/`);
    await page.locator('[data-story-frame] img').evaluateAll((imgs) => Promise.all(imgs.map((img) => { img.loading = 'eager'; return img.decode().catch(() => {}); })));
    const frames = await page.locator('[data-story-frame] img').evaluateAll((els) => els.map((img) => {
      const box = img.getBoundingClientRect();
      return { ratio: box.width / box.height, natural: img.naturalWidth / img.naturalHeight, right: box.right, left: box.left };
    }));
    assert(frames.length === storyFrameCount(story.data), `at ${width}px the story shows ${frames.length} frames, its JSON has ${storyFrameCount(story.data)}`);
    frames.forEach((f, i) => {
      assert(Math.abs(f.ratio - f.natural) / f.natural < 0.02, `at ${width}px frame ${i + 1} is cropped: shown at ${f.ratio.toFixed(2)}, file is ${f.natural.toFixed(2)}`);
      assert(f.left >= 0 && f.right <= width, `at ${width}px frame ${i + 1} runs outside the screen (${f.left.toFixed(0)} to ${f.right.toFixed(0)})`);
    });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `the story scrolls sideways at ${width}px`);
    const bands = await page.locator('[data-story-block]').allTextContents();
    assert(bands.length === blocks.length, `at ${width}px the story shows ${bands.length} block bands, its JSON has ${blocks.length}`);
    blocks.forEach((block, i) => {
      // A band carries the title, and the date, time and place when the block has them.
      const when = block.date ? new Date(block.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : null;
      const expected = [block.title, when, block.time, block.place].filter(Boolean);
      assert(expected.every((part) => bands[i].includes(part)), `block ${i + 1} reads "${bands[i].replace(/\s+/g, ' ').trim()}", expected ${expected.map((part) => `"${part}"`).join(', ')}`);
    });
    const ornaments = await page.locator('[data-story-strip] .story-sp').evaluateAll((els) => els.map((el) => ({ hidden: el.getAttribute('aria-hidden'), focusable: el.querySelectorAll('a, button, input, [tabindex]').length })));
    assert(ornaments.length > 0 && ornaments.every((o) => o.hidden === 'true' && o.focusable === 0), 'the sprocket columns are not all aria-hidden and free of controls');
  }
});

check('story-essay-wide', async (page) => {
  // On a wide screen a story has a layout map beside it and its rows of photographs are justified: one height, no crop.
  const story = await firstStory();
  if (!story) throw new Skip('no story in content/gallery/stories');
  const blocks = story.data.sections.filter((s) => s.type === 'block');
  const frames = storyFrameCount(story.data);
  await page.setViewportSize({ width: 1360, height: 900 });
  await open(page, `/gallery/stories/${story.slug}/`);
  const map = page.locator('[data-story-map]');
  if (blocks.length === 0) {
    assert((await map.count()) === 0, 'a story with no blocks shows a layout map');
    return;
  }
  assert((await map.count()) === 1, `expected one layout map, found ${await map.count()}`);
  assert((await page.locator('[data-story-map-item]').count()) === blocks.length, `the map lists ${await page.locator('[data-story-map-item]').count()} blocks, the JSON has ${blocks.length}`);
  const cue = (await map.locator('.story-map-cue').textContent()).replace(/\s+/g, ' ').trim();
  assert(cue.startsWith(`${frames} frames · ${blocks.length} blocks`), `the length cue reads "${cue}"`);
  assert((await map.evaluate((el) => getComputedStyle(el).position)) === 'sticky' && (await map.isVisible()), 'the layout map is not a visible sticky rail');
  await page.locator('[data-story-row] img').evaluateAll((imgs) => Promise.all(imgs.map((img) => { img.loading = 'eager'; return img.decode().catch(() => {}); })));
  const rows = await page.locator('[data-story-row]').evaluateAll((els) => els.map((row) => [...row.querySelectorAll('img')].map((img) => {
    const box = img.getBoundingClientRect();
    return { top: Math.round(box.top + window.scrollY), height: box.height, ratio: box.width / box.height, natural: img.naturalWidth / img.naturalHeight };
  })));
  assert(rows.length >= 1, 'no row of photographs on the page');
  rows.forEach((row, r) => {
    assert(new Set(row.map((i) => i.top)).size === 1, `row ${r + 1} is not on one line`);
    assert(Math.max(...row.map((i) => i.height)) - Math.min(...row.map((i) => i.height)) <= 2, `row ${r + 1} photographs have different heights: ${row.map((i) => i.height.toFixed(0))}`);
    row.forEach((i, n) => assert(Math.abs(i.ratio - i.natural) / i.natural < 0.02, `row ${r + 1} photograph ${n + 1} is cropped: shown at ${i.ratio.toFixed(2)}, file is ${i.natural.toFixed(2)}`));
  });
  const span = (await page.locator('[data-story-block]').first().textContent()).replace(/\s+/g, ' ');
  assert(span.includes(`of ${frames}`), `the first block band does not say which frames it holds: "${span.trim()}"`);
  await page.setViewportSize({ width: 390, height: 800 });
  assert(!(await map.isVisible()), 'the layout map shows on a phone');
});

check('story-sheet', async (page) => {
  // A story that carries a contact sheet ends with it: every frame shot, the kept ones circled, in four columns on a phone. A story without one shows none.
  const story = await firstStory();
  if (!story) throw new Skip('no story in content/gallery/stories');
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, `/gallery/stories/${story.slug}/`);
  const sheet = story.data.sheet;
  if (!sheet) {
    assert((await page.locator('[data-story-sheet]').count()) === 0, 'a story without a sheet shows one');
    return;
  }
  assert((await page.locator('[data-story-sheet]').count()) === 1, 'the story does not show its contact sheet');
  assert((await page.locator('[data-sheet-cell]').count()) === sheet.length, `the sheet shows ${await page.locator('[data-sheet-cell]').count()} frames, its JSON has ${sheet.length}`);
  const kept = keptFrames(story.data);
  assert((await page.locator('[data-sheet-cell][data-kept]').count()) === kept, `the sheet marks ${await page.locator('[data-sheet-cell][data-kept]').count()} frames as kept, its JSON has ${kept}`);
  const lefts = await page.locator('[data-sheet-cell]').evaluateAll((els) => [...new Set(els.map((el) => Math.round(el.getBoundingClientRect().left)))]);
  assert(lefts.length === 4, `at 390px the sheet has ${lefts.length} columns, expected 4`);
  const alts = await page.locator('[data-sheet-cell] img').evaluateAll((els) => els.map((el) => el.getAttribute('alt')));
  assert(alts.every((alt) => /, (kept|cut)$/.test(alt ?? '')), `a sheet frame's text alternative does not say kept or cut: ${alts.find((alt) => !/, (kept|cut)$/.test(alt ?? ''))}`);
  // A real contact sheet: square frames on strips of film, printed on a sheet of paper, each frame numbered.
  const windows = await page.locator('[data-sheet-cell] .story-sheet-window').evaluateAll((els) => els.map((el) => { const box = el.getBoundingClientRect(); return box.width / box.height; }));
  assert(windows.length === sheet.length && windows.every((ratio) => Math.abs(ratio - 1) < 0.02), `the sheet's frames are not all square: ratios ${windows.map((r) => r.toFixed(2)).join(', ')}`);
  const paper = await page.locator('[data-story-sheet] .story-sheet-paper').evaluate((el) => getComputedStyle(el).backgroundColor);
  const [r, g, b] = paper.match(/\d+/g).map(Number);
  assert((r + g + b) / 3 > 200, `the sheet is not printed on light paper (background ${paper})`);
  const numbers = await page.locator('[data-sheet-cell] .story-sheet-no').allTextContents();
  assert(numbers.length === sheet.length && numbers.every((n, i) => Number(n.replace(/\D/g, '')) === i + 1), `the frames are not numbered 1 to ${sheet.length}: ${numbers.join(' ')}`);
  // The marks are drawn by hand: paths, never a stamped ellipse or ruler-straight lines, and no two circles alike.
  const marks = await page.locator('[data-sheet-cell] svg').evaluateAll((els) => els.map((el) => ({ kept: el.closest('[data-sheet-cell]').hasAttribute('data-kept'), stamped: el.querySelectorAll('ellipse, line, circle').length, paths: [...el.querySelectorAll('path')].map((p) => p.getAttribute('d')) })));
  assert(marks.every((m) => m.stamped === 0 && m.paths.length >= 1), 'a mark on the sheet is a stamped shape, not a drawn path');
  const keptShapes = marks.filter((m) => m.kept).map((m) => m.paths.join('|'));
  assert(new Set(keptShapes).size === keptShapes.length, 'two circles on the sheet are drawn identically');
  const cutShapes = marks.filter((m) => !m.kept).map((m) => m.paths.join('|'));
  assert(new Set(cutShapes).size === cutShapes.length, 'two crosses on the sheet are drawn identically');
  await page.setViewportSize({ width: 1360, height: 900 });
  const wideLefts = await page.locator('[data-sheet-cell]').evaluateAll((els) => [...new Set(els.map((el) => Math.round(el.getBoundingClientRect().left)))]);
  assert(wideLefts.length === 6, `on a wide screen the sheet has ${wideLefts.length} columns, expected 6`);
});

/** The same address on the server under test: a URL the site wrote may name the live origin. */
const onSite = (url) => { const u = new URL(url, baseUrl); return new URL(u.pathname + u.search, baseUrl).toString(); };

check('photo-size-cap', async (page) => {
  // No photograph is served larger than the cap in astro.config.mjs, on the long edge: not the landing covers, not a thumbnail's `src` or srcset, not the file the viewer opens. A bigger file is one worth saving.
  const cap = Number((await readFile(new URL('../../astro.config.mjs', import.meta.url), 'utf8')).match(/photoMaxEdge:\s*(\d+)/)?.[1]);
  assert(cap > 0, 'astro.config.mjs sets no photoMaxEdge');
  const story = await firstStory();
  const routes = ['/gallery/', '/gallery/bird-photography/', ...(story ? [`/gallery/stories/${story.slug}/`] : [])];
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const route of routes) {
    await open(page, route);
    const urls = await page.evaluate(() => [...new Set([...document.images].flatMap((img) => [img.src, ...img.srcset.split(',').map((entry) => entry.trim().split(/\s+/)[0])]))].filter((url) => url.includes('/_image') || url.includes('/_astro/photos/')));
    assert(urls.length > 0, `${route} shows no photograph`);
    for (const url of urls) {
      const body = await (await page.request.get(onSite(url))).body();
      const { width = 0, height = 0 } = await sharp(body).metadata();
      assert(Math.max(width, height) <= cap, `${route} serves a ${Math.max(width, height)}px photograph, over the ${cap}px cap: ${url.slice(-100)}`);
    }
    // The structured data names the file a crawler or a person would save: it is held to the cap as well.
    const listed = await page.evaluate(() => [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap((el) => [...el.textContent.matchAll(/"contentUrl":"([^"]+)"/g)].map((m) => m[1])));
    for (const url of listed) {
      const body = await (await page.request.get(onSite(url))).body();
      const { width = 0, height = 0 } = await sharp(body).metadata();
      assert(Math.max(width, height) <= cap, `${route} lists a ${Math.max(width, height)}px photograph in its structured data, over the ${cap}px cap: ${url.slice(-100)}`);
    }
  }
  await open(page, '/gallery/bird-photography/');
  await page.locator('[data-contact-sheet] [data-frame]').first().click();
  await page.waitForFunction(() => { const img = document.getElementById('lightbox-image'); return img && img.complete && img.naturalWidth > 0; });
  const shown = await page.evaluate(() => { const img = document.getElementById('lightbox-image'); return Math.max(img.naturalWidth, img.naturalHeight); });
  assert(shown <= cap, `the viewer opens a ${shown}px file, over the ${cap}px cap`);
});

check('viewer-phone-bar', async (page) => {
  // On a phone every viewer control sits in one bar at the foot of the screen, large enough for a thumb; Roll opens a sheet of all frames; Negative shows the frame as a negative.
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/gallery/bird-photography/');
  const total = await page.locator('[data-contact-sheet] [data-frame]').count();
  await page.locator('[data-contact-sheet] [data-frame]').first().click();
  assert((await page.locator('#gallery-lightbox[open]').count()) === 1, 'the viewer did not open');
  const bar = await page.evaluate(() => ['lightbox-bar-prev', 'lightbox-roll', 'lightbox-negative', 'lightbox-bar-next'].map((id) => {
    const box = document.getElementById(id)?.getBoundingClientRect();
    return box ? { id, top: Math.round(box.top), bottom: box.bottom, height: box.height, width: box.width } : { id, missing: true };
  }));
  bar.forEach((b) => assert(!b.missing, `the bar has no #${b.id}`));
  assert(new Set(bar.map((b) => b.top)).size === 1, `the four bar buttons are not in one row: tops ${bar.map((b) => b.top)}`);
  bar.forEach((b) => assert(b.height >= 52 && b.width >= 52, `#${b.id} is ${b.width.toFixed(0)}x${b.height.toFixed(0)}, a thumb needs at least 52px`));
  assert(bar[0].bottom > 844 * 0.8, `the bar sits at ${bar[0].bottom.toFixed(0)}px, not at the foot of the screen`);
  assert(!(await page.locator('#lightbox-prev').isVisible()), 'the in-stage previous arrow still shows on a phone');
  await page.locator('#lightbox-roll').click();
  assert((await page.locator('#lightbox-roll').getAttribute('aria-expanded')) === 'true', 'Roll did not set aria-expanded');
  assert((await page.locator('[data-roll-sheet]').isVisible()), 'Roll did not open the sheet');
  assert((await page.locator('[data-roll-frame]').count()) === total, `the Roll lists ${await page.locator('[data-roll-frame]').count()} frames, the folder has ${total}`);
  await page.locator('[data-roll-frame]').nth(2).click();
  assert(!(await page.locator('[data-roll-sheet]').isVisible()), 'picking a frame did not close the Roll');
  assert((await page.locator('#lightbox-counter').textContent()).trim() === `3 / ${total}`, 'picking the third frame did not show it');
  await page.locator('#lightbox-negative').click();
  assert((await page.locator('#lightbox-negative').getAttribute('aria-pressed')) === 'true', 'Negative did not set aria-pressed');
  assert((await page.locator('#lightbox-image').evaluate((img) => getComputedStyle(img).filter)).includes('invert'), 'Negative did not invert the photograph');
  await page.locator('.gallery-lightbox-close').click();
  await page.locator('[data-contact-sheet] [data-frame]').first().click();
  assert((await page.locator('#lightbox-negative').getAttribute('aria-pressed')) === 'false', 'Negative stayed on after the viewer closed');
  assert(!(await page.locator('#lightbox-image').evaluate((img) => getComputedStyle(img).filter)).includes('invert'), 'the photograph is still a negative after reopening');
  await page.locator('.gallery-lightbox-close').click();
  await page.setViewportSize({ width: 1360, height: 860 });
  await page.locator('[data-contact-sheet] [data-frame]').first().click();
  assert(!(await page.locator('#lightbox-roll').isVisible()) && !(await page.locator('#lightbox-negative').isVisible()), 'the phone bar shows on a wide screen');
  assert(await page.locator('#lightbox-prev').isVisible(), 'the in-stage previous arrow is gone on a wide screen');
});

check('viewer-phone-one-frame', async (page) => {
  // A viewer with a single frame has nothing to page through: no previous or next, and a Roll of one.
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/gallery/bird-photography/');
  await page.evaluate(() => document.querySelectorAll('[data-contact-sheet] [data-frame]').forEach((el, i) => { if (i > 0) el.setAttribute('hidden', ''); }));
  await page.locator('[data-contact-sheet] [data-frame]').first().click();
  assert((await page.locator('#gallery-lightbox[open]').count()) === 1, 'the viewer did not open');
  assert(!(await page.locator('#lightbox-bar-prev').isVisible()) && !(await page.locator('#lightbox-bar-next').isVisible()), 'previous and next show with one frame');
  await page.locator('#lightbox-roll').click();
  assert((await page.locator('[data-roll-frame]').count()) === 1, `the Roll lists ${await page.locator('[data-roll-frame]').count()} frames, expected 1`);
});

check('viewer-phone-reduced-motion', async (page) => {
  // The Roll sheet and the Negative toggle change state without animating.
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/gallery/bird-photography/');
  await page.locator('[data-contact-sheet] [data-frame]').first().click();
  await page.locator('#lightbox-roll').click();
  const sheet = await page.locator('[data-roll-sheet]').evaluate((el) => getComputedStyle(el).transitionDuration);
  assert(isInstant(sheet), `the Roll sheet transition-duration is ${sheet}`);
  const negative = await page.locator('#lightbox-image').evaluate((img) => getComputedStyle(img).transitionProperty + ' ' + getComputedStyle(img).transitionDuration);
  await page.locator('#lightbox-negative').click();
  const after = await page.locator('#lightbox-image').evaluate((img) => getComputedStyle(img).transitionDuration);
  assert(isInstant(after), `the photograph's transition-duration is ${after} after Negative (before: ${negative})`);
}, { reducedMotion: 'reduce' });

check('story-landscape-phone', async (page) => {
  // On a landscape phone the frame takes the full height and its text sits beside it; the viewer does the same, so a portrait is never pushed below the fold.
  const story = await firstStory();
  if (!story) throw new Skip('no story in content/gallery/stories');
  await page.setViewportSize({ width: 740, height: 360 });
  await open(page, `/gallery/stories/${story.slug}/`);
  const frame = await page.locator('[data-story-frame]').first().evaluate((el) => {
    const img = el.querySelector('img');
    const caption = el.querySelector('figcaption');
    img.loading = 'eager';
    const box = img.getBoundingClientRect();
    return { height: box.height, right: box.right, ratio: box.width / box.height, natural: img.naturalWidth / img.naturalHeight, captionLeft: caption?.getBoundingClientRect().left ?? null };
  });
  assert(frame.height <= 360, `the first frame is ${frame.height.toFixed(0)}px tall on a 360px screen`);
  assert(frame.captionLeft !== null && frame.captionLeft >= frame.right - 1, `the caption (left ${frame.captionLeft}) is not beside the frame (right ${frame.right.toFixed(0)})`);
  assert(Math.abs(frame.ratio - frame.natural) / frame.natural < 0.02, `the frame is cropped: shown at ${frame.ratio.toFixed(2)}, file is ${frame.natural.toFixed(2)}`);
  await open(page, '/gallery/bird-photography/');
  await page.locator('[data-contact-sheet] [data-frame]').first().click();
  await page.waitForFunction(() => document.getElementById('lightbox-image')?.complete && document.getElementById('lightbox-image').naturalWidth > 0, undefined, { timeout: 8000 });
  const viewer = await page.evaluate(() => {
    const img = document.getElementById('lightbox-image').getBoundingClientRect();
    const rail = document.getElementById('lightbox-caption-bar').getBoundingClientRect();
    return { top: img.top, bottom: img.bottom, height: img.height, right: img.right, railLeft: rail.left };
  });
  assert(viewer.top >= 0 && viewer.bottom <= 360, `the viewer photograph runs from ${viewer.top.toFixed(0)} to ${viewer.bottom.toFixed(0)} on a 360px screen`);
  assert(viewer.height >= 150, `the viewer photograph is only ${viewer.height.toFixed(0)}px tall`);
  assert(viewer.railLeft >= viewer.right - 1, `the caption rail (left ${viewer.railLeft.toFixed(0)}) is not beside the photograph (right ${viewer.right.toFixed(0)})`);
});

check('story-strip-ink', async (page) => {
  // Text on the dark film strip keeps its own light colour, wherever the strip sits on the page and whatever theme the visitor picked: the "END OF ROLL" band lies outside the story layout.
  const story = await firstStory();
  if (!story) throw new Skip('no story in content/gallery/stories');
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, `/gallery/stories/${story.slug}/`);
  const color = await page.locator('.story-end').evaluate((el) => getComputedStyle(el).color);
  assert(color === 'rgb(166, 174, 169)', `the END OF ROLL text is ${color} on the dark strip, expected the strip's light grey rgb(166, 174, 169)`);
});

check('viewer-roll-touch', async (page) => {
  // A finger moving inside the Roll scrolls the Roll: it must not drag the photograph or dismiss the viewer.
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/gallery/bird-photography/');
  await page.locator('[data-contact-sheet] [data-frame]').first().click();
  await page.locator('#lightbox-roll').click();
  const result = await page.locator('[data-roll-frame]').first().evaluate((frame) => {
    const touch = (type, y) => new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: frame, clientX: 100, clientY: y })], changedTouches: [new Touch({ identifier: 1, target: frame, clientX: 100, clientY: y })] });
    frame.dispatchEvent(touch('touchstart', 300));
    const move = touch('touchmove', 340);
    frame.dispatchEvent(move);
    const dragged = document.getElementById('lightbox-image').style.transform;
    frame.dispatchEvent(touch('touchend', 340));
    return { prevented: move.defaultPrevented, dragged };
  });
  assert(!result.prevented && result.dragged === '', `a finger moving down inside the Roll was taken by the viewer's swipe (defaultPrevented ${result.prevented}, photograph transform "${result.dragged}")`);
}, { hasTouch: true });

check('viewer-roll-lazy', async (page) => {
  // The Roll is built when it is asked for, from the small thumbnails the page already loaded, and its images load lazily: opening the viewer must not fetch every full-size file.
  await page.setViewportSize({ width: 1360, height: 860 });
  await open(page, '/gallery/bird-photography/');
  await page.locator('[data-contact-sheet] [data-frame]').first().click();
  assert((await page.locator('[data-roll-frame]').count()) === 0, 'opening the viewer on a wide screen built the Roll, which is never shown there');
  await page.locator('.gallery-lightbox-close').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-contact-sheet] [data-frame]').first().click();
  assert((await page.locator('[data-roll-frame]').count()) === 0, 'opening the viewer built the Roll before it was asked for');
  await page.locator('#lightbox-roll').click();
  const thumbs = await page.locator('[data-roll-frame] img').evaluateAll((els) => els.map((el) => ({ loading: el.loading, src: el.currentSrc || el.src })));
  const grid = await page.locator('[data-contact-sheet] [data-frame] img').evaluateAll((els) => els.map((el) => el.currentSrc || el.src));
  assert(thumbs.length === grid.length && thumbs.length > 3, `the Roll has ${thumbs.length} images for ${grid.length} frames`);
  assert(thumbs.every((t) => t.loading === 'lazy'), 'the Roll images are not lazy');
  assert(thumbs.every((t, i) => t.src === grid[i]), 'the Roll does not reuse the page thumbnails');
});

check('story-map-fits', async (page) => {
  // On a short wide screen (a landscape phone over 900px) the sticky map must fit the screen and scroll inside itself, or its lower blocks and its index link cannot be reached.
  const stories = await allStories();
  if (stories.length === 0) throw new Skip('no story in content/gallery/stories');
  await page.setViewportSize({ width: 915, height: 412 });
  for (const story of stories) {
    await open(page, `/gallery/stories/${story.slug}/`);
    const map = page.locator('[data-story-map]');
    if ((await map.count()) === 0) continue;
    const box = await map.evaluate((el) => ({ height: el.getBoundingClientRect().height, overflowY: getComputedStyle(el).overflowY, overflowX: getComputedStyle(el).overflowX, sideways: el.scrollWidth - el.clientWidth }));
    assert(box.height <= 412, `${story.slug}: the map is ${box.height.toFixed(0)}px tall on a 412px screen`);
    assert(['auto', 'scroll'].includes(box.overflowY), `${story.slug}: the map does not scroll inside itself (overflow-y ${box.overflowY})`);
    assert(box.sideways <= 0 || box.overflowX === 'hidden', `${story.slug}: the map scrolls sideways by ${box.sideways}px (overflow-x ${box.overflowX})`);
  }
});

check('story-map-tiles', async (page) => {
  // Each tile of the map is a miniature of its photograph in the photograph's own proportions: decoration, about 40px tall, sharp, never a crop and never the full file.
  const stories = await allStories();
  if (stories.length === 0) throw new Skip('no story in content/gallery/stories');
  await page.setViewportSize({ width: 1360, height: 900 });
  for (const story of stories) {
    const perBlock = [];
    for (const section of story.data.sections) {
      if (section.type === 'block') perBlock.push(0);
      else if (perBlock.length) perBlock[perBlock.length - 1] += storyFrameCount({ sections: [section] });
    }
    if (perBlock.length === 0) continue;
    await open(page, `/gallery/stories/${story.slug}/`);
    await page.locator('[data-story-map] img').evaluateAll((imgs) => Promise.all(imgs.map((img) => { img.loading = 'eager'; return img.decode().catch(() => {}); })));
    const blocks = await page.locator('[data-story-map-item]').evaluateAll((items) => items.map((item) => [...item.querySelectorAll('.story-map-tiles img')].map((img) => { const box = img.getBoundingClientRect(); return { alt: img.getAttribute('alt'), width: img.naturalWidth, natural: img.naturalWidth / img.naturalHeight, ratio: img.clientWidth / img.clientHeight, height: box.height, hidden: img.closest('.story-map-tiles').getAttribute('aria-hidden') }; })));
    assert(blocks.length === perBlock.length, `${story.slug}: the map lists ${blocks.length} blocks, the JSON has ${perBlock.length}`);
    blocks.forEach((tiles, i) => {
      assert(tiles.length === perBlock[i], `${story.slug}: block ${i + 1} draws ${tiles.length} tiles for ${perBlock[i]} frames`);
      tiles.forEach((t) => {
        assert(t.alt === '' && t.hidden === 'true', `${story.slug}: a map tile is not decorative (alt "${t.alt}", aria-hidden ${t.hidden})`);
        assert(t.width >= 80 && t.width <= 160, `${story.slug}: a map tile source is ${t.width}px wide, expected 80 to 160px (sharp when drawn small, never the full photograph)`);
        assert(Math.abs(t.ratio - t.natural) / t.natural < 0.03, `${story.slug}: a map tile is cropped: drawn at ${t.ratio.toFixed(2)}, the photograph is ${t.natural.toFixed(2)}`);
        assert(t.height >= 36 && t.height <= 48, `${story.slug}: a map tile is ${t.height.toFixed(0)}px tall, expected 36 to 48px`);
      });
    });
  }
});

/** The frames of a story's roll rows: a horizontal-scroll section is a roll row. */
const rollFrames = (data) => data.sections.filter((s) => s.type === 'horizontal-scroll').reduce((sum, s) => sum + (s.images?.length ?? 0), 0);

check('story-roll-row', async (page) => {
  // A roll row is moved by the reader: arrow buttons and the arrow keys, with a count that follows it. The viewer lists each frame once.
  const stories = (await allStories()).filter(({ data }) => rollFrames(data) > 0);
  if (stories.length === 0) throw new Skip('no story with a roll row');
  await page.setViewportSize({ width: 1360, height: 850 });
  for (const story of stories) {
    await open(page, `/gallery/stories/${story.slug}/`);
    const roll = page.locator('[data-story-roll]').first();
    const total = story.data.sections.find((s) => s.type === 'horizontal-scroll').images.length;
    assert((await roll.locator('[data-roll-item]').count()) === total, `${story.slug}: the roll does not hold its ${total} frames`);
    const track = roll.locator('[data-roll-track]');
    assert((await track.getAttribute('role')) === 'region' && (await track.getAttribute('tabindex')) === '0', `${story.slug}: the roll is not one keyboard stop with a region role`);
    const count = roll.locator('[data-roll-count]');
    assert((await count.textContent()) === `1 of ${total}`, `${story.slug}: the count starts at "${await count.textContent()}"`);
    assert(await roll.locator('[data-roll-prev]').isDisabled(), `${story.slug}: previous is enabled on the first frame`);
    await roll.locator('[data-roll-next]').click();
    await page.waitForFunction((expected) => document.querySelector('[data-roll-count]')?.textContent === expected, `2 of ${total}`, { timeout: 4000 });
    await track.focus();
    await page.keyboard.press('ArrowRight');
    // Short rolls reach the end of their scroll early, and the count then reads the last frame; so the check wants any later count.
    await page.waitForFunction((earlier) => !earlier.includes(document.querySelector('[data-roll-count]')?.textContent), [`1 of ${total}`, `2 of ${total}`], { timeout: 4000 });
    assert((await page.locator('.lightbox-trigger').count()) === storyFrameCount(story.data), `${story.slug}: the viewer lists ${await page.locator('.lightbox-trigger').count()} frames, the story shows ${storyFrameCount(story.data)}`);
  }
});

check('story-focus', async (page) => {
  // The focus layout holds one photograph beside the text on a wide screen and swaps it as the text passes; on a phone the first frame is held at the top and each later frame sits in the text. The viewer lists each frame once.
  const stories = (await allStories()).filter(({ data }) => data.scenario === 'focus');
  if (stories.length === 0) throw new Skip('no story set to the focus layout');
  for (const story of stories) {
    const frames = storyFrameCount(story.data);
    await page.setViewportSize({ width: 1360, height: 850 });
    await open(page, `/gallery/stories/${story.slug}/`);
    const panel = page.locator('[data-focus-panel]');
    assert((await panel.evaluate((el) => getComputedStyle(el).position)) === 'sticky', `${story.slug}: the held photograph is not sticky`);
    assert((await page.locator('[data-focus-frame]').count()) === frames, `${story.slug}: the held photograph lists ${await page.locator('[data-focus-frame]').count()} frames, expected ${frames}`);
    assert((await page.locator('.lightbox-trigger').count()) === frames, `${story.slug}: the viewer lists ${await page.locator('.lightbox-trigger').count()} frames, expected ${frames}`);
    if (frames > 1) {
      await page.locator('[data-focus-step]').last().scrollIntoViewIfNeeded();
      await page.waitForFunction((last) => document.querySelector(`[data-focus-frame="${last}"]`)?.hasAttribute('data-active'), frames - 1, { timeout: 4000 });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, `/gallery/stories/${story.slug}/`);
    // On a phone the photograph is held at the top, still, and every frame after the first sits in the text.
    assert(await panel.isVisible() && (await panel.evaluate((el) => getComputedStyle(el).position)) !== 'sticky', `${story.slug}: on a phone the photograph is not shown at the top, or it is sticky`);
    const inText = await page.locator('[data-focus-inflow]:visible').count();
    assert(inText >= 1 ? inText > 0 : frames === 1, `${story.slug}: no frame sits in the text on a phone`);
    assert(!(await page.locator('[data-focus-first]').isVisible()), `${story.slug}: the first frame is shown twice on a phone`);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${story.slug}: the page scrolls sideways on a phone`);
  }
});

check('story-reduced-motion', async (page) => {
  // With reduced motion asked for, no story page runs an animation, the roll row jumps instead of gliding, and the focus layout swaps its frame without a fade.
  const stories = await allStories();
  if (stories.length === 0) throw new Skip('no story in content/gallery/stories');
  await page.setViewportSize({ width: 1360, height: 850 });
  for (const story of stories) {
    await open(page, `/gallery/stories/${story.slug}/`);
    await page.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((resolve) => setTimeout(resolve, 60)); }
      window.scrollTo(0, 0);
    });
    const running = await page.evaluate(() => (document.querySelector('.story-page')?.getAnimations({ subtree: true }) ?? []).filter((a) => a.playState === 'running' && Number(a.effect?.getComputedTiming().duration) > 1).map((a) => `${a.animationName ?? a.transitionProperty} on ${a.effect?.target?.tagName?.toLowerCase()}.${a.effect?.target?.className}`));
    assert(running.length === 0, `${story.slug}: ${running.length} animation(s) run under reduced motion, such as ${[...new Set(running)].slice(0, 3).join('; ')}`);
    const track = page.locator('[data-roll-track]').first();
    if ((await track.count()) > 0) {
      await page.locator('[data-roll-next]').first().click();
      await page.waitForTimeout(80);
      // A jump has arrived at the next frame; a glide is still on its way.
      const gap = await track.evaluate((el) => {
        const second = el.querySelector('[data-roll-item]:nth-child(2)');
        const target = Math.min(second.offsetLeft - (parseFloat(getComputedStyle(el).paddingLeft) || 0), el.scrollWidth - el.clientWidth);
        return Math.abs(el.scrollLeft - target);
      });
      assert(gap <= 1, `${story.slug}: the roll row is ${gap.toFixed(0)}px short of the next frame 80ms after Next under reduced motion (it glides)`);
    }
    const frame = page.locator('[data-focus-frame]').first();
    if ((await frame.count()) > 0) {
      const fade = await frame.evaluate((el) => getComputedStyle(el).transitionDuration);
      assert(isInstant(fade), `${story.slug}: the held photograph fades (transition-duration ${fade}) under reduced motion`);
    }
  }
}, { reducedMotion: 'reduce' });

check('story-copy-data', async (page) => {
  // The words a story page adds around the author's own (headings, labels, legends) live in content/about/story-copy.json, not in the components.
  const story = await firstStory();
  if (!story) throw new Skip('no story in content/gallery/stories');
  const copy = Object.fromEntries((await readContent('content/about/story-copy.json')).map((entry) => [entry.id, entry.text]));
  await page.setViewportSize({ width: 1360, height: 900 });
  await open(page, `/gallery/stories/${story.slug}/`);
  const text = async (selector) => (await page.locator(selector).first().textContent()).replace(/\s+/g, ' ').trim();
  assert((await text('.story-epilogue-body .story-block-when')) === copy['epilogue-heading'], `the epilogue heading is "${await text('.story-epilogue-body .story-block-when')}", story-copy.json says "${copy['epilogue-heading']}"`);
  assert((await text('.story-end')).toLowerCase() === copy['end-of-roll'].toLowerCase(), `the end band reads "${await text('.story-end')}", story-copy.json says "${copy['end-of-roll']}"`);
  // The map's index link exists only when the story has a contact sheet to lead to.
  if (await page.locator('[data-story-map] .story-map-index').count()) assert((await text('.story-map-index')) === copy['map-index-link'], `the map's index link reads "${await text('.story-map-index')}", story-copy.json says "${copy['map-index-link']}"`);
  if (story.data.sheet) {
    assert((await text('[data-story-sheet] h2')) === copy['sheet-heading'], 'the sheet heading is not the one in story-copy.json');
    const kept = keptFrames(story.data);
    const count = copy['sheet-count'].replace('{shot}', String(story.data.sheet.length)).replace('{kept}', String(kept));
    assert((await text('.story-sheet-count')) === count, `the sheet count reads "${await text('.story-sheet-count')}", expected "${count}"`);
  }
});

check('darkroom-viewer-back', async (page) => {
  // On a phone the Back gesture must close the open viewer, not leave the Darkroom; and closing the viewer any other way must not leave a stray history entry behind.
  await open(page, '/');
  await page.locator('header a[href="/gallery/"]').first().click();
  await page.waitForURL('**/gallery/');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { document.body.dataset.marker = 'kept'; });
  const frame = page.locator('.lightbox-trigger:visible').first();
  const closed = async (why) => assert((await page.locator('#gallery-lightbox[open]').count()) === 0, `the viewer is still open after ${why}`);
  const onDarkroom = async (why) => {
    assert(new URL(page.url()).pathname === '/gallery/', `${why} left the Darkroom for ${new URL(page.url()).pathname}`);
    assert((await page.evaluate(() => document.body.dataset.marker)) === 'kept', `${why} swapped the page instead of only closing the viewer`);
  };
  await frame.click();
  assert((await page.locator('#gallery-lightbox[open]').count()) === 1, 'the viewer did not open');
  await page.goBack();
  await page.waitForTimeout(400);
  await closed('Back');
  await onDarkroom('Back from the open viewer');
  await frame.click();
  await page.locator('#gallery-lightbox .gallery-lightbox-close').click();
  await page.waitForTimeout(400);
  await closed('Close');
  await onDarkroom('Close');
  await frame.click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await closed('Escape');
  await onDarkroom('Escape');
  // Three open-and-close rounds later one Back still leaves for the page before the Darkroom.
  await page.goBack();
  await page.waitForURL((u) => u.pathname === '/');
});

check('reads-full-screen', async (page) => {
  await page.setViewportSize({ width: 1360, height: 800 });
  await open(page, '/reads/');
  assert((await page.locator('[data-header]').count()) === 0, 'the site header is still on the Reads page');
  assert((await page.locator('footer').count()) === 1, 'the Reads page lost its footer and the licence notice in it');
  const back = page.locator('[data-reads-back]');
  assert((await back.count()) === 1, 'no back link on the Reads page');
  const stage = await page.locator('#reads-stage').evaluate((el) => ({ top: el.getBoundingClientRect().top, height: el.getBoundingClientRect().height }));
  assert(stage.top === 0 && Math.abs(stage.height - 800) < 2, `the stage is ${Math.round(stage.height)}px tall from ${stage.top}, expected the full 800px window`);
  // The theme switch is reachable and works.
  const before = await page.evaluate(() => document.documentElement.dataset.theme);
  await page.locator('[data-theme-toggle]').click({ timeout: 5000 });
  await page.waitForFunction((was) => document.documentElement.dataset.theme !== was, before, { timeout: 3000 });
  await page.locator('[data-theme-toggle]').click({ timeout: 5000 });
  await page.waitForFunction((was) => document.documentElement.dataset.theme === was, before, { timeout: 3000 });
  // The back link is a small link, not a boxed button.
  const box = await back.evaluate((el) => { const s = getComputedStyle(el); return { border: s.borderTopWidth, background: s.backgroundColor }; });
  assert(box.border === '0px' && /rgba\(0, 0, 0, 0\)|transparent/.test(box.background), `the back link is boxed (${box.border}, ${box.background})`);
  // The link is labelled "Back to the Library", so it goes to the Library wherever the visitor came from.
  await back.click();
  await page.waitForURL('**/library/', { timeout: 5000 });
  await open(page, '/colophon/');
  await page.evaluate(() => { location.href = '/reads/'; });
  await page.waitForURL('**/reads/');
  await page.locator('[data-reads-back]').click();
  await page.waitForURL('**/library/', { timeout: 5000 });
});

check('essay-toc-stays-reachable', async (page) => {
  await page.setViewportSize({ width: 1360, height: 480 });
  await open(page, '/articles/threejs-offscreencanvas-web-worker-pagespeed/');
  await page.evaluate(() => window.scrollTo(0, 1600));
  await page.waitForTimeout(300);
  const m = await page.evaluate(() => {
    const rail = document.getElementById('table-of-contents').getBoundingClientRect();
    const title = document.querySelector('.toc-title').getBoundingClientRect();
    const box = document.querySelector('[data-reading-progress]').getBoundingClientRect();
    const list = document.querySelector('.toc-list');
    // The header element keeps its 102px box so the page does not move; the bar a reader sees condenses to 64px inside it.
    const header = document.querySelector('[data-header] .nav-container').getBoundingClientRect();
    return { railBottom: rail.bottom, title: title.top, box: box.bottom, boxTop: box.top, boxVisibleH: box.height, win: window.innerHeight, headerBottom: header.bottom, scrolls: list.scrollHeight > list.clientHeight, listH: list.clientHeight };
  });
  assert(m.title >= m.headerBottom - 1, `the contents label (${Math.round(m.title)}) is under the header (${Math.round(m.headerBottom)})`);
  assert(m.box <= m.win, `the reading-progress box ends at ${Math.round(m.box)}, below the ${m.win}px window`);
  assert(m.scrolls && m.listH > 40, `the heading list should scroll inside a short window (list ${Math.round(m.listH)}px, scrolls: ${m.scrolls})`);
  // The last heading is still reachable by scrolling the list itself.
  const reachable = await page.locator('.toc-list').evaluate((el) => { el.scrollTop = el.scrollHeight; const last = el.querySelector('.toc-item:last-child').getBoundingClientRect(); const box = el.getBoundingClientRect(); return last.bottom <= box.bottom + 1; });
  assert(reachable, 'the last heading cannot be scrolled into view in the contents');
});

check('essay-marginalia', async (page) => {
  await open(page, '/articles/threejs-offscreencanvas-web-worker-pagespeed/');
  // Give the page two footnotes the way markdown renders them and run its own script. The essay already has real
  // ones now, so they go first: the check pins the placement of exactly these two. They sit on the second and fourth
  // paragraphs: a note is never placed above the column's hint, so a mark in a one-line first paragraph sits under that floor.
  const result = await page.evaluate(async () => {
    const body = document.getElementById('article-body');
    body.querySelectorAll('.marginalia, section[data-footnotes]').forEach((el) => el.remove());
    body.querySelectorAll('a[data-footnote-ref]').forEach((ref) => (ref.closest('sup') ?? ref).remove());
    const paragraphs = [...body.querySelectorAll('.prose-content > p')];
    [1, 3].forEach((at, i) => {
      const sup = document.createElement('sup');
      sup.innerHTML = `<a href="#user-content-fn-${i + 1}" data-footnote-ref id="user-content-fnref-${i + 1}">${i + 1}</a>`;
      paragraphs[at].append(sup);
    });
    const section = document.createElement('section');
    section.className = 'footnotes';
    section.setAttribute('data-footnotes', '');
    section.innerHTML = '<ol><li id="user-content-fn-1"><p>First note. <a href="#user-content-fnref-1" data-footnote-backref>back</a></p></li><li id="user-content-fn-2"><p>Second note. <a href="#user-content-fnref-2" data-footnote-backref>back</a></p></li></ol>';
    body.querySelector('.prose-content').append(section);
    document.dispatchEvent(new Event('astro:page-load'));
    // The notes are placed by a ResizeObserver, which runs after the next layout: until then they all sit at the top of the column.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const notes = [...body.querySelectorAll('.marginalia .margin-note')].map((note) => note.getBoundingClientRect().top + scrollY);
    const refs = [...body.querySelectorAll('a[data-footnote-ref]')].map((ref) => ref.getBoundingClientRect().top + scrollY);
    return { notes, refs, columns: body.classList.contains('has-marginalia'), listHidden: section.classList.contains('moved-to-margin') };
  });
  assert(result.columns && result.notes.length === 2, `expected two margin notes, found ${result.notes.length}`);
  result.notes.forEach((top, i) => assert(Math.abs(top - result.refs[i]) < 40, `note ${i + 1} sits ${Math.round(top - result.refs[i])}px from its reference`));
  assert(result.listHidden, 'the footnote list is still visible beside the margin notes');
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.waitForTimeout(300);
  assert((await page.locator('.marginalia').count()) === 0, 'margin notes stay on a narrow screen');
});

check('essay-code-editor', async (page) => {
  await open(page, "/articles/threejs-offscreencanvas-web-worker-pagespeed/");
  const blocks = await page.locator('.expressive-code figure.frame:not(.is-terminal)').evaluateAll((els) =>
    els.map((el) => {
      const lum = (rgb) => { const [r, g, b] = rgb.match(/\d+(\.\d+)?/g).map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
      const pre = el.querySelector('pre');
      const colours = new Set([...el.querySelectorAll('pre span')].map((span) => getComputedStyle(span).color));
      return { title: el.querySelector('figcaption .title')?.textContent.trim() ?? '', ground: lum(getComputedStyle(pre).backgroundColor), colours: colours.size };
    }),
  );
  assert(blocks.length > 0, 'no code blocks on the essay page');
  for (const [i, block] of blocks.entries()) {
    assert(block.title !== '', `code block ${i} has no editor tab title`);
    assert(block.ground < 0.2, `code block ${i} is not on a dark ground in the light theme (${block.ground.toFixed(2)})`);
    assert(block.colours >= 2, `code block ${i} shows ${block.colours} syntax colours`);
  }
});

check('notebook-strip', async (page) => {
  await open(page, '/bits/');
  const links = await page.locator('[data-recently-tended] a').count();
  assert(links >= 3, `expected at least 3 links in the recently tended strip, found ${links}`);
  const dates = await page.locator('[data-recently-tended] time').evaluateAll((els) => els.map((el) => Date.parse(el.getAttribute('datetime'))));
  assert(dates.every((t, i) => i === 0 || t <= dates[i - 1]), `strip dates are not newest first: ${dates}`);
});

check('notebook-empty-links', async (page) => {
  await open(page, '/bits/');
  const cards = await page.locator('[data-notebook-card][data-kind="link"]').count();
  await page.locator('[data-notebook-filter] button[data-kind="link"]').click();
  const visible = await page.locator('[data-notebook-card]:not([hidden])').count();
  if (cards === 0) {
    // No link posts: the chip shows a message instead of an empty list.
    assert(visible === 0, `${visible} cards still show under the Links chip`);
    const empty = page.locator('[data-notebook-empty]:not([hidden])');
    assert((await empty.count()) === 1, 'no empty-state message under the Links chip');
    assert((await empty.textContent()).trim().length > 10, 'empty-state message is blank');
    return;
  }
  // Link posts exist: the chip shows exactly those, each naming the piece it is about.
  assert(visible === cards, `${visible} cards show under the Links chip, expected ${cards}`);
  const kinds = await page.locator('[data-notebook-card]:not([hidden])').evaluateAll((els) => els.map((el) => el.getAttribute('data-kind')));
  assert(kinds.every((kind) => kind === 'link'), `the Links chip shows other kinds: ${kinds}`);
  const about = await page.locator('[data-notebook-card][data-kind="link"] .card-about').count();
  assert(about === cards, `${about} of ${cards} link cards name the piece they are about`);
  assert((await page.locator('[data-notebook-empty]:not([hidden])').count()) === 0, 'an empty-state message shows beside link posts');
});

check('pattern-contents-short', async (page) => {
  const files = (await readdir(new URL('../../content/patterns/', import.meta.url))).filter((f) => /\.mdx?$/.test(f));
  assert(files.length > 0, 'no patterns to check');
  for (const file of files) {
    await open(page, `/patterns/${file.replace(/\.mdx?$/, '')}/`);
    // No current pattern is long enough for a contents list; each one shows how long it takes to read.
    assert((await page.locator('#table-of-contents').count()) === 0, `${file} shows a contents list`);
    const meta = await page.locator('.pattern-meta').textContent();
    assert(/\d+ min read/.test(meta), `${file} meta line has no reading time: ${meta.trim()}`);
  }
});

check('notebook-pattern-reading-time', async (page) => {
  await open(page, '/bits/');
  const kinds = await page.locator('[data-notebook-card]').evaluateAll((els) => els.map((el) => ({ kind: el.getAttribute('data-kind'), line: el.querySelector('.card-kind')?.textContent.replace(/\s+/g, ' ').trim() })));
  const patterns = kinds.filter((k) => k.kind === 'pattern');
  assert(patterns.length > 0, 'no pattern cards on the Notebook');
  for (const { line } of patterns) assert(/\d+ min\b/.test(line), `a pattern card shows no reading time: ${line}`);
  for (const { kind, line } of kinds.filter((k) => k.kind !== 'pattern')) assert(!/\d+ min\b/.test(line), `a ${kind} card shows a reading time: ${line}`);
});

check('notebook-cards-not-clipped', async (page) => {
  await open(page, '/bits/');
  // A card tilts a little, so its corners reach past its cell. The list must leave room for that, or the last card is cut off.
  const clipped = await page.evaluate(() => {
    const list = document.querySelector('[data-notebook-cards]').getBoundingClientRect();
    return [...document.querySelectorAll('[data-notebook-card]')]
      .map((card) => ({ title: card.querySelector('.card-title')?.textContent, rect: card.getBoundingClientRect() }))
      .filter(({ rect }) => rect.top < list.top - 0.5 || rect.bottom > list.bottom + 0.5 || rect.left < list.left - 3 || rect.right > list.right + 3)
      .map(({ title }) => title);
  });
  assert(clipped.length === 0, `${clipped.length} cards reach outside the list and can be clipped: ${clipped.slice(0, 3).join('; ')}`);
});

check('notebook-reduced-motion', async (page) => {
  await open(page, '/bits/');
  const card = page.locator('[data-notebook-card]').first();
  assert((await card.count()) === 1, 'no notebook cards');
  // The wiggle only runs on hover, so hover before reading the animation.
  await card.hover();
  const style = await card.evaluate((el) => {
    const hold = el.querySelector('.hold');
    return {
      transition: getComputedStyle(el).transitionDuration,
      holdAnimation: hold ? getComputedStyle(hold).animationName : null,
      holdTransition: hold ? getComputedStyle(hold).transitionDuration : null,
    };
  });
  assert(style.holdAnimation !== null, 'the card has no pin, clip or ruler');
  assert(isInstant(style.transition), `card transition-duration is ${style.transition}`);
  assert(style.holdAnimation === 'none', `pin, clip or ruler animation is ${style.holdAnimation}`);
  assert(isInstant(style.holdTransition), `pin, clip or ruler transition-duration is ${style.holdTransition}`);
}, { reducedMotion: 'reduce' });

check('notebook-maturity-key', async (page) => {
  const stages = (await readContent('content/about/maturity.json')).length;
  await open(page, '/bits/');
  const items = await page.locator('[data-maturity-key] li').evaluateAll((els) => els.map((el) => ({ id: el.getAttribute('data-maturity'), icon: el.querySelectorAll('svg[aria-hidden="true"] path').length, name: el.querySelector('.maturity-key-name')?.textContent.trim(), desc: el.querySelector('.maturity-key-desc')?.textContent.trim() })));
  assert(items.length === stages, `the key shows ${items.length} stages, maturity.json has ${stages}`);
  for (const item of items) assert(item.icon > 0 && item.name && item.desc, `key entry is missing its icon, name or line: ${JSON.stringify(item)}`);
  // Every stamp on a card carries the same drawing as the key.
  const bare = await page.locator('[data-notebook-card] .card-stamp').evaluateAll((els) => els.filter((el) => !el.parentElement.querySelector('svg path')).length);
  assert(bare === 0, `${bare} card stamps have no icon`);
});

check('bench-stats', async (page) => {
  const stats = (await readContent('content/projects/projects.json')).open_source_contributions_stats;
  const expected = {
    total_contributions: stats.total_contributions,
    total_pull_requests: stats.total_pull_requests,
    total_commits: stats.total_commits,
    total_repositories: stats.total_repositories,
    account_age_years: Math.floor(Number(stats.account_age_years)),
  };
  await open(page, '/projects/');
  const tiles = await page.locator('[data-stat-tile]').evaluateAll((els) => els.map((el) => [el.getAttribute('data-stat'), el.textContent]));
  assert(tiles.length === 5, `expected 5 stat tiles, found ${tiles.length}`);
  for (const [key, text] of tiles) {
    const shown = Number(text.match(/[\d,]+/)?.[0].replace(/,/g, ''));
    assert(shown === expected[key], `tile ${key} shows ${shown}, projects.json says ${expected[key]}`);
  }
  const years = tiles.find(([key]) => key === 'account_age_years')?.[1] ?? '';
  assert(/\d\s*\+/.test(years), `years tile should read N+, got "${years.trim()}"`);
});

check('patterns-empty', async (page) => {
  const files = (await readdir(new URL('../../content/patterns/', import.meta.url))).filter((name) => /\.mdx?$/.test(name));
  await open(page, '/patterns/');
  const text = await page.locator('main').innerText();
  assert(!/undefined|null/.test(text), 'patterns page text has a placeholder word');
  if (files.length === 0) {
    const empty = page.locator('[data-patterns-empty]');
    assert((await empty.count()) === 1, 'no empty-state message on /patterns/');
    assert((await empty.textContent()).trim().length > 10, 'empty-state message is blank');
    return;
  }
  assert((await page.locator('[data-patterns-empty]').count()) === 0, 'an empty-state message shows beside patterns');
  const shown = await page.locator('[data-patterns] .item').count();
  assert(shown === files.length, `${shown} patterns show, content/patterns has ${files.length}`);
  // The domain chips filter in place.
  const domains = await Promise.all(files.map(async (name) => (await readFile(new URL(`../../content/patterns/${name}`, import.meta.url), 'utf8')).match(/^domain:\s*(\S+)/m)?.[1]));
  const first = domains[0];
  await page.locator(`[data-domain-filter] button[data-domain="${first}"]`).click();
  const filtered = await page.locator('[data-patterns] .item:not([hidden])').count();
  assert(filtered === domains.filter((d) => d === first).length, `${filtered} patterns show for ${first}, expected ${domains.filter((d) => d === first).length}`);
});

/** Record the theme at DOMContentLoaded on every document this page loads, so a flash of the wrong theme shows up. */
const recordFirstPaintTheme = (page) =>
  page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const seen = JSON.parse(sessionStorage.getItem('test-theme-at-dcl') ?? '[]');
      seen.push(document.documentElement.getAttribute('data-theme'));
      sessionStorage.setItem('test-theme-at-dcl', JSON.stringify(seen));
    });
  });
const themeAtLoads = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('test-theme-at-dcl') ?? '[]'));
const theme = (page) => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
const storedTheme = (page) => page.evaluate(() => localStorage.getItem('theme'));
/** The notice opens about a second after the page and eases in from zero height, so give it time before saying it is not shown. */
const noticeShown = (page) =>
  page
    .waitForFunction(() => {
      const n = document.querySelector('[data-darkroom-notice]');
      return !!n && !n.hidden && n.getBoundingClientRect().height > 0;
    }, undefined, { timeout: 3000 })
    .then(() => true, () => false);
/** The notice eases out, so `hidden` lands after its exit transition. */
const noticeClosed = (page) =>
  page.waitForFunction(() => document.querySelector('[data-darkroom-notice]')?.hidden === true, undefined, { timeout: 2000 }).then(() => true, () => false);

/** A visitor whose own theme is light, on the home page, ready to walk into the Darkroom. */
const lightVisitor = async (page) => {
  await recordFirstPaintTheme(page);
  await open(page, '/');
  await page.evaluate(() => {
    localStorage.setItem('theme', 'light');
    document.documentElement.setAttribute('data-theme', 'light');
  });
};

check('darkroom-dark', async (page) => {
  await lightVisitor(page);
  await open(page, '/gallery/');
  const loads = await themeAtLoads(page);
  assert(loads.at(-1) === 'dark', `the Darkroom was ${loads.at(-1)} at DOMContentLoaded (a flash of the visitor's theme)`);
  assert(await noticeShown(page), 'the notice explaining the dark ground is not visible');
  assert((await storedTheme(page)) === 'light', `entering the Darkroom changed the visitor's stored theme to ${await storedTheme(page)}`);
  await page.reload({ waitUntil: 'load' });
  assert(!(await noticeShown(page)), 'the notice came back after a reload');
  assert((await theme(page)) === 'dark', 'a reload left the Darkroom');
});

check('darkroom-switch-to-light', async (page) => {
  await lightVisitor(page);
  await open(page, '/gallery/');
  assert(await noticeShown(page), 'the notice is not visible');
  await page.locator('[data-darkroom-switch]').click();
  // The toggle eases the change in with a view transition, so wait for it to land.
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light', undefined, { timeout: 3000 }).catch(() => {});
  assert((await theme(page)) === 'light', `"Switch to light" left the theme at ${await theme(page)}`);
  assert(await noticeClosed(page), 'the notice stays after "Switch to light"');
  await page.reload({ waitUntil: 'load' });
  assert((await theme(page)) === 'light', 'the choice to switch to light did not survive a reload');
});

check('darkroom-restore', async (page) => {
  await lightVisitor(page);
  await open(page, '/gallery/');
  assert((await theme(page)) === 'dark', 'the Darkroom is not dark');
  await page.goto(url('/'), { waitUntil: 'load' });
  assert((await theme(page)) === 'light', `leaving the Darkroom left the theme at ${await theme(page)}`);
  await page.goBack({ waitUntil: 'load' });
  assert((await theme(page)) === 'dark', 'Back into the Darkroom is not dark');
  await page.goForward({ waitUntil: 'load' });
  assert((await theme(page)) === 'light', `Forward out of the Darkroom left the theme at ${await theme(page)}`);
  assert((await storedTheme(page)) === 'light', `the visitor's stored theme became ${await storedTheme(page)}`);
});

check('darkroom-abandoned', async (page) => {
  // A visitor who closes the tab inside the Darkroom comes back in a new session: sessionStorage is gone.
  await lightVisitor(page);
  await open(page, '/gallery/');
  await page.evaluate(() => sessionStorage.clear());
  await page.goto(url('/contact/'), { waitUntil: 'load' });
  assert((await theme(page)) === 'light', `a new session after the Darkroom opens ${await theme(page)}; the visitor's theme was light`);
  assert((await storedTheme(page)) === 'light', `the stored theme is ${await storedTheme(page)}`);
});

check('darkroom-restore-router', async (page) => {
  // The same walk with the site's own navigation (a router swap, not a page load) in and out of the Darkroom.
  await lightVisitor(page);
  await page.locator('header a[href="/gallery/"]').first().click();
  await page.waitForURL('**/gallery/');
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark', null, { timeout: 5000 });
  await page.locator('header a.nav-name').click();
  await page.waitForURL((u) => u.pathname === '/');
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light', null, { timeout: 5000 }).catch(() => {});
  assert((await theme(page)) === 'light', `leaving the Darkroom through the header left the theme at ${await theme(page)}`);
  await page.goBack();
  await page.waitForURL('**/gallery/');
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark', null, { timeout: 5000 }).catch(() => {});
  assert((await theme(page)) === 'dark', 'Back into the Darkroom is not dark after a router swap');
  await page.goForward();
  await page.waitForURL((u) => u.pathname === '/');
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light', null, { timeout: 5000 }).catch(() => {});
  assert((await theme(page)) === 'light', `Forward out of the Darkroom left the theme at ${await theme(page)}`);
  assert((await storedTheme(page)) === 'light', `the visitor's stored theme became ${await storedTheme(page)}`);
});
check('darkroom-notice-escape', async (page) => {
  await lightVisitor(page);
  await open(page, '/gallery/');
  assert(await noticeShown(page), 'the notice is not shown');
  assert((await page.locator('[role="status"] [data-darkroom-notice]').count()) === 1, 'the notice is not inside a live region that was already in the page');
  await page.keyboard.press('Escape');
  assert(await noticeClosed(page), 'Escape did not close the notice');
});
check('darkroom-restore-webkit', async () => {
  const browser = await webkit.launch();
  try {
    const page = await (await browser.newContext()).newPage();
    await lightVisitor(page);
    await open(page, '/gallery/');
    assert((await theme(page)) === 'dark', 'WebKit: the Darkroom is not dark');
    await page.goto(url('/'), { waitUntil: 'load' });
    await page.goBack({ waitUntil: 'load' });
    await page.goForward({ waitUntil: 'load' });
    assert((await theme(page)) === 'light', `WebKit: Forward out of the Darkroom left the theme at ${await theme(page)}`);
    assert((await storedTheme(page)) === 'light', `WebKit: the visitor's stored theme became ${await storedTheme(page)}`);
  } finally {
    await browser.close();
  }
});

check('darkroom-subpages', async (page) => {
  const paths = (await sitemapPaths()).filter((path) => path.startsWith('/gallery/') && path !== '/gallery/');
  assert(paths.length > 0, 'no gallery sub-pages in the sitemap');
  const story = paths.find((path) => path.startsWith('/gallery/stories/'));
  for (const path of [paths.find((p) => !p.startsWith('/gallery/stories/')), story].filter(Boolean)) {
    await lightVisitor(page);
    await open(page, path);
    assert((await theme(page)) === 'dark', `${path} is ${await theme(page)}, expected dark`);
  }
});

check('darkroom-two-rows', async (page) => {
  await open(page, '/gallery/');
  const region = page.locator('[data-frame-scroll]:visible').first();
  assert((await region.count()) === 1, 'no scrollable frame region in the open folder');
  const metrics = await region.evaluate((el) => {
    const tops = [...new Set([...el.querySelectorAll('[data-frame]')].map((frame) => Math.round(frame.getBoundingClientRect().top)))];
    return { tops: tops.length, pitch: tops.length > 1 ? tops[1] - tops[0] : 0, height: el.clientHeight, content: el.scrollHeight };
  });
  assert(metrics.tops > 2, `this check needs a folder with more than two rows, the open folder has ${metrics.tops}`);
  assert(metrics.height <= metrics.pitch * 2 + 4, `the frame region is ${metrics.height}px tall, two rows are ${metrics.pitch * 2}px`);
  assert(metrics.content > metrics.height, 'the frame region does not scroll');
  const hint = page.locator('[data-scroll-hint]:visible').first();
  assert((await hint.count()) === 1, 'no hint that the frames scroll');
  assert(/scroll/i.test(await hint.textContent()), 'the scroll hint does not say scroll');
  await region.evaluate((el) => { el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event('scroll')); });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-scroll-hint]')).opacity === '0', undefined, { timeout: 2000 });
});

check('darkroom-folder', async (page) => {
  await open(page, '/gallery/');
  let checked = 0;
  for (const { data: gallery } of galleryData().galleries) {
    // Frames carry data-folder too (the viewer reads it), so name the folder buttons by their class.
    const folder = page.locator(`button.folder[data-folder="${gallery.directory}"]`);
    assert((await folder.count()) === 1, `no folder button for ${gallery.directory}`);
    await folder.click();
    const frames = await page.locator(`[data-folder-panel="${gallery.directory}"]:not([hidden]) [data-frame]`).count();
    assert(frames === gallery.images.length, `${gallery.directory} lists ${frames} frames, the category has ${gallery.images.length}`);
    const count = Number((await folder.locator('[data-folder-count]').textContent()).trim());
    assert(count === gallery.images.length, `${gallery.directory} folder count is ${count}, the category has ${gallery.images.length}`);
    checked++;
  }
  assert(checked > 0, 'no gallery folders were checked');
  const frame = page.locator('[data-folder-panel]:not([hidden]) [data-frame]').first();
  await frame.click();
  const status = (await page.locator('[data-selected-frame]').textContent()).trim();
  assert(status.length > 10, 'selecting a frame shows nothing in the status bar');
});

check('library-empty', async (page) => {
  const books = await readContent('content/library/books.json');
  assert(Array.isArray(books), 'books.json is not a list');
  await open(page, '/library/');
  const text = await page.locator('main').innerText();
  assert(!/undefined|null/.test(text), 'library page text has a placeholder word');
  if (books.length === 0) {
    const empty = page.locator('[data-library-empty]');
    assert((await empty.count()) === 1, 'no empty-state message for the book list');
    assert((await empty.textContent()).trim().length > 10, 'the empty-state message is blank');
    return;
  }
  assert((await page.locator('[data-library-empty]').count()) === 0, 'an empty-state message shows beside books');
  assert((await page.locator('[data-library-count]').textContent()).trim() === `${books.length} ${books.length === 1 ? 'book' : 'books'}`, 'the book count does not match books.json');
  const reading = await page.locator('[data-reading-book]').count();
  const spines = await page.locator('[data-spine]').count();
  assert(reading === books.filter((book) => book.status === 'reading').length, `${reading} reading books show, books.json has ${books.filter((book) => book.status === 'reading').length}`);
  assert(spines === books.filter((book) => book.status === 'read').length, `${spines} spines show, books.json has ${books.filter((book) => book.status === 'read').length} read books`);
  assert((await page.locator('dialog.book-dialog').count()) === books.length, 'there is not one dialog per book');
  // Spine widths spread between the narrowest and widest, and no spine is under the minimum.
  const widths = await page.locator('[data-spine]').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width));
  assert(Math.min(...widths) >= 30 && Math.max(...widths) <= 72.5, `spine widths run ${Math.min(...widths)} to ${Math.max(...widths)}, expected 30 to 72`);
  // A click opens the book's own dialog with its take; Escape closes it.
  const first = page.locator('[data-spine]').first();
  const id = await first.getAttribute('data-book-open');
  await first.click();
  assert(await page.locator(`#${id}`).evaluate((node) => node.open), 'clicking a spine did not open its dialog');
  await page.keyboard.press('Escape');
  assert(!(await page.locator(`#${id}`).evaluate((node) => node.open)), 'Escape did not close the dialog');
  // A phone-width page must not scroll sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  assert(scrollWidth <= 390, `the library scrolls sideways at 390px (${scrollWidth}px)`);
});

check('library-quotes', async (page) => {
  await open(page, '/library/');
  const hrefs = await page.locator('main a').evaluateAll((els) => els.map((el) => el.getAttribute('href')));
  assert(hrefs.includes('/reads/'), 'the Library does not link to /reads/');
  const quotes = await page.locator('[data-library-quotes] blockquote').count();
  assert(quotes >= 3, `expected at least 3 quotes under the books, found ${quotes}`);
  await open(page, '/reads/');
  assert((await page.locator('a[data-reads-back][href="/library/"]').count()) === 1, 'the Reads page has no back link to the Library');
});

check('colophon-facts', async (page) => {
  const facts = await readContent('content/about/colophon-facts.json');
  assert(facts.length >= 6, `expected the stack facts, found ${facts.length}`);
  await open(page, '/colophon/');
  const text = await page.locator('main').innerText();
  // Labels are set in capitals by CSS, and innerText returns them that way.
  const missing = facts.filter((fact) => !text.includes(fact.value) || !text.toLowerCase().includes(fact.label.toLowerCase()));
  assert(missing.length === 0, `colophon lacks ${missing.map((fact) => fact.label)}`);
  const log = page.locator('[data-changelog] li, [data-changelog-empty]');
  assert((await log.count()) >= 1, 'the changelog shows neither entries nor an empty state');
  assert(!/undefined|null/.test(text), 'colophon text has a placeholder word');
});

check('colophon-writeup', async (page) => {
  const copy = (await readContent('content/about/page-copy.json')).find((entry) => entry.id === 'colophon');
  assert(copy.heading && Array.isArray(copy.body) && copy.body.length >= 3, 'page-copy.json has no write-up (heading and at least three paragraphs) for the colophon');
  await open(page, '/colophon/');
check('colophon-changelog-expander', async (page) => {
  const entries = await readContent('content/about/changelog.json');
  const copy = (await readContent('content/about/page-copy.json')).find((entry) => entry.id === 'colophon');
  assert(copy.labels?.showAll?.includes('{count}') && copy.labels?.showFewer, 'page-copy.json has no showAll (with {count}) and showFewer labels for the colophon');
  assert(entries.length > 10, `the expander needs more than 10 changelog entries, found ${entries.length}`);
  await open(page, '/colophon/');
  const shown = page.locator('[data-changelog] li');
  assert((await shown.count()) === 10, `expected 10 entries in view, found ${await shown.count()}`);
  const newest = [...entries].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 10).map((entry) => entry.version);
  const seen = (await shown.locator('.entry-version').allTextContents()).map((text) => text.trim());
  // Entries that share a date may come in either order, so compare the two lists as sets and the dates as a sequence.
  assert(JSON.stringify([...seen].sort()) === JSON.stringify([...newest].sort()), `the visible entries are not the 10 newest: ${JSON.stringify(seen)}`);
  const dates = await shown.locator('time').evaluateAll((els) => els.map((el) => el.getAttribute('datetime')));
  assert(dates.every((date, index) => index === 0 || date <= dates[index - 1]), `the entries are not newest first: ${JSON.stringify(dates)}`);
  const details = page.locator('details[data-changelog-more]');
  assert((await details.count()) === 1, 'expected one disclosure for the earlier entries');
  assert(!(await details.evaluate((el) => el.open)), 'the earlier entries start open');
  const earlier = page.locator('[data-changelog-earlier] li');
  assert((await earlier.count()) === entries.length - 10, `expected ${entries.length - 10} earlier entries, found ${await earlier.count()}`);
  assert(!(await earlier.first().isVisible()), 'an earlier entry shows while the disclosure is closed');
  const closedLabel = copy.labels.showAll.replace('{count}', String(entries.length));
  const summary = details.locator('summary');
  assert((await summary.innerText()).trim() === closedLabel, `the closed label is "${await summary.innerText()}", expected "${closedLabel}"`);
  await summary.click();
  assert(await earlier.first().isVisible(), 'the earlier entries do not show after the control is pressed');
  assert((await summary.innerText()).trim() === copy.labels.showFewer, `the open label is "${await summary.innerText()}", expected "${copy.labels.showFewer}"`);
  await page.keyboard.press('Enter');
  assert(!(await details.evaluate((el) => el.open)), 'Enter on the focused control does not close it');
  const box = await summary.boundingBox();
  assert(box.height >= 44, `the control is ${box.height}px high, under 44px`);
});

  const heading = await page.locator('main h2', { hasText: copy.heading }).count();
  assert(heading === 1, `expected one "${copy.heading}" heading, found ${heading}`);
  const paragraphs = (await page.locator('[data-colophon-writeup] p').allTextContents()).map((text) => text.trim());
  assert(JSON.stringify(paragraphs) === JSON.stringify(copy.body), `the write-up paragraphs differ from page-copy.json: ${JSON.stringify(paragraphs)}`);
});

check('contact-intent', async (page) => {
  const intents = await readContent('content/about/contact-intents.json');
  assert(intents.length === 4, `expected four intents in contact-intents.json, found ${intents.length}`);
  await open(page, '/contact/?intent=work');
  const radios = await page.locator('[role="radio"]').evaluateAll((els) => els.map((el) => ({ label: el.querySelector('.subject-label')?.textContent.trim(), checked: el.getAttribute('aria-checked') })));
  assert(radios.length === 4, `expected 4 radios, found ${radios.length}`);
  const work = intents.find((intent) => intent.id === 'work');
  const checked = radios.filter((radio) => radio.checked === 'true');
  assert(checked.length === 1 && checked[0].label === work.label, `checked radio is ${JSON.stringify(checked)}, expected "${work.label}"`);
  for (const id of ['hire', 'writing', 'hello']) {
    await open(page, `/contact/?intent=${id}`);
    const label = await page.locator('[role="radio"][aria-checked="true"] .subject-label').textContent();
    assert(label.trim() === intents.find((intent) => intent.id === id).label, `?intent=${id} selected "${label.trim()}"`);
  }
  await open(page, '/contact/?intent=nonsense');
  assert((await page.locator('[role="radio"][aria-checked="true"]').count()) === 0, 'an unknown intent selected a radio');
  await open(page, '/contact/');
  assert((await page.locator('[role="radio"][aria-checked="true"]').count()) === 0, 'no intent should be preselected');
});

// Enter confirms a candidate in an input method editor (Japanese, Chinese, Korean). It must not also move the stepper on.
check('contact-ime-enter', async (page) => {
  await open(page, '/contact/');
  await page.locator('.subject-card').first().click();
  await page.locator('#next-btn').click();
  const step = () => page.locator('.form-step.active').getAttribute('data-form-step');
  await page.waitForFunction(() => document.querySelector('.form-step.active')?.getAttribute('data-form-step') === '2');
  await page.locator('#name').fill('Ada Example');
  await page.locator('#email').fill('ada@example.com');
  const press = (init) => page.locator('#name').evaluate((el, eventInit) => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...eventInit }));
  }, init);
  await press({ isComposing: true });
  await press({ keyCode: 229 });
  await page.waitForTimeout(600);
  assert((await step()) === '2', `an Enter that confirms a composition moved the stepper to step ${await step()}`);
  await page.locator('#name').press('Enter');
  await page.waitForFunction(() => document.querySelector('.form-step.active')?.getAttribute('data-form-step') === '3', undefined, { timeout: 3000 })
    .catch(() => { throw new Error('a plain Enter no longer advances the stepper'); });
});

check('search-types', async (page) => {
  await open(page, '/search/?q=worker');
  await page.waitForSelector('[data-result]', { timeout: 8000 });
  const types = await page.locator('[data-result] [data-result-type]').allTextContents();
  assert(types.length > 0 && types.every((type) => type.trim().length > 0), 'results have no type labels');
  assert(types.some((type) => /essay/i.test(type)), `no essay result for "worker": ${[...new Set(types)]}`);
  assert((await page.locator('[data-result] mark').count()) >= 1, 'no matched word is marked');
  const marked = (await page.locator('[data-result] mark').allTextContents()).every((text) => /worker/i.test(text));
  assert(marked, 'a <mark> holds text that is not the query');
  // The chips narrow the list by type.
  const chips = page.locator('[data-search-types] button');
  assert((await chips.count()) >= 3, 'expected type chips');
  const all = await page.locator('[data-result]:not([hidden])').count();
  await page.locator('[data-search-types] button[data-type="quote"]').click();
  const quotes = await page.locator('[data-result]:not([hidden])').count();
  assert(quotes < all, `the Quotes chip did not narrow ${all} results (${quotes})`);
  const stillShown = await page.locator('[data-result]:not([hidden]) [data-result-type]').allTextContents();
  assert(stillShown.every((type) => /quote/i.test(type)), `non-quote results remain: ${[...new Set(stillShown)]}`);
});

check('search-empty', async (page) => {
  await open(page, '/search/?q=zzzxqwv');
  await page.waitForSelector('[data-no-results]:not([hidden])', { timeout: 8000 });
  assert((await page.locator('[data-result]').count()) === 0, 'a nonsense query returned results');
  const text = await page.locator('main').innerText();
  assert(!/undefined|null/.test(text), 'search page text has a placeholder word');
});

check('about-statement-beliefs', async (page) => {
  const { beliefs, statement } = (await readContent('content/about/profile.json')).data;
  assert(typeof statement === 'string' && statement.length > 0, 'profile.json has no statement for the About headline');
  assert(Array.isArray(beliefs) && beliefs.length === 3, `the About design shows three beliefs, profile.json has ${beliefs?.length ?? 0}`);
  await open(page, '/about/');
  assert((await page.locator(H1).count()) === 1, 'expected one <h1>');
  assert((await page.locator(H1).textContent()).trim() === statement, 'the About <h1> is not the statement in profile.json');
  const titles = await page.locator('main .belief-title').allTextContents();
  assert(JSON.stringify(titles.map((t) => t.trim())) === JSON.stringify(beliefs.map((b) => b.title)), `belief titles render as ${JSON.stringify(titles)}`);
  const heading = await page.locator('main h2').allTextContents();
  assert(heading.some((text) => /hold to/i.test(text)), `no "What I hold to" heading: ${heading}`);
  const empty = await page.locator('main section').evaluateAll((els) => els.filter((el) => el.querySelector('h2, h3') && el.textContent.replace(/\s+/g, ' ').trim().length < 20).length);
  assert(empty === 0, `${empty} sections hold only a heading`);
});

check('career-scope-impact', async (page) => {
  const { experience } = (await readContent('content/about/profile.json')).data;
  const withScope = experience.flatMap((job) => job.positions).filter((position) => position.scope || position.impact);
  await open(page, '/career/');
  const rendered = await page.locator('[data-scope-impact]').count();
  assert(rendered === withScope.length, `${rendered} scope/impact blocks render, profile.json has ${withScope.length} positions with them`);
  const current = experience[0].positions[0];
  assert(current.scope && current.impact, 'the current role has no scope and impact in profile.json');
  const focus = (await page.locator('.role-company').textContent()).trim();
  assert(current.focus && focus.endsWith(current.focus), `the current role line is "${focus}", expected it to end with "${current.focus}"`);
  const text = await page.locator('main').innerText();
  assert(!/undefined|null/.test(text), 'career text has a placeholder word');
});

check('404-dots', async (page) => {
  const copy = (await readContent('content/about/not-found.json'))[0];
  await open404(page);
  assert((await page.locator('#game-dot').count()) === 1, 'the catch-the-dot game is gone');
  assert((await page.locator(H1).count()) === 1, 'expected one <h1>');
  assert((await page.locator(H1).textContent()).trim() === copy.heading, `<h1> is "${(await page.locator(H1).textContent()).trim()}", expected "${copy.heading}"`);
  assert((await page.locator('[data-not-found-text]').textContent().catch(() => '')).trim() === copy.text, 'the 404 text is not the text in not-found.json');
  const text = await page.locator('main').innerText();
  assert(!/\p{Extended_Pictographic}/u.test(text), 'the 404 page shows an emoji');
  // The way in is shown at once, not after an idle wait.
  assert(await page.locator('#game-prompt').evaluate((el) => getComputedStyle(el).opacity === '1' && el.getBoundingClientRect().width > 0), 'the "arrow keys" prompt is not visible on arrival');
  assert(/arrow key/i.test(await page.locator('#game-prompt').textContent()), 'the game prompt does not mention the arrow key');
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.getElementById('game-area')?.classList.contains('active'), undefined, { timeout: 2000 });
});

check('routes-in-feeds', async () => {
  const paths = await sitemapPaths();
  const llms = await (await fetch(url('/llms.txt'))).text();
  for (const route of ['/library/', '/patterns/', '/colophon/']) {
    assert(paths.includes(route), `${route} is not in the sitemap`);
    assert(llms.includes(route), `${route} is not in llms.txt`);
  }
  const rss = await (await fetch(url('/rss.xml'))).text();
  assert(rss.includes('/bits/'), 'rss.xml has no notes');
  const patterns = (await readdir(new URL('../../content/patterns/', import.meta.url))).filter((name) => /\.mdx?$/.test(name));
  if (patterns.length > 0) assert(rss.includes('/patterns/'), 'rss.xml leaves out the patterns that exist');
});

check('no-orphan-fonts', async () => {
  const config = await readFile(new URL('../../astro.config.mjs', import.meta.url), 'utf8');
  const variables = [...config.matchAll(/cssVariable:\s*"(--font-[a-z0-9-]+)"/g)].map((match) => match[1]);
  assert(variables.length > 0, 'no fonts in astro.config.mjs');
  const files = [];
  const walk = async (dir) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (/\.(astro|css|ts|js|mjs)$/.test(entry.name)) files.push(path);
    }
  };
  await walk(new URL('../../src/', import.meta.url).pathname);
  const sources = (await Promise.all(files.map((file) => readFile(file, 'utf8')))).join('\n');
  const orphans = variables.filter((variable) => !sources.includes(`var(${variable}`));
  assert(orphans.length === 0, `fonts loaded but never used: ${orphans}`);
});

check('mobile-no-hscroll', async (page) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const failures = [];
  for (const path of await sitemapPaths()) {
    await page.goto(url(path), { waitUntil: 'load' });
    await page.waitForTimeout(150);
    // The page clips overflow on body, so scrollWidth stays small even when content runs off the edge. Look for
    // elements that end past the viewport and are not inside a box that scrolls or clips them on purpose.
    const { scrollWidth, innerWidth, stray } = await page.evaluate(() => {
      const width = window.innerWidth;
      // A scroller is on purpose. A box that clips (hidden or clip) is on purpose only when it sits inside the page:
      // one that reaches the viewport edge hides whatever runs past it, which is how an overflow went unseen before.
      const clipped = (el) => {
        for (let node = el.parentElement; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
          const overflowX = getComputedStyle(node).overflowX;
          if (['auto', 'scroll'].includes(overflowX)) return true;
          if (['hidden', 'clip'].includes(overflowX) && node.getBoundingClientRect().right < width - 1) return true;
        }
        return false;
      };
      const stray = [...document.querySelectorAll('main *, header *, footer *')]
        .filter((el) => {
          const style = getComputedStyle(el);
          if (style.position === 'fixed' || style.display === 'none' || style.visibility === 'hidden') return false;
          const box = el.getBoundingClientRect();
          return box.width > 0 && box.right > width + 1 && !clipped(el);
        })
        .slice(0, 3)
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
      return { scrollWidth: document.documentElement.scrollWidth, innerWidth: width, stray };
    });
    if (scrollWidth > innerWidth) failures.push(`${path} (${scrollWidth} > ${innerWidth})`);
    else if (stray.length > 0) failures.push(`${path} (${stray.join(', ')})`);
  }
  assert(failures.length === 0, `${failures.length} pages scroll sideways at 390px: ${failures.slice(0, 6).join(', ')}`);
});

check('dark-contrast', async (page) => {
  const failures = [];
  for (const path of ['/', '/gallery/', '/bits/', '/articles/', '/projects/', '/library/', '/search/', '/career/']) {
    await page.goto(url(path), { waitUntil: 'load' });
    await page.evaluate(() => {
      sessionStorage.setItem('gallery-manual-override', 'true');
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await page.waitForTimeout(700);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2aa']).options({ runOnly: ['color-contrast'] }).analyze();
    for (const violation of violations) failures.push(`${path}: ${violation.nodes.length} nodes, e.g. ${violation.nodes[0].target.join(' ')}`);
  }
  assert(failures.length === 0, `dark-theme contrast failures: ${failures.join('; ')}`);
});

check('search-slash-keeps-query', async (page) => {
  await open(page, '/search/?q=worker');
  await page.waitForSelector('[data-result]');
  await page.locator('[data-result] a').first().focus();
  await page.keyboard.press('/');
  await page.waitForTimeout(400);
  assert(page.url().includes('q=worker'), `pressing / changed the URL to ${page.url()}`);
  assert((await page.locator('#search-input').inputValue()) === 'worker', 'pressing / cleared the query');
  await page.keyboard.press('Escape');
  await page.locator('[data-result] a').first().focus();
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(400);
  assert(page.url().includes('q=worker'), `Ctrl+K changed the URL to ${page.url()}`);
});

check('search-shows-all', async (page) => {
  await open(page, '/search/?q=e');
  await page.waitForSelector('[data-result]');
  const info = (await page.locator('[data-results-info]').textContent()).match(/(\d+) results?/);
  assert(info, 'no result count in the status line');
  const rendered = await page.locator('[data-result]').count();
  assert(rendered === Number(info[1]), `status says ${info[1]} results, ${rendered} are rendered`);
});

check('search-a11y', async (page) => {
  await open(page, '/search/');
  assert((await page.locator(H1).count()) === 1, `expected one <h1> on /search/, found ${await page.locator(H1).count()}`);
  await open(page, '/search/?q=zzzxqwv');
  await page.waitForSelector('[data-no-results]:not([hidden])');
  const live = await page.locator('[data-results-info]').textContent();
  assert(/nothing|no results/i.test(live), `the live status line says "${live.trim()}" for a search with no results`);
});

// Below 900px the rooms live in a menu: a native popover opened by the header toggle. The header stays usable above it.
check('mobile-menu-resize', async (page) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, '/');
  const button = page.locator('[data-mobile-menu-toggle]');
  const menu = page.locator('[data-mobile-menu]');
  const isOpen = () => menu.evaluate((el) => el.matches(':popover-open'));
  const toggleCaughtUp = (label) => page.waitForFunction((want) => document.querySelector('[data-mobile-menu-toggle]').getAttribute('aria-label') === want, label, { timeout: 2000 })
    .catch(async () => { throw new Error(`the toggle reads "${await button.getAttribute('aria-label')}", expected "${label}"`); });
  await button.click();
  assert(await isOpen(), 'the toggle did not open the menu');
  await toggleCaughtUp('Close menu');
  assert((await button.getAttribute('aria-expanded')) === 'true', 'the toggle does not say the menu is open');
  // The header stays visible and clickable above the menu, so the toggle is still the way to close it.
  const layout = await page.evaluate(() => {
    const toggle = document.querySelector('[data-mobile-menu-toggle]');
    const rect = toggle.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return {
      toggleHit: hit === toggle || toggle.contains(hit),
      headerBottom: Math.round(document.querySelector('.site-header').getBoundingClientRect().bottom),
      menuTop: Math.round(document.querySelector('[data-mobile-menu]').getBoundingClientRect().top),
      pageInert: document.querySelector('#main-content').hasAttribute('inert'),
    };
  });
  assert(layout.toggleHit, 'the open menu covers the toggle');
  assert(layout.menuTop === layout.headerBottom, `the menu starts at ${layout.menuTop}px, not at the header's bottom edge (${layout.headerBottom}px)`);
  assert(!layout.pageInert, 'the page behind the menu is inert; the menu is a popover, not a modal');
  // Tab goes from the toggle into the menu (the browser treats an open popover as following its invoker).
  await button.focus();
  await page.keyboard.press('Tab');
  assert(await page.evaluate(() => Boolean(document.activeElement?.closest('[data-mobile-menu]'))), 'Tab from the toggle did not enter the open menu');
  // Esc closes it and focus goes back to the toggle.
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('[data-mobile-menu]').matches(':popover-open'));
  await toggleCaughtUp('Open menu');
  assert(await button.evaluate((el) => el === document.activeElement), 'focus did not return to the toggle after Esc');
  // The toggle closes it too.
  await button.click();
  assert(await isOpen(), 'the toggle did not reopen the menu');
  await button.click();
  await page.waitForFunction(() => !document.querySelector('[data-mobile-menu]').matches(':popover-open'));
  // An open menu does not stay when the window grows past the breakpoint, where the toggle disappears.
  await button.click();
  assert(await isOpen(), 'the toggle did not open the menu a third time');
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.waitForFunction(() => !document.querySelector('[data-mobile-menu]').matches(':popover-open'), null, { timeout: 2000 })
    .catch(() => { throw new Error('the menu is still open after growing to 1200px'); });
});

// Native UI (scrollbars, form controls, the canvas) follows the site's theme, which is the data-theme attribute and not the OS setting.
check('color-scheme-follows-theme', async (page) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page, '/about/');
  const scheme = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  assert((await scheme()) === 'dark', `with data-theme="dark" on a light OS the page's color-scheme is "${await scheme()}"`);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  assert((await scheme()) === 'light', `with data-theme="light" on a dark OS the page's color-scheme is "${await scheme()}"`);
});

// The series position is a native <progress>, so assistive technology gets the value and the range from the element itself.
check('series-progress-native', async (page) => {
  await open(page, '/articles/modern-redux-toolkit-rtk-query-2025/');
  const bar = await page.locator('progress.series-bar').first().evaluate((el) => {
    const box = el.getBoundingClientRect();
    return { value: el.value, max: el.max, label: el.getAttribute('aria-label'), height: box.height, width: box.width };
  });
  assert(bar.max >= 2 && bar.value >= 1 && bar.value <= bar.max, `the series progress reads ${bar.value} of ${bar.max}`);
  assert(/Part \d+ of \d+/.test(bar.label ?? ''), `the series progress has no part label (${bar.label})`);
  assert(bar.height >= 3 && bar.width > 100, `the series progress is drawn ${bar.width}x${bar.height}`);
  assert((await page.locator('.series-fill').count()) === 0, 'the old div bar is still on the page');
});

check('darkroom-reentry', async (page) => {
  await lightVisitor(page);
  await open(page, '/gallery/');
  await page.locator('[data-darkroom-switch]').click();
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light', undefined, { timeout: 3000 });
  // Client-side navigation out and back in: the visitor's choice for this visit stands.
  await page.locator('header a[href="/bits/"]').first().click();
  await page.waitForURL('**/bits/');
  await page.locator('header a[href="/gallery/"]').first().click();
  await page.waitForURL('**/gallery/');
  await page.waitForTimeout(400);
  assert((await theme(page)) === 'light', `coming back to the Darkroom after choosing light gives ${await theme(page)}`);
});

check('patterns-room', async (page) => {
  await open(page, '/patterns/');
  const current = await page.locator('header nav a[aria-current="page"]').allTextContents();
  assert(current.map((t) => t.trim()).join() === 'Bench', `the Patterns page marks ${current} (the spec puts Patterns on the Bench)`);
  await open(page, '/projects/');
  assert((await page.locator('main a[href="/patterns/"]').count()) >= 1, 'the Bench page does not link to /patterns/');
});

check('colophon-source', async (page) => {
  await open(page, '/colophon/');
  const hrefs = await page.locator('main a').evaluateAll((els) => els.map((el) => el.getAttribute('href')));
  assert(hrefs.some((href) => href === 'https://github.com/rishichawda/rishikc.com'), 'the Colophon does not link to the site source');
});

check('labels-in-data', async () => {
  const files = ['src/components/landing/stream.astro', 'src/components/shell/tended_strip.astro', 'src/pages/bits/index.astro', 'src/pages/library.astro', 'src/pages/index.astro', 'src/pages/projects.astro'];
  const offenders = [];
  for (const file of files) {
    const text = await readFile(new URL(`../../${file}`, import.meta.url), 'utf8');
    if (/KIND_LABELS|STATUS_LABELS|monthNames|label: "(Role|Team|Before|Open source|Pull requests|Commits|Repositories|Years on GitHub)"/.test(text)) offenders.push(file);
  }
  assert(offenders.length === 0, `label tables still in source: ${offenders}`);
});

/** The share image a page declares: its path, declared type, size in bytes and pixel size. */
const ogImage = async (path) => {
  const html = await (await fetch(url(path))).text();
  // The dev server writes `property` first; the built, minified page writes `content` first and may drop the quotes.
  const meta = (property) => {
    for (const tag of html.match(/<meta\b[^>]*>/g) ?? []) {
      if (new RegExp(`property=["']?${property}["']?(?=[\\s>/])`).test(tag)) return tag.match(/content=(?:"([^"]*)"|'([^']*)'|([^\s>]+))/)?.slice(1).find((value) => value !== undefined);
    }
  };
  const declared = meta('og:image');
  assert(declared, `${path} has no og:image`);
  const src = new URL(declared).pathname;
  const response = await fetch(url(src));
  assert(response.status === 200, `${src} (from ${path}) returned ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const { width, height } = await sharp(bytes).metadata();
  return { src, declaredType: meta('og:image:type'), type: response.headers.get('content-type'), bytes: bytes.length, width, height, buffer: bytes };
};

const CARD_BUDGET = 300 * 1024;

check('og-cards-sizes', async () => {
  const cards = (await readContent('content/about/share-cards.json')).data;
  // `/404/` is not a route in a build: the page is `404.html`.
  for (const path of ['/', ...Object.keys(cards.pages).map((key) => (key === '/404/' ? '/404.html' : key))]) {
    const image = await ogImage(path);
    assert(image.width === 1200 && image.height === 630, `${path}: share card is ${image.width}x${image.height}, expected 1200x630`);
    assert(image.bytes <= CARD_BUDGET, `${path}: share card is ${image.bytes} bytes, over ${CARD_BUDGET}`);
    assert(image.type === image.declaredType, `${path}: og:image:type is ${image.declaredType} but the file is ${image.type}`);
  }
});

check('og-cards-dedicated', async () => {
  for (const path of ['/library/', '/colophon/', '/license/', '/patterns/', '/reads/', '/404.html']) {
    const { src } = await ogImage(path);
    assert(src !== '/og/default.png', `${path} still shares the generic default card`);
  }
});

check('og-cards-pages', async () => {
  const pages = {
    '/articles/accessible-web-forms/': '/og/articles/',
    '/articles/series/web-accessibility-a-developer-s-guide/': '/og/series/',
    '/bits/code-for-humans/': '/og/bits/',
  };
  const pattern = await firstPatternPath();
  if (pattern) pages[pattern] = '/og/patterns/';
  for (const [path, prefix] of Object.entries(pages)) {
    const image = await ogImage(path);
    assert(image.src.startsWith(prefix), `${path}: share image is ${image.src}, expected under ${prefix}`);
    assert(image.width === 1200 && image.height === 630, `${path}: share card is ${image.width}x${image.height}, expected 1200x630`);
    assert(image.bytes <= CARD_BUDGET, `${path}: share card is ${image.bytes} bytes, over ${CARD_BUDGET}`);
  }
  // Every article either shares its card (and the card fits the budget; one with a busy banner tile was 385 KB before
  // it was palette-encoded) or, with a photograph hero, shares a preview. Nothing else is allowed.
  for (const entry of await readdir(new URL('../../content/articles/', import.meta.url), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if ((await fetch(url(`/articles/${entry.name}/`))).status === 404) continue; // a folder without a published article
    const image = await ogImage(`/articles/${entry.name}/`);
    if (image.src.startsWith('/previews/')) continue;
    assert(image.src === `/og/articles/${entry.name}.png`, `/articles/${entry.name}/ shares ${image.src}, expected its card`);
    assert(image.bytes <= CARD_BUDGET, `${image.src} is ${image.bytes} bytes, over ${CARD_BUDGET}`);
  }
  // A photograph hero never becomes an article card: its share image is a preview.
  const photo = await fetch(url('/og/articles/grays-and-whites.png'));
  assert(photo.status === 404, `/og/articles/grays-and-whites.png returned ${photo.status}, expected 404`);
});

/** How many pixels in a rectangle of an encoded image differ from `ground` by more than `tolerance` in any channel. */
const inkedPixels = async (buffer, { left, top, width, height }, ground = [0xf3, 0xf4, 0xf3], tolerance = 12) => {
  const { data, info } = await sharp(buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let count = 0;
  for (let y = top; y < top + height; y++) {
    for (let x = left; x < left + width; x++) {
      const at = (y * info.width + x) * info.channels;
      if (ground.some((value, i) => Math.abs(data[at + i] - value) > tolerance)) count += 1;
    }
  }
  return count;
};

check('og-cards-icons', async () => {
  // Each page below draws a 250 px icon at the bottom right of the card body, clear of the 740 px title column.
  const pages = ['/about/', '/career/', '/contact/', '/privacy/', '/license/', '/colophon/', '/reads/', '/search/', '/404.html', '/articles/series/'];
  for (const path of pages) {
    const image = await ogImage(path);
    const inked = await inkedPixels(image.buffer, { left: 850, top: 290, width: 230, height: 230 });
    assert(inked > 3000, `${path}: only ${inked} drawn pixels where the icon goes, expected an icon`);
  }
  // A series card carries a smaller (170 px) icon, with its title and description kept to 800 px.
  const series = await ogImage('/articles/series/web-accessibility-a-developer-s-guide/');
  const inked = await inkedPixels(series.buffer, { left: 930, top: 370, width: 150, height: 150 });
  assert(inked > 1500, `series card: only ${inked} drawn pixels where the icon goes, expected an icon`);
});

check('og-cards-photos', async () => {
  // Photograph pages share a small, lossy crop from /previews/, never the photograph itself.
  for (const path of ['/gallery/monochrome-photography/', '/articles/grays-and-whites/']) {
    const image = await ogImage(path);
    assert(image.src.startsWith('/previews/'), `${path}: share image is ${image.src}, expected under /previews/`);
    assert(image.type === 'image/jpeg', `${path}: preview is ${image.type}, expected image/jpeg`);
    assert(image.width === 600 && image.height === 315, `${path}: preview is ${image.width}x${image.height}, expected 600x315`);
    assert(image.bytes <= 100 * 1024, `${path}: preview is ${image.bytes} bytes, over 100 KB`);
    // The rights strip is solid ink along the bottom 28px, clear of the text at its left end.
    for (const x of [420, 500, 590]) {
      const strip = await pixel(image.buffer, x, 308);
      assert(near(strip, [0x10, 0x14, 0x12], 14), `${path}: rights strip at x=${x} is rgb(${strip}), expected ink #101412`);
    }
  }
});

/** The [r, g, b] of one pixel of an encoded image. */
const pixel = async (buffer, x, y) => {
  const { data, info } = await sharp(buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (y * info.width + x) * info.channels;
  return [data[at], data[at + 1], data[at + 2]];
};
const near = (actual, expected, tolerance = 1) => actual.every((value, i) => Math.abs(value - expected[i]) <= tolerance);

check('og-cards-new-look', async () => {
  // Ground colours: the light cards sit on #F3F4F3, the Darkroom card on ink #101412.
  const essays = await ogImage('/articles/');
  const ground = await pixel(essays.buffer, 10, 10);
  assert(near(ground, [0xf3, 0xf4, 0xf3]), `/articles/ card ground is rgb(${ground}), expected #F3F4F3`);
  const darkroom = await ogImage('/gallery/');
  const dark = await pixel(darkroom.buffer, 10, 10);
  assert(near(dark, [0x10, 0x14, 0x12]), `/gallery/ card ground is rgb(${dark}), expected #101412`);
  // The room strip fills the current room orange: Essays is the second of six cells.
  const cell = await pixel(essays.buffer, 250, 570);
  assert(near(cell, [0xff, 0x5a, 0x1f]), `/articles/ room strip cell is rgb(${cell}), expected orange #FF5A1F`);
});

// Cursor: the pen-nib baseline, its gates, and where it stands aside. Spec: docs/superpowers/specs/2026-12-01-cursor-redesign-design.md
const CURSOR = '#custom-cursor';

/** Wait until the cursor script has started (it hides the system cursor on the body), move the mouse, and wait until the custom cursor shows. */
const wake = async (page, x = 400, y = 300) => {
  await page.waitForFunction(() => document.body.style.cursor === 'none', undefined, { timeout: 10000 });
  await page.mouse.move(x, y);
  // The root has no box of its own (its children are absolutely placed), so wait for the class, not for Playwright's "visible".
  await page.waitForSelector(`${CURSOR}.visible`, { state: 'attached' });
};

/** Move the mouse to the centre of an element, scrolled into view. Hovered cards wiggle, so Playwright's own hover would never settle. */
const moveTo = async (page, locator) => {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await page.waitForTimeout(250);
};

check('cursor-baseline', async (page) => {
  await open(page, '/');
  await wake(page);
  const attr = (name) => page.locator(CURSOR).getAttribute(name);
  assert((await attr('data-shape')) === 'nib', `baseline data-shape is ${await attr('data-shape')}, expected nib`);
  assert((await attr('data-tool')) === null, `a tool is mounted on home: ${await attr('data-tool')}`);
  await moveTo(page, page.locator(H1).first());
  assert((await attr('data-shape')) === 'nib', `over the headline the shape is ${await attr('data-shape')}, expected nib`);
});

check('cursor-system-hand', async (page) => {
  page.setDefaultTimeout(8000);
  await open(page, '/');
  await wake(page);
  const cursorOf = (locator) => locator.evaluate((el) => getComputedStyle(el).cursor);
  const hidden = () => page.waitForFunction((sel) => getComputedStyle(document.querySelector(sel)).opacity === '0', CURSOR, { timeout: 3000 });
  // Over a link the system hand shows and the custom cursor steps out of the way: never two cursors at once.
  const door = page.locator('[data-doors] a').first();
  await moveTo(page, door);
  assert((await cursorOf(door)) === 'pointer', `a door's cursor is ${await cursorOf(door)}, expected the system hand`);
  await hidden();
  await moveTo(page, page.locator(H1).first());
  await page.waitForFunction((sel) => getComputedStyle(document.querySelector(sel)).opacity === '1', CURSOR, { timeout: 3000 });
  // In a room the tool hides the same way over a link, and a Notebook card is a link like any other.
  await open(page, '/bits/');
  await wake(page);
  const card = page.locator('[data-notebook-card]').first();
  await moveTo(page, card);
  assert((await cursorOf(card)) === 'pointer', `a Notebook card's cursor is ${await cursorOf(card)}, expected the system hand`);
  await hidden();
  // A photograph keeps the loupe: no system cursor there.
  await open(page, '/gallery/monochrome-photography/');
  await wake(page);
  const photo = page.locator('[data-cursor="image"]').first();
  await moveTo(page, photo);
  assert((await cursorOf(photo)) === 'none', `a photograph's cursor is ${await cursorOf(photo)}, expected none (the loupe)`);
  assert((await toolOf(page)) === 'loupe', 'the loupe does not show over a photograph');
});

check('cursor-dark-variant', async (page) => {
  await open(page, '/');
  await wake(page);
  const read = () => page.evaluate(() => ({
    fill: getComputedStyle(document.querySelector('#custom-cursor [data-nib] path')).fill,
    ink: getComputedStyle(document.body).color,
  }));
  const light = await read();
  assert(light.fill === light.ink, `light nib fill is ${light.fill}, body text is ${light.ink}`);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(15, 19, 17)', undefined, { timeout: 3000 }).catch(() => {});
  const dark = await read();
  assert(dark.fill === dark.ink, `dark nib fill is ${dark.fill}, body text is ${dark.ink}`);
  assert(dark.fill !== light.fill, 'the nib fill does not change with the theme');
});

check('cursor-gates-coarse', async (page) => {
  await open(page, '/');
  await page.waitForFunction((sel) => getComputedStyle(document.querySelector(sel)).display === 'none', CURSOR, { timeout: 3000 });
  const bodyCursor = await page.evaluate(() => document.body.style.cursor);
  assert(bodyCursor !== 'none', `body cursor is ${bodyCursor} on a coarse pointer`);
}, { hasTouch: true, isMobile: true });

check('cursor-gates-reduced', async (page) => {
  await open(page, '/');
  await page.waitForFunction((sel) => getComputedStyle(document.querySelector(sel)).display === 'none', CURSOR, { timeout: 3000 });
  const bodyCursor = await page.evaluate(() => document.body.style.cursor);
  assert(bodyCursor !== 'none', `body cursor is ${bodyCursor} under reduced motion`);
}, { reducedMotion: 'reduce' });

check('cursor-form-native', async (page) => {
  await open(page, '/search/');
  await wake(page);
  await page.locator('#search-input').hover();
  await page.waitForFunction((sel) => getComputedStyle(document.querySelector(sel)).opacity === '0', CURSOR, { timeout: 3000 });
  const cursor = await page.locator('#search-input').evaluate((el) => getComputedStyle(el).cursor);
  assert(cursor !== 'none', `the search field cursor is ${cursor}`);
});

// A dialog, the photograph viewer and the menu keep the tool of the room they open in; only a banner that marks itself shows the baseline.
check('cursor-dialog-room-tool', async (page) => {
  await open(page, '/bits/');
  await wake(page);
  const attr = (name) => page.locator(CURSOR).getAttribute(name);
  const banner = page.locator('[data-consent-banner]:not([hidden])');
  await banner.waitFor({ state: 'visible', timeout: 5000 });
  const bannerBox = await banner.boundingBox();
  await page.mouse.move(bannerBox.x + 40, bannerBox.y + bannerBox.height / 2);
  await page.waitForTimeout(400);
  assert((await attr('data-shape')) === 'nib' && (await attr('data-tool')) === null, `over the consent banner the cursor is ${(await attr('data-tool')) ?? (await attr('data-shape'))}, expected the nib`);
  await answerConsent(page);
  await page.keyboard.press('?');
  await page.waitForSelector('#shortcuts-modal[open]');
  const box = await page.locator('#shortcuts-modal').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(400);
  assert((await attr('data-tool')) === 'pencil', `over the dialog in Bits the cursor is ${(await attr('data-tool')) ?? (await attr('data-shape'))}, expected the pencil`);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('shortcuts-modal').open);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.locator('[data-mobile-menu-toggle]').click();
  await page.waitForFunction(() => document.querySelector('[data-mobile-menu]').matches(':popover-open'));
  await page.mouse.move(195, 760);
  await page.waitForTimeout(400);
  assert((await attr('data-tool')) === 'pencil', `over the open menu in Bits the cursor is ${(await attr('data-tool')) ?? (await attr('data-shape'))}, expected the pencil`);
});

/** Follow a header link (a client-side navigation through the router) and wait until the URL changes. */
const goToRoom = async (page, href) => {
  await page.locator(`header nav a[href="${href}"]`).first().click();
  await page.waitForURL(`**${href}`);
};

/** Follow any link through the router, as a click on a link in the page would. */
const clientNav = async (page, href) => {
  await page.evaluate((to) => {
    const link = document.createElement('a');
    link.href = to;
    document.body.append(link);
    link.click();
  }, href);
  await page.waitForURL(`**${href}`);
};

// The photograph viewer is a native modal <dialog> over the whole window: the browser keeps the page behind it inert and Tab inside it.
check('lightbox-dialog', async (page) => {
  await page.setViewportSize({ width: 1360, height: 860 });
  await open(page, '/gallery/bird-photography/');
  const frames = page.locator('.lightbox-trigger:visible');
  const viewer = page.locator('#gallery-lightbox');
  const closed = () => page.waitForFunction(() => !document.getElementById('gallery-lightbox').open);
  await frames.first().click();
  await page.waitForSelector('#gallery-lightbox[open]');
  assert(await viewer.evaluate((el) => el.matches(':modal')), 'the viewer opened, but not as a modal');
  assert(await page.evaluate(() => document.activeElement?.matches('#gallery-lightbox .gallery-lightbox-close') ?? false), 'focus did not land on the close button');
  assert(await page.evaluate(() => getComputedStyle(document.body).overflow !== 'hidden'), 'the page is locked with body overflow instead of the dialog containing the scroll');
  // Tab never reaches the page behind the viewer. The browser does not wrap focus the way the hand-written trap did: after the
  // last control focus goes to the browser's own interface (the document's active element is then the body), and then back in.
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    const where = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return 'browser';
      return el.closest('#gallery-lightbox') ? 'viewer' : `page: ${el.tagName.toLowerCase()} ${(el.textContent ?? '').trim().slice(0, 20)}`;
    });
    assert(where === 'viewer' || where === 'browser', `Tab number ${i + 1} reached the page behind the viewer: ${where}`);
  }
  // The page scrolls nowhere behind the viewer.
  assert(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight), 'the page is too short to test scrolling behind the viewer');
  await page.mouse.move(4, 4);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(400);
  const scrolled = await page.evaluate(() => window.scrollY);
  assert(scrolled === 0, `the page scrolled ${scrolled}px behind the open viewer`);
  // Esc closes it, and focus goes to the frame that was showing, not the one that opened it.
  await page.locator('#gallery-lightbox .gallery-lightbox-close').focus();
  await page.keyboard.press('ArrowRight');
  assert((await page.locator('#lightbox-counter').textContent()).trim().startsWith('2 /'), 'ArrowRight did not move to frame 2');
  await page.keyboard.press('Escape');
  await closed();
  // The close event fires a task after `open` clears, and the script moves focus in that handler, so wait for it.
  const focusedFrame = () => page.evaluate(() => {
    const shown = Array.from(document.querySelectorAll('.lightbox-trigger')).filter((el) => !el.closest('[hidden]'));
    return shown.indexOf(document.activeElement);
  });
  await page.waitForFunction(() => document.activeElement?.matches('.lightbox-trigger') && document.activeElement !== document.querySelector('.lightbox-trigger:not([hidden])'), undefined, { timeout: 3000 }).catch(() => {});
  const landed = await focusedFrame();
  assert(landed === 1, `after closing on frame 2, focus is on frame ${landed + 1}`);
  // A click outside the viewer window, on the dialog's own padding, closes it too.
  await frames.first().click();
  await page.waitForSelector('#gallery-lightbox[open]');
  await page.mouse.click(4, 4);
  await closed();
  // And it opens again afterwards.
  await frames.first().click();
  await page.waitForSelector('#gallery-lightbox[open]');
  assert((await page.locator('#lightbox-counter').textContent()).trim().startsWith('1 /'), 'the viewer did not reopen on frame 1');
});

// Esc closes an open Roll first, and the next Esc closes the viewer.
check('lightbox-dialog-roll-escape', async (page) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/gallery/bird-photography/');
  await page.locator('.lightbox-trigger:visible').first().click();
  await page.waitForSelector('#gallery-lightbox[open]');
  await page.locator('#lightbox-roll').click();
  assert((await page.locator('#lightbox-roll').getAttribute('aria-expanded')) === 'true', 'the Roll did not open');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  assert((await page.locator('#gallery-lightbox[open]').count()) === 1, 'the first Esc closed the viewer; it should have closed the Roll');
  assert((await page.locator('#lightbox-roll').getAttribute('aria-expanded')) === 'false', 'the first Esc left the Roll open');
  assert(await page.evaluate(() => document.activeElement?.id === 'lightbox-roll'), 'focus did not go back to the Roll button');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('gallery-lightbox').open);
}, { hasTouch: true });

// The keyboard shortcuts modal is a native <dialog> opened with showModal(): "?" opens it, a second "?" shows the hidden group, a third closes it.
check('shortcuts-dialog', async (page) => {
  await open(page, '/bits/');
  await wake(page);
  const modal = page.locator('#shortcuts-modal');
  const secretHidden = () => page.locator('#shortcuts-modal [data-shortcuts-secret]').evaluate((el) => el.hidden);
  const isOpen = () => modal.evaluate((el) => el.open);
  // The close event is queued after the `open` attribute goes, so the hidden group is put away a moment after the dialog closes.
  const secretPutAway = (failure) => page.waitForFunction(() => document.querySelector('#shortcuts-modal [data-shortcuts-secret]').hidden, null, { timeout: 2000 }).catch(() => { throw new Error(failure); });
  await page.keyboard.press('?');
  await page.waitForSelector('#shortcuts-modal[open]');
  assert(await modal.evaluate((el) => el.matches(':modal')), 'the shortcuts dialog opened, but not as a modal');
  const centered = await modal.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return Math.abs(rect.left + rect.width / 2 - innerWidth / 2) < 2 && Math.abs(rect.top + rect.height / 2 - innerHeight / 2) < 2;
  });
  assert(centered, 'the shortcuts dialog is not centered in the window');
  assert(await page.evaluate(() => document.activeElement?.matches('#shortcuts-modal .shortcuts-close-btn') ?? false), 'focus did not land on the close button');
  assert(await page.evaluate(() => getComputedStyle(document.body).overflow !== 'hidden'), 'the page is locked with body overflow instead of the dialog containing the scroll');
  assert(await secretHidden(), 'the hidden group shows on the first "?"');
  await page.keyboard.press('?');
  assert(!(await secretHidden()), 'the second "?" did not show the hidden group');
  await page.keyboard.press('?');
  await page.waitForFunction(() => !document.getElementById('shortcuts-modal').open);
  await secretPutAway('the hidden group stayed shown after the third "?" closed the dialog');
  // Esc is the browser's own close request; the hidden group is put away on the close event, not in the "?" handler.
  await page.keyboard.press('?');
  await page.keyboard.press('?');
  assert(!(await secretHidden()), 'the hidden group did not show before Esc');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('shortcuts-modal').open);
  await secretPutAway('Esc closed the dialog but left the hidden group shown');
  // The close button is a form method="dialog" button.
  await page.keyboard.press('?');
  await page.waitForSelector('#shortcuts-modal[open]');
  await page.locator('#shortcuts-modal .shortcuts-close-btn').click();
  await page.waitForFunction(() => !document.getElementById('shortcuts-modal').open);
  // A click inside keeps it open; a click on the backdrop closes it.
  await page.keyboard.press('?');
  await page.waitForSelector('#shortcuts-modal[open]');
  const box = await modal.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + 20);
  assert(await isOpen(), 'a click inside the dialog closed it');
  await page.mouse.click(5, 5);
  await page.waitForFunction(() => !document.getElementById('shortcuts-modal').open);
});

// Safari has no closedby, so the dialog closes a click on the backdrop itself. Take closedby away from this page to run that path alone.
check('shortcuts-dialog-backdrop-fallback', async (page) => {
  await page.addInitScript(() => { delete HTMLDialogElement.prototype.closedBy; });
  await open(page, '/bits/');
  await wake(page);
  await page.evaluate(() => document.getElementById('shortcuts-modal').removeAttribute('closedby'));
  await page.keyboard.press('?');
  await page.waitForSelector('#shortcuts-modal[open]');
  const box = await page.locator('#shortcuts-modal').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + 20);
  assert(await page.locator('#shortcuts-modal').evaluate((el) => el.open), 'the fallback closed the dialog on a click inside it');
  await page.mouse.click(5, 5);
  await page.waitForFunction(() => !document.getElementById('shortcuts-modal').open);
});

check('library-dialog-backdrop-fallback', async (page) => {
  // Without native closedby the page's own click-outside script must close the book dialog, and a click inside must not.
  await page.addInitScript(() => { delete HTMLDialogElement.prototype.closedBy; });
  await open(page, '/library/');
  await page.evaluate(() => document.querySelectorAll('dialog.book-dialog').forEach((dialog) => dialog.removeAttribute('closedby')));
  const spine = page.locator('[data-spine]').first();
  const id = await spine.getAttribute('data-book-open');
  await spine.click();
  const box = await page.locator(`#${id}`).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + 20);
  assert(await page.locator(`#${id}`).evaluate((el) => el.open), 'the fallback closed the book dialog on a click inside it');
  await page.mouse.click(5, 5);
  await page.waitForFunction((dialogId) => !document.getElementById(dialogId).open, id);
});

check('shortcuts-dialog-page-scroll', async (page) => {
  await open(page, '/articles/');
  await wake(page);
  await page.keyboard.press('?');
  await page.waitForSelector('#shortcuts-modal[open]');
  await page.mouse.move(5, 5);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(400);
  const scrolled = await page.evaluate(() => window.scrollY);
  assert(scrolled === 0, `the page scrolled ${scrolled}px behind the open dialog`);
});

check('shortcuts-dialog-router', async (page) => {
  await open(page, '/bits/');
  await wake(page);
  await page.keyboard.press('?');
  await page.waitForSelector('#shortcuts-modal[open]');
  await clientNav(page, '/articles/');
  await page.waitForSelector('#shortcuts-modal', { state: 'attached' });
  assert((await page.locator('dialog[open]').count()) === 0, 'a dialog stayed open across the router navigation');
  await page.keyboard.press('?');
  await page.waitForSelector('#shortcuts-modal[open]');
  assert((await page.locator('dialog[open]').count()) === 1, 'the shortcuts dialog did not open on the next page');
});

/** A first visit shows the consent banner, and while it is up the contents button is hidden. Answer it as a reader would. */
const answerConsent = async (page) => {
  const deny = page.locator('[data-consent-banner]:not([hidden]) [data-consent-set="denied"]');
  if (await deny.count()) await deny.first().click();
};

// Below 1024px an essay's contents open as a bottom sheet: a native modal <dialog>, filled from the rail each time it opens.
check('toc-sheet-dialog', async (page) => {
  await open(page, '/articles/threejs-offscreencanvas-web-worker-pagespeed/');
  await answerConsent(page);
  await page.waitForSelector('[data-toc-open]');
  const sheet = page.locator('#toc-sheet');
  const opener = page.locator('[data-toc-open]');
  const isOpen = () => sheet.evaluate((el) => el.open);
  const closed = () => page.waitForFunction(() => !document.getElementById('toc-sheet').open);
  await opener.click();
  await page.waitForSelector('#toc-sheet[open]');
  assert(await sheet.evaluate((el) => el.matches(':modal')), 'the contents sheet opened, but not as a modal');
  assert((await opener.getAttribute('aria-expanded')) === 'true', 'the opener does not say the sheet is open');
  assert((await sheet.locator('.toc-link').count()) > 0, 'the sheet lists no headings');
  assert(await page.evaluate(() => document.getElementById('toc-sheet').contains(document.activeElement)), 'focus did not move into the sheet');
  await page.waitForTimeout(350);
  const edges = await sheet.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return { bottom: Math.round(rect.bottom), width: Math.round(rect.width), viewportHeight: innerHeight, viewportWidth: innerWidth };
  });
  assert(edges.bottom === edges.viewportHeight && edges.width === edges.viewportWidth, `the sheet is not pinned to the bottom edge: ${JSON.stringify(edges)}`);
  // Esc closes it, the opener says so, and focus goes back to the button that opened it.
  await page.keyboard.press('Escape');
  await closed();
  // The close event is queued after the `open` attribute goes, so the opener catches up a moment after the sheet closes.
  await page.waitForFunction(() => document.querySelector('[data-toc-open]').getAttribute('aria-expanded') === 'false', null, { timeout: 2000 })
    .catch(() => { throw new Error('the opener still says the sheet is open after Esc'); });
  assert(await opener.evaluate((el) => el === document.activeElement), 'focus did not return to the opener after Esc');
  // The close button, a click on the backdrop above the sheet, and crossing into the wide layout all close it.
  await opener.click();
  await page.waitForSelector('#toc-sheet[open]');
  await page.locator('[data-toc-close]').click();
  await closed();
  await opener.click();
  await page.waitForSelector('#toc-sheet[open]');
  await page.mouse.click(10, 10);
  await closed();
  await opener.click();
  await page.waitForSelector('#toc-sheet[open]');
  await page.setViewportSize({ width: 1200, height: 900 });
  await closed();
  assert(!(await isOpen()), 'the sheet stayed open after the window grew past 1024px');
}, { viewport: { width: 700, height: 900 } });

check('toc-sheet-page-scroll', async (page) => {
  await open(page, '/articles/threejs-offscreencanvas-web-worker-pagespeed/');
  await answerConsent(page);
  await page.waitForSelector('[data-toc-open]');
  await page.locator('[data-toc-open]').click();
  await page.waitForSelector('#toc-sheet[open]');
  await page.mouse.move(10, 10);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(400);
  const scrolled = await page.evaluate(() => window.scrollY);
  assert(scrolled === 0, `the page scrolled ${scrolled}px behind the open contents sheet`);
}, { viewport: { width: 700, height: 900 } });

check('cursor-swap', async (page) => {
  await open(page, '/bits/');
  await wake(page);
  const tool = () => page.locator(CURSOR).getAttribute('data-tool');
  await page.waitForSelector(`${CURSOR}[data-tool="pencil"]`, { state: 'attached' });
  await goToRoom(page, '/articles/');
  // The pointer is still on the header link, which shows the hand; move it onto plain page.
  await page.mouse.move(640, 480, { steps: 3 });
  await page.waitForSelector(`${CURSOR}[data-shape="nib"]`, { state: 'attached' });
  assert((await tool()) === null, `the Essays index shows tool ${await tool()}, expected the pen`);
  await clientNav(page, ESSAY);
  await page.mouse.move(660, 500, { steps: 3 });
  await page.waitForSelector(`${CURSOR}[data-tool="caret"]`, { state: 'attached' });
  assert((await tool()) === 'caret', `on an essay the tool is ${await tool()}, expected the caret`);
  await page.goBack();
  await page.goBack();
  await page.mouse.move(640, 480, { steps: 3 });
  await page.waitForSelector(`${CURSOR}[data-tool="pencil"]`, { state: 'attached' });
  await open(page, '/about/');
  await wake(page);
  await page.waitForTimeout(400);
  assert((await tool()) === null, `About shows tool ${await tool()}, expected the baseline`);
});

check('cursor-swap-clean', async (page) => {
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await open(page, '/bits/');
  await wake(page);
  await page.waitForSelector(`${CURSOR}[data-tool="pencil"]`, { state: 'attached' });
  await goToRoom(page, '/articles/');
  await page.waitForSelector(`${CURSOR}:not([data-tool="pencil"])`, { state: 'attached' });
  await page.waitForTimeout(400);
  const layers = await page.locator('[data-cursor-layer="pencil"]').count();
  assert(layers === 0, `${layers} pencil layer(s) left in the page after leaving the Notebook`);
  await page.mouse.move(100, 100, { steps: 50 });
  assert(problems.length === 0, `errors while moving after a swap: ${problems.join(' | ').slice(0, 200)}`);
});

// An essay that carries real footnotes (the essay-marginalia check uses it too).
const ESSAY = '/articles/threejs-offscreencanvas-web-worker-pagespeed/';
/** Cursor checks fail fast: a missing tool should cost seconds, not the default thirty. */
const cursorCheck = (name, fn, contextOptions = {}) =>
  check(name, async (page) => {
    page.setDefaultTimeout(8000);
    await fn(page);
  }, contextOptions);
/** A string from content/about/cursor-copy.json. */
const copyText = async (id) => (await readContent('content/about/cursor-copy.json')).find((entry) => entry.id === id)?.text;
/** The root's current tool. */
const toolOf = (page) => page.locator(CURSOR).getAttribute('data-tool');

/** True when the custom cursor is painted at the point: the same clip is taken with the cursor shown and with it stepped aside. */
const cursorPainted = async (page, x, y) => {
  await page.mouse.move(x - 8, y - 8);
  await page.mouse.move(x, y);
  await page.waitForTimeout(500);
  const clip = { x: x - 6, y: y - 6, width: 44, height: 44 };
  const shown = await page.screenshot({ clip });
  await page.evaluate(() => document.getElementById('custom-cursor').classList.add('is-aside'));
  await page.waitForTimeout(500);
  const hidden = await page.screenshot({ clip });
  return !shown.equals(hidden);
};

// A modal dialog and an open popover are drawn in the browser's top layer, above every z-index. The site hides the system
// cursor and draws its own, so the drawn one must join the top layer or the visitor has no pointer over the dialog.
cursorCheck('cursor-over-top-layer', async (page) => {
  await page.setViewportSize({ width: 1360, height: 860 });
  await open(page, '/gallery/bird-photography/');
  await wake(page);
  await page.locator('.lightbox-trigger:visible').first().click();
  await page.waitForSelector('#gallery-lightbox[open]');
  await page.waitForFunction(() => document.getElementById('lightbox-image')?.complete, undefined, { timeout: 8000 });
  const stage = await page.locator('#lightbox-image').boundingBox();
  assert(await cursorPainted(page, stage.x + stage.width / 2, stage.y + stage.height / 2), 'no cursor is drawn over the open photograph viewer');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('gallery-lightbox').open);
  // A dialog that opens after the first one closes must come back on top too.
  await page.keyboard.press('?');
  await page.waitForSelector('#shortcuts-modal[open]');
  const panel = await page.locator('#shortcuts-modal').boundingBox();
  assert(await cursorPainted(page, panel.x + panel.width / 2, panel.y + panel.height - 10), 'no cursor is drawn over the shortcuts dialog');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('shortcuts-modal').open);
  // The mobile menu is a popover, not a dialog.
  await page.setViewportSize({ width: 390, height: 800 });
  await page.locator('[data-mobile-menu-toggle]').click();
  await page.waitForFunction(() => document.querySelector('[data-mobile-menu]').matches(':popover-open'));
  assert(await cursorPainted(page, 195, 760), 'no cursor is drawn over the open mobile menu');
});

cursorCheck('cursor-no-system-pointer', async (page) => {
  for (const path of ['/', '/gallery/monochrome-photography/']) {
    await open(page, path);
    await wake(page);
    const shown = await page.evaluate(() =>
      [...document.querySelectorAll('body *')]
        .filter((el) => !el.matches('input, textarea, select, [contenteditable]') && !(el.closest('a[href], button, [role="button"], summary') && !el.closest('[data-cursor="image"]')) && getComputedStyle(el).cursor !== 'none')
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 30)}:${getComputedStyle(el).cursor}`)
        .slice(0, 5));
    assert(shown.length === 0, `${path} still shows a system cursor on: ${shown.join(', ')}`);
  }
  await open(page, '/search/');
  await wake(page);
  const field = await page.locator('#search-input').evaluate((el) => getComputedStyle(el).cursor);
  assert(field !== 'none', `the search field cursor is ${field}`);
});

cursorCheck('cursor-caret', async (page) => {
  await open(page, ESSAY);
  await wake(page);
  await page.waitForSelector(`${CURSOR}[data-tool="caret"]`, { state: 'attached' });
  const glyph = () => page.locator(`${CURSOR} [data-caret-glyph]`).textContent();
  await page.locator('.prose-content > p').first().hover();
  assert((await glyph()) === (await copyText('essays-paragraph')), `over a paragraph the glyph is ${await glyph()}`);
  await page.locator('.prose-content h2').first().hover();
  assert((await glyph()) === (await copyText('essays-heading')), `over a heading the glyph is ${await glyph()}`);
});

cursorCheck('cursor-crosshair', async (page) => {
  await open(page, '/projects/');
  await wake(page);
  await page.waitForSelector(`${CURSOR}[data-tool="crosshair"]`, { state: 'attached' });
  await page.mouse.move(321, 234);
  const readout = await page.locator(`${CURSOR} [data-crosshair-readout]`).textContent();
  assert(readout === '321, 234', `the readout is "${readout}", expected "321, 234"`);
  const guides = await page.locator(`${CURSOR} [data-crosshair-guide]`).count();
  assert(guides === 2, `expected 2 guide lines, found ${guides}`);
});

cursorCheck('cursor-bookmark', async (page) => {
  for (const path of ['/library/', '/reads/']) {
    await open(page, path);
    await wake(page);
    await page.waitForSelector(`${CURSOR}[data-tool="bookmark"]`, { state: 'attached' });
  }
});

cursorCheck('cursor-loupe', async (page) => {
  await open(page, '/gallery/sky-photography/');
  await wake(page);
  const trigger = page.locator('[data-cursor="image"]:not([data-settings=""])').first();
  assert((await trigger.count()) === 1, 'no photo with settings in /gallery/sky-photography/');
  await trigger.hover();
  await page.waitForSelector(`${CURSOR}[data-tool="loupe"] [data-loupe-lens][data-active]`, { state: 'attached' });
  const expected = formatSettings(await trigger.getAttribute('data-settings'));
  const strip = await page.locator(`${CURSOR} [data-loupe-strip]`).textContent();
  assert(strip === expected, `the strip reads "${strip}", expected "${expected}"`);
});

// In the Darkroom the photograph viewer keeps the loupe, and the lens shows the frame on view, also after an arrow key changes it under a still pointer.
cursorCheck('cursor-loupe-viewer', async (page) => {
  await page.setViewportSize({ width: 1360, height: 860 });
  await open(page, '/gallery/bird-photography/');
  await wake(page);
  await page.locator('.lightbox-trigger:visible').first().click();
  await page.waitForSelector('#gallery-lightbox[open]');
  await page.waitForFunction(() => document.getElementById('lightbox-image')?.complete, undefined, { timeout: 8000 });
  const stage = await page.locator('#lightbox-image').boundingBox();
  await page.mouse.move(stage.x + stage.width / 2 - 6, stage.y + stage.height / 2 - 6);
  await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
  await page.waitForSelector(`${CURSOR}[data-tool="loupe"] [data-loupe-lens][data-active]`, { state: 'attached' });
  const lens = () => page.locator(`${CURSOR} [data-loupe-lens]`).evaluate((el) => el.style.backgroundImage);
  const first = await lens();
  assert(first.includes('url('), 'the lens holds no photograph over the viewer');
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction((before) => document.querySelector('[data-loupe-lens]').style.backgroundImage !== before, first, { timeout: 4000 })
    .catch(() => { throw new Error('the lens still shows the first frame after ArrowRight'); });
});

cursorCheck('cursor-loupe-no-settings', async (page) => {
  await open(page, '/gallery/monochrome-photography/');
  await wake(page);
  const trigger = page.locator('[data-cursor="image"]').first();
  await trigger.evaluate((el) => el.setAttribute('data-settings', ''));
  await trigger.hover();
  await page.waitForSelector(`${CURSOR}[data-tool="loupe"] [data-loupe-lens][data-active]`, { state: 'attached' });
  assert((await page.locator(`${CURSOR} [data-loupe-strip]`).count()) === 0, 'a strip shows for a photo without settings');
  assert(!(await page.locator(CURSOR).textContent()).includes('undefined'), 'the cursor text contains "undefined"');
});

cursorCheck('cursor-safelight', async (page) => {
  await open(page, '/gallery/monochrome-photography/');
  await wake(page);
  const frame = page.locator('[data-frame]').first();
  await frame.hover();
  await page.waitForSelector('[data-frame].is-lit', { state: 'attached' });
  const result = await frame.evaluate((el) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--color-accent)';
    document.body.append(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    const style = getComputedStyle(el);
    return { accent, outline: style.outlineColor, outlineStyle: style.outlineStyle };
  });
  assert(result.outlineStyle !== 'none' && result.outline === result.accent, `the lit frame outline is ${result.outlineStyle} ${result.outline}, expected the accent ${result.accent}`);
  const lit = await page.locator('[data-frame].is-lit').count();
  assert(lit === 1, `${lit} frames are lit with the pointer on one`);
  // Near the edge of a frame the pool reaches the neighbour, but the neighbour must stay unlit.
  const box = await frame.boundingBox();
  await page.mouse.move(box.x + box.width - 3, box.y + box.height / 2, { steps: 3 });
  await page.waitForTimeout(150);
  const litAtEdge = await page.locator('[data-frame].is-lit').count();
  assert(litAtEdge === 1, `${litAtEdge} frames are lit with the pointer at a frame's edge`);
});

cursorCheck('cursor-click-ring', async (page) => {
  await open(page, '/bits/');
  await wake(page);
  await page.waitForSelector(`${CURSOR}[data-tool="pencil"]`, { state: 'attached' });
  const card = page.locator('[data-notebook-card]:has([data-maturity])').first();
  assert((await card.count()) === 1, 'no Notebook card with a maturity');
  await moveTo(page, card);
  await page.waitForTimeout(300);
  assert((await page.locator(`${CURSOR} [data-stamp]`).count()) === 0, 'the cursor shows the note status over a card');
  await page.mouse.down();
  await page.waitForSelector('[data-click-ring]', { state: 'attached' });
  await page.waitForSelector('[data-click-ring]', { state: 'detached', timeout: 1200 });
  // Release away from the card, or the click would follow the card's link.
  await page.mouse.move(5, 5);
  await page.mouse.up();
});

cursorCheck('cursor-trail', async (page) => {
  await open(page, '/bits/');
  await wake(page, 200, 200);
  await page.waitForSelector('canvas[data-cursor-trail]', { state: 'attached' });
  await page.mouse.move(600, 400, { steps: 20 });
  const painted = () => page.evaluate(() => {
    const canvas = document.querySelector('canvas[data-cursor-trail]');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) return true;
    return false;
  });
  assert(await painted(), 'the trail drew nothing while the pointer moved');
  await page.waitForTimeout(450);
  assert(!(await painted()), 'the trail is still on screen 450 ms after the pointer stopped');
});

cursorCheck('cursor-essay-no-ring', async (page) => {
  await open(page, ESSAY);
  await wake(page);
  await page.waitForSelector(`${CURSOR}[data-tool="caret"]`, { state: 'attached' });
  await page.waitForTimeout(400);
  assert((await page.locator('[data-reading-ring]').count()) === 0, 'an essay still shows the reading ring');
});

cursorCheck('cursor-essays-index-baseline', async (page) => {
  for (const path of ['/articles/', '/articles/series/']) {
    await open(page, path);
    await wake(page);
    await page.waitForTimeout(500);
    assert((await toolOf(page)) === null, `${path} shows tool ${await toolOf(page)}, expected the pen`);
    assert((await page.locator('[data-reading-ring]').count()) === 0, `${path} shows a reading ring`);
  }
});

cursorCheck('cursor-margin-link', async (page) => {
  await open(page, ESSAY);
  await wake(page);
  await page.waitForSelector('.margin-note', { state: 'attached' });
  const ref = page.locator('a[data-footnote-ref]').first();
  await ref.hover();
  const id = (await ref.getAttribute('href')).slice(1);
  await page.waitForSelector(`.margin-note[data-fn="${id}"].is-linked`, { state: 'attached' });
  // The linked note is tinted with the accent, like the flash on a clicked footnote mark: no black border.
  const look = await page.locator(`.margin-note[data-fn="${id}"]`).evaluate((el) => {
    const style = getComputedStyle(el);
    return { outline: style.outlineStyle, background: style.backgroundColor };
  });
  assert(look.outline === 'none', `the linked margin note has a ${look.outline} outline`);
  assert(look.background !== 'rgba(0, 0, 0, 0)' && look.background !== 'transparent', `the linked margin note has no tint (${look.background})`);
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await open(page, '/articles/');
  await wake(page);
  await page.locator('main p').first().hover();
  await page.waitForTimeout(200);
  assert(problems.length === 0, `errors on an Essays page without footnotes: ${problems.join(' | ').slice(0, 200)}`);
});

cursorCheck('cursor-rulers', async (page) => {
  await open(page, '/projects/');
  await wake(page);
  await page.mouse.move(300, 200);
  const x = await page.locator('[data-ruler-marker="x"]').evaluate((el) => el.getBoundingClientRect().left);
  const y = await page.locator('[data-ruler-marker="y"]').evaluate((el) => el.getBoundingClientRect().top);
  assert(Math.abs(x - 300) <= 1, `the top ruler marker is at x=${x}, expected 300`);
  assert(Math.abs(y - 200) <= 1, `the left ruler marker is at y=${y}, expected 200`);
});

cursorCheck('cursor-career-ruler', async (page) => {
  await open(page, '/career/');
  await wake(page);
  const role = page.locator('[data-start]').nth(1);
  await role.scrollIntoViewIfNeeded();
  await role.hover();
  await page.waitForSelector('[data-career-span]', { state: 'visible' });
  const result = await page.evaluate(() => {
    const roleEl = document.querySelectorAll('[data-start]')[1];
    const rect = roleEl.getBoundingClientRect();
    const span = document.querySelector('[data-career-span]').getBoundingClientRect();
    const year = (iso) => new Date(iso).getUTCFullYear();
    return {
      dTop: span.top - rect.top,
      dHeight: span.height - rect.height,
      labels: [...document.querySelectorAll('[data-career-span] [data-career-year]')].map((el) => el.textContent),
      expected: [roleEl.dataset.end ? String(year(roleEl.dataset.end)) : 'Now', String(year(roleEl.dataset.start))],
    };
  });
  assert(Math.abs(result.dTop) <= 2, `the bracket starts ${result.dTop}px from the role's top`);
  assert(Math.abs(result.dHeight) <= 2, `the bracket is ${result.dHeight}px off the role's height`);
  assert(JSON.stringify(result.labels) === JSON.stringify(result.expected), `the bracket years are ${result.labels}, expected ${result.expected}`);
  await page.mouse.move(5, 5);
  await page.waitForSelector('[data-career-span]', { state: 'hidden' });
});

cursorCheck('cursor-career-labels', async (page) => {
  // Neighbouring roles share a boundary year; the rail must show it once, not twice on top of itself.
  await open(page, '/career/');
  await wake(page);
  await page.waitForTimeout(600);
  const overlaps = await page.evaluate(() => {
    const labels = [...document.querySelectorAll('[data-career-year]')]
      .filter((el) => getComputedStyle(el).visibility !== 'hidden')
      .map((el) => ({ text: el.textContent, box: el.getBoundingClientRect() }));
    const found = [];
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i].box;
        const b = labels[j].box;
        if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) found.push(`${labels[i].text} over ${labels[j].text}`);
      }
    }
    return found;
  });
  assert(overlaps.length === 0, `year labels overlap on the career rail: ${overlaps.join(', ')}`);
  assert((await page.locator('[data-career-year]').count()) > 0, 'the career rail has no year labels');
});

cursorCheck('cursor-postmark', async (page) => {
  await open(page, '/contact/');
  await wake(page);
  const reveal = () => page.evaluate(() => document.getElementById('success-state').classList.toggle('hidden'));
  await reveal();
  await page.waitForSelector('[data-postmark]', { state: 'attached' });
  const text = await page.locator('[data-postmark]').first().textContent();
  const today = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  assert(text.includes(await copyText('postmark-sent')), `the postmark reads "${text}", missing the sent label`);
  assert(text.includes(today), `the postmark reads "${text}", missing today's date ${today}`);
  await page.waitForTimeout(450);
  const geometry = await page.evaluate(() => {
    const box = document.getElementById('success-state').getBoundingClientRect();
    const mark = document.querySelector('[data-postmark]').getBoundingClientRect();
    return { centre: Math.abs(box.left + box.width / 2 - (mark.left + mark.width / 2)), inside: mark.top >= box.top && mark.bottom <= box.bottom };
  });
  assert((await page.locator('.success-checkmark').count()) === 0, 'the checkmark is still in the confirmation');
  assert((await page.locator('[data-postmark] textPath').count()) >= 1, 'the postmark has no curved text');
  assert(geometry.centre <= 24, `the postmark is ${Math.round(geometry.centre)}px off the centre of the confirmation`);
  assert(geometry.inside, 'the postmark sits outside the confirmation box');
  await reveal();
  await reveal();
  assert((await page.locator('[data-postmark]').count()) === 1, 'the postmark stamped again on a second reveal');
});

cursorCheck('cursor-inspector', async (page) => {
  await open(page, '/colophon/');
  await wake(page);
  await page.locator(H1).first().hover();
cursorCheck('cursor-inspector-placement', async (page) => {
  await open(page, '/colophon/');
  await wake(page);
  const geometry = async () =>
    page.evaluate(() => {
      const box = document.querySelector('[data-inspected]').getBoundingClientRect();
      const note = document.querySelector('[data-inspector-readout]').getBoundingClientRect();
      return { box, note, header: document.querySelector('[data-header]').getBoundingClientRect().bottom };
    });
  // Room above: the readout sits over the box, right edges lined up.
  const fact = page.locator('.colophon dd').first();
  await fact.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await fact.hover();
  await page.waitForSelector('[data-inspector-readout]:not([style*="display: none"])', { state: 'attached' });
  let { box, note } = await geometry();
  assert(Math.abs(note.right - box.right) <= 1, `the readout's right edge is ${Math.round(note.right - box.right)}px off the box`);
  assert(Math.abs(box.top - note.bottom - 8) <= 1, `the readout is ${Math.round(box.top - note.bottom)}px above the box, not 8px`);
  // No room above: the readout moves inside the box, top right, under the sticky header.
  const title = page.locator(H1).first();
  await page.evaluate(() => {
    const h1 = document.querySelector('.colophon h1');
    const header = document.querySelector('[data-header]').getBoundingClientRect().bottom;
    window.scrollBy(0, h1.getBoundingClientRect().top - header - 2);
  });
  await page.mouse.move(0, 0);
  await title.hover();
  ({ box, note } = await geometry());
  const { header } = await geometry();
  assert(note.top >= header, 'the readout sits under the sticky header');
  assert(note.top >= box.top && note.bottom <= box.bottom, 'the readout left the box when there was no room above it');
  assert(Math.abs(box.right - note.right - 8) <= 1, `the readout is ${Math.round(box.right - note.right)}px from the box's right edge, not 8px`);
});

  await page.waitForSelector('[data-inspector-readout]', { state: 'attached' });
  const readout = await page.locator('[data-inspector-readout]').textContent();
  assert(readout.includes('Bricolage Grotesque ') && /\d+px/.test(readout), `the readout says "${readout}"`);
  assert((await page.locator('[data-inspected]').count()) === 1, 'no element carries the inspected outline');
});

cursorCheck('cursor-aside-search', async (page) => {
  await open(page, '/search/');
  await wake(page);
  await page.locator('#search-input').fill('a');
  await page.waitForSelector(`${CURSOR}.is-aside`, { state: 'attached' });
  await page.mouse.move(500, 400);
  await page.waitForSelector(`${CURSOR}:not(.is-aside)`, { state: 'attached' });
});

cursorCheck('cursor-aside-404', async (page) => {
  // `/404.html` is the page in a build and in the dev server; a static server answers an unknown path with its own error page.
  await page.goto(url('/404.html'), { waitUntil: 'load' });
  await wake(page);
  await page.keyboard.press('ArrowDown');
  await page.waitForSelector(`${CURSOR}.is-aside`, { state: 'attached' });
  await page.mouse.move(500, 400);
  await page.waitForSelector(`${CURSOR}:not(.is-aside)`, { state: 'attached' });
});

cursorCheck('bits-highlight-share', async (page) => {
  await open(page, '/bits/npm-warn-old-lockfile/');
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const paragraph = document.querySelector('.bit-body p');
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await page.waitForSelector('.highlight-toolbar', { state: 'attached' });
});

cursorCheck('cursor-bits-reading', async (page) => {
  await open(page, '/bits/');
  await wake(page);
  await page.waitForSelector(`${CURSOR}[data-tool="pencil"]`, { state: 'attached' });
  await open(page, '/bits/npm-warn-old-lockfile/');
  await wake(page);
  await page.waitForSelector(`${CURSOR}[data-tool="caret"]`, { state: 'attached' });
  await moveTo(page, page.locator('.bit-body p').first());
  const glyph = await page.locator(`${CURSOR} [data-caret-glyph]`).textContent();
  assert(glyph === (await copyText('essays-paragraph')), `over a bit's paragraph the glyph is "${glyph}"`);
  assert((await page.locator('canvas[data-cursor-trail]').count()) === 0, 'a bit page still draws the pencil trail');
});

cursorCheck('tooltip-after-navigation', async (page) => {
  // Link tooltips must work after a client-side navigation, not only after a full page load.
  await open(page, '/bits/');
  await page.waitForTimeout(500);
  await clientNav(page, '/bits/npm-warn-old-lockfile/');
  await page.waitForTimeout(600);
  const link = page.locator('a[data-spatial-tooltip]').first();
  await link.scrollIntoViewIfNeeded();
  // A link that wraps has a bounding box wider than its first line: aim at the first line box.
  const box = await link.evaluate((a) => { const r = a.getClientRects()[0]; return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  await page.mouse.move(box.x - 40, box.y - 30);
  await page.mouse.move(box.x + Math.min(8, box.width / 2), box.y + box.height / 2, { steps: 6 });
  await page
    .waitForFunction(() => {
      const el = document.querySelector('.spatial-tooltip');
      return el && getComputedStyle(el).opacity === '1';
    }, undefined, { timeout: 5000 })
    .catch(() => {});
  const tip = await page.evaluate(() => {
    const el = document.querySelector('.spatial-tooltip');
    if (!el) return null;
    const style = getComputedStyle(el);
    return { connected: el.isConnected, opacity: style.opacity, display: style.display, position: style.position, text: el.textContent };
  });
  assert(tip, 'no tooltip element after navigating to a bit');
  assert(tip.connected && tip.display === 'block' && tip.opacity === '1' && tip.position === 'absolute' && tip.text, `the tooltip after navigation is ${JSON.stringify(tip)}`);
});

cursorCheck('tooltip-internal-link', async (page) => {
  // A link to another essay, bit or pattern shows that page's title on hover, like an external link shows its domain.
  await open(page, ESSAY);
  await page.waitForTimeout(600);
  const link = page.locator('#article-body a[href^="/articles/"], #article-body a[href^="/bits/"], #article-body a[href^="/patterns/"]').first();
  assert((await link.count()) === 1, `no internal link to an essay, bit or pattern in ${ESSAY}`);
  const href = await link.getAttribute('href');
  const other = await page.context().newPage();
  await other.goto(url(href), { waitUntil: 'load' });
  const title = (await other.locator(H1).first().innerText()).replace(/\s+/g, ' ').trim();
  await other.close();
  await link.scrollIntoViewIfNeeded();
  const box = await link.boundingBox();
  await page.mouse.move(640, 90);
  await page.mouse.move(box.x + Math.min(8, box.width / 2), box.y + box.height / 2, { steps: 6 });
  // Wait for the tooltip to show the title instead of reading it after a fixed time; the assertion below reports a miss.
  await page
    .waitForFunction((expected) => {
      const el = document.querySelector('.spatial-tooltip');
      return el && getComputedStyle(el).opacity === '1' && el.textContent.replace(/\s+/g, ' ').trim() === expected;
    }, title, { timeout: 5000 })
    .catch(() => {});
  const shown = await page.evaluate(() => {
    const el = document.querySelector('.spatial-tooltip');
    return el && getComputedStyle(el).opacity === '1' ? el.textContent.replace(/\s+/g, ' ').trim() : null;
  });
  assert(shown === title, `hovering a link to ${href} shows "${shown}", expected the page title "${title}"`);
});

check('quote-no-share-button', async (page) => {
  page.setDefaultTimeout(10000);
  const quoteBit = await firstQuoteBitPath();
  assert(quoteBit, 'no note with a [!quote] callout in content/bits to check');
  for (const [path, scope] of [[ESSAY, '#article-body'], [quoteBit, '.bit-body']]) {
    await open(page, path);
    const quote = page.locator(`${scope} blockquote`).first();
    await quote.waitFor({ state: 'attached' });
    await quote.scrollIntoViewIfNeeded();
    await page.waitForTimeout(900);
    const box = await quote.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
    await page.waitForTimeout(400);
    const buttons = await page.locator(`${scope} blockquote button`).count();
    assert(buttons === 0, `${path}: a blockquote still has ${buttons} button(s)`);
  }
});

// Uniform hover: cards lift on a hard ink shadow, list rows fill.
check('cursor-lift', async (page) => {
  page.setDefaultTimeout(8000);
  for (const [path, selector] of [['/bits/', '[data-notebook-card]']]) {
    await open(page, path);
    const card = page.locator(selector).first();
    assert((await card.count()) === 1, `${path}: no ${selector}`);
    await moveTo(page, card);
    await page.waitForTimeout(350);
    const look = await card.evaluate((el) => ({ shadow: getComputedStyle(el).boxShadow, transform: getComputedStyle(el).transform }));
    assert(look.shadow.includes('4px 4px 0px'), `${path} ${selector}: the hover shadow is "${look.shadow}"`);
    assert(look.transform === 'matrix(1, 0, 0, 1, -3, -3)', `${path} ${selector}: the hover transform is ${look.transform}`);
  }
});

check('cursor-door-tint', async (page) => {
  // The doors at the bottom of the home page take the same plain tint as the stream rows, with no lift.
  page.setDefaultTimeout(8000);
  await open(page, '/');
  const door = page.locator('[data-doors] a').first();
  const look = () => door.evaluate((el) => ({ background: getComputedStyle(el).backgroundColor, shadow: getComputedStyle(el).boxShadow, transform: getComputedStyle(el).transform }));
  const resting = await look();
  await moveTo(page, door);
  await page.waitForTimeout(350);
  const hovered = await look();
  const tint = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--color-brand-lighter)';
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
  assert(hovered.background === tint && resting.background !== tint, `a door's background is ${resting.background} at rest and ${hovered.background} on hover, expected ${tint}`);
  assert(hovered.shadow === 'none' && hovered.transform === 'none', `a door lifts on hover: ${hovered.shadow} ${hovered.transform}`);
});

check('cursor-bench-card-hover', async (page) => {
  // The featured article cards keep their own hover: a 4px lift, no shadow.
  page.setDefaultTimeout(8000);
  await open(page, '/');
  const card = page.locator('[data-bench-card]').first();
  await moveTo(page, card);
  await page.waitForTimeout(350);
  const look = await card.evaluate((el) => ({ shadow: getComputedStyle(el).boxShadow, transform: getComputedStyle(el).transform }));
  assert(look.shadow === 'none', `a featured card has a hover shadow: ${look.shadow}`);
  assert(look.transform === 'matrix(1, 0, 0, 1, 0, -4)', `a featured card's hover transform is ${look.transform}, expected a 4px lift`);
});

check('bench-pattern-sheets', async (page) => {
  // Pattern cards on the Bench are the same sheets as the Notebook's pattern cards.
  page.setDefaultTimeout(8000);
  const read = (locator) => locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return { border: `${style.borderTopWidth} ${style.borderTopStyle}`, grid: style.backgroundImage.includes('linear-gradient'), cell: style.backgroundSize, hold: Boolean(el.querySelector('.hold')), stamp: Boolean(el.querySelector('.card-stamp')) };
  });
  await open(page, '/bits/');
  const notebook = await read(page.locator('.sheet[data-kind="pattern"]').first());
  for (const path of ['/patterns/', '/projects/']) {
    await open(page, path);
    const card = page.locator('[data-patterns] .item .sheet').first();
    assert((await card.count()) === 1, `${path}: the pattern cards are not sheets`);
    const bench = await read(card);
    assert(JSON.stringify(bench) === JSON.stringify(notebook), `${path}: a pattern sheet is ${JSON.stringify(bench)}, the Notebook's is ${JSON.stringify(notebook)}`);
  }
});

check('home-tended-banner', async (page) => {
  // The Recently tended banner carries only what was recently tended: the role line lives in the introduction, not here.
  page.setDefaultTimeout(8000);
  await open(page, '/');
  assert((await page.locator('[data-recently-tended] .tended-lead').count()) === 0, 'the banner still has a role line');
  const text = await page.locator('[data-recently-tended]').first().innerText();
  assert(/^recently tended/i.test(text.trim()), `the banner starts with "${text.trim().slice(0, 40)}", expected Recently tended`);
  const geometry = await page.locator('[data-recently-tended]').first().evaluate((el) => {
    const label = el.querySelector('.tended-label').getBoundingClientRect().left;
    const edge = el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft);
    return { label, edge };
  });
  assert(Math.abs(geometry.label - geometry.edge) <= 2, `the banner label starts at ${geometry.label}px, the content edge is ${geometry.edge}px`);
  // The items read as one continuous list: titles are cut off only when there is truly no room, and no big gap opens between items.
  const fill = await page.locator('[data-recently-tended]').first().evaluate((el) => {
    // The visible gap: from where one title's text ends to where the next item's link starts (the separator sits in between).
    const titles = [...el.querySelectorAll('.tended-title')];
    const links = [...el.querySelectorAll('.tended-link')];
    const gaps = links.slice(1).map((link, i) => {
      const range = document.createRange();
      range.selectNodeContents(titles[i]);
      return link.getBoundingClientRect().left - range.getBoundingClientRect().right;
    });
    const cut = [...el.querySelectorAll('.tended-title')].filter((title) => title.scrollWidth > title.clientWidth).map((title) => title.textContent.trim());
    const right = el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight);
    return { gaps, cut, short: right - el.querySelector('.tended-list').getBoundingClientRect().right };
  });
  assert(fill.gaps.length === 2, `the banner has ${fill.gaps.length + 1} items, expected 3`);
  assert(fill.gaps.every((gap) => gap <= 40), `a ${Math.round(Math.max(...fill.gaps))}px gap opens between the banner items`);
  assert(fill.cut.length === 0 || fill.short <= 2, `titles are cut off with ${Math.round(fill.short)}px of the banner unused: ${fill.cut.join(' | ')}`);
});

check('about-thread-hover', async (page) => {
  // The four thread cards on About take the same plain tint as the doors and stream rows.
  page.setDefaultTimeout(8000);
  await open(page, '/about/');
  const card = page.locator('.thread-link').first();
  assert((await card.count()) === 1, 'no thread cards on About');
  const background = () => card.evaluate((el) => getComputedStyle(el).backgroundColor);
  const resting = await background();
  await moveTo(page, card);
  await page.waitForTimeout(350);
  const hovered = await background();
  assert(hovered !== resting && hovered !== 'rgba(0, 0, 0, 0)', `a thread card's background is ${resting} at rest and ${hovered} on hover`);
});

check('cursor-row-fill', async (page) => {
  page.setDefaultTimeout(8000);
  await open(page, '/');
  const row = page.locator('[data-stream] .stream-row').first();
  assert((await row.count()) === 1, 'no stream row on the home page');
  const background = () => row.evaluate((el) => getComputedStyle(el).backgroundColor);
  const resting = await background();
  await moveTo(page, row);
  await page.waitForTimeout(350);
  const hovered = await background();
  assert(hovered !== resting && hovered !== 'rgba(0, 0, 0, 0)', `the row background is ${resting} at rest and ${hovered} on hover`);
});

check('cursor-lift-reduced', async (page) => {
  page.setDefaultTimeout(8000);
  await open(page, '/');
  const durations = await page.locator('[data-doors] a').first().evaluate((el) => getComputedStyle(el).transitionDuration);
  assert(durations.split(',').every((part) => parseFloat(part) < 0.001), `under reduced motion a door's transition-duration is ${durations}`);
}, { reducedMotion: 'reduce' });

cursorCheck('cursor-paints', async (page) => {
  for (const path of ['/', '/bits/', '/library/', '/contact/']) {
    await open(page, path);
    await wake(page);
    await page.waitForTimeout(600);
    await page.mouse.move(1000, 250, { steps: 4 });
    await page.mouse.move(1100, 300, { steps: 4 });
    await page.waitForTimeout(700);
    const clip = { x: 1070, y: 260, width: 90, height: 90 };
    const shown = await page.screenshot({ clip });
    await page.locator(CURSOR).evaluate((el) => (el.style.visibility = 'hidden'));
    const hidden = await page.screenshot({ clip });
    await page.locator(CURSOR).evaluate((el) => (el.style.visibility = ''));
    assert(!shown.equals(hidden), `${path}: the cursor draws no pixels near the pointer`);
  }
});

cursorCheck('cursor-inspector-leaves', async (page) => {
  await open(page, '/colophon/');
  await wake(page);
  await page.locator(H1).first().hover();
  await page.waitForSelector('[data-inspector-readout]', { state: 'attached' });
  await clientNav(page, '/');
  await page.waitForTimeout(500);
  await page.mouse.move(300, 250, { steps: 3 });
  await page.mouse.move(400, 320, { steps: 3 });
  await page.waitForTimeout(300);
  assert((await page.locator('[data-inspected]').count()) === 0, 'the Colophon outline follows the pointer on the home page');
  assert((await page.locator('[data-inspector-readout]').count()) === 0, 'the Colophon readout is still on the home page');
});

// A callout looks the same on every template that renders one. The same sample goes into an essay, a bit and a pattern, so
// a rule that reaches the inside of a callout on one template only shows up as a difference.
check('callouts-uniform', async (page) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page, ESSAY);
  const note = await page.locator('aside[data-remark-note]').first().evaluate((el) => {
    el.querySelector('[data-remark-part="content"]').innerHTML =
      '<p>Text with <a href="#sample">a link</a>, <code>code</code> and <strong>bold</strong>.</p><ul><li>One</li><li>Two</li></ul><p>More text.</p><div class="expressive-code" style="font-size: 16px">Code</div><ol><li>First</li><li>Second</li></ol>';
    return el.outerHTML;
  });
  const templates = { essay: ESSAY, bit: await firstQuoteBitPath(), pattern: await firstPatternPath() };
  const seen = {};
  for (const [name, path] of Object.entries(templates)) {
    if (!path) continue;
    await open(page, path);
    seen[name] = await page.evaluate((html) => {
      const PROPS = ['color', 'background-color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'list-style-type', 'text-decoration-line', 'text-decoration-thickness', 'text-underline-offset', 'transition-property',
        ...['top', 'right', 'bottom', 'left'].flatMap((side) => [`margin-${side}`, `padding-${side}`, `border-${side}-width`, `border-${side}-style`])];
      const container = document.querySelector('.chapter-main, .prose-content');
      container.innerHTML = html;
      const aside = container.querySelector('aside');
      const styles = {};
      [aside, ...aside.querySelectorAll('*:not(svg, svg *)')].forEach((el, i) => {
        const label = `${i} ${el.dataset.remarkPart ?? el.className.split(' ')[0] ?? ''} ${el.tagName.toLowerCase()}`;
        const read = (pseudo, props) => { const style = getComputedStyle(el, pseudo); for (const prop of props) styles[`${label}${pseudo ?? ''} ${prop}`] = style.getPropertyValue(prop); };
        read(undefined, PROPS);
        if (el.tagName === 'LI') read('::marker', ['color']);
      });
      const blocks = [...aside.querySelector('[data-remark-part="content"]').children].map((el) => el.getBoundingClientRect());
      return { styles, gaps: blocks.slice(1).map((box, i) => Math.round(box.top - blocks[i].bottom)) };
    }, note);
  }
  assert(Object.keys(seen).length >= 3, `only ${Object.keys(seen).join(', ')} could be compared`);
  for (const [name, { styles, gaps }] of Object.entries(seen)) {
    const different = Object.keys(styles).filter((key) => styles[key] !== seen.essay.styles[key]).map((key) => `${key} is ${styles[key]}, ${seen.essay.styles[key]} on an essay`);
    assert(different.length === 0, `${different.length} callout styles on a ${name} differ from an essay: ${different.slice(0, 5).join('; ')}`);
    assert(gaps.every((gap) => gap === 18), `the gaps between blocks in a callout on a ${name} are ${gaps.join(', ')}px, expected 18 each`);
  }
});

const onlyIndex = process.argv.indexOf('--only');
const only = onlyIndex === -1 ? undefined : process.argv[onlyIndex + 1];
if (onlyIndex !== -1 && !only) {
  console.error('--only needs a check name');
  process.exit(2);
}
const selected = only ? checks.filter((c) => c.name === only) : checks;
if (selected.length === 0) {
  console.error(`No check named "${only}". Known checks: ${checks.map((c) => c.name).join(', ')}`);
  process.exit(2);
}

const browser = await chromium.launch({ channel: 'chrome' });
let failed = 0;
try {
  for (const { name, fn, contextOptions } of selected) {
    const context = await browser.newContext(contextOptions);
    const page = await context.newPage();
    try {
      await fn(page);
      console.log(`PASS ${name}`);
    } catch (error) {
      if (error instanceof Skip) {
        console.log(`SKIP ${name}: ${error.message}`);
        continue;
      }
      failed += 1;
      console.log(`FAIL ${name}: ${error instanceof Error ? error.message : error}`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
process.exit(failed > 0 ? 1 : 0);
