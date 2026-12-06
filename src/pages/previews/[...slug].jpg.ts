import type { APIRoute, GetStaticPaths } from "astro";
import { getCollection } from "astro:content";
import { previewResponse } from "../../utils/shareImage";
import { roomLabel } from "../../utils/cards";
import { categorySlug } from "../../utils/galleryPath.ts";

export const getStaticPaths = (async () => {
  const galleries = await getCollection("gallery");
  return galleries.map((gallery) => ({
    params: { slug: categorySlug(gallery.data.path) },
    props: { photo: gallery.data.featured_image, title: gallery.data.title },
  }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => previewResponse(props.photo, { label: roomLabel("darkroom"), title: props.title });
