import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRelated } from '../../src/utils/related.ts';

// The list the build reads from content/about/stop-words.json; here a short one of the same kind.
const STOP = ['the', 'and', 'for', 'with', 'that'];

let counter = 0;
const item = (overrides = {}) => {
  counter += 1;
  return { path: `/p/${counter}/`, type: 'essay', title: `Item ${counter}`, date: new Date(Date.UTC(2025, 0, counter)), tags: [], keywords: [], body: '', ...overrides };
};
const fillers = (count, overrides = {}) => Array.from({ length: count }, () => item(overrides));
const paths = (list) => list.map((entry) => entry.path);

test('an item of the same series is not listed, even when it shares tags', () => {
  // The series list on the page already shows the siblings.
  const current = item({ series: 'Series A', tags: ['alpha'] });
  const sibling = item({ series: 'Series A', tags: ['alpha'] });
  const otherSeries = item({ series: 'Series B', tags: ['alpha'], date: new Date(Date.UTC(2020, 0, 1)) });
  const noSeries = item({ tags: ['alpha'], date: new Date(Date.UTC(2026, 0, 1)) });
  const related = createRelated([current, sibling, otherSeries, noSeries, ...fillers(3)], [], STOP)(current);
  assert.deepEqual(paths(related), [noSeries.path, otherSeries.path]);
});

test('an item without a series is never treated as a sibling of another item without one', () => {
  const current = item({ tags: ['alpha'] });
  const other = item({ tags: ['alpha'] });
  assert.deepEqual(paths(createRelated([current, other, ...fillers(3)], [], STOP)(current)), [other.path]);
});

test('a rare shared tag outranks a common shared tag', () => {
  const current = item({ tags: ['rare', 'common'] });
  const viaRare = item({ tags: ['rare'] });
  // Newest of the items that share only the common tag, so a tie with the fillers cannot hide the rarity order.
  const viaCommon = item({ tags: ['common'], date: new Date(Date.UTC(2030, 0, 1)) });
  const corpus = [current, viaCommon, viaRare, ...fillers(6, { tags: ['common'] })];
  assert.deepEqual(paths(createRelated(corpus, [], STOP)(current)).slice(0, 2), [viaRare.path, viaCommon.path]);
});

test('a tag carried by every item adds nothing', () => {
  const current = item({ tags: ['everywhere'] });
  const corpus = [current, ...fillers(4, { tags: ['everywhere'] })];
  assert.deepEqual(createRelated(corpus, [], STOP)(current), []);
});

test('the current item is never returned', () => {
  const current = item({ tags: ['alpha'] });
  const corpus = [current, item({ tags: ['alpha'] }), ...fillers(3)];
  assert.ok(createRelated(corpus, [], STOP)(current).every((entry) => entry.path !== current.path));
});

test('items with no overlap are dropped and the result can be empty', () => {
  const current = item({ tags: ['alpha'], category: 'Technology' });
  const corpus = [current, ...fillers(4, { tags: ['beta'] })];
  assert.deepEqual(createRelated(corpus, [], STOP)(current), []);
});

test('an item with no tags, keywords or series does not throw and is not returned', () => {
  const bare = item();
  const corpus = [bare, item({ tags: ['alpha'] }), ...fillers(3)];
  let related;
  assert.doesNotThrow(() => {
    related = createRelated(corpus, ['alpha'], STOP)(bare);
  });
  assert.deepEqual(related, []);
});

test('the lead-tag boost applies only to candidates that already score above zero', () => {
  const current = item({ tags: ['shared'] });
  const leadOnly = item({ tags: ['ai'] });
  const leadAndShared = item({ tags: ['ai', 'shared'] });
  const corpus = [current, leadOnly, leadAndShared, ...fillers(4)];
  assert.deepEqual(paths(createRelated(corpus, ['ai'], STOP)(current)), [leadAndShared.path]);
});

test('the lead-tag boost lifts a candidate above an equal-score non-lead candidate', () => {
  const current = item({ tags: ['shared'] });
  const lead = item({ tags: ['shared', 'ai'], date: new Date(Date.UTC(2020, 0, 1)) });
  const plain = item({ tags: ['shared'], date: new Date(Date.UTC(2026, 0, 1)) });
  // "shared" is on 3 of 25 items, a weight above 2, so the overlap is topical.
  const corpus = [current, plain, lead, ...fillers(22, { tags: ['ai'] })];
  assert.deepEqual(paths(createRelated(corpus, ['ai'], STOP)(current)).slice(0, 2), [lead.path, plain.path]);
  assert.deepEqual(paths(createRelated(corpus, [], STOP)(current)).slice(0, 2), [plain.path, lead.path]);
});

test('a generic overlap is not enough to earn the lead-tag boost', () => {
  const current = item({ tags: ['generic'] });
  const lead = item({ tags: ['generic', 'ai'], date: new Date(Date.UTC(2025, 11, 1)) });
  const plain = item({ tags: ['generic'], date: new Date(Date.UTC(2026, 0, 1)) });
  // "generic" is on 8 of 10 items, so sharing it says little; the boost would put `lead` first, the dates put it second.
  const corpus = [current, plain, lead, ...fillers(5, { tags: ['generic'] }), ...fillers(2)];
  assert.deepEqual(paths(createRelated(corpus, ['ai'], STOP)(current)).slice(0, 2), [plain.path, lead.path]);
});

test('a lead tag that no item carries fails the build', () => {
  const corpus = [item({ tags: ['alpha'] }), ...fillers(3)];
  assert.throws(() => createRelated(corpus, ['alpha', 'supplychain'], STOP), /supplychain/);
});

test('the stop words are the ones the caller passes', () => {
  const current = item({ tags: ['shared'], body: 'queueing throughput latency queueing' });
  const withBody = item({ tags: ['shared'], body: 'queueing throughput backlog', date: new Date(Date.UTC(2020, 0, 1)) });
  const other = item({ tags: ['shared'], body: 'gardening compost mulch', date: new Date(Date.UTC(2026, 0, 1)) });
  const corpus = [current, other, withBody, ...fillers(5)];
  assert.deepEqual(paths(createRelated(corpus, [], STOP)(current)).slice(0, 2), [withBody.path, other.path]);
  // With the shared words listed as stop words, the bodies no longer relate them and the newest comes first.
  assert.deepEqual(paths(createRelated(corpus, [], ['queueing', 'throughput'])(current)).slice(0, 2), [other.path, withBody.path]);
});

test('equal scores are ordered by body similarity', () => {
  const current = item({ tags: ['shared'], body: 'queueing throughput latency queueing' });
  const similar = item({ tags: ['shared'], body: 'queueing throughput backlog', date: new Date(Date.UTC(2020, 0, 1)) });
  const unrelated = item({ tags: ['shared'], body: 'gardening compost mulch', date: new Date(Date.UTC(2026, 0, 1)) });
  const corpus = [current, unrelated, similar, ...fillers(5)];
  assert.deepEqual(paths(createRelated(corpus, [], STOP)(current)).slice(0, 2), [similar.path, unrelated.path]);
});

test('equal scores with no body overlap are ordered newest first', () => {
  const current = item({ tags: ['shared'] });
  const older = item({ tags: ['shared'], date: new Date(Date.UTC(2020, 0, 1)) });
  const newer = item({ tags: ['shared'], date: new Date(Date.UTC(2026, 0, 1)) });
  const corpus = [current, older, newer, ...fillers(5)];
  assert.deepEqual(paths(createRelated(corpus, [], STOP)(current)), [newer.path, older.path]);
});

test('at most three items are returned', () => {
  const current = item({ tags: ['shared'] });
  const corpus = [current, ...fillers(5, { tags: ['shared'] }), ...fillers(6)];
  assert.equal(createRelated(corpus, [], STOP)(current).length, 3);
});
