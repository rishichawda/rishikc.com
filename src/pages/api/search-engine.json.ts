import type { APIRoute } from "astro";
import { getSearchEntries, getStopWords } from "../../utils/searchEntries";
import { buildIndex, type IndexedDocument } from "../../utils/searchEngine";

// What /search/ and the essay archive load: the item records, the serialised search index over them, and the
// stop words the index was built with, so the browser reads queries the way the build read the text.
export const GET: APIRoute = async () => {
    const [entries, stopWords] = await Promise.all([getSearchEntries(), getStopWords("search")]);
    const items = entries.map((entry) => entry.item);
    const documents: IndexedDocument[] = entries.map(({ item, rest, body }, position) => ({
        id: String(position),
        title: item.title,
        tagsText: item.tags.join(" "),
        description: item.description,
        rest,
        body,
    }));

    return new Response(JSON.stringify({ items, index: buildIndex(documents, stopWords), stopWords }), {
        headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=3600",
            "X-Robots-Tag": "noindex, nofollow",
        },
    });
};
