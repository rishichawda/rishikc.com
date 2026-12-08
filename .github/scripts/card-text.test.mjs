import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countLabel, fillTemplate, formatCardDate, titleSize } from '../../src/utils/cardText.ts';

const chars = (n) => 'x'.repeat(n);

test('article titles step down at 40, 70 and 110 characters', () => {
  assert.equal(titleSize('article', chars(40)), 76);
  assert.equal(titleSize('article', chars(41)), 64);
  assert.equal(titleSize('article', chars(70)), 64);
  assert.equal(titleSize('article', chars(71)), 52);
  assert.equal(titleSize('article', chars(110)), 52);
  assert.equal(titleSize('article', chars(111)), 44);
});

test('hub titles step down with length', () => {
  assert.equal(titleSize('hub', 'Essays'), 190);
  assert.equal(titleSize('hub', 'Notebook'), 170);
  assert.equal(titleSize('hub', 'Get in touch'), 120);
});

test('series, bit, pattern, project and photo titles step down at their own limits', () => {
  assert.deepEqual([28, 29, 40, 41, 70, 71].map((n) => titleSize('series', chars(n))), [88, 72, 72, 60, 60, 48]);
  assert.deepEqual([24, 25, 50, 51].map((n) => titleSize('bit', chars(n))), [120, 96, 96, 72]);
  assert.deepEqual([32, 33, 60, 61].map((n) => titleSize('pattern', chars(n))), [104, 84, 84, 64]);
  assert.deepEqual([8, 9, 14, 15, 20, 21].map((n) => titleSize('project', chars(n))), [160, 128, 128, 96, 96, 72]);
  assert.deepEqual([14, 15, 50, 51].map((n) => titleSize('photo', chars(n))), [40, 27, 27, 22]);
});

test('formatCardDate prints the UTC calendar day, not the local one', () => {
  assert.equal(formatCardDate('2022-10-18T22:12:03.284Z'), 'October 18, 2022');
  assert.equal(formatCardDate(new Date('2025-06-25')), 'June 25, 2025');
});

test('fillTemplate replaces named values and throws on an unknown one', () => {
  assert.equal(fillTemplate('{n} min read', { n: 11 }), '11 min read');
  assert.throws(() => fillTemplate('{x}', {}), /x/);
});

test('countLabel picks the singular form for one and the plural otherwise', () => {
  const forms = { one: '{n} part', other: '{n} parts' };
  assert.equal(countLabel(1, forms), '1 part');
  assert.equal(countLabel(3, forms), '3 parts');
  assert.equal(countLabel(0, forms), '0 parts');
});
