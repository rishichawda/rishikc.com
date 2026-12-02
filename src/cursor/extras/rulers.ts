import type { CursorModule } from '../types';

const THICKNESS = 14;

// Bench: drafting rulers along the top and left viewport edges; a marker on each follows the pointer.
const extra: CursorModule = {
  mount(ctx) {
    const surface = 'color-mix(in srgb, var(--color-bg) 88%, transparent)';
    const ticks = (direction: string) => `repeating-linear-gradient(${direction}, var(--color-text) 0, var(--color-text) 1px, transparent 1px, transparent 10px)`;
    const make = (style: Record<string, string>) => {
      const el = document.createElement('div');
      el.dataset.cursorOverlay = '';
      Object.assign(el.style, { position: 'fixed', pointerEvents: 'none', ...style });
      ctx.root.append(el);
      return el;
    };
    const top = make({ left: `${THICKNESS}px`, right: '0', top: '0', height: `${THICKNESS}px`, background: `${ticks('to right')} 0 100% / 100% 6px no-repeat, ${surface}`, borderBottom: '1px solid var(--color-text)' });
    const left = make({ left: '0', top: `${THICKNESS}px`, bottom: '0', width: `${THICKNESS}px`, background: `${ticks('to bottom')} 100% 0 / 6px 100% no-repeat, ${surface}`, borderRight: '1px solid var(--color-text)' });
    // Each marker is a zero-size anchor so its position is exactly the pointer's; the triangle hangs off it.
    const marker = (axis: 'x' | 'y', triangle: string) => {
      const el = make({ width: '0', height: '0', left: axis === 'x' ? '0' : '0', top: '0' });
      el.dataset.rulerMarker = axis;
      el.innerHTML = `<span style="position:absolute;${triangle}"></span>`;
      return el;
    };
    const markerX = marker('x', `left:-5px;top:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:8px solid var(--color-text)`);
    const markerY = marker('y', `left:0;top:-5px;border-top:5px solid transparent;border-bottom:5px solid transparent;border-left:8px solid var(--color-text)`);

    const stopMove = ctx.onMove((x, y) => {
      markerX.style.left = `${x}px`;
      markerY.style.top = `${y}px`;
    });

    return () => {
      stopMove();
      [top, left, markerX, markerY].forEach((el) => el.remove());
    };
  },
};

export default extra;
