import { cursorGated } from '../shell';

let teardown: (() => void) | undefined;

// Colophon: a dashed outline marks the element under the pointer and a fixed corner readout names its type.
export function initInspector(): void {
  teardown?.();
  teardown = undefined;
  // The page script's `astro:page-load` handler outlives the page, so it runs on every page: only the Colophon opts in.
  if (!document.querySelector('[data-inspectable]') || cursorGated()) return;

  const readout = document.createElement('div');
  readout.dataset.inspectorReadout = '';
  Object.assign(readout.style, {
    position: 'fixed',
    right: '14px',
    bottom: '14px',
    zIndex: '40',
    pointerEvents: 'none',
    padding: '8px 10px',
    background: 'var(--color-bg)',
    border: '1.5px solid var(--color-text)',
    font: '400 10.5px/1.5 var(--font-mono)',
    color: 'var(--color-text)',
  });
  document.body.append(readout);

  let inspected: Element | null = null;
  const listeners = new AbortController();
  document.addEventListener(
    'mouseover',
    (e) => {
      const target = e.target as Element | null;
      if (!target || !target.closest('main') || target === document.querySelector('main')) return;
      inspected?.removeAttribute('data-inspected');
      inspected = target;
      target.setAttribute('data-inspected', '');
      const style = getComputedStyle(target);
      const family = style.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      readout.textContent = `${target.tagName.toLowerCase()} · ${family} ${style.fontWeight} · ${Math.round(parseFloat(style.fontSize))}px / ${style.lineHeight === 'normal' ? 'normal' : `${Math.round(parseFloat(style.lineHeight))}px`}`;
    },
    { signal: listeners.signal },
  );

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
