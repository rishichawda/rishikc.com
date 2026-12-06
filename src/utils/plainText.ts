/**
 * The prose of an MDX or Markdown body as plain text: fenced code, import and export lines, tags and inline
 * code are removed, a link keeps its text, and whitespace collapses to single spaces. Used to index bodies
 * for search and to compare them for related content.
 */
export function plainText(source: string): string {
  return source
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^(import|export) .*$/gm, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
