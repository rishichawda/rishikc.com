import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { getImage } from "astro:assets";

// The pictures for the "no photo taken" print. The egg fetches this when it starts, so it is not part of every page.
export const GET: APIRoute = async () => {
    const memes = (await getCollection("eggMemes")).sort((a, b) => a.data.order - b.data.order);
    const items = await Promise.all(
        memes.map(async ({ id, data }) => ({
            id,
            alt: data.alt,
            caption: data.caption,
            // Twice the width of the picture on a print, as a plain JPEG: the original of one of them is a GIF.
            src: (await getImage({ src: data.image, width: 720, format: "jpg" })).src,
        })),
    );
    return new Response(JSON.stringify({ items }), {
        headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=3600",
            "X-Robots-Tag": "noindex, nofollow",
        },
    });
};
