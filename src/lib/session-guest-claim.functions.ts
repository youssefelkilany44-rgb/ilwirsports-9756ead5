/* eslint-disable @typescript-eslint/no-explicit-any -- the service-role client is untyped for the
   session_reviews columns and auth.admin surface used here; every read is narrowed immediately. */
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * RV4 (owner decision D2) — a guest review matched to an account by its VERIFIED email.
 *
 * The guest posts instantly and anonymously, exactly as before (`submitGuestSessionReview`). Two
 * server functions sit on top of that review:
 *
 * 1. `requestGuestReviewClaim` emails a one-tap sign-in link, and only when the hashed email on the
 *    review matches the address the guest types, the claim token matches the browser that posted the
 *    review, and the session is public. Every outcome — matched, unknown address, wrong token,
 *    private session, provider refusal, throttled — returns the SAME response. There is nothing to
 *    enumerate: the only observable difference is whether an email arrives in an inbox the caller
 *    does not control.
 * 2. `claimGuestReview` runs after that link signs the player in. The email is taken from the
 *    account's own auth record and must be confirmed; the client cannot supply it. The database then
 *    re-checks the hashed email, the token, the public session and the `joined` participant row
 *    before converting the guest row into a member review.
 *
 * No raw email address is stored, logged, echoed or returned, and none is ever put in a URL.
 */

/** Per-address ceiling: three link requests an hour is enough for a real player. */
export const CLAIM_EMAIL_LIMIT = 3;
/** Per-IP ceiling, across addresses, so one caller cannot spray an address list. */
export const CLAIM_IP_LIMIT = 10;
export const CLAIM_WINDOW_MS = 60 * 60 * 1000;

/** The one response every claim request returns, whatever happened. */
const CLAIM_REQUEST_RESPONSE = { ok: true as const };

/** The one refusal every failed claim returns. */
const CLAIM_REFUSED = "claim_refused";

/** `cf-connecting-ip` first, then the framework's X-Forwarded-For parse. */
function readClientIp(): string | undefined {
  try {
    const cfIp = getRequestHeader("cf-connecting-ip");
    if (cfIp && cfIp.trim()) return cfIp.trim();
  } catch {
    // No request context (or header API unavailable): fall through.
  }
  return getRequestIP({ xForwardedFor: true }) ?? undefined;
}

const claimRequestInput = z
  .object({
    review_id: z.string().uuid(),
    claim_token: z.string().trim().min(32).max(128),
    guest_email: z.string().trim().email().max(254),
  })
  .strict();

export type RequestGuestReviewClaimInput = z.infer<typeof claimRequestInput>;

/**
 * Ask for the one-tap link. Always `{ ok: true }`: the caller learns nothing about whether that
 * address has an account, whether it posted this review, or whether it joined the session.
 */
export const requestGuestReviewClaim = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => claimRequestInput.parse(d))
  .handler(async ({ data }) => {
    const { hashGuestEmail, hashIp } = await import("./session-review-hash.server");
    const { hashClaimToken } = await import("./session-guest-claim.server");
    const { checkRateLimit } = await import("./rate-limit.server");

    const emailHash = hashGuestEmail(data.guest_email);

    // Throttle before any read, so guessing costs the same whether or not a row exists.
    const emailWindow = checkRateLimit(`guest_review_claim:email:${emailHash}`, {
      limit: CLAIM_EMAIL_LIMIT,
      windowMs: CLAIM_WINDOW_MS,
    });
    const rawIp = readClientIp();
    const ipWindow = rawIp
      ? checkRateLimit(`guest_review_claim:ip:${hashIp(rawIp)}`, {
          limit: CLAIM_IP_LIMIT,
          windowMs: CLAIM_WINDOW_MS,
        })
      : { ok: true };
    if (!emailWindow.ok || !ipWindow.ok) return CLAIM_REQUEST_RESPONSE;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: review, error: reviewError } = await admin
      .from("session_reviews")
      .select("id, session_id, reviewer_id, reviewer_kind, guest_email_hash, claim_token_hash")
      .eq("id", data.review_id)
      .maybeSingle();
    if (reviewError || !review) return CLAIM_REQUEST_RESPONSE;

    // Only an unclaimed guest row can be matched, and only by the browser that posted it.
    if (review.reviewer_id !== null || review.reviewer_kind !== "guest") {
      return CLAIM_REQUEST_RESPONSE;
    }
    if (review.guest_email_hash !== emailHash) return CLAIM_REQUEST_RESPONSE;
    if (review.claim_token_hash !== hashClaimToken(data.claim_token)) return CLAIM_REQUEST_RESPONSE;

    // Same fail-closed visibility rule as the public review reads: a private session is never public
    // data, so it is never claimable either.
    const { data: session, error: sessionError } = await admin
      .from("sessions")
      .select("visibility")
      .eq("id", review.session_id)
      .maybeSingle();
    if (sessionError) return CLAIM_REQUEST_RESPONSE;
    if (String(session?.visibility ?? "").toLowerCase() !== "public") {
      return CLAIM_REQUEST_RESPONSE;
    }

    const origin = process.env.SITE_URL ?? "https://ilwirsports.app";
    const emailRedirectTo = `${origin}/sessions/${review.session_id}/review?claim_review=${review.id}`;

    // shouldCreateUser:false means no account is ever created here, and the provider refuses an
    // unknown address — which is exactly the "existing account only" rule, without telling the
    // caller which case they hit.
    try {
      const { error } = await admin.auth.signInWithOtp({
        email: data.guest_email,
        options: { shouldCreateUser: false, emailRedirectTo },
      });
      if (error) {
        // Never log the address; the refusal is the whole point.
        console.info("[guest-review-claim] link not sent");
      }
    } catch {
      console.info("[guest-review-claim] link not sent");
    }

    return CLAIM_REQUEST_RESPONSE;
  });

const claimInput = z
  .object({
    review_id: z.string().uuid(),
    claim_token: z.string().trim().min(32).max(128),
  })
  .strict();

export type ClaimGuestReviewInput = z.infer<typeof claimInput>;

/**
 * Finish the claim after the one-tap link signed the player in.
 *
 * The email is the account's OWN verified auth address, read server-side. A client cannot pass one.
 * Every refusal — unconfirmed email, wrong address, waitlist, host, private session, already claimed
 * — surfaces as `claim_refused`, so the page cannot be used to probe which addresses exist.
 */
export const claimGuestReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => claimInput.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    if (!userId) throw new Error("authentication_required");

    const { hashGuestEmail } = await import("./session-review-hash.server");
    const { hashClaimToken } = await import("./session-guest-claim.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: authUser, error: userError } = await admin.auth.admin.getUserById(userId);
    const email = (authUser?.user?.email ?? "").trim();
    const confirmedAt = authUser?.user?.email_confirmed_at ?? null;
    if (userError || !email || !confirmedAt) throw new Error(CLAIM_REFUSED);

    const { data: result, error } = await admin.rpc("claim_guest_session_review", {
      p_review_id: data.review_id,
      p_user_id: userId,
      p_email_hash: hashGuestEmail(email),
      p_claim_token_hash: hashClaimToken(data.claim_token),
    });
    if (error) throw new Error(CLAIM_REFUSED);

    return {
      ok: true as const,
      claimed: Boolean(result?.claimed),
      status: typeof result?.status === "string" ? result.status : null,
    };
  });
