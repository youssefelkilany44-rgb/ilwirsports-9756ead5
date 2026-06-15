import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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

  const confirm = useMutation({
    mutationFn: () => {
      if (!search.intent) throw new Error("Missing checkout reference");
      return confirmReturn({
        data: {
          intent_id: search.intent,
          status: search.status,
          reference: search.reference,
        },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["membership"] });
      qc.invalidateQueries({ queryKey: ["my-membership-detail"] });
      qc.invalidateQueries({ queryKey: ["my-membership-detail-billing"] });
      qc.invalidateQueries({ queryKey: ["my-billing"] });
    },
  });

  useEffect(() => {
    if (confirm.isIdle) confirm.mutate();
  }, [confirm]);

  const tier = (confirm.data?.tier ?? "pro") as MembershipTier;

  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-5 py-16 text-center">
      {confirm.isPending || confirm.isIdle ? (
        <>
          <Loader2 className="h-10 w-10 animate-spin text-gold" />
          <h1 className="mt-5 font-display text-3xl font-black">Activating membership</h1>
          <p className="mt-2 text-sm text-mist">Finalising your ILWIR perks.</p>
        </>
      ) : confirm.isError ? (
        <>
          <XCircle className="h-10 w-10 text-rose-300" />
          <h1 className="mt-5 font-display text-3xl font-black">Checkout needs review</h1>
          <p className="mt-2 text-sm text-mist">{confirm.error.message}</p>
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