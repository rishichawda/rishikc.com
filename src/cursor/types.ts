import type { TOOL_IDS, EXTRA_IDS } from './ids.mjs';

export type ToolId = (typeof TOOL_IDS)[number];
export type ExtraId = (typeof EXTRA_IDS)[number];

/** What the page embeds for the cursor: the room map (from content/about/rooms.json) and the strings tools draw. */
export interface CursorConfig {
  rooms: { href: string; also?: string[]; cursor?: ToolId; cursorExtras?: ExtraId[]; cursorRoutes?: { pattern: string; cursor?: ToolId; cursorExtras?: ExtraId[] }[] }[];
  copy: Record<string, string>;
}

/** What a tool or extra receives when it mounts. */
export interface CursorContext {
  /** `#custom-cursor`. */
  root: HTMLElement;
  /** A fresh element inside the follower for this module to draw into; removed on unmount. */
  layer: HTMLElement;
  /** A string from content/about/cursor-copy.json. Returns '' for an unknown key. */
  copy(key: string): string;
  /** Subscribe to pointer positions in viewport pixels. The handler also runs once at once with the last known position, so a module that mounts under a still pointer sees it. Returns the unsubscribe. */
  onMove(handler: (x: number, y: number) => void): () => void;
  isDark(): boolean;
}

/** A room tool or extra. `mount` returns the unmount, which must remove every listener and element it added. */
export interface CursorModule {
  mount(ctx: CursorContext): () => void;
}
