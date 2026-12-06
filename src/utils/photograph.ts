import type { ImageMetadata } from 'astro';

/** An imported image. Astro defines `fsPath` on every one, in the build and in dev; it is not enumerable, so it is not in `ImageMetadata`. */
export type ImportedImage = ImageMetadata & { fsPath?: string };

/**
 * True for an image from the gallery folder. The build moves these to /_astro/photos/, which robots.txt
 * blocks; the source folder is checked instead of that path so that `astro dev` agrees with the build.
 */
export const isPhotograph = (image: ImportedImage | undefined): boolean => Boolean(image?.fsPath?.includes('/content/gallery/'));

/**
 * The path of the file an imported image came from. Read this, not `image.src`, to tell photographs apart or to name one:
 * reading `src` marks the original file as used, and the build then publishes it at its full size.
 */
export const sourcePath = (image: ImportedImage | undefined): string | undefined => image?.fsPath;

/** The file name of a photograph, as it was in the gallery folder. */
export const sourceName = (image: ImportedImage | undefined): string | undefined => sourcePath(image)?.split('/').at(-1);
