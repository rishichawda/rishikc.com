/**
 * Generated share cards (1200x630 PNG) in the redesigned look: the home page, the hub and utility pages,
 * and bits without a hero image. Text and drawings on a flat ground, no photographs, so a card is crawlable
 * and never lands under /_astro/photos/. Served from /og/ by src/pages/og. The layouts live in cardLayouts.ts;
 * this file loads the fonts and drawings, checks the text against the fonts and renders to PNG.
 */
import { Resvg } from "@resvg/resvg-js";
import { create } from "fontkitten";
import satori from "satori";
import sharp from "sharp";
import type { ImageMetadata } from "astro";
import { getCollection } from "astro:content";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { shareCards as source, type Card } from "./siteData";
import { fillTemplate } from "./cardText.ts";
import { AUTHOR_NAME } from "./jsonLd";
import type { ShareImage } from "./shareImage";
import { cardTree, photoOverlayTree, type CardContext, type CardIcon, type CardInput, type HubCardInput, type PhotoOverlayInput, type SatoriNode } from "./cardLayouts";

export type { Card, CardInput };

/** The card text, from content/about/share-cards.json; "{name}" stands for the author's name. */
const fill = (card: Card): Card => ({
  ...card,
  kicker: card.kicker.replaceAll("{name}", AUTHOR_NAME),
  title: card.title.replaceAll("{name}", AUTHOR_NAME),
  subtitle: card.subtitle.replaceAll("{name}", AUTHOR_NAME),
});

/** The card for each hub page, by URL path. Anything else gets the default card. */
export const HUB_CARDS: Record<string, Card> = Object.fromEntries(
  Object.entries(source.pages).map(([path, card]) => [path, fill(card)]),
);

export const DEFAULT_CARD: Card = fill(source.default);

/** The layout input for a hub, home or default card. The home and default cards use the home layout. */
export const hubInput = (card: Card, home = false): HubCardInput => ({ kind: "hub", ...card, home });

/** What the card shows, as alt text: the section, the title and the line under it. */
export const cardAlt = (card: Card) =>
  `${card.kicker !== card.title ? `${card.kicker}: ` : ""}${card.title}. ${card.subtitle}`;

/** The card key for a page path, as used in /og/<key>.png. */
export const cardKey = (path: string) =>
  path === "/" ? "home" : HUB_CARDS[path] ? path.slice(1, -1).replaceAll("/", "-") : "default";

/** The share image for a hub page path, or the default card for any other path. */
export const cardImage = (path: string, alt?: string): ShareImage => ({
  src: `/og/${cardKey(path)}.png`,
  width: 1200,
  height: 630,
  type: "image/png",
  alt: alt ?? cardAlt(HUB_CARDS[path] ?? DEFAULT_CARD),
});

/** The share image for a bit that has no hero image; the alt text carries what the card shows. */
export const bitCardImage = (id: string, title: string, description: string): ShareImage => ({
  src: `/og/bits/${id}.png`,
  width: 1200,
  height: 630,
  type: "image/png",
  alt: `${fillTemplate(source.bit.kicker, { name: AUTHOR_NAME })}: ${title}. ${description}`,
});

/** The card labels (section names, the read-time and part-count templates, maturity names). */
export const cardLabels = source.labels;

const cardShare = (src: string, alt?: string): ShareImage => ({ src, width: 1200, height: 630, type: "image/png", alt });

/** Alt text for an article card: what it says, the section, the title and whose wordmark it carries. */
export const articleCardAlt = (title: string) => `${source.labels.essay}: ${title}. ${fillTemplate(source.labels.byline, { name: AUTHOR_NAME })}.`;

/** Alt text for a series card. */
export const seriesCardAlt = (title: string, description: string) => `${source.labels.essaySeries}: ${title}. ${description}`;

/** The share image for an article's generated card; `alt` describes what the card says. */
export const articleCardImage = (id: string, alt?: string): ShareImage => cardShare(`/og/articles/${id}.png`, alt);

/** The share image for an essay series card, by series slug. */
export const seriesCardImage = (slug: string, alt?: string): ShareImage => cardShare(`/og/series/${slug}.png`, alt);

/** The share image for a pattern card, by pattern id. */
export const patternCardImage = (id: string, alt?: string): ShareImage => cardShare(`/og/patterns/${id}.png`, alt);

/** The share image for a project card, by project page id. */
export const projectCardImage = (id: string, alt?: string): ShareImage => cardShare(`/og/projects/${id}.png`, alt);

/**
 * An article banner cropped to a square, as a JPEG data URI for the article card's tile. It is cut at twice
 * the size it is drawn at so the tile stays sharp on high-density screens. A photograph never goes here:
 * the card route skips articles whose hero is one.
 */
export async function bannerTile(hero: ImageMetadata): Promise<string> {
  // Astro defines the source path on every imported image; it is not an enumerable property.
  const fsPath = (hero as ImageMetadata & { fsPath?: string }).fsPath;
  if (!fsPath) throw new Error(`No source path for the image ${hero.src}`);
  const jpeg = await sharp(fsPath.split("?")[0]).resize(712, 712, { fit: "cover" }).flatten({ background: "#ffffff" }).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
}

// satori reads TTF, OTF and WOFF but not WOFF2, so the cards use the static WOFF files of the families the
// site sets its type in.
const fontRoot = join(process.cwd(), "node_modules/@fontsource");
const fontFile = (pkg: string, weight: number, subset: string) => join(fontRoot, pkg, "files", `${pkg}-${subset}-${weight}-normal.woff`);
// IBM Plex Sans (Greek subset) is the fallback after Bricolage Grotesque in the sans stack (`SANS` in
// cardLayouts.ts): Bricolage has no Greek letters, and a card that says "L = λW" needs them.
const fontSpecs = [
  { pkg: "bricolage-grotesque", name: "Bricolage Grotesque", weight: 700, subset: "latin" },
  { pkg: "bricolage-grotesque", name: "Bricolage Grotesque", weight: 800, subset: "latin" },
  { pkg: "bricolage-grotesque", name: "Bricolage Grotesque", weight: 500, subset: "latin" },
  { pkg: "ibm-plex-sans", name: "IBM Plex Sans", weight: 500, subset: "greek" },
  { pkg: "ibm-plex-sans", name: "IBM Plex Sans", weight: 700, subset: "greek" },
  { pkg: "ibm-plex-mono", name: "IBM Plex Mono", weight: 500, subset: "latin" },
  { pkg: "caveat", name: "Caveat", weight: 600, subset: "latin" },
] as const;
const fonts = await Promise.all(
  fontSpecs.map(async ({ pkg, name, weight, subset }) => ({ name, weight, style: "normal" as const, data: await readFile(fontFile(pkg, weight, subset)) })),
);

// A character the font has no glyph for is drawn as an empty box, so a card whose text has one fails the build,
// naming the character, instead of shipping a broken share image. Coverage is read from each loaded font file
// (not from the subset's declared range, which includes code points the font leaves out, such as a dagger).
const coverage = new Map<string, { hasGlyphForCodePoint(code: number): boolean }[]>();
fontSpecs.forEach(({ name }, i) => {
  const font = create(fonts[i].data) as unknown as { hasGlyphForCodePoint(code: number): boolean };
  coverage.set(name, [...(coverage.get(name) ?? []), font]);
});

// `family` is a CSS-style list ("Bricolage Grotesque, IBM Plex Sans"): a character is drawn if any family in the
// list has a glyph for it in every weight the cards load.
function assertCovered(text: string, family: string, where: string) {
  const families = family.split(",").map((name) => name.trim());
  for (const char of text) {
    const code = char.codePointAt(0)!;
    const covered = families.some((name) => coverage.get(name)!.every((font) => font.hasGlyphForCodePoint(code)));
    if (!covered) {
      throw new Error(`The ${where} "${text}" has "${char}" (U+${code.toString(16).toUpperCase().padStart(4, "0")}), which ${family} does not have. Add a font that does to src/utils/cards.ts.`);
    }
  }
}

/** Every string an element tree draws, with the font family it is drawn in (a node inherits its parent's). */
function collectText(node: unknown, family = "Bricolage Grotesque, IBM Plex Sans", out: { text: string; family: string }[] = []) {
  if (typeof node === "string") out.push({ text: node, family });
  else if (Array.isArray(node)) node.forEach((child) => collectText(child, family, out));
  else if (node && typeof node === "object") {
    const { props } = node as SatoriNode;
    collectText(props?.children, (props?.style?.fontFamily as string | undefined) ?? family, out);
  }
  return out;
}

// The hub drawings and the dot tile are SVG files in the content folder, read once and passed to satori as data URIs.
const iconDir = join(process.cwd(), "content/assets/share-icons");
async function loadSvg(file: string): Promise<CardIcon> {
  const text = await readFile(join(iconDir, file), "utf8");
  const size = text.match(/width="(\d+)" height="(\d+)"/);
  if (!size) throw new Error(`${file} needs width and height attributes on its <svg> element`);
  return { src: `data:image/svg+xml;base64,${Buffer.from(text).toString("base64")}`, width: Number(size[1]), height: Number(size[2]) };
}
const iconFiles = [...new Set([source.seriesIcon, ...Object.values(source.pages).flatMap((card) => (card.icon ? [card.icon] : []))])];
const context: CardContext = {
  wordmark: AUTHOR_NAME,
  rooms: (await getCollection("rooms")).sort((a, b) => a.data.order - b.data.order).map((room) => ({ id: room.id, label: room.data.label })),
  icons: Object.fromEntries(await Promise.all(iconFiles.map(async (file) => [file, await loadSvg(file)] as const))),
  motifs: { dots: (await loadSvg("motif-dots.svg")).src },
  labels: source.labels,
  site: source.footer,
  seriesIcon: source.seriesIcon,
};

// A card whose `room` is not in rooms.json would show a room strip with nothing marked, so it fails the build instead.
for (const [path, card] of Object.entries(source.pages)) {
  if (card.room && !context.rooms.some((room) => room.id === card.room)) throw new Error(`share-cards.json: ${path} names the room "${card.room}", which is not in rooms.json`);
}

const render = async (tree: SatoriNode, width: number, height: number) =>
  new Resvg(await satori(tree as Parameters<typeof satori>[0], { width, height, fonts })).render().asPng();

/** The name of a room, as the room strip shows it. */
export const roomLabel = (id: string) => context.rooms.find((room) => room.id === id)?.label ?? id;

/** The overlay for a photograph preview as a transparent PNG; see photoOverlayTree. */
export async function renderOverlay(input: PhotoOverlayInput, width: number, height: number): Promise<Uint8Array> {
  const tree = photoOverlayTree(input, width, height);
  for (const { text, family } of collectText(tree)) assertCovered(text, family, "preview text");
  return render(tree, width, height);
}

/** Past this many bytes a card is re-encoded with a palette; the share budget is 300 KB. */
const CARD_SOFT_LIMIT = 250 * 1024;

/** Render a card to PNG bytes. */
export async function renderCard(input: CardInput): Promise<Uint8Array> {
  const tree = cardTree(input, context);
  for (const { text, family } of collectText(tree)) assertCovered(text, family, "card text");
  const png = await render(tree, 1200, 630);
  // A card with a banner tile can pass 300 KB as a truecolor PNG; a 256-colour palette keeps it under the share budget.
  return png.length > CARD_SOFT_LIMIT ? new Uint8Array(await sharp(png).png({ palette: true, quality: 90, effort: 7 }).toBuffer()) : png;
}
