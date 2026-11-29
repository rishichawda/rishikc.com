import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasContents } from '../../src/utils/patternContents.mjs';

const h2 = (n) => Array.from({ length: n }, () => ({ depth: 2 }));

test('three h2 headings and five minutes show a contents list', () => {
  assert.equal(hasContents(h2(3), 5), true);
});

test('three h2 headings and four minutes do not', () => {
  assert.equal(hasContents(h2(3), 4), false);
});

test('a long page with only two h2 headings does not', () => {
  assert.equal(hasContents(h2(2), 10), false);
});

test('only h2 headings count: three h3 headings do not', () => {
  assert.equal(hasContents(Array.from({ length: 3 }, () => ({ depth: 3 })), 10), false);
});

test('a missing reading time shows no contents list', () => {
  assert.equal(hasContents(h2(4), undefined), false);
});
