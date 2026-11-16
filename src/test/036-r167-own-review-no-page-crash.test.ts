import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { readOwnReviewScoped } from "@/lib/session-review/own-review.server";

const session = "ac41c1ef-5a9a-4524-9087-c55d52cefe61";
const viewer = "c4e67932-ac7a-4510-a21e-050992e5aaa7";
const other = "f9ee2c51-1c17-480b-9e43-4384e32a1a96";

function fakeDb(row: unknown, error: unknown = null) {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue({ data: row, error }),
  };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.is.mockReturnValue(query);
  query.order.mockReturnValue(query);
  query.limit.mockReturnValue(query);
  const from = vi.fn().mockReturnValue(query);
  return { db: { from } as unknown as SupabaseClient<Database>, from, query };
}

describe("Spec036 R167 — personal review lookup never crashes public recap", () => {
  it("returns this viewer's authentic pending five-star review, not QR attendance", async () => {
    const fake = fakeDb({
      stars: 5,
      status: "pending",
      reviewer_kind: "member",
      verified_attendance: false,
      consent_public: true,
      review_text: "a personal comment",
      guest_email_hash: "private",
    });
    const res = await readOwnReviewScoped(fake.db, session, viewer);
    expect(res).toEqual({
      kind: "found",
      review: { stars: 5, status: "pending", verified_attendance: false, consent_public: true },
    });
    expect(fake.from).toHaveBeenCalledWith("session_reviews");
    expect(fake.query.select).toHaveBeenCalledWith(
      "stars,status,verified_attendance,consent_public",
    );
    expect(fake.query.eq).toHaveBeenNthCalledWith(1, "session_id", session);
    expect(fake.query.eq).toHaveBeenNthCalledWith(2, "reviewer_id", viewer);
    expect(fake.query.is).toHaveBeenCalledWith("deleted_at", null);
    expect(fake.query.limit).toHaveBeenCalledWith(1);
    expect(JSON.stringify(res)).not.toMatch(/a personal comment|guest_email_hash|private/);
  });

  it("never includes other reviewers and refuses unscoped calls", async () => {
    const fake = fakeDb(null);
    expect(await readOwnReviewScoped(fake.db, session, viewer)).toEqual({ kind: "none" });
    expect(await readOwnReviewScoped(fake.db, session, "")).toEqual({ kind: "unavailable" });
    expect(fake.query.eq).not.toHaveBeenCalledWith("reviewer_id", other);
  });

  it("fails closed without error details after SELECT privileges or transport failures", async () => {
    const denied = fakeDb(null, {
      code: "42501",
      message: "permission denied for table session_reviews",
    });
    expect(await readOwnReviewScoped(denied.db, session, viewer)).toEqual({ kind: "unavailable" });
    const network = fakeDb(null);
    network.query.maybeSingle.mockRejectedValue(new Error("private request header"));
    expect(await readOwnReviewScoped(network.db, session, viewer)).toEqual({ kind: "unavailable" });
  });

  it("server endpoint uses verified session identity and service role; never direct browser RLS SELECT", () => {
    const server = readFileSync(
      resolve(process.cwd(), "src/lib/session-reviews.functions.ts"),
      "utf8",
    );
    const section = server.slice(
      server.indexOf("export const getOwnSessionReview"),
      server.indexOf(
        "/** Safe public match-gallery",
        server.indexOf("export const getOwnSessionReview"),
      ),
    );
    expect(section).toContain(".middleware([requireSupabaseAuth])");
    expect(section).toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(section).toContain('import("@/integrations/supabase/client.server")');
    expect(section).toContain(
      "readOwnReviewScoped(supabaseAdmin, data.session_id, context.userId)",
    );
    expect(section).not.toContain('context.supabase.from("session_reviews")');
    expect(section).not.toContain('throw new Error("own_review_unavailable")');
  });

  it("optional UI captures transient server errors instead of propagating to the router", () => {
    const component = readFileSync(
      resolve(process.cwd(), "src/components/reviews/OwnSessionReview.tsx"),
      "utf8",
    );
    expect(component).toContain('return { kind: "unavailable" } as const');
    expect(component).toContain('const review = data?.kind === "found" ? data.review : null;');
    expect(component).toContain("!review || !Number.isFinite(review.stars)");
    expect(component).toContain("Retry review status");
    expect(component).toContain("Awaiting staff moderation");
    expect(component).toContain("Not QR verified");
  });
});
