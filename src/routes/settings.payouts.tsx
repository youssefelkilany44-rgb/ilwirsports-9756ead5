/**
 * /settings/payouts — organizer bank details for receiving entry-fee payouts.
 */
import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Banknote, CheckCircle2, Clock, ShieldCheck } from "lucide-react";
import { requireAuthClient } from "@/lib/require-auth-client";
import { getMyPayoutReadiness, saveMyPayoutBank } from "@/lib/payouts.functions";
import { toast } from "@/hooks/use-toast";

export const Route = createFileRoute("/settings/payouts")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({
    meta: [{ title: "Payouts · Settings — ILWIR" }, { name: "robots", content: "noindex" }],
  }),
  component: PayoutsSettings,
});

function PayoutsSettings() {
  const qc = useQueryClient();
  const readinessFn = useServerFn(getMyPayoutReadiness);
  const saveFn = useServerFn(saveMyPayoutBank);

  const { data, isLoading } = useQuery({
    queryKey: ["my-payout-readiness"],
    queryFn: () => readinessFn(),
  });

  const [bankName, setBankName] = useState("");
  const [holderName, setHolderName] = useState("");
  const [account, setAccount] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data?.bankName) setBankName(data.bankName);
    if (data?.holderName) setHolderName(data.holderName);
  }, [data]);

  const canSave =
    bankName.trim().length >= 2 &&
    holderName.trim().length >= 2 &&
    account.trim().length >= 4 &&
    !saving;

  async function onSave() {
    setSaving(true);
    try {
      await saveFn({ data: { bankName: bankName.trim(), holderName: holderName.trim(), account: account.trim() } });
      setAccount("");
      await qc.invalidateQueries({ queryKey: ["my-payout-readiness"] });
      toast({ title: "Saved", description: "Awaiting admin verification." });
    } catch (e: any) {
      toast({ title: "Could not save", description: e?.message ?? "Try again.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-6">
      <Link to="/settings/account" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-pearl mb-4">
        <ArrowLeft className="size-4" /> Account
      </Link>
      <header className="mb-5">
        <p className="text-[10px] uppercase tracking-[0.28em] text-emerald-glow">Payouts</p>
        <h1 className="font-display text-2xl font-bold text-pearl mt-1">Receive entry-fee payouts</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Required to host paid leagues or tournaments. Your bank account is encrypted at rest and only revealed to admins when executing your payout.
        </p>
      </header>

      {isLoading ? (
        <div className="h-40 rounded-2xl border border-border bg-card/60 animate-pulse" />
      ) : (
        <div className="rounded-2xl border border-border bg-card/70 p-4 space-y-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground">Bank name</label>
            <input
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-pearl"
              placeholder="Maybank"
              maxLength={120}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Account holder name</label>
            <input
              value={holderName}
              onChange={(e) => setHolderName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-pearl"
              placeholder="As shown on your bank account"
              maxLength={120}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">
              Account number{" "}
              {data?.last4 && (
                <span className="text-muted-foreground/70">(current: •••• {data.last4})</span>
              )}
            </label>
            <input
              value={account}
              onChange={(e) => setAccount(e.target.value.replace(/\s/g, ""))}
              type="password"
              autoComplete="off"
              className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-pearl font-mono tracking-widest"
              placeholder="Enter new account number"
              maxLength={40}
            />
            <p className="text-[11px] text-muted-foreground mt-1">
              We only show the last 4 digits after save. Encrypted at rest.
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <PayoutStatusPill
              verified={!!data?.verifiedAt}
              hasDetails={!!data?.hasDetails}
              verifiedAt={data?.verifiedAt ?? null}
            />
            <button
              type="button"
              onClick={onSave}
              disabled={!canSave}
              className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      )}

      <div className="mt-6 rounded-2xl border border-border/70 bg-card/40 p-4 text-sm text-muted-foreground">
        <div className="flex items-center gap-2 text-pearl font-medium mb-1">
          <Banknote className="size-4" /> How payouts work
        </div>
        ILWIR collects all entry fees and deducts the platform commission (Free 10% · Pro 8% · Elite 5%).
        The net amount is batched and paid to your bank weekly (Pro / Elite) or monthly (Free / Plus).
        Payouts under RM 50 roll forward to the next cycle.
      </div>
    </main>
  );
}

function PayoutStatusPill({
  verified,
  hasDetails,
  verifiedAt,
}: {
  verified: boolean;
  hasDetails: boolean;
  verifiedAt: string | null;
}) {
  if (verified) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
        <CheckCircle2 className="size-3.5" /> Verified {verifiedAt ? `· ${new Date(verifiedAt).toLocaleDateString()}` : ""}
      </span>
    );
  }
  if (hasDetails) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
        <Clock className="size-3.5" /> Awaiting admin verification
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-muted/30 px-3 py-1 text-xs text-muted-foreground">
      <ShieldCheck className="size-3.5" /> Not yet set up
    </span>
  );
}
