/**
 * FlexJoinSheet — 3-step Join: Division → Code of Conduct → Pay/Confirm.
 * Free seasons (entry_fee_cents = 0) join immediately via joinFlexDivision.
 * Paid seasons surface a HitPay CTA; the platform-flex HitPay order link is
 * provisioned in Batch 3b, so until then the CTA flags a clear pending state.
 */
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, X, ShieldCheck, CreditCard, Check } from "lucide-react";
import { toast } from "sonner";
import {
  joinFlexDivision,
  listRepresentableClubs,
  startFlexEntryCheckout,
} from "@/lib/flex-leagues.functions";
import { markFlexOrderState } from "@/lib/flex-order-state.functions";
import { HitPayEmbed } from "@/components/payments/HitPayEmbed";
import { MemberFeeDiscount } from "@/components/membership/MemberFeeDiscount";
import { CheckoutCommissionBreakdown } from "@/components/organizer/CheckoutCommissionBreakdown";
import { useMembership } from "@/hooks/use-membership";
import { applyLeagueMemberDiscount, leagueDiscountPct } from "@/lib/competition-pricing";
import {
  CONDUCT_REQUIRED_CODE,
  DEFAULT_CONDUCT_MARKDOWN,
  expectedConductHash,
} from "@/lib/league-conduct";

const DIV_BLURB: Record<string, string> = {
  E: "Elite — invite/seeded top division",
  A: "Advanced — competitive, plays often",
  B: "Intermediate — confident club player",
  C: "Casual — learning the ropes",
  V: "Veteran — masters / age bracket",
  smart_placement: "Let ILWIR place you based on your level",
};

type Season = {
  id: string;
  name: string;
  entry_fee_cents: number | null;
  currency: string | null;
  status: string | null;
  /** The organizer's own conduct text, when they wrote one. Null = the default
   *  code in `src/lib/league-conduct.ts`, which is also what the server hashes. */
  code_of_conduct_md?: string | null;
};
type Division = { id: string; code: string; name: string | null; sort: number };

export function FlexJoinSheet({
  season,
  divisions,
  leagueName,
  onClose,
  isPlatformLeague = true,
  commissionRateBps = null,
}: {
  season: Season;
  divisions: Division[];
  leagueName: string;
  onClose: () => void;
  /** ILWIR platform leagues (club_id is null) use HitPay ONLY. Club/community
   *  organizer leagues may also use a manual DuitNow-receipt rail. */
  isPlatformLeague?: boolean;
  /** Commission snapshot from the parent league. Hides itself on
   *  platform-organized comps (null / 0). */
  commissionRateBps?: number | null;
}) {
  const qc = useQueryClient();
  const joinFn = useServerFn(joinFlexDivision);
  const clubsFn = useServerFn(listRepresentableClubs);
  const startCheckout = useServerFn(startFlexEntryCheckout);
  const markOrder = useServerFn(markFlexOrderState);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [divisionCode, setDivisionCode] = useState<string>("smart_placement");
  // Null is Independent, and that is the default. Most of a ladder is
  // independent players; making a club the default would push people into
  // claiming one they do not really play for.
  const [clubId, setClubId] = useState<string | null>(null);

  // Clubs this player actually belongs to. An empty list is a real answer —
  // the picker then says Independent only, rather than showing an error.
  const myClubs = useQuery({
    queryKey: ["flex-representable-clubs"],
    queryFn: () => clubsFn({ data: {} }),
    staleTime: 60_000,
  });
  const [conductOk, setConductOk] = useState(false);
  const [busy, setBusy] = useState(false);
  // FR-040 (T031): the hash of the text this player is looking at. Recomputed
  // whenever the season's own text changes, so a stale tab cannot pass.
  const [conductHash, setConductHash] = useState<string>("");
  useEffect(() => {
    let live = true;
    expectedConductHash(season.code_of_conduct_md).then((h) => {
      if (live) setConductHash(h);
    });
    return () => {
      live = false;
    };
  }, [season.code_of_conduct_md]);
  // What the sheet actually shows. Displayed text and hashed text are the same
  // string — that is the whole point of the gate.
  const conductText = useMemo(
    () => (season.code_of_conduct_md?.trim() || DEFAULT_CONDUCT_MARKDOWN) as string,
    [season.code_of_conduct_md],
  );
  // Platform leagues: HitPay only. Non-platform: HitPay default, DuitNow optional.
  const [rail, setRail] = useState<"hitpay" | "duitnow_receipt">("hitpay");
  const [receiptRef, setReceiptRef] = useState("");
  const [embed, setEmbed] = useState<{
    url: string;
    id: string;
    mode: "sandbox" | "live";
    orderId: string;
  } | null>(null);

  const entry = season.entry_fee_cents ?? 0;
  const currency = (season.currency ?? "MYR").toUpperCase();
  const isPaid = entry > 0;
  // MEM-04: the same league perk table the server charges with. Only shown
  // once membership is resolved; the server re-resolves and is authoritative.
  const membership = useMembership();
  const memberPct =
    membership.isResolved && !membership.isError ? leagueDiscountPct(membership.tier) : 0;
  const chargedCents = applyLeagueMemberDiscount(entry, memberPct);
  const priceLabel = useMemo(
    () =>
      new Intl.NumberFormat("en-MY", {
        style: "currency",
        currency,
        maximumFractionDigits: 0,
      }).format(entry / 100),
    [entry, currency],
  );

  async function doJoin(method: "free" | "hitpay" | "duitnow_receipt") {
    if (method === "hitpay") {
      setBusy(true);
      try {
        const res = await startCheckout({
          data: {
            season_id: season.id,
            division_code: divisionCode,
            conduct_version_hash: conductHash,
          },
        });
        // Drop-in / embedded: render HitPay's iframe checkout INSIDE the sheet.
        if (res?.url && res?.payment_request_id && res?.order_id) {
          setEmbed({
            url: res.url,
            id: res.payment_request_id,
            mode: res.mode ?? "sandbox",
            orderId: res.order_id,
          });
          return;
        }
        toast.error("Couldn't start checkout");
      } catch (e: any) {
        toast.error("Couldn't start HitPay checkout", { description: e?.message ?? "" });
      } finally {
        setBusy(false);
      }
      return;
    }
    if (method === "duitnow_receipt" && receiptRef.trim().length < 4) {
      return toast.error("Enter the DuitNow receipt reference (min 4 chars).");
    }
    setBusy(true);
    try {
      await joinFn({
        data: {
          season_id: season.id,
          division_code: divisionCode,
          club_id: clubId,
          payment_method: method,
          conduct_version_hash: conductHash,
          ...(method === "duitnow_receipt" ? { payment_ref: receiptRef.trim() } : {}),
        },
      });
      toast.success(method === "free" ? "You're in" : "Joined — payment pending review", {
        description:
          method === "free"
            ? `Welcome to ${leagueName}.`
            : "Organizers will confirm your entry shortly.",
      });
      qc.invalidateQueries({ queryKey: ["flex-me-in-season", season.id] });
      qc.invalidateQueries({ queryKey: ["flex-standings", season.id] });
      qc.invalidateQueries({ queryKey: ["flex-division-players", season.id] });
      onClose();
    } catch (e: any) {
      const msg = e?.message ?? "";
      if (msg.includes("already_joined")) toast.error("You're already in this season.");
      else if (msg.includes(CONDUCT_REQUIRED_CODE))
        toast.error("Accept the current Code of Conduct to join.", {
          description: "The code was updated. Re-open the conduct step and accept it again.",
        });
      else if (msg.includes("division_not_found")) toast.error("Pick a different division.");
      else if (msg.includes("payment_ref_required"))
        toast.error("Enter the DuitNow receipt reference.");
      else toast.error("Couldn't join", { description: msg });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[var(--z-dialog,110)] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div
        className="relative w-full max-w-md overflow-y-auto rounded-t-3xl border border-border bg-card p-5 sm:rounded-3xl sm:max-h-[88vh]"
        style={{
          maxHeight: "calc(100dvh - env(safe-area-inset-bottom, 0px) - 12px)",
        }}
      >
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full border border-border text-mist"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-3">
          <p className="text-[10px] uppercase tracking-[0.28em] text-emerald-glow">
            Join the ladder
          </p>
          <h2 className="font-display text-lg font-bold text-pearl mt-0.5">{leagueName}</h2>
          <p className="text-[11px] text-mist mt-0.5">Season · {season.name}</p>
        </div>

        <StepDots step={step} />

        {step === 1 && (
          <>
            <p className="text-[11px] text-muted-foreground mb-2">
              Pick the division that matches your level. If you're not sure, pick smart placement
              and we'll seed you fairly.
            </p>
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {["smart_placement", ...divisions.map((d) => d.code)].map((code) => {
                const div = divisions.find((d) => d.code === code);
                const selected = divisionCode === code;
                return (
                  <button
                    key={code}
                    onClick={() => setDivisionCode(code)}
                    className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      selected
                        ? "border-primary bg-primary/10"
                        : "border-border bg-card/40 hover:border-primary/40"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-sm font-semibold">
                          {code === "smart_placement"
                            ? "Smart placement"
                            : (div?.name ?? `Division ${code}`)}
                        </div>
                        <div className="text-[10px] text-muted-foreground mt-0.5">
                          {DIV_BLURB[code] ?? code}
                        </div>
                      </div>
                      {selected && <Check className="size-4 text-primary" />}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 border-t border-border pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Representing
              </p>
              <p className="mt-0.5 mb-2 text-[11px] text-muted-foreground">
                {myClubs.data?.clubs.length
                  ? "Your results this season carry this club. It is fixed once you play your first match."
                  : "Join a club to represent one. Independent players compete on exactly the same terms."}
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setClubId(null)}
                  className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                    clubId === null
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card/40 hover:border-primary/40"
                  }`}
                >
                  Independent
                </button>
                {(myClubs.data?.clubs ?? []).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setClubId(c.id)}
                    className={`max-w-full truncate rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                      clubId === c.id
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-card/40 hover:border-primary/40"
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            <FooterRow>
              <PrimaryBtn onClick={() => setStep(2)}>Next</PrimaryBtn>
            </FooterRow>
          </>
        )}

        {step === 2 && (
          <>
            <div className="rounded-xl border border-emerald-glow/30 bg-emerald-glow/[0.06] p-3 mb-3">
              <div className="flex items-center gap-2 text-emerald-glow text-sm font-semibold">
                <ShieldCheck className="size-4" /> Code of Conduct
              </div>
              <p className="text-[11px] text-muted-foreground mt-1.5 leading-relaxed">
                ILWIR is built on brotherhood and fair play. By joining you agree to:
              </p>
              {/* The season's own text when the organizer wrote one, else the
                  default code. This is the exact string that gets hashed, so what
                  a player reads is what they accept. */}
              <div
                className="text-[11px] text-muted-foreground mt-1.5 space-y-1 leading-relaxed whitespace-pre-line"
                data-testid="flex-conduct-text"
              >
                {conductText}
              </div>
            </div>
            <label className="flex items-start gap-2 text-[12px] text-pearl cursor-pointer select-none">
              <input
                type="checkbox"
                checked={conductOk}
                onChange={(e) => setConductOk(e.target.checked)}
                className="mt-0.5 size-4 rounded border-border accent-emerald-glow"
              />
              <span>
                I agree to the Code of Conduct and understand that violations can lead to
                suspension.
              </span>
            </label>
            <FooterRow>
              <SecondaryBtn onClick={() => setStep(1)}>Back</SecondaryBtn>
              <PrimaryBtn disabled={!conductOk} onClick={() => setStep(3)}>
                Next
              </PrimaryBtn>
            </FooterRow>
          </>
        )}

        {step === 3 && embed && (
          <>
            <div className="mb-3 text-[11px] text-muted-foreground">
              Complete payment below — you stay inside ILWIR the whole time. We'll confirm your spot
              the moment payment succeeds.
            </div>
            <HitPayEmbed
              url={embed.url}
              paymentRequestId={embed.id}
              mode={embed.mode}
              onSuccess={() => {
                toast.success("Payment received — you're in!", {
                  description: `Welcome to ${leagueName}.`,
                });
                qc.invalidateQueries({ queryKey: ["flex-me-in-season", season.id] });
                qc.invalidateQueries({ queryKey: ["flex-standings", season.id] });
                qc.invalidateQueries({ queryKey: ["flex-division-players", season.id] });
                setEmbed(null);
                onClose();
              }}
              onClose={() => {
                // User closed the drop-in without paying — mark abandoned so
                // pending orders don't accumulate. Late-arriving webhook can
                // still flip it to paid (idempotent on the server).
                markOrder({ data: { order_id: embed.orderId, state: "abandoned" } }).catch(
                  () => {},
                );
                setEmbed(null);
              }}
              onError={(e: any) => {
                toast.error("Payment failed", { description: e?.message ?? "Try again." });
                markOrder({ data: { order_id: embed.orderId, state: "failed" } }).catch(() => {});
                setEmbed(null);
                setStep(2);
              }}
            />
            <FooterRow>
              <SecondaryBtn
                onClick={() => {
                  markOrder({ data: { order_id: embed.orderId, state: "abandoned" } }).catch(
                    () => {},
                  );
                  setEmbed(null);
                }}
              >
                Cancel
              </SecondaryBtn>
            </FooterRow>
          </>
        )}

        {step === 3 && !embed && (
          <>
            <div className="rounded-xl border border-border bg-background/60 p-3 mb-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Entry fee
                </span>
                <span className="font-display text-base font-bold text-pearl">
                  {isPaid ? priceLabel : "Free"}
                </span>
              </div>
              {isPaid && (
                <div className="mt-1.5" data-testid="flex-entry-discount-badge">
                  <MemberFeeDiscount feeCents={entry} />
                </div>
              )}
              {isPaid && chargedCents !== entry && (
                <div
                  className="mt-1.5 flex items-center justify-between"
                  data-testid="flex-entry-charged-amount"
                >
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    You pay
                  </span>
                  <span className="font-display text-sm font-bold text-emerald-glow">
                    {currency === "MYR" ? "RM" : currency} {(chargedCents / 100).toFixed(2)}
                  </span>
                </div>
              )}
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-[10px] text-muted-foreground">
                <Bullet>
                  Division · {divisionCode === "smart_placement" ? "Smart" : divisionCode}
                </Bullet>
                <Bullet>Season · {season.name}</Bullet>
              </div>
            </div>

            {isPaid ? (
              <>
                {isPlatformLeague ? (
                  /* PLATFORM LEAGUE → HitPay ONLY (DuitNow QR is a method inside HitPay). */
                  <div className="rounded-xl border border-primary/40 bg-primary/[0.06] p-3">
                    <div className="font-semibold text-pearl flex items-center gap-1.5 text-sm">
                      <CreditCard className="size-4" /> HitPay secure checkout
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1.5 leading-relaxed">
                      ILWIR platform leagues use HitPay only. Pay with cards, FPX, e-wallets, or
                      DuitNow QR — all inside the HitPay checkout. Your spot is confirmed
                      automatically the moment payment succeeds.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setRail("hitpay")}
                        className={`rounded-xl border p-2.5 text-[12px] text-left ${rail === "hitpay" ? "border-primary bg-primary/10" : "border-border bg-card/60"}`}
                      >
                        <div className="font-semibold text-pearl flex items-center gap-1">
                          <CreditCard className="size-3.5" />
                          HitPay
                        </div>
                        <div className="text-[10px] text-muted-foreground mt-0.5">
                          Cards · FPX · e-wallets · DuitNow QR
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRail("duitnow_receipt")}
                        className={`rounded-xl border p-2.5 text-[12px] text-left ${rail === "duitnow_receipt" ? "border-primary bg-primary/10" : "border-border bg-card/60"}`}
                      >
                        <div className="font-semibold text-pearl">DuitNow receipt</div>
                        <div className="text-[10px] text-muted-foreground mt-0.5">
                          Submit ref for review
                        </div>
                      </button>
                    </div>

                    {rail === "duitnow_receipt" && (
                      <div className="mt-3">
                        <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          DuitNow receipt reference
                        </label>
                        <input
                          value={receiptRef}
                          onChange={(e) => setReceiptRef(e.target.value)}
                          placeholder="e.g. DN24061900012345"
                          className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                        />
                        <p className="text-[10px] text-muted-foreground mt-1">
                          Keep your bank screenshot — organizers may ask to verify.
                        </p>
                      </div>
                    )}
                  </>
                )}

                <CheckoutCommissionBreakdown
                  amountCents={chargedCents}
                  commissionRateBps={commissionRateBps}
                  currency={currency === "MYR" ? "RM" : currency}
                />

                <FooterRow>
                  <SecondaryBtn onClick={() => setStep(2)}>Back</SecondaryBtn>
                  <PrimaryBtn
                    onClick={() => doJoin(isPlatformLeague ? "hitpay" : rail)}
                    // W4: no submit until the conduct hash the server checks is computed.
                    disabled={busy || !conductHash}
                    icon={
                      busy ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <CreditCard className="size-4" />
                      )
                    }
                  >
                    {isPlatformLeague || rail === "hitpay"
                      ? `Pay ${priceLabel}`
                      : `Submit ${priceLabel}`}
                  </PrimaryBtn>
                </FooterRow>
              </>
            ) : (
              <>
                <div className="rounded-xl border border-emerald-glow/30 bg-emerald-glow/[0.06] p-3 text-[11px] text-emerald-glow">
                  This season is free to enter. Tap Join to be added to the ladder.
                </div>
                <FooterRow>
                  <SecondaryBtn onClick={() => setStep(2)}>Back</SecondaryBtn>
                  <PrimaryBtn onClick={() => doJoin("free")} disabled={busy || !conductHash}>
                    {busy ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Check className="size-4" />
                    )}{" "}
                    Join
                  </PrimaryBtn>
                </FooterRow>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function StepDots({ step }: { step: 1 | 2 | 3 }) {
  return (
    <div className="flex items-center gap-2 mb-4">
      {[1, 2, 3].map((n) => (
        <div
          key={n}
          className={`h-1.5 flex-1 rounded-full ${n <= step ? "bg-primary" : "bg-border/60"}`}
        />
      ))}
    </div>
  );
}
function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1">
      <span className="size-1 rounded-full bg-muted-foreground/60" />
      {children}
    </div>
  );
}
function FooterRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-5 -mb-5 mt-4 border-t border-border bg-card/95 px-5 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-md flex items-center justify-end gap-2">
      {children}
    </div>
  );
}
function PrimaryBtn({
  children,
  onClick,
  disabled,
  icon,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  icon?: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center justify-center gap-1.5 rounded-full bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold disabled:opacity-50"
    >
      {icon}
      {children}
    </button>
  );
}
function SecondaryBtn({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center justify-center rounded-full border border-border px-4 py-2 text-sm font-medium text-muted-foreground"
    >
      {children}
    </button>
  );
}
