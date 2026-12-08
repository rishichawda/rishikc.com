/**
 * The share card layouts, as satori element trees. Pure functions of their input and a context of loaded
 * assets, so they hold no I/O; src/utils/cards.ts loads the fonts and assets and renders a tree to PNG.
 * The looks follow the design canvas for the redesign: ink on a light ground, one orange accent, 2px ink rules.
 */
import { countLabel, fillTemplate, formatCardDate, titleSize } from "./cardText.ts";
import type { ShareCardLabels } from "./siteData";

export type SatoriNode = { type: string; props: { style?: Record<string, string | number>; children?: unknown; [key: string]: unknown } };
type Style = Record<string, string | number>;

export const COLORS = { ink: "#101412", ground: "#F3F4F3", secondary: "#2F3632", grey: "#C9CEC9", accent: "#FF5A1F" } as const;

export interface CardIcon { src: string; width: number; height: number }

/** What the layouts need from the site: the author's name, the rooms in order, and the loaded drawings. */
export interface CardContext {
  wordmark: string;
  rooms: { id: string; label: string }[];
  icons: Record<string, CardIcon>;
  motifs: { dots: string };
  labels: ShareCardLabels;
  /** The site name shown in card footers, such as "rishikc.com". */
  site: string;
  /** The key in `icons` of the drawing on each series card. */
  seriesIcon: string;
}

export interface HubCardInput {
  kind: "hub";
  kicker: string;
  title: string;
  subtitle: string;
  /** The id of the room to mark in the room strip. */
  room?: string;
  icon?: string;
  theme?: "light" | "dark";
  motif?: "none" | "ruled" | "dots";
  /** The home and default cards: the kicker stands where the wordmark does, and `tag` where the kicker does. */
  home?: boolean;
  tag?: string;
}

export interface ArticleCardInput {
  kind: "article";
  /** The category chip; an article with no category shows none. */
  category?: string;
  title: string;
  date: Date;
  readMinutes: number;
  /** The banner cropped square, as a data URI. An article without a banner leaves it out and the title spans the card. */
  tile?: string;
}

export interface SeriesCardInput { kind: "series"; title: string; description: string; parts: number }

export interface BitCardInput {
  kind: "bit";
  kicker: string;
  title: string;
  description: string;
  date: Date;
  /** The maturity stamp's label, already looked up. */
  maturity?: string;
}

export interface PatternCardInput { kind: "pattern"; title: string; description: string; domain: string; date: Date }

export interface ProjectCardInput { kind: "project"; title: string; description: string; /** The date of the latest release. */ date: Date }

export type CardInput = HubCardInput | ArticleCardInput | SeriesCardInput | BitCardInput | PatternCardInput | ProjectCardInput;

const SANS = "Bricolage Grotesque, IBM Plex Sans";
const MONO = "IBM Plex Mono";

const el = (style: Style, children?: unknown): SatoriNode => ({ type: "div", props: { style: { display: "flex", ...style }, children } });
const img = (src: string, width: number, height: number): SatoriNode => ({ type: "img", props: { src, width, height } });
const mono = (size: number): Style => ({ fontFamily: MONO, fontSize: size, fontWeight: 500, letterSpacing: "0.08em" });

const palette = (theme: "light" | "dark" = "light") =>
  theme === "dark"
    ? { ground: COLORS.ink, text: COLORS.ground, secondary: COLORS.grey, rule: COLORS.ground }
    : { ground: COLORS.ground, text: COLORS.ink, secondary: COLORS.secondary, rule: COLORS.ink };

const RULED = "repeating-linear-gradient(to bottom, transparent 0, transparent 43px, rgba(16, 20, 18, 0.12) 43px, rgba(16, 20, 18, 0.12) 45px)";

/** The header row: a 56px band over a 2px rule, with `left` and `right` at its ends. */
const header = (rule: string, left: SatoriNode, right: SatoriNode): SatoriNode =>
  el({ height: 56, boxSizing: "border-box", justifyContent: "space-between", alignItems: "flex-end", paddingBottom: 14, borderBottom: `2px solid ${rule}` }, [left, right]);

/** A hub, home or default card: title, line under it, an optional drawing, and the room strip. */
export function hubTree(input: HubCardInput, ctx: CardContext): SatoriNode {
  const p = palette(input.theme);
  const motif = input.motif ?? "none";
  // On a ruled or dotted ground the text sits on a patch of plain ground so the pattern never runs through a letter.
  const patch: Style = motif === "none" ? {} : { background: p.ground, alignSelf: "flex-start", paddingRight: 14 };
  const icon = input.icon ? ctx.icons[input.icon] : undefined;
  const kicker = el({ alignItems: "center", gap: 14, ...mono(22) }, [
    input.theme === "dark" ? el({ width: 18, height: 18, borderRadius: 9, background: COLORS.accent }) : null,
    (input.home ? (input.tag ?? "") : input.kicker).toUpperCase(),
  ].filter(Boolean));
  const left = input.home
    ? el({ ...mono(22) }, input.kicker.toUpperCase())
    : el({ fontSize: 30, fontWeight: 700, letterSpacing: "-0.02em" }, ctx.wordmark);
  const body = el({ flex: 1, position: "relative", flexDirection: "column", justifyContent: "center", gap: 22 }, [
    icon ? el({ position: "absolute", right: 0, bottom: 0, width: icon.width, height: icon.height }, img(icon.src, icon.width, icon.height)) : null,
    el({ display: "block", fontSize: input.home ? 150 : titleSize("hub", input.title), fontWeight: 800, lineHeight: input.home ? 0.96 : 0.92, letterSpacing: "-0.05em", color: p.text, lineClamp: 2, ...(icon ? { maxWidth: 740 } : {}), ...patch }, input.title),
    el({ display: "block", fontSize: input.home ? 40 : 42, fontWeight: 500, lineHeight: 1.2, color: p.secondary, maxWidth: icon ? 700 : input.home ? 1088 : 900, lineClamp: 2, ...patch }, input.subtitle),
  ].filter(Boolean));
  const strip = el(
    { height: 52, border: `2px solid ${p.rule}`, color: p.text, ...mono(20), ...(motif === "none" ? {} : { background: p.ground }) },
    ctx.rooms.map((room, i) =>
      el(
        { flex: 1, alignItems: "center", justifyContent: "center", ...(i > 0 ? { borderLeft: `2px solid ${p.rule}` } : {}), ...(room.id === input.room ? { background: COLORS.accent, color: COLORS.ink } : {}) },
        room.label.toUpperCase(),
      ),
    ),
  );
  const background: Style =
    motif === "ruled" ? { backgroundImage: RULED } : motif === "dots" ? { backgroundImage: `url(${ctx.motifs.dots})`, backgroundSize: "24px 24px", backgroundRepeat: "repeat" } : {};
  return el(
    { width: 1200, height: 630, boxSizing: "border-box", padding: "48px 56px", flexDirection: "column", backgroundColor: p.ground, color: p.text, fontFamily: SANS, ...background },
    [header(p.rule, left, kicker), body, strip],
  );
}

const ARTICLE_TILE = 380;
/** The series drawing is smaller than a hub icon because the series title runs long. */
const SERIES_ICON = 170;

/** The frame shared by the article, series, bit and pattern cards: header, a body that fills the middle, a footer. */
const page = (right: string, wordmark: string, children: SatoriNode[], extra: Style = {}): SatoriNode =>
  el(
    { width: 1200, height: 630, boxSizing: "border-box", padding: "48px 56px", flexDirection: "column", backgroundColor: COLORS.ground, color: COLORS.ink, fontFamily: SANS, ...extra },
    [header(COLORS.ink, el({ fontSize: 30, fontWeight: 700, letterSpacing: "-0.02em" }, wordmark), el({ ...mono(22) }, right.toUpperCase())), ...children],
  );

/** A one-line mono footer: `left` and `right` at the ends. */
const footer = (left: string, right: string, extra: Style = {}): SatoriNode =>
  el({ height: 48, justifyContent: "space-between", alignItems: "flex-end", fontFamily: MONO, fontSize: 22, fontWeight: 500, letterSpacing: "0.06em", color: COLORS.secondary, ...extra }, [el({}, left.toUpperCase()), el({}, right.toUpperCase())]);

const chip = (label: string, style: Style): SatoriNode =>
  el({ alignSelf: "flex-start", ...mono(22), letterSpacing: "0.06em", padding: "6px 14px", ...style }, label.toUpperCase());

/** Article card A: category chip and title beside the banner in a framed tile. */
export function articleTree(input: ArticleCardInput, ctx: CardContext): SatoriNode {
  const inner = ARTICLE_TILE - 24;
  const text = el({ flex: 1, minWidth: 0, flexDirection: "column", gap: 26 }, [
    input.category ? chip(input.category, { background: COLORS.accent, color: COLORS.ink }) : null,
    el({ display: "block", fontSize: titleSize("article", input.title), fontWeight: 800, lineHeight: 1, letterSpacing: "-0.035em", lineClamp: 4 }, input.title),
  ].filter(Boolean));
  const tile = input.tile
    ? el({ flex: "none", width: ARTICLE_TILE, height: ARTICLE_TILE, boxSizing: "border-box", padding: 10, background: "#FFFFFF", border: `2px solid ${COLORS.ink}` }, img(input.tile, inner, inner))
    : null;
  const body = el({ flex: 1, alignItems: "center", gap: 48 }, [text, tile].filter(Boolean));
  const meta = `${formatCardDate(input.date)} · ${fillTemplate(ctx.labels.readTime, { n: input.readMinutes })}`;
  return page(ctx.labels.essay, ctx.wordmark, [body, footer(meta, `${ctx.site}${ctx.labels.sections.article}`)]);
}

/** The card for an essay series: its title and description over a footer that counts the parts. */
export function seriesTree(input: SeriesCardInput, ctx: CardContext): SatoriNode {
  const icon = ctx.icons[ctx.seriesIcon];
  const body = el({ flex: 1, position: "relative", flexDirection: "column", justifyContent: "center", gap: 24 }, [
    icon ? el({ position: "absolute", right: 0, bottom: 0, width: SERIES_ICON, height: SERIES_ICON }, img(icon.src, SERIES_ICON, SERIES_ICON)) : null,
    el({ display: "block", fontSize: titleSize("series", input.title), fontWeight: 800, lineHeight: 1, letterSpacing: "-0.04em", maxWidth: 800, lineClamp: 3 }, input.title),
    el({ display: "block", fontSize: 30, fontWeight: 500, lineHeight: 1.3, color: COLORS.secondary, maxWidth: 800, lineClamp: 3 }, input.description),
  ].filter(Boolean));
  const strip = el({ height: 52, border: `2px solid ${COLORS.ink}`, ...mono(20) }, [
    el({ flex: "none", alignItems: "center", padding: "0 28px", background: COLORS.accent, color: COLORS.ink }, countLabel(input.parts, ctx.labels.parts).toUpperCase()),
    el({ flex: 1, alignItems: "center", justifyContent: "flex-end", paddingRight: 18, borderLeft: `2px solid ${COLORS.ink}`, color: COLORS.secondary }, `${ctx.site}${ctx.labels.sections.series}`.toUpperCase()),
  ]);
  return page(ctx.labels.essaySeries, ctx.wordmark, [body, strip]);
}

/** The card for a note: ruled paper, a handwritten date and a maturity stamp. */
export function bitTree(input: BitCardInput, ctx: CardContext): SatoriNode {
  const patch: Style = { background: COLORS.ground, alignSelf: "flex-start", paddingRight: 14 };
  const body = el({ flex: 1, flexDirection: "column", justifyContent: "center", gap: 22 }, [
    el({ display: "block", fontSize: titleSize("bit", input.title), fontWeight: 800, lineHeight: 1, letterSpacing: "-0.045em", maxWidth: 1000, lineClamp: 3, ...patch }, input.title),
    el({ display: "block", fontSize: 30, fontWeight: 500, lineHeight: 1.3, color: COLORS.secondary, maxWidth: 980, lineClamp: 2, ...patch }, input.description),
  ]);
  const stamp = input.maturity ? chip(input.maturity, { alignSelf: "center", border: `2px solid ${COLORS.ink}`, background: COLORS.accent, color: COLORS.ink, padding: "4px 12px", fontSize: 20, letterSpacing: "0.08em" }) : null;
  const bottom = el({ height: 52, justifyContent: "space-between", alignItems: "flex-end" }, [
    el({ alignItems: "center", gap: 24, background: COLORS.ground, paddingRight: 14 }, [el({ fontFamily: "Caveat", fontSize: 44, fontWeight: 600, lineHeight: 1 }, formatCardDate(input.date)), stamp].filter(Boolean)),
    el({ background: COLORS.ground, paddingLeft: 14, fontFamily: MONO, fontSize: 22, fontWeight: 500, letterSpacing: "0.06em", color: COLORS.secondary }, `${ctx.site}${ctx.labels.sections.bit}`.toUpperCase()),
  ]);
  return page(input.kicker, ctx.wordmark, [body, bottom], { backgroundImage: RULED });
}

/** The card for a pattern: domain chip, title, description, date. */
export function patternTree(input: PatternCardInput, ctx: CardContext): SatoriNode {
  const body = el({ flex: 1, flexDirection: "column", justifyContent: "center", gap: 24 }, [
    chip(input.domain, { background: "#FFFFFF", border: `2px solid ${COLORS.ink}` }),
    el({ display: "block", fontSize: titleSize("pattern", input.title), fontWeight: 800, lineHeight: 0.98, letterSpacing: "-0.04em", maxWidth: 1040, lineClamp: 3 }, input.title),
    el({ display: "block", fontSize: 28, fontWeight: 500, lineHeight: 1.3, color: COLORS.secondary, maxWidth: 1000, lineClamp: 2 }, input.description),
  ]);
  return page(ctx.labels.pattern, ctx.wordmark, [body, footer(formatCardDate(input.date), `${ctx.site}${ctx.labels.sections.pattern}`)]);
}

/** The card for a project: its name in large type, its description and the date of its latest release. */
export function projectTree(input: ProjectCardInput, ctx: CardContext): SatoriNode {
  const body = el({ flex: 1, flexDirection: "column", justifyContent: "center", gap: 26 }, [
    el({ display: "block", fontSize: titleSize("project", input.title), fontWeight: 800, lineHeight: 0.98, letterSpacing: "-0.045em", maxWidth: 1040, lineClamp: 2 }, input.title),
    el({ display: "block", fontSize: 28, fontWeight: 500, lineHeight: 1.3, color: COLORS.secondary, maxWidth: 1000, lineClamp: 3 }, input.description),
  ]);
  return page(ctx.labels.project, ctx.wordmark, [body, footer(fillTemplate(ctx.labels.released, { date: formatCardDate(input.date) }), `${ctx.site}${ctx.labels.sections.project}`)]);
}

/** What a photograph preview shows over the crop: a label, an optional title and the rights line. */
export interface PhotoOverlayInput { label: string; title?: string; rights: string }

/**
 * The overlay for a photograph preview, drawn on a transparent ground: a label chip top-left, an ink title plate
 * with an orange top edge, and an ink rights strip along the bottom. It is sized for the 600x315 preview.
 */
export function photoOverlayTree(input: PhotoOverlayInput, width: number, height: number): SatoriNode {
  const label = el({ position: "absolute", left: 16, top: 16, background: "#FFFFFF", border: `2px solid ${COLORS.ink}`, padding: "3px 9px", color: COLORS.ink, ...mono(12) }, input.label.toUpperCase());
  const size = input.title ? titleSize("photo", input.title) : 0;
  const plate = input.title
    ? el({ position: "absolute", left: 16, bottom: 44, maxWidth: 400, boxSizing: "border-box", background: COLORS.ink, color: "#FFFFFF", padding: size >= 40 ? "12px 20px 12px 18px" : "14px 18px", borderTop: `5px solid ${COLORS.accent}` },
        el({ display: "block", fontSize: size, fontWeight: 800, lineHeight: 1.02, letterSpacing: "-0.03em", lineClamp: 3 }, input.title))
    : null;
  const strip = el({ position: "absolute", left: 0, right: 0, bottom: 0, height: 28, boxSizing: "border-box", alignItems: "center", gap: 10, padding: "0 16px", background: COLORS.ink, color: COLORS.ground, fontFamily: MONO, fontSize: 12, fontWeight: 500, letterSpacing: "0.04em" }, [
    el({ width: 8, height: 8, background: COLORS.accent }),
    el({}, input.rights),
  ]);
  return el({ position: "relative", width, height, fontFamily: SANS }, [label, plate, strip].filter(Boolean));
}

/** The element tree for any card input. */
export function cardTree(input: CardInput, ctx: CardContext): SatoriNode {
  switch (input.kind) {
    case "hub": return hubTree(input, ctx);
    case "article": return articleTree(input, ctx);
    case "series": return seriesTree(input, ctx);
    case "bit": return bitTree(input, ctx);
    case "pattern": return patternTree(input, ctx);
    case "project": return projectTree(input, ctx);
  }
}
