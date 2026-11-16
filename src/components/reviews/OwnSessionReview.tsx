import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { getOwnSessionReview } from "@/lib/session-reviews.functions";
import { Button } from "@/components/ui/button";

/** Personal, auth-only status. It must NEVER blank the public recap or article. */
export function OwnSessionReview({ sessionId }: { sessionId: string }) {
  const { user } = useAuth();
  const load = useServerFn(getOwnSessionReview);
  const q = useQuery({
    queryKey: ["own-session-review", sessionId, user?.id],
    enabled: !!user,
    retry: false,
    queryFn: async () => {
      try {
        return await load({ data: { session_id: sessionId } });
      } catch {
        // Network/auth revalidation failures are isolated to this optional tile.
        return { kind: "unavailable" } as const;
      }
    },
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });

  const data = q.data;
  if (!user || q.isPending || data?.kind === "none") return null;

  // R170: stale/legacy query shapes may have kind=found but no review object.
  // This optional tile must never throw and take down the public article.
  const review = data?.kind === "found" ? data.review : null;
  if (q.isError || !review || !Number.isFinite(review.stars) || typeof review.status !== "string") {
    return (
      <section
        aria-label="Your review status"
        className="my-4 rounded-xl border border-border/60 p-4"
      >
        <p className="text-sm text-muted-foreground">
          Your review status is temporarily unavailable. The match recap and public reviews are
          still available.
        </p>
        <Button className="mt-3" variant="outline" onClick={() => void q.refetch()}>
          Retry review status
        </Button>
      </section>
    );
  }

  const stars = Math.min(5, Math.max(0, Math.round(review.stars)));
  return (
    <section aria-label="Your review" className="my-4 border-l-2 border-gold pl-4">
      <h3 className="font-semibold text-pearl">
        Your review · {review.status === "pending" ? "Awaiting staff moderation" : review.status}
      </h3>
      <p aria-label={`${stars} out of 5 stars`} className="text-gold">
        {"★".repeat(stars)}
      </p>
      <p className="text-sm text-mist">
        {review.verified_attendance ? "QR-verified attendance" : "Not QR verified"}
      </p>
    </section>
  );
}
