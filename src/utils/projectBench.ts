/**
 * How the Bench list orders projects, and how a project finds its page. Kept free of Astro imports so
 * .github/scripts/project-bench.test.mjs can run it with node.
 */

export type ProjectStatus = "active" | "inactive";

export interface BenchProject {
    name: string;
    featured: boolean;
    status: ProjectStatus;
    /** The id of the project's page in the projectPages collection, if it has one. */
    page?: string;
}

/** Featured projects first, each group in the order of the file. */
const featuredFirst = <T extends BenchProject>(list: T[]): T[] => [...list.filter((project) => project.featured), ...list.filter((project) => !project.featured)];

/** The Bench list: active projects, then inactive ones, each group with featured projects first. */
export function groupByStatus<T extends BenchProject>(projects: T[]): { active: T[]; inactive: T[] } {
    return {
        active: featuredFirst(projects.filter((project) => project.status === "active")),
        inactive: featuredFirst(projects.filter((project) => project.status === "inactive")),
    };
}

/** The projects whose `page` names no page, so a broken link fails the build instead of shipping. */
export function unresolvedPages(projects: BenchProject[], pageIds: string[]): string[] {
    return projects.filter((project) => project.page && !pageIds.includes(project.page)).map((project) => project.name);
}

/** The page projects in Bench order, and the ones either side of `id` in that order. */
export function pageNeighbours<T extends BenchProject>(projects: T[], id: string): { previous?: T; next?: T } {
    const { active, inactive } = groupByStatus(projects);
    const withPages = [...active, ...inactive].filter((project) => project.page);
    const index = withPages.findIndex((project) => project.page === id);
    return { previous: index > 0 ? withPages[index - 1] : undefined, next: index >= 0 ? withPages[index + 1] : undefined };
}
