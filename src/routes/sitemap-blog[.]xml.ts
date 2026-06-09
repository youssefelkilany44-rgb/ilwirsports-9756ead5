import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { STATIC_BLOG_ENTRIES, renderUrlset } from "@/lib/sitemap-shared";

export const Route = createFileRoute("/sitemap-blog.xml")({
  server: {
    handlers: {
      GET: async () => renderUrlset(STATIC_BLOG_ENTRIES),
    },
  },
});
