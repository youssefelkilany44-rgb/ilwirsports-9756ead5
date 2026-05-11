/**
 * Pure access-eligibility helpers used by the join button and tests.
 *
 * The authoritative gate lives in the `join_session` SQL function. This
 * mirror exists so the client can render an honest "invite required"
 * state instead of letting the user tap Join only to see a generic error.
 */
export type Visibility = "public" | "club" | "private" | "unlisted";

export type AccessContext = {
  visibility: Visibility | string | null | undefined;
  hostId: string | null | undefined;
  clubId?: string | null;
  userId: string | null | undefined;
  isClubMember?: boolean;
  hasInvite?: boolean;
};

export type AccessResult =
  | { allowed: true; reason: "host" | "public" | "club" | "invite" }
  | { allowed: false; reason: "unauthenticated" | "invite_required" };

export function evaluateSessionAccess(ctx: AccessContext): AccessResult {
  if (!ctx.userId) return { allowed: false, reason: "unauthenticated" };
  if (ctx.hostId && ctx.userId === ctx.hostId) {
    return { allowed: true, reason: "host" };
  }
  const v = (ctx.visibility ?? "public") as Visibility;
  if (v === "public") return { allowed: true, reason: "public" };
  if (v === "club" && ctx.clubId && ctx.isClubMember) {
    return { allowed: true, reason: "club" };
  }
  if (ctx.hasInvite) return { allowed: true, reason: "invite" };
  return { allowed: false, reason: "invite_required" };
}

export function isPrivateAccessError(message?: string | null): boolean {
  if (!message) return false;
  const m = message.toLowerCase();
  return (
    m.includes("invite is required") ||
    m.includes("invalid or expired invite") ||
    m.includes("private session")
  );
}
