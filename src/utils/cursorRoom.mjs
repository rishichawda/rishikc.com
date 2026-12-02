/**
 * @typedef {{ pattern: string, cursor?: string, cursorExtras?: string[] }} CursorRoute
 * @typedef {{ href: string, also?: string[], cursor?: string, cursorExtras?: string[], cursorRoutes?: CursorRoute[] }} CursorRoom
 */

// Same match rule as the rooms nav: a room owns its href and every `also` route, and everything under them.
/** @param {string} path @param {CursorRoom[]} rooms */
const roomFor = (path, rooms) =>
  rooms.find((room) => [room.href, ...(room.also ?? [])].some((prefix) => path === prefix || path.startsWith(prefix)));

// A room may give some of its routes their own tool and extras (a single essay or bit, as against the room's index); the
// first route whose pattern matches wins, and otherwise the room's own tool and extras apply.
/** @param {string} path @param {CursorRoom[]} rooms @returns {{ cursor?: string, cursorExtras?: string[] }} */
const cursorFor = (path, rooms) => {
  const room = roomFor(path, rooms);
  if (!room) return {};
  return room.cursorRoutes?.find((route) => new RegExp(route.pattern).test(path)) ?? { cursor: room.cursor, cursorExtras: room.cursorExtras };
};

/** The tool id for a route, or null where the pen-nib baseline applies. @param {string} path @param {CursorRoom[]} rooms */
export const toolForPath = (path, rooms) => cursorFor(path, rooms).cursor ?? null;

/** The extra ids for a route, empty where there are none. @param {string} path @param {CursorRoom[]} rooms */
export const extrasForPath = (path, rooms) => cursorFor(path, rooms).cursorExtras ?? [];
