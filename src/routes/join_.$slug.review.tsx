import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { previewSessionBySlug } from "@/lib/slug.functions";
import { SSR_LOADER_DEADLINE_MS, withDeadline } from "@/lib/ssr-deadline";

/**
 * Spec036 A80. Legacy links shared as /join/<session-slug>/review used to
 * fall through to the global 404. Resolve the public slug/alias exactly once
 * and redirect to that record's immutable UUID review route. Never select a
 * different weekly occurrence by title. Private sessions do not resolve here.
 */
export const Route = createFileRoute("/join_/$slug/review")({
  loader: async ({ params }) => {
    let result: Awaited<ReturnType<typeof previewSessionBySlug>> | null = null;
    try {
      result = await withDeadline(
        previewSessionBySlug({ data: { slug: params.slug } }),
        SSR_LOADER_DEADLINE_MS,
        null,
        "join-review legacy resolver",
      );
    } catch {
      return { state: "retry" as const };
    }
    if (!result) return { state: "retry" as const };
    if (!result.found) return { state: "missing" as const };
    // A UUID uniquely identifies the actual ended instance, even when later
    // recurrence rows reuse the same public title.
    throw redirect({
      to: "/sessions/$sessionId/review",
      params: { sessionId: result.id },
      replace: true,
    });
  },
  head: () => ({
    meta: [{ title: "Session Review · ILWIR SPORTS" }, { name: "robots", content: "noindex,follow" }],
  }),
  component: LegacyJoinReviewFallback,
});

function LegacyJoinReviewFallback() {
  const { state } = Route.useLoaderData();
  const router = useRouter();
  return (
    <main className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div className="max-w-md space-y-4 rounded-2xl border border-white/15 bg-card/70 p-6">
        <h1 className="font-display text-xl font-bold text-pearl">
          {state === "missing" ? "Review link unavailable" : "We couldn't load this review"}
        </h1>
        <p className="text-sm leading-7 text-mist">
          {state === "missing"
            ? "This session link may have changed, or the session is no longer public. Ask the host for the review link tied to that specific match."
            : "The session lookup is temporarily unavailable. Please retry without losing your link."}
        </p>
        {state === "retry" && <button type="button" onClick={() => void router.invalidate()}
          className="min-h-11 rounded-full border border-gold/40 px-5 text-sm font-semibold text-gold">
          Try again
        </button>}
        <Link to="/sessions" className="inline-flex min-h-11 items-center justify-center rounded-full bg-emerald-glow px-5 text-sm font-bold text-onyx">
          Browse sessions
        </Link>
      </div>
    </main>
  );
}
