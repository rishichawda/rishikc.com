import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { entriesOf } from "../../utils/recentlyTended";
import type { SearchItem } from "../../utils/search";

const searchable = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" ").toLowerCase();

export const GET: APIRoute = async () => {
    const [articles, bits, patterns, books, galleries, quoteEntry] = await Promise.all([
        getCollection("articles"),
        getCollection("bits"),
        entriesOf("patterns"),
        getCollection("library"),
        getCollection("gallery"),
        getCollection("quotes"),
    ]);
    const quotes = (quoteEntry.find((entry) => entry.id === "quotes")?.data ?? []) as unknown as { quote: string; info?: string }[];

    const items: SearchItem[] = [
        ...articles.map((article): SearchItem => ({
            type: "essay",
            title: article.data.title,
            description: article.data.description,
            href: article.data.path,
            date: article.data.date.toISOString(),
            tags: article.data.tags || [],
            searchableContent: searchable(
                article.data.title,
                article.data.description,
                article.data.subtitle,
                article.data.keywords,
                article.data.tags.join(" "),
                article.data.category,
            ),
        })),
        ...bits.map((bit): SearchItem => ({
            type: bit.data.kind === "link" ? "link" : "note",
            title: bit.data.title,
            description: bit.data.description,
            href: bit.data.path,
            date: bit.data.date.toISOString(),
            tags: bit.data.tags || [],
            searchableContent: searchable(bit.data.title, bit.data.description, bit.data.tags?.join(" "), bit.data.link?.title, bit.data.link?.author),
        })),
        ...patterns.map((pattern): SearchItem => ({
            type: "pattern",
            title: pattern.data.title,
            description: pattern.data.description ?? "",
            href: pattern.data.path,
            date: pattern.data.date.toISOString(),
            tags: pattern.data.tags || [],
            searchableContent: searchable(pattern.data.title, pattern.data.description, pattern.data.tags?.join(" ")),
        })),
        ...books.map((book): SearchItem => ({
            type: "book",
            title: book.data.title,
            description: [book.data.author, book.data.take].filter(Boolean).join(". "),
            href: "/library/",
            tags: [],
            searchableContent: searchable(book.data.title, book.data.author, book.data.take),
        })),
        ...galleries.map((gallery): SearchItem => ({
            type: "photo",
            title: gallery.data.title,
            description: [gallery.data.description, gallery.data.location, `${gallery.data.images?.length || 0} photos`].filter(Boolean).join(" · "),
            href: gallery.data.path,
            tags: gallery.data.tags || [],
            searchableContent: searchable(gallery.data.title, gallery.data.description, gallery.data.location, gallery.data.tags?.join(" "), gallery.data.directory),
        })),
        ...(Array.isArray(quotes) ? quotes : []).map((quote): SearchItem => ({
            type: "quote",
            title: quote.quote,
            description: quote.info || "",
            href: "/reads/",
            tags: [],
            searchableContent: searchable(quote.quote, quote.info),
        })),
    ];

    return new Response(JSON.stringify({ items }), {
        headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=3600",
            "X-Robots-Tag": "noindex, nofollow",
        },
    });
};
