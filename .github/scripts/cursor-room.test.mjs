// Route to cursor-tool lookup. Run: node --test .github/scripts/cursor-room.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { toolForPath, extrasForPath } from '../../src/utils/cursorRoom.mjs';

// Mirrors content/about/rooms.json: routes and cursor fields per room.
const rooms = [
  { href: '/bits/', cursor: 'pencil', cursorExtras: ['stamp', 'trail'] },
  { href: '/articles/', cursor: 'caret', cursorExtras: ['readingRing', 'marginNote'] },
  { href: '/projects/', also: ['/patterns/'], cursor: 'crosshair', cursorExtras: ['rulers'] },
  { href: '/library/', also: ['/reads/'], cursor: 'bookmark' },
  { href: '/gallery/', cursor: 'loupe', cursorExtras: ['safelight'] },
  { href: '/about/' },
];

test('a room route resolves to that room tool', () => {
  assert.equal(toolForPath('/bits/x/', rooms), 'pencil');
  assert.equal(toolForPath('/gallery/stories/s/', rooms), 'loupe');
});

test('a route under a room resolves to the same tool', () => {
  assert.equal(toolForPath('/articles/series/s/', rooms), 'caret');
});

test('an also route resolves to its room tool', () => {
  assert.equal(toolForPath('/patterns/p/', rooms), 'crosshair');
  assert.equal(toolForPath('/reads/', rooms), 'bookmark');
});

test('a room with no cursor field resolves to null', () => {
  assert.equal(toolForPath('/about/', rooms), null);
});

test('routes outside every room resolve to null', () => {
  assert.equal(toolForPath('/', rooms), null);
  assert.equal(toolForPath('/career/', rooms), null);
});

test('a path that only shares a name prefix with a room route resolves to null', () => {
  assert.equal(toolForPath('/bitsy/', rooms), null);
});

test('extras follow the room', () => {
  assert.deepEqual(extrasForPath('/bits/', rooms), ['stamp', 'trail']);
});

test('a room with no extras resolves to an empty list', () => {
  assert.deepEqual(extrasForPath('/library/', rooms), []);
  assert.deepEqual(extrasForPath('/', rooms), []);
});
