import type { APIRoute } from "astro";
import { getSearchEntries } from "../../utils/searchEntries";

// The plain list of items: "I'm feeling curious" picks from it, so it stays small. `searchableContent` is what
// the search page read before the ranking engine; it stays so that a page script cached from before still works.
// Remove it in the release after the engine ships.
export const GET: APIRoute = async () => {
    const entries = await getSearchEntries();
    const items = entries.map(({ item, rest }) => ({ ...item, searchableContent: rest }));
    return new Response(JSON.stringify({ items }), {
        headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=3600",
            "X-Robots-Tag": "noindex, nofollow",
        },
    });
};
