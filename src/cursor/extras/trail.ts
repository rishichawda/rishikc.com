import type { CursorModule } from '../types';

// Notebook: the pencil leaves an ink line that fades over 250 ms. A fast stroke still draws a longer line, since more of it is
// on screen at once, but it never trails far behind the pencil.
const FADE_MS = 250;

const extra: CursorModule = {
  mount(ctx) {
    const canvas = document.createElement('canvas');
    canvas.dataset.cursorTrail = '';
    canvas.dataset.cursorOverlay = '';
    Object.assign(canvas.style, { position: 'fixed', left: '0', top: '0', width: '100vw', height: '100vh', pointerEvents: 'none' });
    const size = () => {
      canvas.width = innerWidth;
      canvas.height = innerHeight;
    };
    size();
    window.addEventListener('resize', size);
    ctx.root.append(canvas);

    const g = canvas.getContext('2d')!;
    let points: { x: number; y: number; t: number }[] = [];
    let frame = 0;

    const draw = () => {
      const now = performance.now();
      points = points.filter((p) => now - p.t < FADE_MS);
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.strokeStyle = getComputedStyle(document.body).color;
      g.lineWidth = 2;
      g.lineCap = 'round';
      for (let i = 1; i < points.length; i++) {
        g.globalAlpha = Math.max(0, 1 - (now - points[i].t) / FADE_MS);
        g.beginPath();
        g.moveTo(points[i - 1].x, points[i - 1].y);
        g.lineTo(points[i].x, points[i].y);
        g.stroke();
      }
      g.globalAlpha = 1;
    };
    const loop = () => {
      frame = 0;
      draw();
      if (points.length > 1) frame = requestAnimationFrame(loop);
    };

    const stopMove = ctx.onMove((x, y) => {
      points.push({ x, y, t: performance.now() });
      draw();
      if (!frame && points.length > 1) frame = requestAnimationFrame(loop);
    });

    return () => {
      stopMove();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', size);
      canvas.remove();
    };
  },
};

export default extra;
