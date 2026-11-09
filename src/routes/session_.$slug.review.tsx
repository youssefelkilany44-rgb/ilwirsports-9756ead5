import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { Compass } from "lucide-react";
import { previewSessionBySlug } from "@/lib/slug.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { SessionReviewRouteComponent } from "./sessions_.$sessionId.review";

export const Route = createFileRoute("/session_/$slug/review")({
  loader: async ({ params }) => {
    let preview: Awaited<ReturnType<typeof previewSessionBySlug>> | null = null;
    try {
      preview = await withDeadline(
        previewSessionBySlug({ data: { slug: params.slug } }),
        SSR_LOADER_DEADLINE_MS,
        null,
        "session.$slug review preview",
      );
    } catch {
      // A temporary lookup failure should show a retry state, not a false 404.
      return { sessionId: null, title: "Session" };
    }
    if (!preview) return { sessionId: null, title: "Session" };
    if (!preview.found) throw notFound();
    return { sessionId: preview.id, title: preview.title };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `Review · ${loaderData?.title ?? "Session"} — ILWIR SPORTS` },
      { name: "description", content: "Share feedback on this ILWIR SPORTS session. Verified attendance and review rewards remain separate." },
      { property: "og:title", content: `Review · ${loaderData?.title ?? "Session"} — ILWIR SPORTS` },
      { property: "og:description", content: "Honest session feedback, public stories and verified recaps." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  notFoundComponent: SessionSlugReviewNotFound,
  component: SessionSlugReviewPage,
});

function SessionSlugReviewPage() {
  const { sessionId } = Route.useLoaderData();
  const router = useRouter();
  if (!sessionId) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
        <div role="alert" className="max-w-sm space-y-4">
          <p className="text-sm text-mist">
            We couldn&apos;t load this session. Check your connection and try again.
          </p>
          <button
            type="button"
            className="min-h-11 rounded-xl border border-border px-4 text-sm font-semibold text-pearl"
            onClick={() => void router.invalidate()}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }
  return <SessionSlugReviewContent sessionId={sessionId} />;
}

export function SessionSlugReviewContent({ sessionId }: { sessionId: string }) {
  return <SessionReviewRouteComponent sessionId={sessionId} />;
}

export function SessionSlugReviewNotFound() {
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
          ILWIR SPORTS
        </p>
        <h1 className="mt-3 font-display text-3xl font-bold text-pearl">
          This session no longer exists
        </h1>
        <p className="mt-2 text-sm text-mist">
          The link may have been retired or the session cancelled.
        </p>
        <Link
          to="/sessions/map"
          className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-background"
        >
          <Compass className="h-4 w-4" />
          Find a session
        </Link>
      </div>
    </div>
  );
}
