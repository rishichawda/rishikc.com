/** @typedef {{ href: string, also?: string[], cursor?: string, cursorExtras?: string[] }} CursorRoom */

// Same match rule as the rooms nav: a room owns its href and every `also` route, and everything under them.
/** @param {string} path @param {CursorRoom[]} rooms */
const roomFor = (path, rooms) =>
  rooms.find((room) => [room.href, ...(room.also ?? [])].some((prefix) => path === prefix || path.startsWith(prefix)));

/** The tool id for a route, or null where the pen-nib baseline applies. @param {string} path @param {CursorRoom[]} rooms */
export const toolForPath = (path, rooms) => roomFor(path, rooms)?.cursor ?? null;

/** The extra ids for a route, empty where there are none. @param {string} path @param {CursorRoom[]} rooms */
export const extrasForPath = (path, rooms) => roomFor(path, rooms)?.cursorExtras ?? [];
