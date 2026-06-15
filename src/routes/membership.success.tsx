import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { confirmMembershipCheckoutReturn } from "@/lib/membership-billing.functions";
import { TIER_LABEL, type MembershipTier } from "@/lib/membership-perks";

type SuccessSearch = {
  intent?: string;
  status?: string;
  reference?: string;
};

export const Route = createFileRoute("/membership/success")({
  validateSearch: (search: Record<string, unknown>): SuccessSearch => ({
    intent: typeof search.intent === "string" ? search.intent : undefined,
    status: typeof search.status === "string" ? search.status : undefined,
    reference: typeof search.reference === "string" ? search.reference : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Membership activated — ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: MembershipSuccessPage,
});

function MembershipSuccessPage() {
  const search = Route.useSearch();
  const qc = useQueryClient();
  const confirmReturn = useServerFn(confirmMembershipCheckoutReturn);
  const [state, setState] = useState<
    | { status: "activating" }
    | { status: "active"; tier: MembershipTier }
    | { status: "pending"; message: string }
  >({ status: "activating" });

  useEffect(() => {
    let cancelled = false;
    async function run() {
      if (!search.intent) {
        setState({ status: "pending", message: "Missing checkout reference." });
        return;
      }
      for (let attempt = 0; attempt < 10; attempt += 1) {
        try {
          const result = await confirmReturn({
            data: { intent_id: search.intent, status: search.status, reference: search.reference },
          });
          if (cancelled) return;
          qc.invalidateQueries({ queryKey: ["membership"] });
          qc.invalidateQueries({ queryKey: ["my-membership-detail"] });
          qc.invalidateQueries({ queryKey: ["my-membership-detail-billing"] });
          qc.invalidateQueries({ queryKey: ["my-billing"] });
          setState({ status: "active", tier: (result?.tier ?? "pro") as MembershipTier });
          return;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
      }
      if (!cancelled) {
        setState({ status: "pending", message: "We'll email you the moment it's active." });
      }
    }
    run();
    return () => {
      cancelled = true;
    };
  }, [confirmReturn, qc, search.intent, search.reference, search.status]);

  const tier = state.status === "active" ? state.tier : "pro";

  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-5 py-16 text-center">
      {state.status === "activating" ? (
        <>
          <Loader2 className="h-10 w-10 animate-spin text-gold" />
          <h1 className="mt-5 font-display text-3xl font-black">Activating membership</h1>
          <p className="mt-2 text-sm text-mist">Finalising your ILWIR perks.</p>
        </>
      ) : state.status === "pending" ? (
        <>
          <XCircle className="h-10 w-10 text-rose-300" />
          <h1 className="mt-5 font-display text-3xl font-black">Checkout needs review</h1>
          <p className="mt-2 text-sm text-mist">{state.message}</p>
          <Link to="/membership/billing" className="mt-6 rounded-md border border-white/15 px-4 py-2 text-sm font-bold">
            View billing
          </Link>
        </>
      ) : (
        <>
          <CheckCircle2 className="h-10 w-10 text-emerald-300" />
          <h1 className="mt-5 font-display text-3xl font-black">{TIER_LABEL[tier]} is active</h1>
          <p className="mt-2 text-sm text-mist">Your membership receipt is ready in billing.</p>
          <Link to="/membership/billing" className="mt-6 rounded-md bg-gold px-4 py-2 text-sm font-black text-obsidian">
            View billing
          </Link>
        </>
      )}
    </main>
  );
}