/**
 * Step 18 (TRN-2) — Paid team registration sheet.
 * Mirrors the Clubs Step-17 join sheet: HitPay (auto-confirm via webhook,
 * stubbed as a marker here) or DuitNow receipt reference (pending_payment
 * until organizer approves).
 */
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Loader2, Trophy } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  registerForTournament,
  startTournamentEntryCheckout,
} from "@/lib/tournament-registrations.functions";
import { useUserId } from "@/hooks/use-user-id";
import { MemberFeeDiscount } from "@/components/membership/MemberFeeDiscount";
import { BackButton } from "@/components/navigation/BackButton";

export const Route = createFileRoute("/tournaments/$tournamentId_/register")({
  head: () => ({ meta: [{ title: "Register Team — ILWIR" }] }),
  component: () => (
    <FeatureGate feature="tournaments">
      <RegisterPage />
    </FeatureGate>
  ),
});

type Rail = "hitpay" | "duitnow_receipt";

function RegisterPage() {
  const { tournamentId } = Route.useParams();
  const navigate = useNavigate();
  const uid = useUserId();
  const register = useServerFn(registerForTournament);
  const startCheckout = useServerFn(startTournamentEntryCheckout);

  const [teamName, setTeamName] = useState("");
  const [rail, setRail] = useState<Rail>("hitpay");
  const [receipt, setReceipt] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: t } = useQuery({
    queryKey: ["t-reg", tournamentId],
    queryFn: async () => {
      const { data } = await supabase
        .from("tournaments")
        .select("id, name, fee_cents, max_teams, status, early_bird_pct, early_bird_until")
        .eq("id", tournamentId)
        .single();
      return data;
    },
  });

  const isFree = !t?.fee_cents;
  const earlyActive =
    !!t?.early_bird_pct &&
    !!t?.early_bird_until &&
    Date.now() < new Date(t.early_bird_until).getTime();
  const amount = (() => {
    if (!t?.fee_cents) return 0;
    if (earlyActive) return Math.round(t.fee_cents * (1 - (t.early_bird_pct ?? 0) / 100));
    return t.fee_cents;
  })();

  async function handleSubmit() {
    if (!teamName.trim() || teamName.trim().length < 2) {
      toast.error("Team name required");
      return;
    }
    if (!isFree && rail === "duitnow_receipt" && receipt.trim().length < 4) {
      toast.error("Enter the DuitNow receipt reference");
      return;
    }
    setBusy(true);
    try {
      const res = await register({
        data: {
          tournament_id: tournamentId,
          team_name: teamName.trim(),
          payment_method: isFree ? "free" : rail,
          ...(rail === "duitnow_receipt" && !isFree ? { payment_ref: receipt.trim() } : {}),
        },
      });
      // The paid HitPay rail promises a redirect. Keep that promise here — the
      // registration is already stored as pending_payment, so failing to reach
      // HitPay costs a retry, never the entrant's place in the draw.
      if (!isFree && rail === "hitpay" && res.status !== "confirmed") {
        const checkout = await startCheckout({
          data: { registration_id: res.registration_id },
        });
        if (checkout?.url) {
          window.location.href = checkout.url;
          return;
        }
        throw new Error("Could not start the payment. Your entry is saved — try paying again.");
      }
      toast.success(
        res.status === "confirmed" ? "You're in!" : "Submitted — pending organizer approval",
      );
      navigate({ to: "/tournaments/$tournamentId", params: { tournamentId } });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!uid) {
    return (
      <div className="min-h-screen grid place-items-center p-6 text-center">
        <div>
          <p className="text-sm text-muted-foreground mb-3">Sign in to register a team.</p>
          <Link to="/login" className="text-primary text-sm font-medium">
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  if (!t) {
    return (
      <div className="min-h-screen grid place-items-center">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-24">
      <div className="px-4 pt-6 flex items-center gap-3">
        <BackButton fallbackTo="/compete" />
        <div>
          <p className="text-[10px] uppercase tracking-[0.3em] text-emerald-glow">Tournament</p>
          <h1 className="text-xl font-semibold">{t.name}</h1>
        </div>
      </div>

      <div className="px-4 mt-6 space-y-5">
        <div className="rounded-2xl border border-border bg-card/60 p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5">
            <Trophy className="size-4" /> Entry
          </div>
          <div className="mt-1 text-xl font-semibold tabular-nums">
            {isFree ? "Free" : `RM ${(amount / 100).toFixed(2)}`}
            {earlyActive && !isFree && (
              <span className="ml-2 text-[11px] uppercase tracking-wider text-emerald-glow">
                Early bird {t.early_bird_pct}% off
              </span>
            )}
          </div>
          {!isFree && (
            <div className="mt-2">
              <MemberFeeDiscount feeCents={amount} />
            </div>
          )}
        </div>

        <label className="block">
          <span className="text-xs uppercase tracking-wider text-muted-foreground">Team name</span>
          <input
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            placeholder="e.g. Subang Strikers"
            className="mt-2 w-full rounded-xl bg-background border border-border px-4 py-3 text-sm"
          />
        </label>

        {!isFree && (
          <div className="space-y-3">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              Payment method
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRail("hitpay")}
                className={`rounded-xl border p-3 text-sm text-left ${
                  rail === "hitpay" ? "border-primary bg-primary/10" : "border-border bg-card/60"
                }`}
              >
                <div className="font-medium">HitPay</div>
                <div className="text-[11px] text-muted-foreground mt-0.5">
                  FPX / cards · instant
                </div>
              </button>
              <button
                type="button"
                onClick={() => setRail("duitnow_receipt")}
                className={`rounded-xl border p-3 text-sm text-left ${
                  rail === "duitnow_receipt"
                    ? "border-primary bg-primary/10"
                    : "border-border bg-card/60"
                }`}
              >
                <div className="font-medium">DuitNow</div>
                <div className="text-[11px] text-muted-foreground mt-0.5">
                  Submit receipt ref · organizer approves
                </div>
              </button>
            </div>
            {rail === "duitnow_receipt" && (
              <label className="block">
                <span className="text-xs uppercase tracking-wider text-muted-foreground">
                  Receipt reference
                </span>
                <input
                  value={receipt}
                  onChange={(e) => setReceipt(e.target.value)}
                  placeholder="DuitNow ref / transaction id"
                  className="mt-2 w-full rounded-xl bg-background border border-border px-4 py-3 text-sm"
                />
              </label>
            )}
            {rail === "hitpay" && (
              <p className="text-[11px] text-muted-foreground">
                You'll be redirected to HitPay after submitting. Approval is automatic once payment
                clears.
              </p>
            )}
          </div>
        )}

        <button
          onClick={handleSubmit}
          disabled={busy}
          className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          {isFree ? "Register team" : `Submit · RM ${(amount / 100).toFixed(2)}`}
        </button>
      </div>
    </div>
  );
}
