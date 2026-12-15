import type { CursorModule } from '../types';

const POOL_RADIUS = 110;

// Darkroom contact sheets: an orange pool of light follows the pointer; frames inside it are lit.
const extra: CursorModule = {
  mount(ctx) {
    ctx.layer.innerHTML =
      `<span data-safelight-pool style="position:absolute;left:${-POOL_RADIUS}px;top:${-POOL_RADIUS}px;width:${POOL_RADIUS * 2}px;height:${POOL_RADIUS * 2}px;border-radius:50%;` +
      'background:radial-gradient(circle, color-mix(in srgb, var(--color-accent) 30%, transparent), transparent 70%)"></span>';
    const light = (x: number, y: number) => {
      document.querySelectorAll<HTMLElement>('[data-frame]').forEach((frame) => {
        // Only the frame the pointer is on is lit: the pool is wide, but two photographs must never light at once.
        const box = frame.getBoundingClientRect();
        frame.classList.toggle('is-lit', x >= box.left && x < box.right && y >= box.top && y < box.bottom);
      });
    };
    const stop = ctx.onMove(light);
    return () => {
      stop();
      document.querySelectorAll('[data-frame].is-lit').forEach((frame) => frame.classList.remove('is-lit'));
      ctx.layer.replaceChildren();
    };
  },
};

export default extra;
