/**
 * The site data in content/about, loaded through the content collections. Top-level await keeps the
 * values synchronous for the markup builders. This file holds types and loading only; the data is in
 * the content repository.
 */
import { getEntry } from "astro:content";

export interface Profile {
  name: string;
  title: string;
  summary: string;
  location: string;
  socials: { platform: string; url: string }[];
}

interface Linked { wikidata?: string; url?: string }

export interface StructuredData {
  locale: string;
  alternateNames: string[];
  knowsAbout: string[];
  tagTopics: Record<string, string>;
  schools: Record<string, Linked>;
  credentialBodies: Record<string, Linked>;
  credentialSubjects: Record<string, string>;
  employers: Record<string, string[]>;
  languages: Record<string, { code: string; wikidata: string }>;
  places: Record<string, string>;
  occupation: { name: string; code: string; codeSet: string; codeSetUrl: string; url: string };
  head: {
    shortName: string;
    themeColor: { light: string; dark: string };
    icons: { name: string; size: number; purpose: "any" | "maskable" }[];
  };
  photoRights: {
    licensePath: string;
    acquireLicensePath: string;
    notice: string;
    usageTerms: string;
    dataMining: string;
    digitalSourceType: string;
  };
  contentLicense: {
    name: string;
    copyrightYear: number;
    url: string;
    code: { name: string; text: string };
    termsPath: string;
    termsLabel: string;
    exclusions: string;
    notices: Record<"site" | "articles" | "article" | "bits" | "bit" | "gallery", string>;
    heroCredited: string;
    feedNotice: string;
  };
  nameParts: { given: string; middle: string; family: string };
  blogLabels: Record<"articles" | "bits", string>;
  robots: { photographs: string[]; photographHero: string[]; extraCrawlers: string[]; linkPreviewCrawlers: string[]; trainingCrawlers: string[] };
  mentions: { minimumCount: number; limit: number; terms: { pattern: string; wikidata: string; flags?: string }[] };
}

export interface Card {
  kicker: string;
  title: string;
  subtitle: string;
  /** An id from rooms.json: the room highlighted in the card's room strip. */
  room?: string;
  /** A file under content/assets/share-icons/, drawn at the card's bottom right. */
  icon?: string;
  /** The label at the header's right end on the home card, which has no wordmark. */
  tag?: string;
  theme?: "light" | "dark";
  motif?: "none" | "ruled" | "dots";
}

export interface ShareCardLabels {
  essay: string;
  essaySeries: string;
  pattern: string;
  project: string;
  /** A template using {date}: the footer of a project card. */
  released: string;
  /** A template using {n}. */
  readTime: string;
  parts: { one: string; other: string };
  maturity: Record<"seedling" | "growing" | "evergreen", string>;
  /** A template using {name}: the line that credits the author in alt text. */
  byline: string;
  /** The path shown after the site name in each card kind's footer. */
  sections: Record<"article" | "series" | "bit" | "pattern" | "project", string>;
}

export interface ShareCards {
  footer: string;
  default: Card;
  bit: Pick<Card, "kicker" | "subtitle">;
  labels: ShareCardLabels;
  /** A file under content/assets/share-icons/, drawn small on each series card. */
  seriesIcon: string;
  pages: Record<string, Card>;
}

export interface Section { title: string; path: string; description?: string }

export interface LlmsText {
  summary: string;
  extraTopics: string[];
  sections: Section[];
  attribution: string;
  contact: Section & { socials: string[] };
  optional: Section[];
}

/** The data of the one "data" entry of a collection. */
async function load<T>(collection: "profile" | "wikidata" | "structuredData" | "shareCards" | "llms"): Promise<T> {
  const entry = await getEntry(collection, "data");
  if (!entry) throw new Error(`The ${collection} collection has no "data" entry`);
  return entry.data as T;
}

export const profile = await load<Profile>("profile");
export const wikidata = await load<Record<string, { label: string; name: string }>>("wikidata");
export const structuredData = await load<StructuredData>("structuredData");
export const shareCards = await load<ShareCards>("shareCards");
export const llms = await load<LlmsText>("llms");
