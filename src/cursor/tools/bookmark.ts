import bookmark from '../../assets/cursor/bookmark.svg?raw';
import type { CursorModule } from '../types';

// Library: a ribbon bookmark hanging from the hotspot.
const tool: CursorModule = {
  mount(ctx) {
    ctx.layer.innerHTML = bookmark;
    return () => {
      ctx.layer.replaceChildren();
    };
  },
};

export default tool;
