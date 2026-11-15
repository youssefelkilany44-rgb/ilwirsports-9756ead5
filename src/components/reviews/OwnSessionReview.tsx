import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { getOwnSessionReview } from "@/lib/session-reviews.functions";
import { Button } from "@/components/ui/button";
export function OwnSessionReview({ sessionId }: { sessionId: string }) {
  const { user } = useAuth();
  const load = useServerFn(getOwnSessionReview);
  const q = useQuery({ queryKey: ["own-session-review", sessionId, user?.id], enabled: !!user,
    queryFn: () => load({ data: { session_id: sessionId } }), refetchInterval: 60_000, refetchOnWindowFocus: true });
  if (!user) return null;
  if (q.isError) return <p role="alert">Your review status could not load. <Button variant="outline" onClick={() => void q.refetch()}>Retry</Button></p>;
  if (!q.data) return null;
  return <section aria-label="Your review" className="my-4 border-l-2 border-gold pl-4">
    <h3 className="font-semibold text-pearl">Your review · {q.data.status === "pending" ? "Awaiting staff moderation" : q.data.status}</h3>
    <p aria-label={`${q.data.stars} out of 5 stars`} className="text-gold">{"★".repeat(q.data.stars)}</p>
    <p className="text-sm text-mist">{q.data.verified_attendance ? "QR-verified attendance" : "Not QR verified"}</p>
  </section>;
}