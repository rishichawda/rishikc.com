/**
 * The site's image service: Astro's sharp service, except that a gallery photograph is never served larger than
 * `photoMaxEdge` pixels on its long edge (set in astro.config.mjs). Every photograph is generated through here, so the
 * viewer's full-size file, an <img>'s `src` and each srcset entry all stop at the same size, and a page that asks
 * for more does not get it. Other images are left as they are.
 */
import type { LocalImageService } from 'astro';
import sharpService from 'astro/assets/services/sharp';
import { isPhotograph } from './photograph.ts';

type ImageConfig = Parameters<NonNullable<LocalImageService['validateOptions']>>[1];

const maxEdge = (imageConfig: ImageConfig): number | undefined => imageConfig?.service?.config?.photoMaxEdge;

const service: LocalImageService = {
  ...sharpService,

  validateOptions(options, imageConfig, logger) {
    const cap = maxEdge(imageConfig);
    if (cap && typeof options.src === 'object' && isPhotograph(options.src) && typeof options.width === 'number' && typeof options.height === 'number') {
      const scale = cap / Math.max(options.width, options.height);
      if (scale < 1) {
        options.width = Math.round(options.width * scale);
        options.height = Math.round(options.height * scale);
      }
    }
    return sharpService.validateOptions!(options, imageConfig, logger);
  },

  getSrcSet(options, imageConfig, logger) {
    const cap = maxEdge(imageConfig);
    if (cap && typeof options.src === 'object' && isPhotograph(options.src) && options.widths?.length && typeof options.width === 'number' && typeof options.height === 'number') {
      // The widest file this picture may be: the cap on its long edge, whichever edge that is.
      const widest = Math.round(options.width >= options.height ? cap : (cap * options.width) / options.height);
      options = { ...options, widths: [...new Set(options.widths.map((width) => Math.min(width, widest)))] };
    }
    return sharpService.getSrcSet!(options, imageConfig, logger);
  },
};

export default service;
