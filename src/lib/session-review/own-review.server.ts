import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export type OwnReviewLookup =
  | { kind: "unavailable" }
  | { kind: "none" }
  | {
      kind: "found";
      review: {
        stars: number;
        status: string;
        verified_attendance: boolean;
        consent_public: boolean;
      };
    };

/**
 * Server-side personal review lookup, following successful authentication.
 * The authenticated browser client cannot SELECT session_reviews by design;
 * only this narrowly scoped service-role query reads the current user's row.
 * Never expose any other review or upstream database error through this result.
 */
export async function readOwnReviewScoped(
  db: SupabaseClient<Database>,
  sessionId: string,
  userId: string,
): Promise<OwnReviewLookup> {
  if (!sessionId || !userId) return { kind: "unavailable" };
  try {
    const { data: review, error } = await db
      .from("session_reviews")
      .select("stars,status,verified_attendance,consent_public")
      .eq("session_id", sessionId)
      .eq("reviewer_id", userId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) return { kind: "unavailable" };
    if (!review) return { kind: "none" };
    return {
      kind: "found",
      review: {
        stars: review.stars,
        status: review.status,
        verified_attendance: Boolean(review.verified_attendance),
        consent_public: Boolean(review.consent_public),
      },
    };
  } catch {
    return { kind: "unavailable" };
  }
}
