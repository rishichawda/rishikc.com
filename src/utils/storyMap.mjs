/**
 * Layout helpers for a photo story. Plain functions, so node can test them without a build.
 */

const FRAMES_IN = {
  'full-bleed': (section) => (section.image ? 1 : 0),
  diptych: (section) => section.images?.length ?? 0,
  triptych: (section) => section.images?.length ?? 0,
  'horizontal-scroll': (section) => section.images?.length ?? 0,
};

/** How many photographs one section shows. */
export const framesIn = (section) => FRAMES_IN[section.type]?.(section) ?? 0;

/**
 * The shape of a story, read from its sections: how many frames it has, and for each block how many frames and
 * whether they are one row of several (a diptych, triptych or horizontal scroll) or single frames one after another.
 * Frames before the first `block` section count toward the total and belong to no block.
 */
export function storyMap(sections) {
  let frames = 0;
  const blocks = [];
  let open = null;
  for (const section of sections) {
    if (section.type === 'block') {
      open = { title: section.title ?? '', frames: 0, withFrames: 0, multi: false };
      blocks.push(open);
      continue;
    }
    const count = framesIn(section);
    if (count === 0) continue;
    frames += count;
    if (open) {
      open.frames += count;
      open.withFrames += 1;
      open.multi ||= section.type !== 'full-bleed';
    }
  }
  return {
    frames,
    blocks: blocks.map((block) => ({ title: block.title, frames: block.frames, layout: block.withFrames === 1 && block.multi ? 'row' : 'single' })),
  };
}

/** Each image's width over its height, to three decimals: the flex-grow that gives a row of mixed shapes one height. */
export function rowGrow(images) {
  return images.map(({ width, height }) => Math.round((width / height) * 1000) / 1000);
}
