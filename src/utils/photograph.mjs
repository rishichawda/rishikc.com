/**
 * True for an image from the gallery folder. The build moves these to /_astro/photos/, which robots.txt
 * blocks; the source folder is checked instead of that path so that `astro dev` agrees with the build.
 * Astro defines the source path on every imported image, in the build and in dev; it is not an
 * enumerable property.
 * @param {{ fsPath?: string } | undefined} image
 */
export const isPhotograph = (image) => Boolean(image?.fsPath?.includes("/content/gallery/"));

/**
 * The path of the file an imported image came from. Read this, not `image.src`, to tell photographs apart or to name one:
 * reading `src` marks the original file as used, and the build then publishes it at its full size.
 * @param {{ fsPath?: string } | undefined} image
 */
export const sourcePath = (image) => image?.fsPath;

/** The file name of a photograph, as it was in the gallery folder. */
export const sourceName = (image) => sourcePath(image)?.split("/").at(-1);
