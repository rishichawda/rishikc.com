// The settings text the Darkroom loupe shows. Run: node --test .github/scripts/cursor-settings.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatSettings } from '../../src/utils/cursorSettings.mjs';

test('aperture, shutter and ISO are joined, and the focal length is dropped', () => {
  assert.equal(formatSettings('f/2.8,1/500s,ISO 32,9mm'), 'f/2.8 · 1/500s · ISO 32');
});

test('a missing value gives an empty string', () => {
  assert.equal(formatSettings(undefined), '');
});

test('an empty value gives an empty string', () => {
  assert.equal(formatSettings(''), '');
});

test('a single setting is kept as it is', () => {
  assert.equal(formatSettings('f/2.8'), 'f/2.8');
});

test('spaces around the commas are trimmed', () => {
  assert.equal(formatSettings(' f/4 , 1/250s , ISO 100 , 35mm '), 'f/4 · 1/250s · ISO 100');
});
