import pencil from '../../assets/cursor/pencil.svg?raw';
import type { CursorModule } from '../types';

// Notebook: a pencil with its tip at the hotspot and the eraser end in the accent.
const tool: CursorModule = {
  mount(ctx) {
    ctx.layer.innerHTML = pencil;
    return () => {
      ctx.layer.replaceChildren();
    };
  },
};

export default tool;
