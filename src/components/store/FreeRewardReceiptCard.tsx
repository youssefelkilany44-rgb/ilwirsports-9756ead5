import { Gift, RefreshCw, Copy } from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { authBoot } from "@/lib/auth-boot";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { getMyFreeProductRewardReceipt } from "@/lib/store/free-reward.functions";
import {
  freeRewardReceiptReadSchema,
  unavailableFreeRewardReceipt,
  type FreeRewardReceipt,
} from "@/lib/store/free-reward-receipt";
import { rewardReceiptForContext } from "@/lib/store/free-reward-receipt-presentation";

type Grant = Extract<FreeRewardReceipt, { state: "grant" }>;
const statusCopy: Record<Grant["status"], { label: string; detail: string; tone: string }> = {
  available: {
    label: "Available on your account",
    detail: "Checkout checks which items qualify and any discount amount.",
    tone: "text-emerald-300",
  },
  reserved: {
    label: "Reserved for a checkout",
    detail:
      "Your first-purchase benefit is currently reserved. Check the related order before starting another checkout.",
    tone: "text-amber-300",
  },
  reservation_review: {
    label: "Reservation needs review",
    detail:
      "An earlier reservation needs to be checked. Contact support if the order status is unclear.",
    tone: "text-amber-300",
  },
  redeemed: {
    label: "First-purchase benefit used",
    detail: "Your first-purchase benefit has been used.",
    tone: "text-mist",
  },
  expired: {
    label: "Expired",
    detail: "This reward's issued expiry has passed.",
    tone: "text-mist",
  },
  not_first_purchase: {
    label: "First-purchase requirement not met",
    detail: "This reward cannot currently be used under the first-purchase requirement.",
    tone: "text-amber-300",
  },
  source_unavailable: {
    label: "Source claim needs review",
    detail: "This reward's source claim or issued terms are not currently available for checkout.",
    tone: "text-amber-300",
  },
};

const receiptDate = new Intl.DateTimeFormat("en-MY", {
  timeZone: "Asia/Kuala_Lumpur",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});
const formatDate = (timestamp: string) => `${receiptDate.format(new Date(timestamp))} MYT`;

/** Copy is a convenience only; the account and server quote still authorize savings. */
function RewardCodeActions({grant,isCurrent}:{grant:Grant;isCurrent:()=>boolean}) {
  const [feedback,setFeedback]=useState<"idle"|"copied"|"failed">("idle");
  async function copyCode(){
    if(!isCurrent())return;
    try{
      if(!navigator.clipboard?.writeText)throw new Error("clipboard_unavailable");
      await navigator.clipboard.writeText(grant.code);
      if(isCurrent())setFeedback("copied");
    }catch{
      if(isCurrent())setFeedback("failed");
    }
  }
  return <div className="mt-4 space-y-3">
    <p className="text-xl font-bold text-gold">Save {grant.percent}% on your first eligible paid purchase</p>
    <p className="text-xs leading-relaxed text-mist">One account-bound reward. Only eligible items qualify; final savings and combination rules are checked at checkout.</p>
    <div className="rounded-xl border border-gold/35 bg-gold/5 p-3">
      <p className="text-xs font-semibold text-pearl">Your discount code</p>
      <code className="mt-2 block select-all break-all text-sm text-pearl" data-testid="issued-free-reward-code">{grant.code}</code>
      <button type="button" onClick={()=>void copyCode()} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-gold/40 px-3 text-sm font-semibold text-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">
        <Copy className="size-4" aria-hidden="true"/> Copy discount code
      </button>
      <p role="status" className="mt-1 text-xs text-mist">{feedback==="copied"?"Discount code copied.":feedback==="failed"?"Could not copy automatically. Select the code above to copy it.":""}</p>
    </div>
    <a href="/store" className="flex min-h-11 items-center justify-center rounded-xl bg-gold px-4 py-3 text-sm font-bold text-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold focus-visible:outline-offset-2">Explore the store</a>
    <p className="text-xs text-mist">Use your signed-in account at checkout. Your reward can be checked there before you pay.</p>
  </div>;
}

/** Own-account read only. Do not mount in the guest-token receipt branch. */
export function FreeRewardReceiptCard({ claimOrderId, quiet = false }: { claimOrderId?: string; quiet?: boolean }) {
  const { user, authConfirmed, actorRevision } = useAuth();
  const authLapsed = useIsAuthLapsed();
  const read = useServerFn(getMyFreeProductRewardReceipt);
  const request = freeRewardReceiptReadSchema.safeParse(
    claimOrderId === undefined ? {} : { claim_order_id: claimOrderId },
  );
  const actorKey = authConfirmed ? (user?.id ?? null) : null;
  const isCurrentActor = () => {
    const current = authBoot.getState();
    return (
      actorKey !== null &&
      current.authConfirmed &&
      current.user?.id === actorKey &&
      current.actorRevision === actorRevision
    );
  };
  const signedIn = actorKey !== null && !authLapsed && isCurrentActor();
  const query = useQuery({
    queryKey: [
      "my-free-reward-receipt",
      actorKey,
      actorRevision,
      request.success ? (request.data.claim_order_id ?? null) : "invalid-order",
    ],
    queryFn: async () => {
      if (!request.success || !isCurrentActor()) return unavailableFreeRewardReceipt();
      try {
        const result = await read({ data: request.data });
        return isCurrentActor() ? result : unavailableFreeRewardReceipt();
      } catch (error) {
        if (!isCurrentActor()) return unavailableFreeRewardReceipt();
        throw error;
      }
    },
    enabled: signedIn && request.success,
    retry: false,
    staleTime: quiet ? 30_000 : 0,
    gcTime: quiet ? 120_000 : 0,
    placeholderData: () => undefined,
    refetchOnWindowFocus: true,
    throwOnError: false,
    meta: { errorHandledLocally: true },
  });
  // A cached account receipt must disappear immediately on sign-out/auth lapse.
  if (!signedIn) return null;
  const reading = query.isFetching || (query.isPending && request.success);
  const receipt = query.isError
    ? unavailableFreeRewardReceipt()
    : rewardReceiptForContext(query.data, claimOrderId);
  const grant = (!reading || quiet) && receipt.state === "grant" ? receipt : null;
  if (quiet && !grant) return null;
  const copy = grant ? statusCopy[grant.status] : null;
  const heading =
    grant?.claim_relation === "source_claim"
      ? "Reward linked to this claim"
      : grant?.claim_relation === "other_claim"
        ? "Your existing reward"
        : "Your free-claim reward";

  return (
    <section
      aria-label="Your free-claim reward receipt"
      aria-busy={reading}
      className="rounded-2xl border border-gold/25 bg-card/80 p-4 text-left sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-gold/25 bg-gold/10">
          <Gift className="size-5 text-gold" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.17em] text-gold/90">
            Account reward
          </p>
          <h2 className="mt-1 font-display text-base font-semibold text-pearl">{heading}</h2>
        </div>
      </div>

      {reading && !quiet ? (
        <p role="status" className="mt-4 text-sm text-mist">
          Checking your reward receipt…
        </p>
      ) : grant && copy ? (
        <>
          <p className="mt-3 text-sm text-mist">
            {grant.claim_relation === "source_claim"
              ? "This reward belongs to this free claim."
              : grant.claim_relation === "other_claim"
                ? "This reward came from another free claim on your account."
                : "This is the reward recorded for your account."}
          </p>
          <p role="status" className={`mt-3 text-sm font-semibold ${copy.tone}`}>
            {copy.label}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-mist">{copy.detail}</p>
          <dl className="mt-4 grid gap-3 rounded-xl border border-border bg-background/40 p-3 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-mist">Issued discount</dt>
              <dd className="mt-1 text-base font-semibold text-pearl">{grant.percent}%</dd>
            </div>
            <div>
              <dt className="text-mist">Currency</dt>
              <dd className="mt-1 font-medium text-pearl">{grant.currency}</dd>
            </div>
            <div>
              <dt className="text-mist">Issued</dt>
              <dd className="mt-1 text-pearl">
                <time dateTime={grant.issued_at}>{formatDate(grant.issued_at)}</time>
              </dd>
            </div>
            <div>
              <dt className="text-mist">Expires</dt>
              <dd className="mt-1 text-pearl">
                <time dateTime={grant.expires_at}>{formatDate(grant.expires_at)}</time>
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-mist">
            These are the terms recorded when this reward was issued. It belongs to this account;
            checkout checks item eligibility and any discount amount.
          </p>
          {grant.status === "available" && !reading ? <RewardCodeActions key={actorKey+":"+actorRevision+":"+grant.grant_id} grant={grant} isCurrent={isCurrentActor}/> : <details className="mt-3 text-xs text-mist">
            <summary className="min-h-11 cursor-pointer py-3 font-medium text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">
              Reward reference
            </summary>
            <code className="block break-all rounded-lg border border-border bg-background/40 p-3 text-pearl">
              {grant.code}
            </code>
          </details>}
        </>
      ) : receipt.state === "none" ? (
        <p role="status" className="mt-4 text-sm text-mist">
          No free-claim reward is recorded for your account.
        </p>
      ) : (
        <div className="mt-4" role="status">
          <p className="text-sm font-medium text-pearl">Reward receipt unavailable</p>
          <p className="mt-1 text-xs text-mist">
            Your reward details could not be verified. Try reading them again.
          </p>
        </div>
      )}

      {!quiet && <button
        type="button"
        aria-label="Refresh reward receipt"
        disabled={reading || !request.success}
        onClick={() => {
          if (isCurrentActor()) void query.refetch();
        }}
        className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-3 text-xs font-semibold text-pearl hover:border-gold/50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
      >
        <RefreshCw
          className={`size-4 ${reading ? "animate-spin motion-reduce:animate-none" : ""}`}
          aria-hidden="true"
        />
        {reading ? "Checking receipt…" : "Refresh receipt"}
      </button>}
    </section>
  );
}
