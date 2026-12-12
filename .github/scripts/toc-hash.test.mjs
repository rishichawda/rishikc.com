// Browser test: choosing an entry in an article's contents puts that heading's hash in the URL.
//
// Both contents controls (the rail on wide screens and the sheet below 1024px) cancel the link's own jump and scroll
// the page themselves, so nothing wrote the hash to the address bar. This drives the real page and reads the address
// bar and the history, which is what a reader and the Back button see.
//
// Needs the dev server: `yarn dev`, then `node --test .github/scripts/toc-hash.test.mjs`. Set BASE_URL for another port.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:4321';
const PAGE = new URL('/articles/threejs-offscreencanvas-web-worker-pagespeed/', BASE_URL).href;

let browser;
before(async () => {
  const up = await fetch(PAGE).then((r) => r.ok, () => false);
  assert.ok(up, `Cannot load ${PAGE}. Start the dev server (yarn dev) or set BASE_URL.`);
  browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
});
after(async () => {
  await browser?.close();
});

async function open(viewport) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(PAGE, { waitUntil: 'load' });
  // The contents script attaches on astro:page-load; its links are what the reader sees.
  await page.waitForSelector('#table-of-contents .toc-link', { state: 'attached' });
  // A first visit shows the consent banner, and while it is up the contents button is hidden. Answer it as a reader would.
  const deny = page.locator('[data-consent-banner]:not([hidden]) [data-consent-set="denied"]');
  await deny.click({ timeout: 3000 }).catch(() => {});
  return { context, page };
}

const hashOf = (page) => page.evaluate(() => decodeURIComponent(location.hash));

test('rail: clicking an entry puts its heading in the URL and keeps the page there', async () => {
  const { context, page } = await open({ width: 1400, height: 900 });
  const link = page.locator('#table-of-contents .toc-link').nth(1);
  const id = await link.getAttribute('data-target');
  const entries = await page.evaluate(() => history.length);
  await link.click();
  await page.waitForFunction((want) => decodeURIComponent(location.hash) === want, `#${id}`);
  assert.equal(await hashOf(page), `#${id}`);
  assert.equal(await page.evaluate(() => history.length), entries + 1, 'one new history entry, like a normal anchor click');
  await page.waitForFunction((hid) => Math.abs(document.getElementById(hid).getBoundingClientRect().top) < 400, id);
  await context.close();
});

test('rail: clicking the same entry again adds no second history entry', async () => {
  const { context, page } = await open({ width: 1400, height: 900 });
  const link = page.locator('#table-of-contents .toc-link').nth(1);
  const id = await link.getAttribute('data-target');
  await link.click();
  await page.waitForFunction((want) => decodeURIComponent(location.hash) === want, `#${id}`);
  const entries = await page.evaluate(() => history.length);
  await link.click();
  assert.equal(await page.evaluate(() => history.length), entries);
  await context.close();
});

test('rail: Back after a click returns to the URL without the hash', async () => {
  const { context, page } = await open({ width: 1400, height: 900 });
  const start = page.url();
  await page.locator('#table-of-contents .toc-link').nth(1).click();
  await page.waitForFunction(() => location.hash !== '');
  await page.goBack();
  await page.waitForFunction(() => location.hash === '');
  assert.equal(page.url(), start);
  await context.close();
});

test('sheet: choosing an entry puts its heading in the URL', async () => {
  const { context, page } = await open({ width: 700, height: 900 });
  await page.locator('[data-toc-open]').click();
  const link = page.locator('[data-toc-sheet] .toc-link').nth(1);
  const id = await link.getAttribute('data-target');
  await link.click();
  await page.waitForFunction((want) => decodeURIComponent(location.hash) === want, `#${id}`);
  assert.equal(await hashOf(page), `#${id}`);
  await context.close();
});
