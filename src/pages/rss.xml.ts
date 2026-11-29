import rss from '@astrojs/rss';
import { getCollection, getEntry } from 'astro:content';
import type { APIContext } from 'astro';
import { AUTHOR_NAME } from '../utils/jsonLd';
import { CONTENT_LICENSE, LOCALE } from '../utils/topics';
import { entriesOf } from '../utils/recentlyTended';

// RSS wants an email address for <author>, so the author goes in Dublin Core instead.
const CREATOR = `<dc:creator>${AUTHOR_NAME}</dc:creator>`;

export async function GET(context: APIContext) {
  const site = context.site!.toString().replace(/\/$/, '');
  const feedCopy = (await getEntry('pageCopy', 'rss'))?.data;
  // The channel's copyright statement: the same notice as the footer, with the links written out.
  const copyright = CONTENT_LICENSE.feedNotice
    .replaceAll('{year}', String(CONTENT_LICENSE.copyrightYear))
    .replaceAll('{name}', AUTHOR_NAME)
    .replaceAll('{exclusions}', CONTENT_LICENSE.exclusions)
    .replaceAll('{license}', `${CONTENT_LICENSE.name} (${CONTENT_LICENSE.url})`)
    .replaceAll('{code}', `${CONTENT_LICENSE.code.name} (${site}${CONTENT_LICENSE.termsPath}#code)`);
  const [articles, bits, patterns] = await Promise.all([
    getCollection('articles'),
    getCollection('bits'),
    entriesOf('patterns'),
  ]);

  const items = [
    ...articles.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.date,
      link: `/articles/${post.id}/`,
      categories: post.data.tags,
      customData: CREATOR,
    })),
    ...bits.map((bit) => ({
      title: bit.data.title,
      description: bit.data.description,
      pubDate: bit.data.date,
      link: `/bits/${bit.id}/`,
      categories: bit.data.tags,
      customData: CREATOR,
    })),
    ...patterns.map((pattern) => ({
      title: pattern.data.title,
      description: pattern.data.description ?? '',
      pubDate: pattern.data.date,
      link: `/patterns/${pattern.id}/`,
      categories: pattern.data.tags,
      customData: CREATOR,
    })),
  ].sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime());

  return rss({
    title: feedCopy?.metaTitle ?? '',
    description: feedCopy?.metaDescription ?? '',
    site: context.site!,
    items,
    trailingSlash: true,
    xmlns: { dc: 'http://purl.org/dc/elements/1.1/' },
    customData: `<language>${LOCALE.toLowerCase()}</language><copyright>${copyright}</copyright>`,
  });
}
