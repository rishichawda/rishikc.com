import type { RemarkPlugin } from '@astrojs/markdown-remark';
import getReadingTime from 'reading-time';
import { toString } from 'mdast-util-to-string';

export const remarkReadingTime: RemarkPlugin = () => (tree, { data }) => {
  const textOnPage = toString(tree);
  const readingTime = getReadingTime(textOnPage);
  const frontmatter = data.astro?.frontmatter;
  if (!frontmatter) throw new Error('Astro did not give the markdown file a frontmatter object');
  frontmatter.minutesRead = readingTime.text;
  // Words in the article text, code blocks included (mdast-util-to-string reads their text too).
  frontmatter.wordCount = readingTime.words;
  frontmatter.readingMinutes = Math.max(1, Math.ceil(readingTime.minutes));
};
