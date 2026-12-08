import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

/**
 * The gallery's photographs are written once, as records in a `photos.json` next to the files
 * (`stories/<slug>/` for a story's own shoot, `shoots/<name>/` for the rest). Categories
 * (`categories/<directory>.json`) and stories (`stories/<slug>/story.json`) list record ids.
 * This module reads those files and returns the data the `gallery` and `photo_stories`
 * collections have always had: image paths are written relative to the entry's own file, so the
 * content layer's `image()` resolves them. See docs/superpowers/specs/2026-12-06-gallery-photo-records-design.md.
 */

export class GalleryDataError extends Error {}

/** The facts a gallery entry carries for a photograph. */
const FACTS = ['alt', 'caption', 'credit', 'date', 'location', 'camera', 'lens', 'settings', 'checksum'] as const;
type Fact = (typeof FACTS)[number];

/** One photograph, as written in a `photos.json`. */
export type PhotoRecord = { id: string; file: string } & { [fact in Fact]?: string };

/** A photograph once read: `file` is the absolute path of the image. */
export type Photo = PhotoRecord;

/** A `categories/<directory>.json` file. */
export interface CategoryFile {
  title: string;
  description?: string;
  date?: string;
  dateModified?: string;
  tags?: string[];
  location?: string;
  camera?: string;
  settings?: string;
  directory: string;
  path: string;
  featured: string;
  featured_image_alt?: string;
  featured_image_caption?: string;
  featured_image_credit?: string;
  photos: string[];
}

/** What the `gallery` collection receives: the category, its cover and its photographs with their facts. */
export type GalleryData = Omit<CategoryFile, 'featured' | 'photos'> & {
  featured_image: string;
  images: ({ src: string } & { [fact in Fact]?: string })[];
};

/** A photograph named by id inside a story, with the story's own words for it. Its camera and settings are the record's. */
interface Framed {
  photo: string;
  alt?: string;
  caption?: string;
}

/** A section of `story.json`: a block heading (with an optional time and place), text, a quote, or one or more photographs. */
interface SectionFile {
  type: string;
  title?: string;
  date?: string;
  time?: string;
  place?: string;
  content?: string;
  attribution?: string;
  photo?: string;
  alt?: string;
  caption?: string;
  images?: Framed[];
}

/** The facts a composed frame carries from its photograph record. */
interface FrameFacts {
  camera?: string;
  settings?: string;
}

/** A `stories/<slug>/story.json` file. */
export interface StoryFile {
  title: string;
  description: string;
  cover: string;
  cover_image_alt?: string;
  date: string;
  tags?: string[];
  path: string;
  /** A draft is read and checked but never published. */
  draft?: boolean;
  /** `focus` holds one photograph beside the text; left out, the story is the film strip. */
  scenario?: 'focus';
  prologue: string;
  sections: SectionFile[];
  sheet?: { photo: string; alt?: string }[];
  epilogue: { reflection: string; gear_summary?: string; hobbyist_note?: string };
}

type ComposedSection = Omit<SectionFile, 'photo' | 'images'> & FrameFacts & { image?: string; images?: (Omit<Framed, 'photo'> & FrameFacts & { src: string })[] };

/** What the `photo_stories` collection receives. */
export type StoryData = Omit<StoryFile, 'cover' | 'sections' | 'sheet'> & {
  cover_image: string;
  sections: ComposedSection[];
  sheet?: { src: string; alt?: string }[];
};

export interface Entry<Data> {
  id: string;
  filePath: string;
  data: Data;
}

const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8'));
const subdirs = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort() : []);

/** The object without its `undefined` values. */
const defined = <T extends object>(object: T): Partial<T> => Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined)) as Partial<T>;

/** A path from the entry's file to the photograph, in the form `image()` reads. */
const pathFrom = (entryFile: string, photo: Photo): string => {
  const path = relative(dirname(entryFile), photo.file).split(sep).join('/');
  return path.startsWith('.') ? path : `./${path}`;
};

function readPhotos(galleryDir: string): Map<string, Photo> {
  const photos = new Map<string, Photo>();
  const files = new Map<string, string>();
  for (const group of ['stories', 'shoots']) {
    for (const name of subdirs(join(galleryDir, group))) {
      const recordFile = join(galleryDir, group, name, 'photos.json');
      if (!existsSync(recordFile)) continue;
      for (const record of readJson<PhotoRecord[]>(recordFile)) {
        if (photos.has(record.id)) throw new GalleryDataError(`photo id "${record.id}" is in both ${files.get(record.id)} and ${recordFile}`);
        const file = join(dirname(recordFile), record.file);
        if (!existsSync(file)) throw new GalleryDataError(`photo "${record.id}" in ${recordFile} names ${record.file}, which does not exist`);
        photos.set(record.id, { ...record, file });
        files.set(record.id, recordFile);
      }
    }
  }
  return photos;
}

function lookup(photos: Map<string, Photo>, id: string, usedBy: string): Photo {
  const photo = photos.get(id);
  if (!photo) throw new GalleryDataError(`${usedBy} lists photo id "${id}", which has no record in any photos.json`);
  return photo;
}

export function composeGallery(photos: Map<string, Photo>, filePath: string, category: CategoryFile): GalleryData {
  const { featured, photos: ids, featured_image_alt, featured_image_caption, featured_image_credit, ...rest } = category;
  const cover = lookup(photos, featured, filePath);
  return {
    ...rest,
    featured_image: pathFrom(filePath, cover),
    ...defined({
      featured_image_alt: featured_image_alt ?? cover.alt,
      featured_image_caption: featured_image_caption ?? cover.caption,
      featured_image_credit: featured_image_credit ?? cover.credit,
    }),
    images: ids.map((id) => {
      const photo = lookup(photos, id, filePath);
      return { src: pathFrom(filePath, photo), ...defined(Object.fromEntries(FACTS.map((fact) => [fact, photo[fact]]))) };
    }),
  };
}

/** Facts a story used to type by hand. The photograph record holds them now, so a story's own copy is dropped. */
const TYPED_FACTS = ['camera', 'lens', 'settings', 'location'];
const withoutTyped = <T extends object>(object: T): T => Object.fromEntries(Object.entries(object).filter(([key]) => !TYPED_FACTS.includes(key))) as T;

export function composeStory(photos: Map<string, Photo>, filePath: string, story: StoryFile): StoryData {
  const { cover, sections, sheet, ...rest } = story;
  /**
   * A framed photograph with its path made relative to the story file; the story's own `alt` wins over the record's.
   * The camera and settings are the record's: the viewer shows them, and a story does not type them again.
   */
  const frame = <T extends { photo: string; alt?: string }>(item: T) => {
    const { photo: id, ...own } = withoutTyped(item);
    const photo = lookup(photos, id, filePath);
    return { ...own, src: pathFrom(filePath, photo), ...defined({ alt: own.alt ?? photo.alt, camera: photo.camera, settings: photo.settings }) };
  };
  const data: StoryData = {
    ...rest,
    cover_image: pathFrom(filePath, lookup(photos, cover, filePath)),
    sections: sections.map((section): ComposedSection => {
      const { photo, images, ...own } = withoutTyped(section);
      if (photo) {
        const { src, ...framed } = frame({ ...own, photo });
        return { ...framed, image: src };
      }
      return images ? { ...own, images: images.map(frame) } : own;
    }),
  };
  if (sheet) data.sheet = sheet.map(frame);
  else {
    // The contact sheet is every frame in the story's own folder; the frames the story shows are marked kept by the page.
    // A story whose folder holds no photographs (an anthology) has none unless it writes its own `sheet`.
    const own = [...photos.values()].filter((photo) => dirname(photo.file) === dirname(filePath)).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.id.localeCompare(b.id));
    if (own.length) data.sheet = own.map((photo) => ({ src: pathFrom(filePath, photo), ...defined({ alt: photo.caption?.replace(/\.$/, '') ?? photo.alt }) }));
  }
  return data;
}

/**
 * Reads every record, category and story under the gallery directory (`galleryDir` is the absolute path of content/gallery).
 * A photograph listed in no category is a draft: it is returned in `unlisted` and never published. A story marked `draft` is
 * composed, so its ids are checked, but left out of `stories`.
 */
export function readGalleryData(galleryDir: string): { photos: Map<string, Photo>; galleries: Entry<GalleryData>[]; stories: Entry<StoryData>[]; unlisted: string[] } {
  const photos = readPhotos(galleryDir);
  const categoryDir = join(galleryDir, 'categories');
  const listed = new Set<string>();
  const galleries = (existsSync(categoryDir) ? readdirSync(categoryDir).filter((name) => name.endsWith('.json')).sort() : []).map((name) => {
    const filePath = join(categoryDir, name);
    const category = readJson<CategoryFile>(filePath);
    const data = composeGallery(photos, filePath, category);
    for (const id of category.photos) listed.add(id);
    return { id: category.directory, filePath, data };
  });
  const unlisted = [...photos.keys()].filter((id) => !listed.has(id));
  const stories = subdirs(join(galleryDir, 'stories')).filter((slug) => existsSync(join(galleryDir, 'stories', slug, 'story.json'))).map((slug) => {
    const filePath = join(galleryDir, 'stories', slug, 'story.json');
    return { id: slug, filePath, data: composeStory(photos, filePath, readJson<StoryFile>(filePath)) };
  });
  return { photos, galleries, stories: stories.filter(({ data }) => !data.draft), unlisted };
}
