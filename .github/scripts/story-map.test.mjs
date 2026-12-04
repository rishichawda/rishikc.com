// Unit tests for the story layout helpers: node --test .github/scripts/story-map.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { storyMap, rowGrow, framesIn, planSections, blockImages, paragraphs } from '../../src/utils/storyMap.mjs';

test('blockImages lists each block\'s photographs in order', () => {
  const [a, b, c, d] = [{ src: 'a' }, { src: 'b' }, { src: 'c' }, { src: 'd' }];
  const lists = blockImages([
    { type: 'block', title: 'I' },
    { type: 'full-bleed', image: a },
    { type: 'block', title: 'II' },
    { type: 'diptych', images: [{ src: b }, { src: c }] },
    { type: 'text', content: 'words' },
    { type: 'full-bleed', image: d },
  ]);
  assert.deepEqual(lists, [[a], [b, c, d]]);
});

test('blockImages ignores photographs before the first block', () => {
  assert.deepEqual(blockImages([{ type: 'full-bleed', image: { src: 'x' } }]), []);
});

test('planSections gives each section its frame start and each block its span', () => {
  const plan = planSections([
    { type: 'block', title: 'I' },
    { type: 'full-bleed', image: photo },
    { type: 'full-bleed', image: photo },
    { type: 'block', title: 'II' },
    { type: 'triptych', images: [photo, photo, photo] },
    { type: 'text', content: 'words' },
    { type: 'block', title: 'III' },
    { type: 'full-bleed', image: photo },
  ]);
  assert.deepEqual(plan.map((p) => p.frameStart), [0, 0, 1, 2, 2, 5, 5, 5]);
  assert.deepEqual(plan[0].block, { index: 0, from: 1, to: 2, total: 6 });
  assert.deepEqual(plan[3].block, { index: 1, from: 3, to: 5, total: 6 });
  assert.deepEqual(plan[6].block, { index: 2, from: 6, to: 6, total: 6 });
  assert.equal(plan[1].block, null);
});

test('a block with no frames has a span that ends before it starts', () => {
  const [block] = planSections([{ type: 'block', title: 'Empty' }]);
  assert.ok(block.block.to < block.block.from);
});

test('framesIn counts the photographs in one section', () => {
  assert.equal(framesIn({ type: 'full-bleed', image: photo }), 1);
  assert.equal(framesIn({ type: 'full-bleed' }), 0);
  assert.equal(framesIn({ type: 'diptych', images: [photo, photo] }), 2);
  assert.equal(framesIn({ type: 'text', content: 'words' }), 0);
  assert.equal(framesIn({ type: 'block', title: 'I' }), 0);
});

const photo = { src: 'a.jpg' };

test('an empty story has no frames and no blocks', () => {
  assert.deepEqual(storyMap([]), { frames: 0, blocks: [] });
});

test('blocks count their frames and say whether they are a row', () => {
  const map = storyMap([
    { type: 'block', title: 'I' },
    { type: 'full-bleed', image: photo },
    { type: 'block', title: 'II' },
    { type: 'triptych', images: [photo, photo, photo] },
    { type: 'text', content: 'words' },
  ]);
  assert.deepEqual(map, {
    frames: 4,
    blocks: [
      { title: 'I', frames: 1, layout: 'single' },
      { title: 'II', frames: 3, layout: 'row' },
    ],
  });
});

test('a story with no block sections still counts its frames', () => {
  const map = storyMap([{ type: 'full-bleed', image: photo }, { type: 'diptych', images: [photo, photo] }, { type: 'quote', content: 'q' }]);
  assert.deepEqual(map, { frames: 3, blocks: [] });
});

test('two single frames in one block are not a row', () => {
  const map = storyMap([{ type: 'block', title: 'I' }, { type: 'full-bleed', image: photo }, { type: 'full-bleed', image: photo }]);
  assert.deepEqual(map.blocks, [{ title: 'I', frames: 2, layout: 'single' }]);
});

test('rowGrow gives each image its own width over height', () => {
  const grow = rowGrow([
    { width: 1280, height: 1600 },
    { width: 1600, height: 1067 },
    { width: 1280, height: 1600 },
  ]);
  assert.deepEqual(grow, [0.8, 1.5, 0.8]);
});

test('paragraphs makes one paragraph per non-empty line', () => {
  assert.deepEqual(paragraphs('One.\n\nTwo.\nThree.  \r\n\r\n  Four.'), ['One.', 'Two.', 'Three.', 'Four.']);
  assert.deepEqual(paragraphs('Only one.'), ['Only one.']);
  assert.deepEqual(paragraphs(''), []);
  assert.deepEqual(paragraphs(undefined), []);
});
