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
import { useI18n } from "@/lib/i18n";

type Grant = Extract<FreeRewardReceipt, { state: "grant" }>;
const statusCopy: Record<Grant["status"], { labelKey: string; detailKey: string; tone: string }> = {
  available: { labelKey: "rc.reward.available", detailKey: "rc.reward.availableDetail", tone: "text-emerald-300" },
  reserved: { labelKey: "rc.reward.reserved", detailKey: "rc.reward.reservedDetail", tone: "text-amber-300" },
  reservation_review: { labelKey: "rc.reward.review", detailKey: "rc.reward.reviewDetail", tone: "text-amber-300" },
  redeemed: { labelKey: "rc.reward.redeemed", detailKey: "rc.reward.redeemedDetail", tone: "text-mist" },
  expired: { labelKey: "rc.reward.expired", detailKey: "rc.reward.expiredDetail", tone: "text-mist" },
  not_first_purchase: { labelKey: "rc.reward.notFirst", detailKey: "rc.reward.notFirstDetail", tone: "text-amber-300" },
  source_unavailable: { labelKey: "rc.reward.sourceReview", detailKey: "rc.reward.sourceReviewDetail", tone: "text-amber-300" },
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
  const { t } = useI18n();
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
    <p className="text-xl font-bold text-gold">{t("rc.code.headline", { percent: grant.percent })}</p>
    <p className="text-xs leading-relaxed text-mist">{t("rc.code.sub")}</p>
    <div className="rounded-xl border border-gold/35 bg-gold/5 p-3">
      <p className="text-xs font-semibold text-pearl">{t("rc.code.yourCode")}</p>
      <code className="mt-2 block select-all break-all text-sm text-pearl" data-testid="issued-free-reward-code">{grant.code}</code>
      <button type="button" onClick={()=>void copyCode()} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-gold/40 px-3 text-sm font-semibold text-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">
        <Copy className="size-4" aria-hidden="true"/> {t("rc.code.copy")}
      </button>
      <p role="status" className="mt-1 text-xs text-mist">{feedback==="copied"?t("rc.code.copied"):feedback==="failed"?t("rc.code.copyFailed"):""}</p>
    </div>
    <a href="/store" className="flex min-h-11 items-center justify-center rounded-xl bg-gold px-4 py-3 text-sm font-bold text-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold focus-visible:outline-offset-2">{t("rc.code.explore")}</a>
    <p className="text-xs text-mist">{t("rc.code.useNote")}</p>
  </div>;
}

/** Own-account read only. Do not mount in the guest-token receipt branch. */
export function FreeRewardReceiptCard({ claimOrderId, quiet = false }: { claimOrderId?: string; quiet?: boolean }) {
  const { t } = useI18n();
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
      ? t("rc.reward.linkedClaim")
      : grant?.claim_relation === "other_claim"
        ? t("rc.reward.existing")
        : t("rc.reward.yours");

  return (
    <section
      aria-label={t("rc.reward.aria")}
      aria-busy={reading}
      className="rounded-2xl border border-gold/25 bg-card/80 p-4 text-left sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-gold/25 bg-gold/10">
          <Gift className="size-5 text-gold" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.17em] text-gold/90">
            {t("rc.reward.accountReward")}
          </p>
          <h2 className="mt-1 font-display text-base font-semibold text-pearl">{heading}</h2>
        </div>
      </div>

      {reading && !quiet ? (
        <p role="status" className="mt-4 text-sm text-mist">
          {t("rc.reward.checking")}
        </p>
      ) : grant && copy ? (
        <>
          <p className="mt-3 text-sm text-mist">
            {grant.claim_relation === "source_claim"
              ? t("rc.reward.belongsHere")
              : grant.claim_relation === "other_claim"
                ? t("rc.reward.belongsOther")
                : t("rc.reward.recorded")}
          </p>
          <p role="status" className={`mt-3 text-sm font-semibold ${copy.tone}`}>
            {t(copy.labelKey)}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-mist">{t(copy.detailKey)}</p>
          <dl className="mt-4 grid gap-3 rounded-xl border border-border bg-background/40 p-3 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-mist">{t("rc.reward.issuedDiscount")}</dt>
              <dd className="mt-1 text-base font-semibold text-pearl">{grant.percent}%</dd>
            </div>
            <div>
              <dt className="text-mist">{t("rc.reward.currency")}</dt>
              <dd className="mt-1 font-medium text-pearl">{grant.currency}</dd>
            </div>
            <div>
              <dt className="text-mist">{t("rc.reward.issued")}</dt>
              <dd className="mt-1 text-pearl">
                <time dateTime={grant.issued_at}>{formatDate(grant.issued_at)}</time>
              </dd>
            </div>
            <div>
              <dt className="text-mist">{t("rc.reward.expires")}</dt>
              <dd className="mt-1 text-pearl">
                <time dateTime={grant.expires_at}>{formatDate(grant.expires_at)}</time>
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-mist">
            {t("rc.reward.terms")}
          </p>
          {grant.status === "available" && !reading ? <RewardCodeActions key={actorKey+":"+actorRevision+":"+grant.grant_id} grant={grant} isCurrent={isCurrentActor}/> : <details className="mt-3 text-xs text-mist">
            <summary className="min-h-11 cursor-pointer py-3 font-medium text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">
              {t("rc.reward.reference")}
            </summary>
            <code className="block break-all rounded-lg border border-border bg-background/40 p-3 text-pearl">
              {grant.code}
            </code>
          </details>}
        </>
      ) : receipt.state === "none" ? (
        <p role="status" className="mt-4 text-sm text-mist">
          {t("rc.reward.none")}
        </p>
      ) : (
        <div className="mt-4" role="status">
          <p className="text-sm font-medium text-pearl">{t("rc.reward.unavailable")}</p>
          <p className="mt-1 text-xs text-mist">
            {t("rc.reward.unverified")}
          </p>
        </div>
      )}

      {!quiet && <button
        type="button"
        aria-label={t("rc.reward.refreshAria")}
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
        {reading ? t("rc.reward.checkingBtn") : t("rc.reward.refreshBtn")}
      </button>}
    </section>
  );
}
