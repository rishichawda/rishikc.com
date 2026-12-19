import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import { spineInk } from '../../src/utils/spineInk.ts';

const DARK = '#101412';
const LIGHT = '#F3F4F3';
const W = 120;
const H = 180;
let dir;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'spine-ink-'));
});
after(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** Write a W x H png whose pixel (x, y) is `pixel(x, y)` (a grey level 0 to 255) and return its path. */
const image = async (name, pixel) => {
  const data = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.fill(pixel(x, y), (y * W + x) * 3, (y * W + x) * 3 + 3);
  const file = join(dir, `${name}.png`);
  await sharp(data, { raw: { width: W, height: H, channels: 3 } }).png().toFile(file);
  return file;
};

test('a white cover gets dark text with a light halo', async () => {
  const ink = await spineInk(await image('white', () => 255));
  assert.equal(ink.fg, DARK);
  assert.equal(ink.halo, LIGHT);
});

test('a black cover gets light text with a dark halo', async () => {
  const ink = await spineInk(await image('black', () => 0));
  assert.equal(ink.fg, LIGHT);
  assert.equal(ink.halo, DARK);
});

test('the crop moves to the calm part of a cover', async () => {
  // Calm white band on the left edge, a fine checkerboard everywhere else.
  const file = await image('left-calm', (x, y) => (x < 40 ? 255 : (Math.floor(x / 3) + Math.floor(y / 3)) % 2 ? 255 : 0));
  const ink = await spineInk(file);
  assert.equal(ink.x, 0);
  assert.equal(ink.fg, DARK);
});

test('the crop moves to the right edge when that is the calm part', async () => {
  const file = await image('right-calm', (x, y) => (x >= W - 40 ? 0 : (Math.floor(x / 3) + Math.floor(y / 3)) % 2 ? 255 : 0));
  const ink = await spineInk(file);
  // Only the last two positions put the whole strip inside the black band; they score the same and the first wins.
  assert.ok(ink.x >= 90, `crop at ${ink.x}, expected the right edge`);
  assert.equal(ink.fg, LIGHT);
});

test('a missing or absent cover falls back to dark text at the left edge', async () => {
  const fallback = { x: 0, fg: DARK, halo: LIGHT };
  assert.deepEqual(await spineInk(join(dir, 'nope.png')), fallback);
  assert.deepEqual(await spineInk(undefined), fallback);
});
