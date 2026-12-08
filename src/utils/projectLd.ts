/**
 * The SoftwareSourceCode entity for a Bench project. The Bench list and a project's own page both build it
 * here, with the same @id, so the two describe one entity. Kept free of site imports so
 * .github/scripts/project-bench.test.mjs can run it with node.
 */

export interface SoftwareSourceCodeInput {
    /** A stable @id, given when the project has a page of its own. */
    id?: string;
    name: string;
    description: string;
    url: string;
    codeRepository: string;
    programmingLanguage?: string;
    author: Record<string, unknown>;
    /** An SPDX licence identifier such as "MIT" or "Apache-2.0". */
    license?: string;
    version?: string;
    runtimePlatform?: string;
    /** The year the project started. */
    year?: string;
    keywords?: string[];
    /** The npm package URL, listed as sameAs. */
    npm?: string;
    /** The @id of the page this entity belongs to, for the page's own entity. */
    mainEntityOfPage?: string;
    /** The @id of the Bench list page this entity is listed on. */
    isPartOf?: string;
}

/** The @id of a project's software entity, from the URL of its page. */
export const softwareId = (pageUrl: string): string => `${pageUrl}#software`;

/** The licence as a URL, which is the form Google and schema.org expect. */
export const spdxLicenseUrl = (id: string): string => `https://spdx.org/licenses/${id}.html`;

export function buildSoftwareSourceCode(input: SoftwareSourceCodeInput): Record<string, unknown> {
    const entity: Record<string, unknown> = { "@type": "SoftwareSourceCode" };
    const set = (key: string, value: unknown) => {
        if (value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) return;
        entity[key] = value;
    };
    set("@id", input.id);
    set("name", input.name);
    set("description", input.description);
    set("url", input.url);
    set("codeRepository", input.codeRepository);
    set("programmingLanguage", input.programmingLanguage);
    set("author", input.author);
    set("license", input.license ? spdxLicenseUrl(input.license) : undefined);
    set("version", input.version);
    set("runtimePlatform", input.runtimePlatform);
    set("dateCreated", input.year);
    set("keywords", input.keywords);
    set("sameAs", input.npm);
    // A typed node, not a bare @id: the Bench page is not in this page's graph, so a bare reference would dangle.
    set("isPartOf", input.isPartOf ? { "@type": "CollectionPage", "@id": input.isPartOf, url: input.isPartOf } : undefined);
    set("mainEntityOfPage", input.mainEntityOfPage ? { "@id": input.mainEntityOfPage } : undefined);
    return entity;
}
