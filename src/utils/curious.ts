// "I'm feeling curious": pick one entry from the search index to land a visitor on.

export interface Pickable {
    type: string;
    href: string;
}

interface PickOptions {
    /** Addresses to avoid, such as the last few picks. */
    exclude: string[];
    /** The page the visitor is on; it is never picked. */
    current?: string;
    random?: () => number;
}

const below = (random: () => number, length: number) => Math.min(length - 1, Math.floor(random() * length));

/**
 * Picks a content type first and an entry of that type second, so a handful of notes is as likely to be
 * picked as forty essays. Excluded addresses are skipped; if that leaves nothing, only the current page is.
 */
export function pickEntry<T extends Pickable>(items: T[], { exclude, current, random = Math.random }: PickOptions): T | null {
    // An address held by several entries is a listing page (every book points at the Library), not an entry.
    // Those are skipped while real entries exist.
    const held = new Map<string, number>();
    for (const item of items) held.set(item.href, (held.get(item.href) ?? 0) + 1);
    const entries = items.filter((item) => held.get(item.href) === 1);
    const candidates = entries.some((item) => item.href !== current) ? entries : items;
    let pool = candidates.filter((item) => item.href !== current && !exclude.includes(item.href));
    if (pool.length === 0) pool = candidates.filter((item) => item.href !== current);
    if (pool.length === 0) return null;
    const types = [...new Set(pool.map((item) => item.type))];
    const type = types[below(random, types.length)];
    const ofType = pool.filter((item) => item.type === type);
    return ofType[below(random, ofType.length)];
}
