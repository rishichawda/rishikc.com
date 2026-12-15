// The cursor shell: keeps the gates, follows the pointer, swaps in the room's tool and extras, and decides where the baseline stands aside.
// Spec: docs/superpowers/specs/2026-12-01-cursor-redesign-design.md
import gsap from 'gsap';
import { extrasForPath, toolForPath } from '../utils/cursorRoom.ts';
import { loadExtra, loadTool } from './loaders';
import type { CursorConfig, CursorContext, CursorModule } from './types';

// Form fields keep the system cursor, so the follower fades out over them.
const FIELD_SELECTOR = 'input, textarea, select, [contenteditable]';
// Banners and notices that mark themselves always show the baseline, never a room tool. Dialogs, the viewer and the menu
// keep the cursor of the room they open in.
const BASELINE_SELECTOR = '[data-cursor-baseline]';
// Over links and buttons the system hand shows and the custom cursor steps aside, except over photographs, where the loupe lives.
const CLICKABLE_SELECTOR = 'a[href], button, [role="button"], summary';
const CLICKABLE_EXCLUDE = '[data-cursor="image"]';
/** How long the old tool fades out, and the new one in, when the route changes. */
const FADE_MS = 150;

interface Part {
  layer: HTMLElement;
  unmount: () => void;
}
interface Mounted {
  id: string;
  key: string;
  parts: Part[];
}

let started = false;
let root: HTMLElement;
let follower: HTMLElement;
let config: CursorConfig;
let current: Mounted | null = null;
let baselineOnly = false;
let routeToken = 0;
const moveHandlers = new Set<(x: number, y: number) => void>();
let lastPointer: { x: number; y: number } | null = null;

/** True where the custom cursor must not run: touch screens and visitors who asked for less motion. */
export const cursorGated = () => matchMedia('(pointer: coarse)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A string from content/about/cursor-copy.json, read from the config the page embeds. Empty for an unknown key. */
export const cursorCopy = (key: string): string => {
  const raw = document.getElementById('cursor-config')?.textContent;
  return (raw ? (JSON.parse(raw) as CursorConfig).copy[key] : '') ?? '';
};

/** Hide the cursor until the pointer moves again (Search while typing, 404 while playing). */
export function stepAside(): void {
  document.getElementById('custom-cursor')?.classList.add('is-aside');
}

/** Show the room tool, or the nib where no tool applies or the pointer is over a dialog. */
function syncShown(): void {
  if (current && !baselineOnly) {
    delete root.dataset.shape;
    root.dataset.tool = current.id;
  } else {
    root.dataset.shape = 'nib';
    delete root.dataset.tool;
  }
}

const fade = (opacity: number) => gsap.to(follower, { opacity, duration: FADE_MS / 1000, ease: 'none' }).then();

function context(layer: HTMLElement): CursorContext {
  return {
    root,
    layer,
    copy: (key) => config.copy[key] ?? '',
    onMove(handler) {
      moveHandlers.add(handler);
      if (lastPointer) handler(lastPointer.x, lastPointer.y);
      return () => moveHandlers.delete(handler);
    },
    isDark: () => document.documentElement.dataset.theme === 'dark',
  };
}

function mountPart(id: string, module: CursorModule): Part {
  const layer = document.createElement('div');
  layer.dataset.cursorLayer = id;
  follower.append(layer);
  return { layer, unmount: module.mount(context(layer)) };
}

function unmountCurrent(): void {
  current?.parts.forEach((part) => {
    part.unmount();
    part.layer.remove();
  });
  current = null;
}

/** Make the cursor match a route: fade the old tool out, mount the room's tool and extras, fade in. A later call cancels an earlier one still in flight. */
export async function applyRoute(path: string): Promise<void> {
  const token = ++routeToken;
  const id = toolForPath(path, config.rooms);
  const extras: string[] = id ? extrasForPath(path, config.rooms) : [];
  const key = [id, ...extras].filter(Boolean).join(':');
  if (key === (current?.key ?? '')) return;

  await fade(0);
  if (token !== routeToken) return;
  unmountCurrent();

  const toolLoader = id ? loadTool[id as keyof typeof loadTool] : undefined;
  const tool = toolLoader ? (await toolLoader()).default : undefined;
  const loaded = await Promise.all(
    extras.map(async (extra) => {
      const loader = loadExtra[extra as keyof typeof loadExtra];
      return loader ? ([extra, (await loader()).default] as const) : null;
    }),
  );
  if (token !== routeToken) return;
  if (id && tool) {
    const parts = [mountPart(id, tool)];
    loaded.forEach((entry) => entry && parts.push(mountPart(entry[0], entry[1])));
    current = { id, key, parts };
  }
  syncShown();
  await fade(1);
}

/**
 * A modal dialog or an open popover is drawn in the browser's top layer, above every z-index, so a cursor left in the
 * page would vanish under it, with the system cursor hidden too. The cursor is a manual popover so it joins the top
 * layer, and it is shown again whenever another dialog or popover opens, which puts it back on top. Browsers without
 * the Popover API keep the cursor in the page, and the stylesheet gives the system cursor back inside dialogs.
 */
function raiseCursor(element: HTMLElement): void {
  if (!('showPopover' in element)) return;
  if (element.matches(':popover-open')) element.hidePopover();
  element.showPopover();
}

/** Start the cursor, or re-apply it after a page swap. Safe to call on every `astro:page-load`. */
export function initCursor(nextConfig: CursorConfig): void {
  const element = document.getElementById('custom-cursor');
  if (!element) return;
  if (cursorGated()) {
    element.style.display = 'none';
    delete document.documentElement.dataset.customCursor;
    return;
  }

  // The page swap replaces the body and the root's attributes, so both are set again on every load.
  document.body.style.cursor = 'none';
  document.documentElement.dataset.customCursor = '';
  config = nextConfig;
  // The page swap moves the cursor into the new document, which closes a popover.
  raiseCursor(element);
  if (started) {
    void applyRoute(location.pathname);
    return;
  }
  started = true;
  root = element;
  // A dialog opens by gaining the `open` attribute; a popover fires `toggle`, which does not bubble, so listen while capturing.
  new MutationObserver((records) => {
    if (records.some((record) => (record.target as Element).matches('dialog[open]'))) raiseCursor(root);
  }).observe(document, { attributes: true, attributeFilter: ['open'], subtree: true });
  document.addEventListener('toggle', (event) => {
    const target = event.target as Element;
    if (target !== root && target.matches(':popover-open')) raiseCursor(root);
  }, true);
  document.addEventListener('astro:after-swap', () => raiseCursor(root));
  follower = root.querySelector<HTMLElement>('.cursor-follower')!;

  const toX = gsap.quickTo(follower, 'x', { duration: 0.05, ease: 'power2.out' });
  const toY = gsap.quickTo(follower, 'y', { duration: 0.05, ease: 'power2.out' });

  document.addEventListener('mousemove', (e: MouseEvent) => {
    if (!root.classList.contains('visible')) {
      // First move after entering the window: appear at the pointer instead of sliding in from the corner.
      gsap.set(follower, { x: e.clientX, y: e.clientY });
      root.classList.add('visible');
    }
    root.classList.remove('is-aside');
    lastPointer = { x: e.clientX, y: e.clientY };
    // Over a form field or a link the system cursor shows (the stylesheet sets it), so ours steps aside: never two cursors at once.
    const target = e.target as Element | null;
    const clickable = Boolean(target?.closest(CLICKABLE_SELECTOR)) && !target?.closest(CLICKABLE_EXCLUDE);
    root.classList.toggle('is-native', clickable || Boolean(target?.closest(FIELD_SELECTOR)));
    toX(e.clientX);
    toY(e.clientY);
    moveHandlers.forEach((handler) => handler(e.clientX, e.clientY));
  });
  document.addEventListener('mouseleave', () => root.classList.remove('visible'));
  document.addEventListener('mouseenter', () => root.classList.add('visible'));

  document.addEventListener('mouseover', (e: MouseEvent) => {
    const target = e.target as Element | null;
    if (!target) return;
    const overBanner = Boolean(target.closest(BASELINE_SELECTOR));
    root.toggleAttribute('data-baseline-only', overBanner);
    if (overBanner !== baselineOnly) {
      baselineOnly = overBanner;
      syncShown();
    }
  });

  // A page restored from the back/forward cache keeps the cursor it was frozen with, so settle it again.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) void applyRoute(location.pathname);
  });

  void applyRoute(location.pathname);
}
