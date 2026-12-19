import { defineCollection, reference, z } from 'astro:content';
import { glob, file } from 'astro/loaders';
import { galleryLoader, storyLoader } from './loaders/gallery.ts';
import { MATURITIES } from './utils/maturity';
import { TOOL_IDS, EXTRA_IDS } from './cursor/ids.ts';

const articles = defineCollection({
    loader: glob({ pattern: "**/*.{md,mdx}", base: "./content/articles" }),
    schema: ({ image }) =>
        z.object({
            title: z.string(),
            subtitle: z.string().optional(),
            description: z.string(),
            hero_image: image(),
            hero_image_alt: z.string().optional(),
            hero_image_credit_text: z.string().optional(),
            hero_image_credit_link: z.string().url().optional(),
            path: z.string(),
            date: z.coerce.date(),
            dateModified: z.coerce.date().optional(),
            // A flagship essay: shown as a card in "On the bench" on the home page.
            featured: z.boolean().default(false),
            keywords: z.string(),
            tags: z.array(z.string()),
            category: z.enum(['General', 'Technology', 'Photography', 'Engineering and Development', 'Philosophy', 'Muse']).optional(),
            jsonld_schema: z.enum(['Article', 'BlogPosting', 'TechArticle']).optional(),
            series: z.object({
                title: z.string(), // Title of the series
                currentPart: z.number(), // Which part this article is (1-based)
                ongoing: z.boolean().optional(),
            }).optional(),
            faq: z.array(z.object({
                question: z.string(),
                answer: z.string(),
            })).optional(),
        }),
});

const bits = defineCollection({
    loader: glob({ pattern: "**/*.{md,mdx}", base: "./content/bits" }),
    schema: ({ image }) =>
        z.object({
            title: z.string(),
            description: z.string(),
            hero_image: image().optional(),
            path: z.string(),
            date: z.coerce.date(),
            // Set when a note is revised; "recently tended" sorts by it.
            dateModified: z.coerce.date().optional(),
            maturity: z.enum(MATURITIES).optional(),
            // A link post is a note about someone else's piece: `link` names it, the body is the commentary.
            kind: z.enum(['note', 'link']).default('note'),
            link: z.object({
                url: z.string().url(),
                title: z.string(),
                author: z.string().optional(),
            }).optional(),
            tags: z.array(z.string()).optional(),
        }).refine((bit) => bit.kind !== 'link' || bit.link !== undefined, {
            message: 'A bit with kind: link needs a `link` (url, title).',
            path: ['link'],
        }),
});

// A pattern: a recurring shape noticed in UI, engineering, photography, science, mathematics or the real world.
const patterns = defineCollection({
    loader: glob({ pattern: "*.{md,mdx}", base: "./content/patterns" }),
    schema: ({ image }) =>
        z.object({
            title: z.string(),
            description: z.string(),
            path: z.string(),
            date: z.coerce.date(),
            dateModified: z.coerce.date().optional(),
            // The id of an entry in content/about/pattern-domains.json; a name that is not there fails the build.
            domain: reference('patternDomains'),
            maturity: z.enum(MATURITIES).optional(),
            hero_image: image().optional(),
            tags: z.array(z.string()).optional(),
        }),
});

const patternDomains = defineCollection({
    loader: file("content/about/pattern-domains.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ order: z.number(), label: z.string() }),
})

const logo = defineCollection({
    loader: glob({ pattern: "*.{png,svg,jpg}", base: "./content/assets/logo" }),
    schema: ({ image }) => z.object({ image: image() })
})

const quotes = defineCollection({
    loader: file("content/reads/quotes.json", { parser: (text) => JSON.parse(text) })
})

const gallery = defineCollection({
    loader: galleryLoader(),
    schema: ({ image }) =>
        z.object({
            title: z.string(),
            description: z.string(),
            date: z.coerce.date().optional(),
            // Last time the photographs or text of this gallery changed; read for the sitemap lastmod (src/utils/lastmod.ts).
            dateModified: z.coerce.date().optional(),
            tags: z.array(z.string()).optional(),
            location: z.string().optional(),
            camera: z.string().optional(),
            settings: z.string().optional(),

            featured_image: image(),
            featured_image_alt: z.string().optional(),
            featured_image_caption: z.string().optional(),
            featured_image_credit: z.string().optional(),
            
            directory: z.string(),
            path: z.string(),
            
            images: z.array(z.object({
                src: image(),
                alt: z.string().optional(),
                caption: z.string().optional(),
                credit: z.string().optional(),
                date: z.coerce.date().optional(),
                location: z.string().optional(),
                camera: z.string().optional(),
                lens: z.string().optional(),
                settings: z.string().optional(),
            })),
        }),
});

const photo_stories = defineCollection({
    loader: storyLoader(),
    schema: ({ image }) => {
        // Camera and settings are the photograph record's, copied in when the story is composed (src/utils/galleryRecords.ts).
        const sectionImage = z.object({
            src: image(),
            alt: z.string().optional(),
            caption: z.string().optional(),
            camera: z.string().optional(),
            settings: z.string().optional(),
        });

        return z.object({
            title: z.string(),
            description: z.string(),
            cover_image: image(),
            cover_image_alt: z.string().optional(),
            date: z.coerce.date(),
            tags: z.array(z.string()).optional(),
            path: z.string(),

            // The one alternate layout: a photograph held beside the text. Left out, a story is the film strip.
            scenario: z.enum(['focus']).optional(),

            prologue: z.string(),

            sections: z.array(z.object({
                // "block" opens a block of the essay: it carries a title, optionally a date, a time and a place, and no photograph.
                // "horizontal-scroll" is the roll row: a row of frames the reader moves sideways.
                type: z.enum(["block", "full-bleed", "text", "diptych", "triptych", "horizontal-scroll", "quote"]),
                title: z.string().optional(),
                date: z.coerce.date().optional(),
                time: z.string().optional(),
                place: z.string().optional(),
                image: image().optional(),
                images: z.array(sectionImage).optional(),
                content: z.string().optional(),
                alt: z.string().optional(),
                caption: z.string().optional(),
                attribution: z.string().optional(),
                camera: z.string().optional(),
                settings: z.string().optional(),
            })),

            // The contact sheet behind the story: every frame shot. The ones the story shows are marked kept, by their picture. Written in story.json it is used as is; left out, it is every photograph in the story's folder (src/utils/galleryRecords.ts), and a story that owns no photographs has none.
            sheet: z.array(z.object({
                src: image(),
                alt: z.string().optional(),
            })).optional(),

            epilogue: z.object({
                reflection: z.string(),
                gear_summary: z.string().optional(),
                hobbyist_note: z.string().optional(),
            }),
        });
    },
});

// Site chrome. Each file is a list whose entries carry an `id`, in display order.
const rooms = defineCollection({
    loader: file("content/about/rooms.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({
        // The loader returns entries in id order, so the display order is data.
        order: z.number(),
        label: z.string(),
        href: z.string(),
        // Other routes that belong to this room, so its nav link stays marked while a visitor is on them.
        also: z.array(z.string()).optional(),
        blurb: z.string(),
        // The room's cursor tool and its extras, loaded by route (see src/cursor/). A room with none uses the baseline.
        cursor: z.enum(TOOL_IDS).optional(),
        cursorExtras: z.array(z.enum(EXTRA_IDS)).optional(),
        // Routes inside the room with their own tool and extras (a single essay or bit, as against the room's index). The first match wins.
        cursorRoutes: z.array(z.object({ pattern: z.string(), cursor: z.enum(TOOL_IDS).optional(), cursorExtras: z.array(z.enum(EXTRA_IDS)).optional() })).optional(),
    }),
})

// Strings the cursor tools draw: glyphs and labels, keyed by id.
const cursorCopy = defineCollection({
    loader: file("content/about/cursor-copy.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ text: z.string() }),
})

// The words a photo story page adds around the author's own: headings, labels, the sheet's legend. Keyed by id.
const storyCopy = defineCollection({
    loader: file("content/about/story-copy.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ text: z.string() }),
})

const footerLines = defineCollection({
    loader: file("content/about/footer-lines.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ text: z.string() }),
})

const footerLinks = defineCollection({
    loader: file("content/about/footer-links.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ order: z.number(), label: z.string(), href: z.string() }),
})

// The Library: books the author lists by hand in content/library/books.json (an empty list is fine).
const library = defineCollection({
    loader: file("content/library/books.json", { parser: (text) => JSON.parse(text) }),
    schema: ({ image }) =>
        z.object({
            title: z.string(),
            author: z.string(),
            status: z.enum(['reading', 'read']),
            // The genre id (an entry of libraryGenres) and the page count, both as the book's Google Books page gives them.
            genre: z.string(),
            pages: z.number().int().positive(),
            take: z.string().optional(),
            cover: image().optional(),
            // Where to read about the book: a Google Books page.
            link: z.string().url().optional(),
        }),
})

const changelog = defineCollection({
    loader: file("content/about/changelog.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ version: z.string(), date: z.coerce.date(), summary: z.string() }),
})

const credentials = defineCollection({
    loader: file("content/about/credentials.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ order: z.number(), label: z.string(), template: z.string().optional() }),
})

const statTiles = defineCollection({
    loader: file("content/projects/stat-tiles.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ order: z.number(), label: z.string() }),
})

// The genres the shelves are grouped by; a book names one by id.
const libraryGenres = defineCollection({
    loader: file("content/library/genres.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ label: z.string() }),
})

const libraryStatuses = defineCollection({
    loader: file("content/library/statuses.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ order: z.number(), label: z.string() }),
})

const colophonFacts = defineCollection({
    loader: file("content/about/colophon-facts.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ order: z.number(), label: z.string(), value: z.string(), href: z.string().url().optional() }),
})

// What a visitor is writing about. `subject` is the subject line EmailJS sends; `?intent=<id>` preselects one.
const contactIntents = defineCollection({
    loader: file("content/about/contact-intents.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ order: z.number(), label: z.string(), hint: z.string(), subject: z.string() }),
})

const searchTypes = defineCollection({
    loader: file("content/about/search-types.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ order: z.number(), label: z.string(), plural: z.string() }),
})

const notFound = defineCollection({
    loader: file("content/about/not-found.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ heading: z.string(), text: z.string(), prompt: z.string().optional(), promptNote: z.string().optional() }),
})

// The opening line (and an optional note) under a page's title, as the canvas boards word them. A page that shows a photograph on its stage names the file here (stagePhoto, and stagePhotoDark for the dark theme).
const pageCopy = defineCollection({
    loader: file("content/about/page-copy.json", { parser: (text) => JSON.parse(text) }),
    schema: ({ image }) => z.object({ intro: z.string().optional(), note: z.string().optional(), notice: z.string().optional(), heading: z.string().optional(), body: z.array(z.string()).optional(), success: z.string().optional(), metaTitle: z.string().optional(), metaDescription: z.string().optional(), cta: z.string().optional(), updatedLabel: z.string().optional(), labels: z.record(z.string(), z.string()).optional(), stagePhoto: image().optional(), stagePhotoDark: image().optional() }),
})

// The four threads of the author's one practice, each pointing at the room it lives in. `line` is the author's own sentence.
const threads = defineCollection({
    loader: file("content/about/threads.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ order: z.number(), title: z.string(), destination: z.string(), href: z.string(), line: z.string().optional() }),
})

const darkroomNotice = defineCollection({
    loader: file("content/about/darkroom-notice.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ title: z.string(), body: z.string(), switchLabel: z.string(), dismissLabel: z.string() }),
})

// The analytics consent banner and the status line on the privacy page.
const consent = defineCollection({
    loader: file("content/about/consent.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({
        title: z.string(), body: z.string(), regionLabel: z.string(), grantLabel: z.string(), denyLabel: z.string(),
        privacyLabel: z.string(), privacyHref: z.string(), statusGranted: z.string(), statusDenied: z.string(), statusUnset: z.string(),
    }),
})

// The privacy policy, one entry per section, in display order.
const privacy = defineCollection({
    loader: file("content/about/privacy.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({
        order: z.number(), title: z.string(), paragraphs: z.array(z.string()),
        items: z.array(z.object({ label: z.string(), text: z.string() })).optional(),
        after: z.array(z.string()).optional(),
        controls: z.boolean().optional(),
        link: z.object({ text: z.string(), label: z.string(), href: z.string() }).optional(),
    }),
})

// The keyboard shortcut list in the shortcuts modal, one group per entry. The key handling itself is in utils/keyboardShortcuts.ts.
const shortcuts = defineCollection({
    loader: file("content/about/shortcuts.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ order: z.number(), title: z.string(), hidden: z.boolean().optional(), items: z.array(z.object({ keys: z.array(z.string()), label: z.string() })) }),
})

// The classic memes on the "no photo taken" print after the shutter effects: the picture, a plain description for
// screen readers and a short caption. The files are in content/assets/eggs; the page reads them through
// /api/egg-memes.json.
const eggMemes = defineCollection({
    loader: file("content/about/egg-memes.json", { parser: (text) => JSON.parse(text) }),
    schema: ({ image }) => z.object({ order: z.number(), image: image(), alt: z.string(), caption: z.string() }),
})

const notebookKinds = defineCollection({
    loader: file("content/about/notebook-kinds.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ order: z.number(), label: z.string(), empty: z.string() }),
})

// The three maturity stamps, in order, with the line that says what to expect from a note at that stage.
const maturityKinds = defineCollection({
    loader: file("content/about/maturity.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ order: z.number(), label: z.string(), description: z.string() }),
})

const homeActions = defineCollection({
    loader: file("content/about/home-actions.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ order: z.number(), label: z.string(), href: z.string() }),
})

const doors = defineCollection({
    loader: file("content/about/doors.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({
        order: z.number(),
        audience: z.string(),
        title: z.string(),
        description: z.string(),
        href: z.string(),
    }),
})

// Tags that mark lead-cluster content: related content lifts a candidate that carries one and is already related.
const leadCluster = defineCollection({
    loader: file("content/about/lead-cluster.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({
        tags: z.array(z.string()).min(1),
    }),
})

// Words too common to search or relate by, as one list per use: "search" for queries and the search index,
// "related" for comparing essay bodies.
const stopWords = defineCollection({
    loader: file("content/about/stop-words.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({
        words: z.array(z.string()).min(1),
    }),
})

const profile = defineCollection({
    loader: file("content/about/profile.json", { parser: (text) => JSON.parse(text) }),
})

// Site data for the structured data, the share cards and llms.txt. Each file wraps its data in a
// "data" key, like profile.json.
const wikidata = defineCollection({
    loader: file("content/about/wikidata.json", { parser: (text) => JSON.parse(text) }),
})

const structuredData = defineCollection({
    loader: file("content/about/structured-data.json", { parser: (text) => JSON.parse(text) }),
})

const shareCards = defineCollection({
    loader: file("content/about/share-cards.json", { parser: (text) => JSON.parse(text) }),
})

const llms = defineCollection({
    loader: file("content/about/llms.json", { parser: (text) => JSON.parse(text) }),
})

const services = defineCollection({
    loader: file("content/about/services.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ order: z.number(), title: z.string(), description: z.string(), inline: z.string() }),
})

// Open-source work worth naming, picked by hand: one entry per repository.
const highlights = defineCollection({
    loader: file("content/projects/highlights.json", { parser: (text) => JSON.parse(text) }),
    schema: z.object({ order: z.number(), name: z.string(), href: z.string().url(), summary: z.string() }),
})

const projects = defineCollection({
    loader: file("content/projects/projects.json", { parser: (text) => JSON.parse(text) }),
})

// One page per project that has one, keyed by the file name and by `page` in projects.json. The page shows what
// the project does, the choices behind it, what was checked and what is not known; see
// docs/superpowers/specs/2026-12-07-project-pages-design.md.
const labelled = z.object({ label: z.string(), text: z.string() });
const projectPages = defineCollection({
    loader: glob({ pattern: "*.json", base: "./content/projects/pages" }),
    schema: ({ image }) => z.object({
        title: z.string(),
        // The page title in the tab and in search results; `title` is the project's name.
        metaTitle: z.string(),
        eyebrow: z.string(),
        description: z.string(),
        // The date of the project's latest release (YYYY-MM-DD): the sitemap's lastmod and the search date.
        dateModified: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        standfirst: z.string(),
        facts: z.array(z.object({ label: z.string(), value: z.string() })),
        links: z.array(z.object({ label: z.string(), href: z.string().url() })),
        // The same facts as the Version and Licence rows above, in the form the structured data needs.
        // Keep the two in step when one changes.
        software: z.object({ license: z.string(), version: z.string(), runtimePlatform: z.string().optional() }),
        problem: z.object({
            quote: labelled.optional(),
            paragraphs: z.array(z.string()),
            // Screenshots of the project, as paths relative to the page's JSON file.
            figures: z.array(z.object({ src: image(), alt: z.string(), caption: z.string() })).optional(),
        }),
        constraints: z.array(labelled),
        decisions: z.array(z.object({ title: z.string(), choice: z.string(), insteadOf: z.string(), why: z.string(), cost: z.string() })),
        checks: z.array(z.object({ check: z.string(), covers: z.string(), caveat: z.string() })).optional(),
        limits: z.array(z.object({ title: z.string(), text: z.string() })),
        use: z.object({ label: z.string(), code: z.string(), note: z.string() }),
        related: z.array(z.object({ kind: z.enum(["articles", "bits"]), id: z.string() })),
    }),
});

const series = defineCollection({
    loader: glob({ pattern: "*.json", base: "./content/series" }),
    schema: z.object({
        title: z.string(),
        // The page title when `title`, which also keys the series and its URL, is too long for one.
        shortTitle: z.string().optional(),
        description: z.string(),
        // Who the run is for and the order to read it in; shown on the series page, not in the meta tags.
        intro: z.string(),
        keywords: z.string().optional(),
    }),
});

export const collections = { articles, leadCluster, stopWords, bits, patterns, patternDomains, quotes, logo, gallery, photo_stories, rooms, cursorCopy, storyCopy, footerLines, footerLinks, library, libraryStatuses, libraryGenres, changelog, colophonFacts, credentials, statTiles, contactIntents, searchTypes, pageCopy, threads, notFound, darkroomNotice, consent, privacy, shortcuts, eggMemes, notebookKinds, maturityKinds, homeActions, doors, profile, services, projects, projectPages, highlights, series, wikidata, structuredData, shareCards, llms };