import type { CursorModule } from '../types';

// Essays: hovering a footnote mark outlines its margin note and draws a dashed line to it.
const extra: CursorModule = {
  mount(ctx) {
    const link = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    link.dataset.cursorOverlay = '';
    link.setAttribute('aria-hidden', 'true');
    Object.assign(link.style, { position: 'fixed', left: '0', top: '0', width: '100vw', height: '100vh', pointerEvents: 'none', overflow: 'visible' });
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('stroke-dasharray', '3 3');
    line.setAttribute('stroke-width', '1.5');
    line.style.stroke = 'var(--color-text)';
    line.style.display = 'none';
    link.append(line);
    ctx.root.append(link);

    let note: Element | null = null;
    const clear = () => {
      note?.classList.remove('is-linked');
      note = null;
      line.style.display = 'none';
    };
    const stopMove = ctx.onMove((x, y) => {
      const ref = document.elementFromPoint(x, y)?.closest<HTMLAnchorElement>('a[data-footnote-ref]');
      const target = ref ? document.querySelector(`.margin-note[data-fn="${ref.getAttribute('href')?.slice(1)}"]`) : null;
      if (!ref || !target) return clear();
      if (target !== note) {
        clear();
        note = target;
        note.classList.add('is-linked');
      }
      const from = ref.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      line.setAttribute('x1', String(from.right));
      line.setAttribute('y1', String(from.top + from.height / 2));
      line.setAttribute('x2', String(to.left));
      line.setAttribute('y2', String(to.top + 12));
      line.style.display = '';
    });

    return () => {
      stopMove();
      clear();
      link.remove();
    };
  },
};

export default extra;
