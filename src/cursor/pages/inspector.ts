import { cursorGated } from '../shell';

let teardown: (() => void) | undefined;

// Space between the readout and the box it names, and between the readout and the window edge.
const GAP = 8;

// Colophon: a dashed outline marks the element under the pointer and a readout on the box's top right names its type.
export function initInspector(): void {
  teardown?.();
  teardown = undefined;
  // The page script's `astro:page-load` handler outlives the page, so it runs on every page: only the Colophon opts in.
  if (!document.querySelector('[data-inspectable]') || cursorGated()) return;

  const readout = document.createElement('div');
  readout.dataset.inspectorReadout = '';
  Object.assign(readout.style, {
    position: 'fixed',
    zIndex: '40',
    display: 'none',
    pointerEvents: 'none',
    whiteSpace: 'nowrap',
    padding: '8px 10px',
    background: 'var(--color-bg)',
    border: '1.5px solid var(--color-text)',
    font: '400 10.5px/1.5 var(--font-mono)',
    color: 'var(--color-text)',
  });
  document.body.append(readout);

  // Right edges line up with the box. Above it when the sticky header leaves room; otherwise inside its top right, or
  // below a box too short to hold the readout without hiding it.
  const place = (target: Element) => {
    const box = target.getBoundingClientRect();
    const width = readout.offsetWidth;
    const height = readout.offsetHeight;
    const header = document.querySelector('[data-header]')?.getBoundingClientRect().bottom ?? 0;
    const clampLeft = (left: number) => Math.max(GAP, Math.min(left, window.innerWidth - width - GAP));
    let left = box.right - width;
    let top = box.top - height - GAP;
    if (top < header) {
      if (box.height < height * 3) {
        top = box.bottom + GAP;
      } else {
        left = box.right - width - GAP;
        top = Math.max(box.top, header) + GAP;
      }
    }
    readout.style.left = `${clampLeft(left)}px`;
    readout.style.top = `${top}px`;
  };

  let inspected: Element | null = null;
  const listeners = new AbortController();
  const { signal } = listeners;
  document.addEventListener(
    'mouseover',
    (e) => {
      const target = e.target as Element | null;
      if (!target || !target.closest('main') || target === document.querySelector('main')) return;
      inspected?.removeAttribute('data-inspected');
      inspected = target;
      target.setAttribute('data-inspected', '');
      const style = getComputedStyle(target);
      // Astro names each loaded font `<Family>-<16 hex digits>`; the readout names the family.
      const family = style.fontFamily.split(',')[0].replace(/["']/g, '').trim().replace(/-[0-9a-f]{16}$/, '');
      readout.textContent = `${target.tagName.toLowerCase()} · ${family} ${style.fontWeight} · ${Math.round(parseFloat(style.fontSize))}px / ${style.lineHeight === 'normal' ? 'normal' : `${Math.round(parseFloat(style.lineHeight))}px`}`;
      readout.style.display = 'block';
      place(target);
    },
    { signal },
  );
  // The box moves under a still pointer when the page scrolls or the window resizes.
  const follow = () => {
    if (inspected) place(inspected);
  };
  window.addEventListener('scroll', follow, { passive: true, signal });
  window.addEventListener('resize', follow, { signal });

  // This page's listener must not outlive the page: left running it would outline elements on every page after.
  const stop = () => {
    listeners.abort();
    inspected?.removeAttribute('data-inspected');
    readout.remove();
    document.removeEventListener('astro:before-swap', stop);
  };
  document.addEventListener('astro:before-swap', stop);
  teardown = stop;
}
