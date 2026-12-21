import { getCollection } from "astro:content";
import { plainText } from "./plainText.ts";
import { takeSummary } from "./libraryTake.ts";
import type { SearchItem } from "./searchEngine";

const searchable = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" ").toLowerCase();

// An item, the lower-case text of its metadata, and the plain text of its body (empty when it has no page of its own).
export interface Entry {
    item: SearchItem;
    rest: string;
    body: string;
}

/** Every searchable item of the site, with the text the index is built from. */
export async function getSearchEntries(): Promise<Entry[]> {
    const [articles, bits, patterns, books, galleries, quoteEntry, projectPages] = await Promise.all([
        getCollection("articles"),
        getCollection("bits"),
        getCollection("patterns"),
        getCollection("library"),
        getCollection("gallery"),
        getCollection("quotes"),
        getCollection("projectPages"),
    ]);
    const quotes = (quoteEntry.find((entry) => entry.id === "quotes")?.data ?? []) as unknown as { quote: string; info?: string }[];

    const entries: Entry[] = [
        ...articles.map((article): Entry => ({
            item: {
                id: article.data.path,
                type: "essay",
                title: article.data.title,
                description: article.data.description,
                href: article.data.path,
                date: article.data.date.toISOString(),
                tags: article.data.tags || [],
            },
            rest: searchable(
                article.data.title,
                article.data.description,
                article.data.subtitle,
                article.data.keywords,
                article.data.tags.join(" "),
                article.data.category,
                article.data.series?.title,
            ),
            body: plainText(article.body ?? ""),
        })),
        ...bits.map((bit): Entry => ({
            item: {
                id: bit.data.path,
                type: bit.data.kind === "link" ? "link" : "note",
                title: bit.data.title,
                description: bit.data.description,
                href: bit.data.path,
                date: bit.data.date.toISOString(),
                tags: bit.data.tags || [],
            },
            rest: searchable(bit.data.title, bit.data.description, bit.data.tags?.join(" "), bit.data.link?.title, bit.data.link?.author),
            body: plainText(bit.body ?? ""),
        })),
        ...patterns.map((pattern): Entry => ({
            item: {
                id: pattern.data.path,
                type: "pattern",
                title: pattern.data.title,
                description: pattern.data.description ?? "",
                href: pattern.data.path,
                date: pattern.data.date.toISOString(),
                tags: pattern.data.tags || [],
            },
            rest: searchable(pattern.data.title, pattern.data.description, pattern.data.tags?.join(" ")),
            body: plainText(pattern.body ?? ""),
        })),
        ...books.map((book): Entry => ({
            item: {
                id: `book:${book.data.title}`,
                type: "book",
                title: book.data.title,
                description: [book.data.author, takeSummary(book.data.take)].filter(Boolean).join(". "),
                href: "/library/",
                tags: [],
            },
            rest: searchable(book.data.title, book.data.author, book.data.take),
            body: "",
        })),
        ...galleries.map((gallery): Entry => ({
            item: {
                id: gallery.data.path,
                type: "photo",
                title: gallery.data.title,
                description: [gallery.data.description, gallery.data.location, `${gallery.data.images?.length || 0} photos`].filter(Boolean).join(" · "),
                href: gallery.data.path,
                tags: gallery.data.tags || [],
            },
            rest: searchable(gallery.data.title, gallery.data.description, gallery.data.location, gallery.data.tags?.join(" "), gallery.data.directory),
            body: "",
        })),
        ...projectPages.map((page): Entry => ({
            item: {
                id: `/projects/${page.id}/`,
                type: "project",
                title: page.data.title,
                description: page.data.description,
                href: `/projects/${page.id}/`,
                date: new Date(page.data.dateModified).toISOString(),
                tags: [],
            },
            rest: searchable(page.data.title, page.data.metaTitle, page.data.description, page.data.standfirst, page.data.eyebrow),
            body: plainText([...page.data.problem.paragraphs, ...page.data.decisions.flatMap((d) => [d.title, d.choice, d.why])].join("\n\n")),
        })),
        ...(Array.isArray(quotes) ? quotes : []).map((quote): Entry => ({
            item: {
                id: `quote:${quote.quote.slice(0, 60)}`,
                type: "quote",
                title: quote.quote,
                description: quote.info || "",
                href: "/reads/",
                tags: [],
            },
            rest: searchable(quote.quote, quote.info),
            body: "",
        })),
    ];

    return entries;
}

/** The stop-word list of one use ("search" or "related"), from content/about/stop-words.json. */
export async function getStopWords(use: "search" | "related"): Promise<string[]> {
    const lists = await getCollection("stopWords");
    const list = lists.find((entry) => entry.id === use);
    if (!list) throw new Error(`content/about/stop-words.json has no "${use}" list.`);
    return list.data.words;
}
