interface CursorRoute {
  pattern: string;
  cursor?: string;
  cursorExtras?: string[];
}

interface CursorRoom {
  href: string;
  also?: string[];
  cursor?: string;
  cursorExtras?: string[];
  cursorRoutes?: CursorRoute[];
}

// Same match rule as the rooms nav: a room owns its href and every `also` route, and everything under them.
const roomFor = (path: string, rooms: CursorRoom[]) =>
  rooms.find((room) => [room.href, ...(room.also ?? [])].some((prefix) => path === prefix || path.startsWith(prefix)));

// A room may give some of its routes their own tool and extras (a single essay or bit, as against the room's index); the
// first route whose pattern matches wins, and otherwise the room's own tool and extras apply.
const cursorFor = (path: string, rooms: CursorRoom[]): { cursor?: string; cursorExtras?: string[] } => {
  const room = roomFor(path, rooms);
  if (!room) return {};
  return room.cursorRoutes?.find((route) => new RegExp(route.pattern).test(path)) ?? { cursor: room.cursor, cursorExtras: room.cursorExtras };
};

/** The tool id for a route, or null where the pen-nib baseline applies. */
export const toolForPath = (path: string, rooms: CursorRoom[]) => cursorFor(path, rooms).cursor ?? null;

/** The extra ids for a route, empty where there are none. */
export const extrasForPath = (path: string, rooms: CursorRoom[]) => cursorFor(path, rooms).cursorExtras ?? [];
