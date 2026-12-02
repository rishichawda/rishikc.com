import type { CursorModule, ExtraId, ToolId } from './types';

type Loader = () => Promise<{ default: CursorModule }>;

// Each room tool and extra is its own module, fetched only on the routes that use it.
export const loadTool: Record<ToolId, Loader> = {
  pencil: () => import('./tools/pencil'),
  caret: () => import('./tools/caret'),
  crosshair: () => import('./tools/crosshair'),
  bookmark: () => import('./tools/bookmark'),
  loupe: () => import('./tools/loupe'),
};
export const loadExtra: Record<ExtraId, Loader> = {
  clickRing: () => import('./extras/clickRing'),
  trail: () => import('./extras/trail'),
  marginNote: () => import('./extras/marginNote'),
  rulers: () => import('./extras/rulers'),
  safelight: () => import('./extras/safelight'),
};
