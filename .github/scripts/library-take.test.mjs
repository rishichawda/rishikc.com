import assert from 'node:assert/strict';
import { test } from 'node:test';
import { takeParagraphs, takeSummary } from '../../src/utils/libraryTake.ts';

test('a take with no blank line is one paragraph', () => {
  assert.deepEqual(takeParagraphs('One line.'), ['One line.']);
});

test('blank lines split a take into paragraphs and the edges are trimmed', () => {
  assert.deepEqual(takeParagraphs('First.\n\nSecond.\n\n\nThird. \n'), ['First.', 'Second.', 'Third.']);
});

test('a single line break stays inside its paragraph', () => {
  assert.deepEqual(takeParagraphs('Line one\nline two.\n\nNext.'), ['Line one\nline two.', 'Next.']);
});

test('a missing or empty take has no paragraphs', () => {
  assert.deepEqual(takeParagraphs(undefined), []);
  assert.deepEqual(takeParagraphs(''), []);
  assert.deepEqual(takeParagraphs('\n\n'), []);
});

test('the summary is the first paragraph, and empty when there is no take', () => {
  assert.equal(takeSummary('First.\n\nSecond.'), 'First.');
  assert.equal(takeSummary(undefined), '');
});
