import { formatSettings } from '../../utils/cursorSettings.ts';
import type { CursorModule } from '../types';

const IDLE_RADIUS = 10;
const ACTIVE_RADIUS = 48;
const ZOOM = 2;

/** The widest candidate in an image's srcset: sharp enough to magnify, far lighter than the original file. */
const sharpestSource = (img: HTMLImageElement): string => {
  const widest = img.srcset
    .split(',')
    .map((entry) => entry.trim().split(/\s+/))
    .filter(([url, width]) => url && /^\d+w$/.test(width ?? ''))
    .sort((a, b) => parseInt(b[1]) - parseInt(a[1]))[0];
  return widest?.[0] ?? (img.currentSrc || img.src);
};

// Darkroom: a loupe. Idle it is a small lens; over a photograph it grows to a 2x lens with the photo's own settings under it.
const tool: CursorModule = {
  mount(ctx) {
    const lens = document.createElement('div');
    lens.dataset.loupeLens = '';
    Object.assign(lens.style, {
      position: 'absolute',
      boxSizing: 'border-box',
      borderRadius: '50%',
      border: '2px solid var(--color-text)',
      boxShadow: '0 0 0 1px var(--color-bg)',
      overflow: 'hidden',
      backgroundRepeat: 'no-repeat',
      transition: 'width 0.15s ease, height 0.15s ease, left 0.15s ease, top 0.15s ease',
    });
    const handle = document.createElement('div');
    Object.assign(handle.style, {
      position: 'absolute',
      width: '4px',
      height: '14px',
      borderRadius: '2px',
      background: 'var(--color-text)',
      boxShadow: '0 0 0 1px var(--color-bg)',
      transformOrigin: 'top center',
      transform: 'rotate(-45deg)',
      transition: 'left 0.15s ease, top 0.15s ease',
    });
    ctx.layer.append(lens, handle);

    let strip: HTMLElement | null = null;
    let image: HTMLImageElement | null = null;
    // The viewer swaps the file in its one image, so a still pointer can end up over a different photograph than the lens holds.
    const refill = () => {
      if (!image) return;
      lens.style.backgroundImage = `url("${sharpestSource(image)}")`;
    };
    const watcher = new MutationObserver(refill);

    const place = (radius: number) => {
      lens.style.width = lens.style.height = `${radius * 2}px`;
      lens.style.left = lens.style.top = `${-radius}px`;
      handle.style.left = `${radius * 0.707 - 2}px`;
      handle.style.top = `${radius * 0.707}px`;
    };
    const idle = () => {
      watcher.disconnect();
      image = null;
      lens.removeAttribute('data-active');
      lens.style.backgroundImage = 'none';
      strip?.remove();
      strip = null;
      place(IDLE_RADIUS);
    };
    const activate = (trigger: Element) => {
      const img = trigger.matches('img') ? (trigger as HTMLImageElement) : trigger.querySelector('img');
      if (!img) return idle();
      image = img;
      lens.style.backgroundImage = `url("${sharpestSource(img)}")`;
      watcher.disconnect();
      watcher.observe(img, { attributes: true, attributeFilter: ['src', 'srcset'] });
      lens.setAttribute('data-active', '');
      place(ACTIVE_RADIUS);
      const text = formatSettings(trigger.getAttribute('data-settings') ?? undefined);
      strip?.remove();
      strip = null;
      if (text) {
        strip = document.createElement('div');
        strip.dataset.loupeStrip = '';
        strip.textContent = text;
        Object.assign(strip.style, {
          position: 'absolute',
          left: '0',
          top: `${ACTIVE_RADIUS + 8}px`,
          transform: 'translateX(-50%)',
          padding: '2px 8px',
          background: 'var(--color-text)',
          color: 'var(--color-bg)',
          font: '500 11px var(--font-mono)',
          whiteSpace: 'nowrap',
        });
        ctx.layer.append(strip);
      }
    };
    place(IDLE_RADIUS);

    let trigger: Element | null = null;
    const stopMove = ctx.onMove((x, y) => {
      // Ask the page what is under the pointer rather than waiting for a hover event: the tool may mount under a still pointer.
      const next = document.elementFromPoint(x, y)?.closest('[data-cursor="image"]') ?? null;
      if (next !== trigger) {
        trigger = next;
        if (next) activate(next);
        else idle();
      }
      if (!image) return;
      // The photograph is laid out "contain" inside its box; find where it really sits, then offset the magnified copy.
      const box = image.getBoundingClientRect();
      const nw = image.naturalWidth || box.width;
      const nh = image.naturalHeight || box.height;
      const scale = Math.min(box.width / nw, box.height / nh);
      const width = nw * scale;
      const height = nh * scale;
      const left = box.left + (box.width - width) / 2;
      const top = box.top + (box.height - height) / 2;
      lens.style.backgroundSize = `${width * ZOOM}px ${height * ZOOM}px`;
      lens.style.backgroundPosition = `${ACTIVE_RADIUS - (x - left) * ZOOM}px ${ACTIVE_RADIUS - (y - top) * ZOOM}px`;
    });

    return () => {
      stopMove();
      watcher.disconnect();
      ctx.layer.replaceChildren();
    };
  },
};

export default tool;
