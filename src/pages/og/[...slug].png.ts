import type { APIRoute, GetStaticPaths } from "astro";
import { getCollection, render } from "astro:content";
import { DEFAULT_CARD, HUB_CARDS, bannerTile, cardKey, cardLabels, hubInput, renderCard, type CardInput } from "../../utils/cards";
import { fillTemplate } from "../../utils/cardText.ts";
import { getAllSeries, getSeriesData, getSeriesSlug } from "../../utils/seriesUtils";
import { isPhotograph } from "../../utils/shareImage";
import { AUTHOR_NAME } from "../../utils/jsonLd";
import { shareCards } from "../../utils/siteData";

export const getStaticPaths = (async () => {
  const hubs = Object.entries(HUB_CARDS).map(([path, card]) => ({
    params: { slug: cardKey(path) },
    props: { input: hubInput(card, path === "/") },
  }));
  const bits = (await getCollection("bits")).map((bit) => ({
    params: { slug: `bits/${bit.id}` },
    props: {
      input: {
        kind: "bit",
        kicker: fillTemplate(shareCards.bit.kicker, { name: AUTHOR_NAME }),
        title: bit.data.title,
        description: bit.data.description,
        date: bit.data.date,
        maturity: bit.data.maturity ? cardLabels.maturity[bit.data.maturity] : undefined,
      } satisfies CardInput,
    },
  }));
  // A photograph hero gets no article card: its share image is a downscaled preview, so a card that framed the
  // photograph at full quality would undo the protection.
  const allArticles = await getCollection("articles");
  const articles = await Promise.all(
    allArticles
      .filter((article) => !isPhotograph(article.data.hero_image))
      .map(async (article) => {
        const { remarkPluginFrontmatter } = await render(article);
        return {
          params: { slug: `articles/${article.id}` },
          props: {
            input: {
              kind: "article",
              category: article.data.category,
              title: article.data.title,
              date: article.data.date,
              readMinutes: remarkPluginFrontmatter.readingMinutes as number,
              tile: article.data.hero_image ? await bannerTile(article.data.hero_image) : undefined,
            } satisfies CardInput,
          },
        };
      }),
  );
  const seriesData = await getCollection("series");
  const series = getAllSeries(allArticles).map((entry) => ({
    params: { slug: `series/${getSeriesSlug(entry.seriesTitle)}` },
    props: {
      input: {
        kind: "series",
        title: entry.seriesTitle,
        description: getSeriesData(seriesData, entry.seriesTitle).data.description,
        parts: entry.totalParts,
      } satisfies CardInput,
    },
  }));
  const domains = await getCollection("patternDomains");
  const patterns = (await getCollection("patterns")).map((pattern) => ({
    params: { slug: `patterns/${pattern.id}` },
    props: {
      input: {
        kind: "pattern",
        title: pattern.data.title,
        description: pattern.data.description,
        domain: domains.find((entry) => entry.id === pattern.data.domain.id)?.data.label ?? pattern.data.domain.id,
        date: pattern.data.date,
      } satisfies CardInput,
    },
  }));
  const projects = (await getCollection("projectPages")).map((page) => ({
    params: { slug: `projects/${page.id}` },
    props: { input: { kind: "project", title: page.data.title, description: page.data.description, date: new Date(page.data.dateModified) } satisfies CardInput },
  }));
  return [...hubs, { params: { slug: "default" }, props: { input: hubInput(DEFAULT_CARD, true) } }, ...bits, ...articles, ...series, ...patterns, ...projects];
}) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ props }) => {
  const png = await renderCard(props.input as CardInput);
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
};
