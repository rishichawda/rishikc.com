import type { CursorModule } from '../types';

// Bench: a crosshair with dashed drafting guides across the viewport and a live x, y readout in mono.
const tool: CursorModule = {
  mount(ctx) {
    const guide = (style: string) =>
      `<span data-crosshair-guide style="position:absolute;${style};border-color:var(--color-text);border-style:dashed;border-width:0;opacity:0.35"></span>`;
    ctx.layer.innerHTML =
      guide('left:-4000px;top:0;width:8000px;height:0;border-top-width:1px') +
      guide('left:0;top:-4000px;width:0;height:8000px;border-left-width:1px') +
      '<svg width="1" height="1" style="position:absolute;left:0;top:0;overflow:visible" aria-hidden="true" focusable="false">' +
      '<path d="M-10 0H-3M3 0H10M0 -10V-3M0 3V10" fill="none" style="stroke:var(--color-text)" stroke-width="1.5"/>' +
      '<circle r="1.8" style="fill:var(--color-accent)"/></svg>' +
      '<span data-crosshair-readout style="position:absolute;left:9px;top:9px;padding:1px 5px;background:var(--color-bg);border:1px solid var(--color-text);font:400 10px var(--font-mono);color:var(--color-text);white-space:nowrap"></span>';
    const readout = ctx.layer.querySelector<HTMLElement>('[data-crosshair-readout]')!;
    return ctx.onMove((x, y) => {
      readout.textContent = `${Math.round(x)}, ${Math.round(y)}`;
    });
  },
};

export default tool;
