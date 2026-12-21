/** A take is one or more paragraphs, separated by a blank line in the library data. */
export function takeParagraphs(take: string | undefined): string[] {
  return (take ?? "")
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

/** The first paragraph: it has to make sense on its own, because structured data and search use it as the description. */
export function takeSummary(take: string | undefined): string {
  return takeParagraphs(take)[0] ?? "";
}
