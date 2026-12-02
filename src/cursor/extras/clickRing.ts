import type { CursorModule } from '../types';

// Notebook: a click leaves a ring that spreads and fades in 400 ms.
const RING_MS = 400;

const extra: CursorModule = {
  mount() {
    const rings = new Set<HTMLElement>();
    const press = (e: MouseEvent) => {
      const ring = document.createElement('div');
      ring.dataset.clickRing = '';
      ring.dataset.cursorOverlay = '';
      Object.assign(ring.style, {
        position: 'fixed',
        left: `${e.clientX}px`,
        top: `${e.clientY}px`,
        width: '40px',
        height: '40px',
        marginLeft: '-20px',
        marginTop: '-20px',
        border: '1.5px solid var(--color-text)',
        borderRadius: '50%',
        pointerEvents: 'none',
        zIndex: '9999',
      });
      document.getElementById('custom-cursor')?.append(ring);
      rings.add(ring);
      const done = () => {
        ring.remove();
        rings.delete(ring);
      };
      ring.animate([{ transform: 'scale(0.4)', opacity: 0.6 }, { transform: 'scale(1.6)', opacity: 0 }], { duration: RING_MS, easing: 'ease-out' }).finished.then(done, done);
    };
    document.addEventListener('mousedown', press);
    return () => {
      document.removeEventListener('mousedown', press);
      rings.forEach((ring) => ring.remove());
    };
  },
};

export default extra;
