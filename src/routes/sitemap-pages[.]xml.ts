import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { STATIC_PAGE_ENTRIES, renderUrlset } from "@/lib/sitemap-shared";

export const Route = createFileRoute("/sitemap-pages.xml")({
  server: {
    handlers: {
      GET: async () => renderUrlset(STATIC_PAGE_ENTRIES),
    },
  },
});
