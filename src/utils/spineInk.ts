import sharp from 'sharp';

const DARK = '#101412';
const LIGHT = '#F3F4F3';
const DARK_RGB: Rgb = [0x10, 0x14, 0x12];
const LIGHT_RGB: Rgb = [0xf3, 0xf4, 0xf3];
type Rgb = [number, number, number];

/** A spine is cut from its cover at this width and height in px; only the proportion matters here. */
const SPINE_WIDTH = 48;
const SPINE_HEIGHT = 250;
/** The share of the strip's pixels that must reach this contrast against an ink for it to count (WCAG AA body text). */
const CONTRAST = 4.5;
/** Busy strips lose this many points per unit of mean gradient (0 to 1), so a calm strip beats a slightly higher contrast. */
const BUSY_WEIGHT = 1.5;
const POSITIONS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

export type SpineInk = {
  /** Horizontal crop position of the cover in the spine, 0 (left edge) to 100 (right edge). */
  x: number;
  /** Title colour, and the opposite colour for the halo behind the letters. */
  fg: string;
  halo: string;
};

const FALLBACK: SpineInk = { x: 0, fg: DARK, halo: LIGHT };

const channel = (value: number) => {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: Rgb) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const DARK_L = luminance(DARK_RGB);
const LIGHT_L = luminance(LIGHT_RGB);
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/**
 * Where to cut the cover for its spine and which ink to print the title in. For each crop position the strip
 * behind the title is scored: the share of pixels that reach 4.5:1 against dark or light text, minus a penalty for
 * how busy the strip is. The best position wins. A cover that is missing or cannot be read gets the fallback.
 */
export async function spineInk(file: string | undefined): Promise<SpineInk> {
  if (!file) return FALLBACK;
  let raw: { data: Buffer; info: { width: number; height: number } };
  try {
    raw = await sharp(file).resize({ width: 120 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  } catch {
    return FALLBACK;
  }
  const { data, info } = raw;
  const { width, height } = info;
  const lum = new Float32Array(width * height);
  for (let i = 0; i < lum.length; i++) lum[i] = luminance([data[i * 3], data[i * 3 + 1], data[i * 3 + 2]]);
  // The share of the cover's width that one spine shows.
  const strip = Math.min(1, SPINE_WIDTH / SPINE_HEIGHT / (width / height));
  let best: { score: number; x: number; dark: boolean } | undefined;
  for (const position of POSITIONS) {
    const left = (1 - strip) * (position / 100);
    const x0 = Math.floor((left + strip * 0.2) * width);
    const x1 = Math.max(x0 + 1, Math.floor((left + strip * 0.8) * width));
    const y0 = Math.floor(height * 0.25);
    let dark = 0;
    let light = 0;
    let gradient = 0;
    let count = 0;
    for (let y = y0; y < height; y++) {
      for (let x = x0; x < x1; x++) {
        const value = lum[y * width + x];
        if (contrast(value, DARK_L) >= CONTRAST) dark++;
        if (contrast(value, LIGHT_L) >= CONTRAST) light++;
        if (x + 1 < x1) gradient += Math.abs(value - lum[y * width + x + 1]);
        if (y + 1 < height) gradient += Math.abs(value - lum[(y + 1) * width + x]);
        count++;
      }
    }
    const share = Math.max(dark, light) / count;
    const score = share - BUSY_WEIGHT * (gradient / count);
    if (!best || score > best.score) best = { score, x: position, dark: dark >= light };
  }
  const dark = best?.dark ?? true;
  return { x: best?.x ?? 0, fg: dark ? DARK : LIGHT, halo: dark ? LIGHT : DARK };
}
