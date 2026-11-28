import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildIndex, loadIndex, search, splitMarks } from '../../src/utils/searchEngine.ts';

// The list the build reads from content/about/stop-words.json; here a short one of the same kind.
const STOP_WORDS = 'a an and are as at be by do for how i in is it of on or should the to what with without my your'.split(' ');

const records = [
  ['/a/ai/', 'essay', 'Will Artificial Intelligence fully replace Web Developers?', 'A look at the future of jobs.', ['ai']],
  ['/b/pin/', 'note', 'Pin Third-Party GitHub Actions to a Commit SHA', 'Why a tag can move under you.', ['github-actions', 'ci-cd', 'security']],
  ['/a/axe/', 'essay', 'Automated Accessibility Testing with axe-core and Playwright', 'Run regression checks in CI.', ['accessibility', 'testing']],
  ['/b/tests/', 'note', 'Small Tests That Prevent Big Failures', 'Cheap checks first.', ['testing']],
  ['/b/read/', 'note', 'How To Read Unfamiliar Code', 'Start from the tests and the entry point.', ['engineering']],
  ['/b/sha/', 'note', 'On pull_request_target, GITHUB_SHA Is Not Your Pull Request', 'The SHA is the base branch.', ['github-actions']],
  ['/a/ts/', 'essay', 'TypeScript Strict Mode', 'Configure strict mode and review build artifacts.', ['typescript']],
  ['/a/sw/', 'essay', 'Service Worker Caching', 'Cache strategies for offline pages.', ['pwa']],
  ['/b/ant/', 'note', 'Ant Colonies', 'A note about insects.', []],
  ['/b/lint/', 'note', 'Linting Rules', 'Be strict about it.', []],
  ['/b/body/', 'note', 'Gardening Notes', 'Soil and mulch through the seasons.', []],
  ['/a/forms/', 'essay', 'Accessible Web Forms', 'Labels, errors and focus.', ['accessibility']],
  ['/b/perm/', 'note', 'Permission Checks', 'Who may touch which record.', ['access-control']],
  ['/a/soil/', 'essay', 'Soil Notes', 'Digging and drainage.', []],
  ['/a/c/', 'essay', 'C Language Basics', 'Pointers and memory.', []],
].map(([href, type, title, description, tags], position) => ({
  item: { id: href, type, title, description, href, tags },
  doc: { id: String(position), title, tagsText: tags.join(' '), description, rest: [title, description, ...tags].join(' ').toLowerCase(), body: '' },
}));
// A body-only word, for the body field.
records[7].doc.body = 'The keychain stores secrets between sessions.';
records[10].doc.body = 'We cache the leaves and the compost sometimes.';
records[13].doc.body = 'Spread mulch in autumn.';
// A body that repeats both words, so that a ranking which counts body text would put it above the note.
records[11].doc.body = 'Access to the form, access for everyone, and control of the focus order. Access and control again.';

const items = records.map((record) => record.item);
const index = buildIndex(records.map((record) => record.doc), STOP_WORDS);
const hrefs = (query) => search(index, items, query).map((hit) => hit.item.href);

test('art matches a word that starts with it, not a word that contains it', () => {
  const found = hrefs('art');
  assert.ok(found.includes('/a/ai/'));
  assert.ok(!found.includes('/b/pin/'));
  assert.equal(found[0], '/a/ai/');
});

test('every term must match', () => {
  assert.deepEqual(hrefs('accessibility testing'), ['/a/axe/']);
  assert.deepEqual(hrefs('small tests'), ['/b/tests/']);
});

test('fuzzy matching runs only when the exact pass finds nothing', () => {
  const typo = hrefs('acessibility');
  assert.ok(typo.includes('/a/axe/') && typo.includes('/a/forms/'));
  assert.deepEqual([...hrefs('art')].sort(), ['/a/ai/', '/a/ts/']);
});

test('plurals and endings share a stem', () => {
  const found = hrefs('tests');
  assert.ok(found.includes('/a/axe/'));
  assert.ok(found.includes('/b/tests/'));
});

test('stop words are ignored', () => {
  assert.deepEqual(hrefs('how to read unfamiliar code'), ['/b/read/']);
});

test('punctuation in a query still matches', () => {
  assert.ok(hrefs('axe-core').includes('/a/axe/'));
  assert.ok(hrefs('pull_request_target').includes('/b/sha/'));
});

test('a stop-word-only or punctuation-only query returns an empty list', () => {
  for (const query of ['the', '^', '(', '   ', '']) assert.deepEqual(hrefs(query), [], JSON.stringify(query));
});

test('regex characters in a query do not throw', () => {
  for (const query of ['c++', '(a|b)', '[x', '\\', '*']) {
    assert.doesNotThrow(() => search(index, items, query), JSON.stringify(query));
  }
  const text = 'A c++ note (a|b) [x \\ *';
  assert.equal(splitMarks(text, ['c', 'a', 'b', 'x']).map((piece) => piece.text).join(''), text, 'the pieces still join into the text');
  assert.ok(splitMarks(text, ['c']).some((piece) => piece.mark && piece.text === 'c'));
});

test('a query over 200 characters is cut to 200', () => {
  const query = `artificial${' '.repeat(250)}nonexistentterm`;
  assert.ok(hrefs(query).includes('/a/ai/'));
  assert.deepEqual(hrefs(`artificial${' '.repeat(180)}nonexistentterm`), [], 'text inside the 200 characters still has to match');
});

test('a title match outranks a description match', () => {
  assert.deepEqual(hrefs('strict').slice(0, 2), ['/a/ts/', '/b/lint/']);
});

test('body text is searched only when the metadata finds nothing', () => {
  assert.deepEqual(hrefs('cache'), ['/a/sw/'], 'a body mention must not trail a metadata match');
  assert.deepEqual(hrefs('compost'), ['/b/body/']);
});

test('items that match in their metadata stay ahead of items that only repeat the words in their body', () => {
  assert.deepEqual(hrefs('access control'), ['/b/perm/']);
});

test('a type filter applies inside each pass, so a body hit answers when only another type matches the metadata', () => {
  assert.deepEqual(hrefs('mulch'), ['/b/body/']);
  assert.deepEqual(search(index, items, 'mulch', { types: ['essay'] }).map((hit) => hit.item.href), ['/a/soil/']);
  assert.deepEqual(search(index, items, 'mulch', { types: ['note'] }).map((hit) => hit.item.href), ['/b/body/']);
});

test('a word that only the body holds is found', () => {
  assert.deepEqual(hrefs('keychain'), ['/a/sw/']);
});

test('loadIndex gives the same results as buildIndex', () => {
  const loaded = loadIndex(JSON.parse(JSON.stringify(index)), STOP_WORDS);
  for (const query of ['art', 'tests', 'acessibility', 'keychain']) {
    assert.deepEqual(search(loaded, items, query).map((hit) => hit.item.href), hrefs(query), query);
  }
});

test('a partly typed word finds the words it starts', () => {
  for (const typed of ['accessib', 'accessibi', 'accessibilit']) assert.ok(hrefs(typed).includes('/a/axe/'), typed);
  assert.ok(hrefs('securit').includes('/b/pin/'));
});

test('a one-letter term matches whole words only', () => {
  assert.deepEqual(hrefs('c'), ['/a/c/']);
  assert.deepEqual(hrefs('c#'), ['/a/c/']);
  assert.deepEqual(hrefs('c++'), ['/a/c/']);
  assert.deepEqual(hrefs('a b c'), []);
});

test('a dropped letter is a typo the fuzzy pass catches', () => {
  assert.ok(hrefs('accessibilty').includes('/a/axe/'));
  assert.ok(hrefs('securty').includes('/b/pin/'));
});

test('the stop words are the ones the caller passes', () => {
  const quiet = buildIndex(records.map((record) => record.doc), [...STOP_WORDS, 'unfamiliar']);
  assert.deepEqual(search(quiet, items, 'unfamiliar').map((hit) => hit.item.href), []);
  assert.deepEqual(hrefs('unfamiliar'), ['/b/read/']);
});

test('splitMarks marks a word that matched as typed, not only as a stem', () => {
  const [hit] = search(index, items, 'accessibi');
  assert.ok(splitMarks('Accessibility Testing', hit.terms).some((piece) => piece.mark && piece.text === 'Accessibility'));
});

test('splitMarks marks stemmed and prefix hits', () => {
  const [hit] = search(index, items, 'tests');
  const pieces = splitMarks(hit.item.title, hit.terms);
  assert.equal(pieces.map((piece) => piece.text).join(''), hit.item.title);
  assert.ok(pieces.some((piece) => piece.mark && /^tests?$/i.test(piece.text)));
  const [prefixHit] = search(index, items, 'art');
  assert.ok(splitMarks(prefixHit.item.title, prefixHit.terms).some((piece) => piece.mark && piece.text === 'Artificial'));
});

test('splitMarks leaves text with no hit as one unmarked piece', () => {
  assert.deepEqual(splitMarks('Nothing here', ['zzz']), [{ text: 'Nothing here', mark: false }]);
});
