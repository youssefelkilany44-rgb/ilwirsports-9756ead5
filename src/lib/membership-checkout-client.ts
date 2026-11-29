import { isReceiptIdentifier } from "@/lib/store/digital-journey-evidence";
import { readForCustomer, type CustomerActorSnapshot } from "@/lib/store/customer-read-scope";

export type MembershipPurchaseTier = "plus" | "pro" | "elite";
export type MembershipPurchaseCycle = "monthly" | "yearly";
export type MembershipPurchaseMode = "sandbox" | "live";
export type MembershipAttempt = {
  actor: string;
  revision: number;
  tier: MembershipPurchaseTier;
  cycle: MembershipPurchaseCycle;
  intentId?: string;
  mode?: MembershipPurchaseMode;
};
export type MembershipTransport = { signal?: AbortSignal; fetch: typeof globalThis.fetch };

export function membershipHostedUrl(raw: unknown, mode: unknown): string | null {
  // Narrow explicit hosted origins. Sandbox fly.dev is evidenced in L4 checkout QA.
  // No arbitrary subdomain, credentials, control characters, port or fragment.
  if (typeof raw !== "string" || /[\s\\\u0000-\u001f\u007f]/.test(raw) ||
      (mode !== "sandbox" && mode !== "live")) return null;
  const authority = /^https:\/\/([^/?#]+)(?:[/?#]|$)/.exec(raw)?.[1];
  const allowed = mode === "sandbox"
    ? ["sandbox.hit-pay.com", "hitpay-billing-sandbox.fly.dev"]
    : ["hit-pay.com", "pay.hit-pay.com"];
  if (!authority || !allowed.includes(authority)) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || u.password || u.port || u.hash ||
        !allowed.includes(u.hostname)) return null;
    return u.href;
  } catch { return null; }
}

export function membershipAttemptCurrent(attempt: MembershipAttempt, now: CustomerActorSnapshot, signal?: AbortSignal) {
  return !signal?.aborted && now.authConfirmed === true && now.actorRevision === attempt.revision &&
    now.user?.id === attempt.actor && now.session?.user.id === attempt.actor &&
    typeof now.session?.access_token === "string" && !!now.session.access_token;
}

export function captureMembershipAttempt(now: CustomerActorSnapshot, tier: MembershipPurchaseTier, cycle: MembershipPurchaseCycle): MembershipAttempt | null {
  if (!isReceiptIdentifier(now.user?.id) || !Number.isSafeInteger(now.actorRevision) ||
      !["plus", "pro", "elite"].includes(tier) || !["monthly", "yearly"].includes(cycle)) return null;
  const attempt = {actor: now.user.id, revision: now.actorRevision, tier, cycle};
  return membershipAttemptCurrent(attempt, now) ? attempt : null;
}

export function verifiedMembershipReply(value: unknown, attempt: MembershipAttempt) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("membership_checkout_unverified");
  const r = value as Record<string, unknown>;
  if (!isReceiptIdentifier(r.intent_id) || r.actor_id !== attempt.actor || r.tier !== attempt.tier ||
      r.cycle !== attempt.cycle || (r.mode !== "sandbox" && r.mode !== "live") ||
      (attempt.intentId !== undefined && r.intent_id !== attempt.intentId) ||
      (attempt.mode !== undefined && r.mode !== attempt.mode)) throw Error("membership_checkout_unverified");
  const bound: MembershipAttempt = {...attempt, intentId: r.intent_id, mode: r.mode};
  if (r.state === "in_progress") {
    if (r.url != null || r.checkout_url != null || r.provider_ref != null || r.recurring_billing_id != null)
      throw Error("membership_checkout_unverified");
    return {state: "in_progress" as const, attempt: bound};
  }
  // All ready replies must be the exact server-verified subscription receipt.
  if (r.state !== "ready" || !isReceiptIdentifier(r.provider_ref) ||
      r.provider_ref !== r.recurring_billing_id ||
      (r.checkout_url !== undefined && r.checkout_url !== r.url)) throw Error("membership_checkout_unverified");
  const url = membershipHostedUrl(r.url, r.mode);
  if (!url) throw Error("membership_checkout_unverified");
  return {state: "ready" as const, attempt: bound, url};
}

/** One actor epoch, one immutable tier/cycle. Retain a verified pending intent
 * before trying again; do not adopt a different intent or environment. */
export async function requestMembershipCheckout(options: {
  attempt: MembershipAttempt;
  current: () => CustomerActorSnapshot;
  signal: AbortSignal;
  read: (data: {tier: MembershipPurchaseTier; cycle: MembershipPurchaseCycle}, transport: MembershipTransport) => Promise<unknown>;
  remember: (attempt: MembershipAttempt) => void;
  wait: () => Promise<unknown>;
}) {
  let attempt = options.attempt;
  const assertCurrent = () => {
    if (!membershipAttemptCurrent(attempt, options.current(), options.signal)) throw Error("membership_checkout_scope_changed");
  };
  const once = async () => {
    assertCurrent();
    const result = await readForCustomer({actor: attempt.actor, revision: attempt.revision,
      current: options.current, signal: options.signal,
      read: transport => options.read({tier: attempt.tier, cycle: attempt.cycle}, transport)});
    assertCurrent();
    const receipt = verifiedMembershipReply(result, attempt);
    attempt = receipt.attempt;
    options.remember(attempt);
    return receipt;
  };
  let reply = await once();
  if (reply.state === "in_progress") {
    await options.wait();
    assertCurrent();
    reply = await once();
  }
  assertCurrent();
  if (reply.state !== "ready") throw Error("membership_checkout_pending");
  return reply;
}


type AttemptStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const attemptKey = (actor: string) => {
  if (!isReceiptIdentifier(actor)) throw Error("membership_checkout_scope_changed");
  return "ilwir:membership-checkout:v1:" + actor;
};
const storedValue = (a: MembershipAttempt) => JSON.stringify({
  v: 1, tier: a.tier, cycle: a.cycle, ...(a.intentId ? {intentId:a.intentId,mode:a.mode} : {})
});
/** Same-tab creation recovery only; never stores credentials or payment URLs.
 * The server still owns durable intent/charge authority. */
export function readMembershipAttempt(storage: AttemptStorage, actor: string, revision: number): MembershipAttempt | null {
  const raw = storage.getItem(attemptKey(actor));
  if (raw === null) return null;
  let r: Record<string,unknown>;
  try { r=JSON.parse(raw); } catch { throw Error("membership_checkout_recovery_unavailable"); }
  if (!r || typeof r !== "object" || r.v !== 1 ||
      (r.tier !== "plus" && r.tier !== "pro" && r.tier !== "elite") ||
      (r.cycle !== "monthly" && r.cycle !== "yearly") ||
      (Object.keys(r).sort().join(",") !== "cycle,tier,v" &&
       Object.keys(r).sort().join(",") !== "cycle,intentId,mode,tier,v") ||
      ((r.intentId !== undefined || r.mode !== undefined) &&
       (!isReceiptIdentifier(r.intentId) || (r.mode !== "sandbox" && r.mode !== "live"))))
    throw Error("membership_checkout_recovery_unavailable");
  const attempt: MembershipAttempt = {actor, revision, tier:r.tier, cycle:r.cycle};
  if (isReceiptIdentifier(r.intentId) && (r.mode === "sandbox" || r.mode === "live")) {
    attempt.intentId=r.intentId; attempt.mode=r.mode;
  }
  return attempt;
}
export function sameMembershipAttempt(a: MembershipAttempt, b: MembershipAttempt) {
  return a.actor === b.actor && a.revision === b.revision && a.tier === b.tier &&
    a.cycle === b.cycle && a.intentId === b.intentId && a.mode === b.mode;
}
export function persistMembershipAttempt(storage: AttemptStorage, attempt: MembershipAttempt) {
  const old=readMembershipAttempt(storage,attempt.actor,attempt.revision);
  if (old && (old.tier !== attempt.tier || old.cycle !== attempt.cycle ||
      (old.intentId !== undefined && (old.intentId !== attempt.intentId || old.mode !== attempt.mode))))
    throw Error("membership_checkout_recovery_conflict");
  if ((attempt.intentId !== undefined || attempt.mode !== undefined) &&
      (!isReceiptIdentifier(attempt.intentId) || (attempt.mode !== "sandbox" && attempt.mode !== "live")))
    throw Error("membership_checkout_unverified");
  storage.setItem(attemptKey(attempt.actor),storedValue(attempt));
  const saved=readMembershipAttempt(storage,attempt.actor,attempt.revision);
  if (!saved || !sameMembershipAttempt(saved,attempt)) throw Error("membership_checkout_recovery_unavailable");
}
export function retireMembershipCreationAttempt(storage: AttemptStorage, attempt: MembershipAttempt) {
  // Only a verified READY creation receipt can retire this marker, not a
  // client-declared payment success. Pending payment remains server-owned.
  const old=readMembershipAttempt(storage,attempt.actor,attempt.revision);
  if (!attempt.intentId || !attempt.mode || !old || !sameMembershipAttempt(old,attempt))
    throw Error("membership_checkout_recovery_conflict");
  storage.removeItem(attemptKey(attempt.actor));
  if (readMembershipAttempt(storage,attempt.actor,attempt.revision) !== null)
    throw Error("membership_checkout_recovery_unavailable");
}

/**
 * R142: Clear a pre-intent failure marker (no intentId/mode was ever issued)
 * when the user explicitly dismisses the error to choose another plan, so a
 * subsequent page reload does not re-trigger the stale error banner.
 */
export function dismissMembershipAttempt(storage: AttemptStorage, attempt: MembershipAttempt) {
  const old = readMembershipAttempt(storage, attempt.actor, attempt.revision);
  if (!old || !sameMembershipAttempt(old, attempt)) return;
  storage.removeItem(attemptKey(attempt.actor));
}
