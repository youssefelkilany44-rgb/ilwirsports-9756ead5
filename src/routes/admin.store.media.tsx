import { createFileRoute } from "@tanstack/react-router";
import { MediaLibrary } from "@/components/admin/MediaLibrary";
import { requireAdminSession } from "@/lib/admin-guard";

export const Route = createFileRoute("/admin/store/media")({
  head: () => ({ meta: [{ title: "Admin · Media Library — ILWIR" }] }),
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.store.media.beforeLoad", location.pathname);
  },
  component: MediaPage,
});

function MediaPage() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 md:px-10">
      <MediaLibrary />
    </main>
  );
}
