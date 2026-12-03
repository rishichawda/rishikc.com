// Unit tests for the story layout helpers: node --test .github/scripts/story-map.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { storyMap, rowGrow, framesIn } from '../../src/utils/storyMap.mjs';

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
