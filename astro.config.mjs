// @ts-check
import { defineConfig, fontProviders } from 'astro/config';

import mdx from '@astrojs/mdx';
import { unified } from '@astrojs/markdown-remark';
import expressiveCode from 'astro-expressive-code';
import { h, s } from 'hastscript'

import siteMetadata from './metadata';
import { lastModified } from './src/utils/lastmod.ts';
import { photoHashes, sha256 } from './src/utils/photoHashes.ts';
import remarkToc from 'remark-toc';
import rehypePresetMinify from 'rehype-preset-minify';

import { remarkReadingTime } from './src/plugins/remark-reading-time.ts';
import remarkNotes from 'remark-notes-plugin';
import rehypeAutolinkHeadings from 'rehype-autolink-headings';
import rehypeSlug from 'rehype-slug';

import sitemap from '@astrojs/sitemap';
import partytown from '@astrojs/partytown';

import playformCompress from '@playform/compress';
import photoRights from './src/integrations/photo-rights.ts';
import pageDates from './src/integrations/page-dates.ts';
import tailwindcss from '@tailwindcss/vite';

const AnchorLinkIcon = h(
  'span',
  { ariaHidden: 'true', class: 'inline-flex items-center justify-center ml-2' },
  s(
    'svg',
    { width: '0.7em', height: '0.7em', viewBox: '0 0 24 24', fill: "none" },
    h('g', {
      strokeLineCap: "round", strokeLineJoin: "round"
    },
    ),
    h(
      'g',
      h(
        'path',
        {
          fillRule: "evenodd",
          clipRule: "evenodd",
          d: "M8 2.25C4.27208 2.25 1.25 5.27208 1.25 9C1.25 10.7283 1.90054 12.3065 2.96894 13.5002C3.24518 13.8088 3.71933 13.8351 4.02797 13.5589C4.33662 13.2826 4.36288 12.8085 4.08664 12.4998C3.25487 11.5705 2.75 10.3451 2.75 9C2.75 6.10051 5.10051 3.75 8 3.75H12C14.8995 3.75 17.25 6.10051 17.25 9C17.25 11.8995 14.8995 14.25 12 14.25H10C9.58579 14.25 9.25 14.5858 9.25 15C9.25 15.4142 9.58579 15.75 10 15.75H12C15.7279 15.75 18.75 12.7279 18.75 9C18.75 5.27208 15.7279 2.25 12 2.25H8Z",
          fill: "#1C274C"
        }
      ),
      h(
        "path",
        {
          opacity: "0.5",
          d: "M6.75 15C6.75 12.1005 9.10051 9.75 12 9.75H14C14.4142 9.75 14.75 9.41421 14.75 9C14.75 8.58579 14.4142 8.25 14 8.25H12C8.27208 8.25 5.25 11.2721 5.25 15C5.25 18.7279 8.27208 21.75 12 21.75H16C19.7279 21.75 22.75 18.7279 22.75 15C22.75 13.2717 22.0995 11.6935 21.0311 10.4998C20.7548 10.1912 20.2807 10.1649 19.972 10.4411C19.6634 10.7174 19.6371 11.1915 19.9134 11.5002C20.7451 12.4295 21.25 13.6549 21.25 15C21.25 17.8995 18.8995 20.25 16 20.25H12C9.10051 20.25 6.75 17.8995 6.75 15Z",
          fill: "#1C274C"
        }
      )
    )
  )
)

const contentDates = lastModified();

const photos = photoHashes();

// rehype-preset-minify lists its plugins as tuples of any length, and the rehype plugin list takes [plugin, options] pairs.
/** @type {import('@astrojs/markdown-remark').RehypePlugins} */
const minifyPlugins = [];
for (const plugin of rehypePresetMinify.plugins ?? []) {
  if (typeof plugin === 'function') minifyPlugins.push(plugin);
  else if (Array.isArray(plugin)) minifyPlugins.push([plugin[0], plugin[1]]);
}

export default defineConfig({
  // Output
  output: 'static',

  // Inline all stylesheets to eliminate render-blocking CSS requests
  build: {
    inlineStylesheets: 'always',
  },

  // Fonts API (replaces @fontsource-variable packages)
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: "Bricolage Grotesque",
      cssVariable: "--font-bricolage",
      weights: ["200 800"],
      styles: ["normal"],
      fallbacks: ["sans-serif"],
    },
    {
      provider: fontProviders.fontsource(),
      name: "IBM Plex Mono",
      cssVariable: "--font-plex-mono",
      weights: [400, 500],
      styles: ["normal"],
      fallbacks: ["monospace"],
    },
    // Handwriting for the Notebook's margin stamps; only that page asks for it.
    {
      provider: fontProviders.fontsource(),
      name: "Caveat",
      cssVariable: "--font-caveat",
      weights: [600],
      styles: ["normal"],
      fallbacks: ["cursive"],
    },
    // The pen caption on the no photo taken print (the logo self-timer and the cheese egg), which can open on any page.
    // The layout declares it without a preload, so the file is fetched only when an egg starts.
    {
      provider: fontProviders.fontsource(),
      name: "Gochi Hand",
      cssVariable: "--font-gochi-hand",
      weights: [400],
      styles: ["normal"],
      fallbacks: ["cursive"],
    },
    // The Reads page draws these into its quote-card textures; only that page asks for them.
    {
      provider: fontProviders.fontsource(),
      name: "Source Serif 4",
      cssVariable: "--font-source-serif-4",
      weights: [400, 600, 700],
      styles: ["normal"],
      fallbacks: ["serif"],
    },
    {
      provider: fontProviders.fontsource(),
      name: "Jost",
      cssVariable: "--font-jost",
      weights: [400, 500],
      styles: ["normal"],
      fallbacks: ["sans-serif"],
    },
  ],

  // The remark and rehype plugins live on the unified processor, which both Markdown and MDX
  // use. Expressive Code adds its own rehype plugin to this processor.
  markdown: {
    processor: unified({
      remarkPlugins: [
        remarkToc,
        remarkReadingTime,
        // The page templates import the plugin's stylesheets, so the per-document copy it injects by default is left off.
        [remarkNotes, { variant: 'terminal', injectStyles: false }]
      ],
      remarkRehype: { footnoteLabel: 'Footnotes' },
      // Spread the preset's plugins: the rehype plugin list rejects preset objects.
      rehypePlugins: [
        ...minifyPlugins,
        rehypeSlug,
        [rehypeAutolinkHeadings, {
          behavior: 'append',
          content: AnchorLinkIcon,
        }]
      ],
      gfm: true,
    }),
  },

  // Images
  image: {
    service: {
      // The sharp service with a size cap on gallery photographs (src/utils/photoImageService.ts).
      entrypoint: './src/utils/photoImageService.ts',
      config: { limitInputPixels: false, photoMaxEdge: 1024 },
    },
  },

  // Prefetching
  prefetch: {
    defaultStrategy: 'hover',
  },

  integrations: [
    expressiveCode(),
    mdx(),
    sitemap({
      filter: (page) => !page.includes('/search/'),
      // Only pages with a real date get a lastmod; changefreq and priority are left out on purpose.
      serialize(item) {
        const lastmod = contentDates.get(new URL(item.url).pathname);
        return lastmod ? { ...item, lastmod } : item;
      },
    }),
    partytown({
      config: {
        forward: ['dataLayer.push'],
      },
    }),
    playformCompress({
      CSS: true,
      HTML: {
        "html-minifier-terser": {
          removeAttributeQuotes: false,
          collapseWhitespace: true,
          removeComments: true,
          minifyCSS: true,
          minifyJS: true,
        },
      },
      Image: true,
      JavaScript: true,
      SVG: true,
      Logger: 0,
    }),
    // Runs after compress, which drops embedded metadata.
    photoRights(),
    // Runs last: dates every sitemap URL from what the shipped page shows (only when PAGE_DATES_BASELINE is set).
    pageDates(),
  ],
  site: siteMetadata.siteUrl,
  trailingSlash: 'always',
  // Gallery categories were published at /gallery/<name>/; every category now lives at /gallery/<name>-photography/.
  redirects: {
    '/gallery/culture/': '/gallery/culture-photography/',
    '/gallery/monochrome/': '/gallery/monochrome-photography/',
    '/gallery/nature/': '/gallery/nature-photography/',
    '/gallery/portraits/': '/gallery/portraits-photography/',
  },
  compressHTML: true,

  // Vite
  vite: {
    plugins: [tailwindcss()],
    build: {
      cssCodeSplit: true,
      chunkSizeWarningLimit: 1000,
      rolldownOptions: {
        output: {
          assetFileNames(info) {
            const photo = info.source && typeof info.source !== 'string' && photos.has(sha256(info.source));
            return `_astro/${photo ? 'photos/' : ''}[name].[hash][extname]`;
          },
        },
      },
    },
  },

  // Security
  security: {
    checkOrigin: true,
  },
});