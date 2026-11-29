import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainText } from '../../src/utils/plainText.mjs';

test('removes fenced code blocks', () => {
  const source = 'Before the code.\n\n```js\nconst secret = 1;\n```\n\nAfter the code.';
  assert.equal(plainText(source), 'Before the code. After the code.');
});

test('removes import and export lines and JSX tags', () => {
  const source = 'import Callout from "../c.astro";\nexport const meta = {};\n<Callout type="note">Mind the gap.</Callout>';
  assert.equal(plainText(source), 'Mind the gap.');
});

test('removes inline code', () => {
  assert.equal(plainText('Call `fetchpriority` early.'), 'Call early.');
});

test('keeps the text of a markdown link, not its address', () => {
  assert.equal(plainText('Read [the docs](https://a.example/b) first.'), 'Read the docs first.');
});

test('collapses whitespace to single spaces', () => {
  assert.equal(plainText('one\n\n\ttwo   three\n'), 'one two three');
});

test('returns an empty string for an empty string', () => {
  assert.equal(plainText(''), '');
});
