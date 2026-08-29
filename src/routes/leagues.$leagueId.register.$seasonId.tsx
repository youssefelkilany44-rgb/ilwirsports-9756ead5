/**
 * Step 19 — 3-step team registration flow:
 *   1) Roster (team name)
 *   2) Code of Conduct gate (must agree)
 *   3) Confirm & submit
 *
 * Elite users get auto-confirm (priority slot). Free users see a Pro/Elite
 * upsell banner. Member fee discount badge surfaces tier savings inline.
 */
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { goBackOr } from "@/lib/safe-back";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Loader2, Trophy, Crown, Shield, Check } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { registerForLeagueSeason, startLeagueTeamCheckout } from "@/lib/leagues.functions";
import { useUserId } from "@/hooks/use-user-id";
import { useMembership } from "@/hooks/use-membership";
import { MemberFeeDiscount } from "@/components/membership/MemberFeeDiscount";
import { CompetitiveHero } from "@/components/competitive/PremiumSurfaceKit";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/leagues/$leagueId/register/$seasonId")({
  head: () => ({ meta: [{ title: "Register Team — ILWIR" }] }),
  component: RegisterSeason,
});

const DEFAULT_CONDUCT = `By registering you and your roster agree to:
• Show up on time for every fixture or forfeit the match
• Treat opponents, referees, and venue staff with respect
• No abusive language, racism, or physical aggression — first offence = warning, second = removal
• Honour scoring, attendance, and result submissions
• Bring proper sports attire & equipment`;

function RegisterSeason() {
  const { leagueId, seasonId } = Route.useParams();
  const navigate = useNavigate();
  const uid = useUserId();
  const { tier } = useMembership();
  const register = useServerFn(registerForLeagueSeason);
  const startCheckout = useServerFn(startLeagueTeamCheckout);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [teamName, setTeamName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rail, setRail] = useState<"hitpay" | "duitnow_receipt">("hitpay");
  const [receiptRef, setReceiptRef] = useState("");
  const [receiptFileName, setReceiptFileName] = useState<string | null>(null);

  const { data: season } = useQuery({
    queryKey: ["league-season", seasonId],
    queryFn: async () => {
      const { data } = await supabase
        .from("league_seasons")
        .select("id, name, entry_fee_cents, max_teams, status, code_of_conduct_md")
        .eq("id", seasonId)
        .single();
      return data;
    },
  });

  const isFree = !season?.entry_fee_cents;
  const conduct = (season?.code_of_conduct_md?.trim() || DEFAULT_CONDUCT) as string;
  const showUpsell = tier === "free" || tier === "plus";

  async function handleSubmit() {
    if (!isFree && rail === "duitnow_receipt" && receiptRef.trim().length < 4) {
      return toast.error("Enter the DuitNow receipt reference");
    }
    setBusy(true);
    try {
      const ref =
        rail === "duitnow_receipt"
          ? [receiptRef.trim(), receiptFileName ? `file:${receiptFileName}` : null]
              .filter(Boolean)
              .join(" | ")
          : null;
      const res = await register({
        data: {
          season_id: seasonId,
          team_name: teamName.trim(),
          payment_method: isFree ? "free" : rail,
          ...(rail === "duitnow_receipt" && !isFree ? { payment_ref: ref } : {}),
        },
      });
      // The paid HitPay rail promises a redirect. Keep that promise here — the
      // registration is already safely stored as pending_payment, so a failure
      // to reach HitPay costs the captain a retry, never their place.
      if (!isFree && rail === "hitpay" && res.status !== "confirmed") {
        const checkout = await startCheckout({ data: { team_id: res.team_id } });
        if (checkout?.url) {
          window.location.href = checkout.url;
          return;
        }
        throw new Error("Could not start the payment. Your team is saved — try paying again.");
      }
      const msg =
        res.status === "confirmed"
          ? res.priority_slot
            ? "Elite priority slot — you're in!"
            : "You're in!"
          : "Submitted — pending organizer approval";
      toast.success(msg);
      navigate({ to: "/leagues/$leagueId", params: { leagueId } });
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
  if (!season) {
    return (
      <div className="min-h-screen grid place-items-center">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+1.25rem)]">
      <CompetitiveHero
        eyebrow="⚡ Join Season"
        title={season.name}
        subtitle="Three steps. Code of conduct. Then you're in the ladder."
        tone="gold"
        rightSlot={
          <button
            onClick={() =>
              step === 1
                ? goBackOr(() => navigate({ to: "/leagues/$leagueId", params: { leagueId } }))
                : setStep((step - 1) as 1 | 2)
            }
            aria-label="Back"
            className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-mist hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
          >
            <ArrowLeft className="size-4" />
          </button>
        }
      />

      {/* Progress */}
      <div className="px-4 mt-4 flex items-center gap-3">
        <div className="flex flex-1 gap-1.5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className={`h-1 flex-1 rounded-full ${n <= step ? "bg-gradient-to-r from-emerald-600 to-emerald-500" : "bg-white/10"}`}
            />
          ))}
        </div>
        <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-mist tabular-nums">
          {step}/3
        </div>
      </div>

      {tier === "elite" && (
        <div className="mx-4 mt-4 rounded-2xl border border-amber-400/40 bg-amber-500/10 p-3 text-amber-100 text-xs inline-flex items-center gap-2">
          <Crown className="size-4" /> Elite priority slot — your team auto-confirms.
        </div>
      )}

      {/* STEP 1: Roster */}
      {step === 1 && (
        <div className="px-4 mt-5 space-y-4">
          <div className="rounded-2xl border border-border bg-card/60 p-4">
            <div className="text-xs uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5">
              <Trophy className="size-4" /> Entry
            </div>
            <div className="mt-1 text-xl font-semibold tabular-nums">
              {isFree ? "Free" : `RM ${(season.entry_fee_cents / 100).toFixed(2)}`}
            </div>
            {!isFree && (
              <div className="mt-2">
                <MemberFeeDiscount feeCents={season.entry_fee_cents} />
              </div>
            )}
          </div>

          <label className="block">
            <span className="text-xs uppercase tracking-wider text-muted-foreground">
              Team name
            </span>
            <input
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="e.g. Subang Strikers"
              className="mt-2 w-full rounded-xl bg-background border border-border px-4 py-3 text-sm"
            />
          </label>

          {showUpsell && !isFree && (
            <Link
              to={"/membership" as never}
              className="block rounded-2xl border border-gold/40 bg-gradient-to-br from-gold/15 to-amber-500/5 p-4"
            >
              <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
                <DiamondIcon className="size-3" /> Member perks
              </div>
              <p className="text-sm text-pearl mt-1">
                Pro saves <b>10%</b> · Elite saves <b>25%</b> + priority slot + Featured badge.
              </p>
            </Link>
          )}

          <button
            onClick={() => {
              if (teamName.trim().length < 2) return toast.error("Team name required");
              setStep(2);
            }}
            className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-semibold"
          >
            Continue
          </button>
        </div>
      )}

      {/* STEP 2: Code of Conduct */}
      {step === 2 && (
        <div className="px-4 mt-5 space-y-4">
          <div className="rounded-2xl border border-border bg-card/60 p-4">
            <div className="text-xs uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5">
              <Shield className="size-4" /> Code of Conduct
            </div>
            <pre className="mt-3 whitespace-pre-wrap text-sm text-pearl/90 font-sans leading-relaxed">
              {conduct}
            </pre>
          </div>
          <label className="flex items-start gap-3 rounded-2xl border border-border bg-card/40 p-3">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-1 size-4 accent-primary"
            />
            <span className="text-sm">
              I agree on behalf of my team to follow this Code of Conduct.
            </span>
          </label>
          <button
            onClick={() => setStep(3)}
            disabled={!agreed}
            className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-semibold disabled:opacity-50"
          >
            Continue
          </button>
        </div>
      )}

      {/* STEP 3: Confirm + Payment */}
      {step === 3 && (
        <div className="px-4 mt-5 space-y-4">
          <div className="rounded-2xl border border-border bg-card/60 p-4 space-y-2">
            <Row label="Team" value={teamName} />
            <Row label="Season" value={season.name} />
            <Row
              label="Entry"
              value={isFree ? "Free" : `RM ${(season.entry_fee_cents / 100).toFixed(2)}`}
            />
            <Row label="Code of Conduct" value="Agreed" />
            {tier === "elite" && <Row label="Status" value="Auto-confirmed (Elite)" />}
          </div>

          {!isFree && (
            <>
              {!isFree && (
                <div className="rounded-2xl border border-border bg-card/40 p-3">
                  <MemberFeeDiscount feeCents={season.entry_fee_cents} />
                </div>
              )}
              {showUpsell && (
                <Link
                  to={"/membership" as never}
                  className="block rounded-2xl border border-gold/40 bg-gradient-to-br from-gold/15 to-amber-500/5 p-3 text-xs"
                >
                  <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-[0.22em] text-gold">
                    <DiamondIcon className="size-3" /> Save on entry
                  </span>
                  <p className="mt-1 text-pearl/90">
                    Pro saves 10% · Elite saves 25% + priority slot.
                  </p>
                </Link>
              )}
              <div className="space-y-3">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  Payment method
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRail("hitpay")}
                    className={`rounded-xl border p-3 text-sm text-left ${rail === "hitpay" ? "border-primary bg-primary/10" : "border-border bg-card/60"}`}
                  >
                    <div className="font-medium">HitPay</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      FPX / cards · instant
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRail("duitnow_receipt")}
                    className={`rounded-xl border p-3 text-sm text-left ${rail === "duitnow_receipt" ? "border-primary bg-primary/10" : "border-border bg-card/60"}`}
                  >
                    <div className="font-medium">DuitNow</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      Submit receipt · organizer approves
                    </div>
                  </button>
                </div>
                {rail === "duitnow_receipt" && (
                  <div className="space-y-2">
                    <label className="block">
                      <span className="text-xs uppercase tracking-wider text-muted-foreground">
                        Receipt reference
                      </span>
                      <input
                        value={receiptRef}
                        onChange={(e) => setReceiptRef(e.target.value)}
                        placeholder="DuitNow ref / transaction id"
                        className="mt-2 w-full rounded-xl bg-background border border-border px-4 py-3 text-sm"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs uppercase tracking-wider text-muted-foreground">
                        Receipt image (optional)
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setReceiptFileName(e.target.files?.[0]?.name ?? null)}
                        className="mt-2 w-full text-xs text-muted-foreground file:mr-3 file:rounded-full file:border-0 file:bg-primary/15 file:px-3 file:py-1.5 file:text-primary file:text-xs"
                      />
                      {receiptFileName && (
                        <span className="mt-1 inline-block text-[11px] text-emerald-glow">
                          Attached: {receiptFileName}
                        </span>
                      )}
                    </label>
                  </div>
                )}
                {rail === "hitpay" && (
                  <p className="text-[11px] text-muted-foreground">
                    You'll be redirected to HitPay after submitting.
                  </p>
                )}
              </div>
            </>
          )}

          <button
            onClick={handleSubmit}
            disabled={busy}
            className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
            {isFree || tier === "elite" ? "Register team" : "Submit registration"}
          </button>
        </div>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
