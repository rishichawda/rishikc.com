import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupShelf, spineHeight, spineTitle, spineWidths } from '../../src/utils/librarySpines.ts';

test('widths spread linearly between 30 and 72 by page count', () => {
  assert.deepEqual(spineWidths([100, 300, 500]), [30, 51, 72]);
});

test('books with the same page count get the same width', () => {
  assert.deepEqual(spineWidths([100, 100, 500]), [30, 30, 72]);
});

test('when every book has the same page count every width is the minimum', () => {
  assert.deepEqual(spineWidths([250, 250, 250]), [30, 30, 30]);
  assert.deepEqual(spineWidths([250]), [30]);
  assert.deepEqual(spineWidths([]), []);
});

test('the minimum and maximum can be passed in', () => {
  assert.deepEqual(spineWidths([10, 20], 20, 40), [20, 40]);
});

test('height repeats a seven step pattern by shelf position', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(spineHeight), [210, 236, 262, 288, 223, 249, 275, 210]);
});

test('groups run largest first and ties by label', () => {
  const books = [
    { id: 'a', genre: 'science' },
    { id: 'b', genre: 'fiction' },
    { id: 'c', genre: 'fiction' },
    { id: 'd', genre: 'drama' },
  ];
  const labels = { fiction: 'Fiction', science: 'Science', drama: 'Drama' };
  const groups = groupShelf(books, labels);
  assert.deepEqual(groups.map((group) => [group.id, group.label, group.books.length]), [
    ['fiction', 'Fiction', 2],
    ['drama', 'Drama', 1],
    ['science', 'Science', 1],
  ]);
});

test('a genre id with no label stops the build with its name in the message', () => {
  assert.throws(() => groupShelf([{ id: 'a', genre: 'poetry' }], { fiction: 'Fiction' }), /poetry/);
});

test('a spine shows the title before its colon, a title without one stays whole', () => {
  assert.equal(spineTitle('Sprint: How to Solve Big Problems and Test New Ideas in Just Five Days'), 'Sprint');
  assert.equal(spineTitle('Nineteen Eighty-Four'), 'Nineteen Eighty-Four');
  assert.equal(spineTitle(': odd'), ': odd');
});
