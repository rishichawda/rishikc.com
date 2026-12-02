import type { CursorModule } from '../types';

const HEADING = 'h1, h2, h3, h4, h5, h6';
const PARAGRAPH = 'p, li, blockquote';

// Essays: a text caret, with a mono glyph naming what is under it: § on a heading, ¶ on a paragraph.
const tool: CursorModule = {
  mount(ctx) {
    ctx.layer.innerHTML =
      '<span data-caret-bar style="position:absolute;left:-1px;top:-11px;width:2px;height:22px;border-radius:1px;background:var(--color-text);outline:1px solid var(--color-bg)"></span>' +
      '<span data-caret-glyph style="position:absolute;left:7px;top:-15px;font:500 12px var(--font-mono);color:var(--color-text);paint-order:stroke fill;-webkit-text-stroke:3px var(--color-bg)"></span>';
    const glyph = ctx.layer.querySelector<HTMLElement>('[data-caret-glyph]')!;
    return ctx.onMove((x, y) => {
      const target = document.elementFromPoint(x, y);
      glyph.textContent = target?.closest(HEADING) ? ctx.copy('essays-heading') : target?.closest(PARAGRAPH) ? ctx.copy('essays-paragraph') : '';
    });
  },
};

export default tool;
