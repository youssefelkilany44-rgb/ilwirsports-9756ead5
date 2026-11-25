import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { authBoot } from "@/lib/auth-boot";
import { createFreeClaimScopedFetch } from "@/lib/store/free-claim-scoped-fetch";
import { listProducts } from "@/lib/store.functions";
import { getMyClaimRewardStatus } from "@/lib/store/free-reward-customer.functions";
import { accountRewardMessages, type AccountReward } from "@/lib/store/free-claim-success";
import {
  pickPostPurchaseSuggestions,
  PostPurchaseSuggestionsRail,
  type SuggestionProduct,
} from "./PostPurchaseSuggestions";

type ClaimedItem = { variant_id?: string; product_title?: string };
type Actions = { onReviewBag: () => void; onOrders: () => void };
const actionClass =
  "inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-white/15 px-4 py-2 text-sm font-semibold text-pearl hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300";

function RewardDetails({
  reward,
  onReviewBag,
  onOrders,
  isCurrentActor,
}: { reward: AccountReward; isCurrentActor: () => boolean } & Actions) {
  const [copy, setCopy] = useState<"idle" | "copying" | "copied" | "failed">("idle");
  const message = accountRewardMessages[reward.status];
  const expiry = new Intl.DateTimeFormat("en-MY", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date(reward.expires_at));
  const copyCode = async () => {
    if (!isCurrentActor()) return;
    setCopy("copying");
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(reward.code);
      if (isCurrentActor()) setCopy("copied");
    } catch {
      if (isCurrentActor()) setCopy("failed");
    }
  };
  const available = reward.status === "available";
  return (
    <div className="mt-3 min-w-0 space-y-3">
      <p className="text-2xl font-semibold tabular-nums text-emerald-200">
        {reward.percent}% account reward
      </p>
      <p className="text-sm font-semibold text-pearl">{message.title}</p>
      <p className="text-sm leading-relaxed text-pearl/75">{message.body}</p>
      <dl className="space-y-1 text-xs text-pearl/75">
        <div className="flex flex-wrap gap-x-2">
          <dt>Currency</dt>
          <dd>{reward.currency}</dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt>Expiry</dt>
          <dd>
            <time dateTime={reward.expires_at}>{expiry} MYT</time>
          </dd>
        </div>
      </dl>
      <label className="block text-xs font-medium text-pearl/75">
        Your reward code
        <input
          aria-label="Your account reward code"
          readOnly
          value={reward.code}
          onFocus={(event) => event.currentTarget.select()}
          className="mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-white/15 bg-black/20 px-3 font-mono text-xs text-pearl"
        />
      </label>
      {available && (
        <>
          <button
            type="button"
            className={actionClass}
            disabled={copy === "copying"}
            onClick={() => void copyCode()}
          >
            {copy === "copying"
              ? "Copying code…"
              : copy === "copied"
                ? "Copy code again"
                : "Copy code"}
          </button>
          <p role="status" aria-live="polite" className="min-h-5 text-xs text-pearl/75">
            {copy === "copied"
              ? "Reward code copied."
              : copy === "failed"
                ? "Copy is unavailable. Select the code above and copy it manually."
                : ""}
          </p>
          <button type="button" className={actionClass} onClick={onReviewBag}>
            Review reward in bag
          </button>
        </>
      )}
      {(reward.status === "reserved" ||
        reward.status === "reservation_review" ||
        reward.status === "redeemed" ||
        reward.status === "source_unavailable") && (
        <button type="button" className={actionClass} onClick={onOrders}>
          View my orders
        </button>
      )}
    </div>
  );
}

function AccountRewardRead({
  actorKey,
  actorRevision,
  orderId,
  onReviewBag,
  onOrders,
}: { actorKey: string; actorRevision: number; orderId: string } & Actions) {
  const fetchReward = useServerFn(getMyClaimRewardStatus);
  const isCurrentActor = () => {
    const current = authBoot.getState();
    return (
      current.authConfirmed &&
      current.user?.id === actorKey &&
      current.actorRevision === actorRevision
    );
  };
  const reward = useQuery({
    queryKey: ["my-free-claim-reward", actorKey, actorRevision, orderId],
    queryFn: async ({ signal }) => {
      if (signal.aborted || !isCurrentActor()) return null;
      try {
        const result = await fetchReward({
          signal,
          fetch: createFreeClaimScopedFetch(actorKey, () => {
            if (signal.aborted || !isCurrentActor()) throw new Error("free_reward_scope_changed");
          }),
        });
        return !signal.aborted && isCurrentActor() ? result : null;
      } catch (error) {
        if (signal.aborted || !isCurrentActor()) return null;
        throw error;
      }
    },
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchInterval: 30_000,
    meta: { errorHandledLocally: true },
  });
  if (!isCurrentActor()) return null;
  return (
    <section
      aria-label="Your account reward"
      className="min-w-0 rounded-2xl border border-emerald-400/25 bg-emerald-400/5 p-4 text-left"
    >
      <h2 className="font-display text-lg font-semibold text-pearl">Your account reward</h2>
      {reward.isPending ? (
        <p role="status" className="mt-3 text-sm text-pearl/75">
          Checking your account reward…
        </p>
      ) : reward.isError ? (
        <div className="mt-3 space-y-3">
          <p role="alert" className="text-sm text-pearl/75">
            We could not check your reward. Your claim confirmation is unchanged.
          </p>
          <button
            type="button"
            className={actionClass}
            disabled={reward.isFetching}
            onClick={() => void reward.refetch()}
          >
            {reward.isFetching ? "Checking…" : "Retry reward check"}
          </button>
        </div>
      ) : reward.data?.status === "none" ? (
        <p className="mt-3 text-sm text-pearl/75">No account reward is currently available.</p>
      ) : reward.data ? (
        <RewardDetails
          key={reward.data.code + ":" + reward.data.status}
          reward={reward.data}
          isCurrentActor={isCurrentActor}
          onReviewBag={() => {
            if (isCurrentActor()) onReviewBag();
          }}
          onOrders={() => {
            if (isCurrentActor()) onOrders();
          }}
        />
      ) : null}
    </section>
  );
}

/** A confirmed receipt stays usable when either optional read is unavailable. */
export function FreeClaimSuccess({
  orderId,
  items,
  showAccountReward,
  onReviewBag,
  onOrders,
}: {
  orderId: string;
  items?: readonly ClaimedItem[] | null;
  showAccountReward: boolean;
} & Actions) {
  const { user, authConfirmed, actorRevision } = useAuth();
  const actorKey = authConfirmed ? (user?.id ?? null) : null;
  const fetchProducts = useServerFn(listProducts);
  const products = useQuery({
    queryKey: ["free-claim-paid-products"],
    queryFn: () => fetchProducts({ data: { limit: 12 } }),
    staleTime: 60_000,
    retry: false,
    meta: { errorHandledLocally: true },
  });
  const paidProducts = pickPostPurchaseSuggestions(
    products.isError ? [] : (products.data as SuggestionProduct[] | undefined),
    {
      variantIds: (items ?? []).map((item) => item.variant_id ?? "").filter(Boolean),
      titles: (items ?? []).map((item) => item.product_title ?? "").filter(Boolean),
    },
    4,
  );
  return (
    <div className="min-w-0 space-y-3" data-testid="free-claim-success">
      {showAccountReward && actorKey && (
        <AccountRewardRead
          key={actorKey + ":" + actorRevision + ":" + orderId}
          actorKey={actorKey}
          actorRevision={actorRevision}
          orderId={orderId}
          onReviewBag={onReviewBag}
          onOrders={onOrders}
        />
      )}
      {paidProducts.length > 0 && (
        <div className="space-y-2">
          <PostPurchaseSuggestionsRail
            products={paidProducts}
            heading="Explore paid products"
            eyebrow="From the public catalogue"
          />
          <p className="text-left text-xs leading-relaxed text-pearl/65">
            Reward eligibility and savings are checked in your bag.
          </p>
        </div>
      )}
    </div>
  );
}
