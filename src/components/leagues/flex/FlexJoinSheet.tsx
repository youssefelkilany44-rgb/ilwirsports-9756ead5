/**
 * FlexJoinSheet — 3-step Join: Division → Code of Conduct → Pay/Confirm.
 * Free seasons (entry_fee_cents = 0) join immediately via joinFlexDivision.
 * Paid seasons surface a HitPay CTA; the platform-flex HitPay order link is
 * provisioned in Batch 3b, so until then the CTA flags a clear pending state.
 */
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, X, ShieldCheck, CreditCard, Check, QrCode, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import {
  joinFlexDivision,
  listRepresentableClubs,
  startFlexEntryCheckout,
  startFlexManualEntry,
} from "@/lib/flex-leagues.functions";
import { useRealtimePaymentMethods, railAllowed } from "@/lib/use-realtime-payment-methods";
import { markFlexOrderState } from "@/lib/flex-order-state.functions";
import {
  getDuitnowQrPublicUrl,
  getReceiptUploadUrl,
  submitDuitNowProof,
} from "@/lib/orders.functions";
import { analyzeDuitNowReceipt } from "@/lib/duitnow-ocr.functions";
import { openWhatsAppChat } from "@/lib/external-open";
import { whatsappOrderInquiry } from "@/lib/store/order-contact";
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
  const [rail, setRail] = useState<"hitpay" | "duitnow_receipt" | "whatsapp">("hitpay");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const startFlexManual = useServerFn(startFlexManualEntry);
  const getUploadUrl = useServerFn(getReceiptUploadUrl);
  const submitProof = useServerFn(submitDuitNowProof);
  const analyzeReceipt = useServerFn(analyzeDuitNowReceipt);
  const getQr = useServerFn(getDuitnowQrPublicUrl);
  const paymentMethods = useRealtimePaymentMethods("flex_league");

  // Tiles are the intersection of the admin rail matrix and real readiness.
  // The WhatsApp tile also needs an owner-published number to be actionable.
  const allowedRails = useMemo(() => {
    const list: ("hitpay" | "duitnow_receipt" | "whatsapp")[] = [];
    if (railAllowed(paymentMethods, "flex_league", "hitpay")) list.push("hitpay");
    if (railAllowed(paymentMethods, "flex_league", "duitnow")) list.push("duitnow_receipt");
    const digits = paymentMethods.whatsappNumber?.replace(/\D/g, "") ?? "";
    if (digits.length >= 8 && railAllowed(paymentMethods, "flex_league", "whatsapp")) {
      list.push("whatsapp");
    }
    return list;
  }, [paymentMethods]);

  useEffect(() => {
    if (allowedRails.length === 0) return;
    if (!allowedRails.includes(rail)) setRail(allowedRails[0]);
  }, [allowedRails, rail]);

  const qr = useQuery({
    throwOnError: false, retry: false, meta: { errorToastHandledLocally: true },
    queryKey: ["duitnow-qr"],
    queryFn: () => getQr(),
    enabled: rail === "duitnow_receipt",
    staleTime: 0, refetchOnMount: "always", refetchOnWindowFocus: "always", refetchOnReconnect: "always",
    refetchInterval: false,
  });
  const currentQrUrl = paymentMethods.isOnline && qr.isSuccess && qr.fetchStatus === "idle" ? qr.data?.url : null;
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

  async function doJoin(method: "free" | "hitpay" | "duitnow_receipt" | "whatsapp") {
    if (method !== "free" && !allowedRails.includes(method)) {
      toast.error("Payments are paused — try again shortly.");
      return;
    }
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
      } catch (e: unknown) {
        toast.error("Couldn't start HitPay checkout", {
          description: e instanceof Error ? e.message : "",
        });
      } finally {
        setBusy(false);
      }
      return;
    }

    if (method === "whatsapp") {
      setBusy(true);
      try {
        // ONE server call: it creates the pending order + entitlement binding.
        // `startManualEntryCheckout` never returns a chat URL, so the chat is
        // built from the real store number and the order reference.
        const res = await startFlexManual({
          data: {
            season_id: season.id,
            division_code: divisionCode,
            rail: "whatsapp",
            conduct_version_hash: conductHash,
          },
        });
        const inquiry = whatsappOrderInquiry(paymentMethods.whatsappNumber, res?.order_id);
        if (inquiry) {
          openWhatsAppChat(inquiry, { context: "flex_entry" });
        } else {
          toast.info("Entry created — the organizer will contact you", {
            description: res?.order_id
              ? `Reference ${res.order_id.slice(0, 8).toUpperCase()}.`
              : undefined,
          });
        }
        toast.success("Joined — payment pending review", {
          description: "Spot held for 24 h. The organizer confirms your entry after payment.",
        });
        qc.invalidateQueries({ queryKey: ["flex-me-in-season", season.id] });
        qc.invalidateQueries({ queryKey: ["flex-standings", season.id] });
        qc.invalidateQueries({ queryKey: ["flex-division-players", season.id] });
        onClose();
      } catch (e: unknown) {
        toast.error("Couldn't start WhatsApp registration", {
          description: e instanceof Error ? e.message : "",
        });
      } finally {
        setBusy(false);
      }
      return;
    }

    if (method === "duitnow_receipt") {
      if (!receiptFile) {
        toast.error("Upload your DuitNow receipt first.");
        return;
      }
      setBusy(true);
      try {
        // ONE server call. The previous version also called `joinFn`, which
        // inserted a second entry for the same player and season.
        const res = await startFlexManual({
          data: {
            season_id: season.id,
            division_code: divisionCode,
            rail: "duitnow",
            conduct_version_hash: conductHash,
          },
        });
        const orderId = res?.order_id;
        if (!orderId) throw new Error("Entry was created without an order reference — retry.");

        const ext = (receiptFile.name.split(".").pop() || "jpg").toLowerCase();
        const { signedUrl, path } = await getUploadUrl({ data: { order_id: orderId, ext } });
        const put = await fetch(signedUrl, {
          method: "PUT",
          headers: { "Content-Type": receiptFile.type || "application/octet-stream" },
          body: receiptFile,
        });
        if (!put.ok) throw new Error("Receipt upload failed — try again.");

        const proof = await submitProof({ data: { order_id: orderId, receipt_path: path } });
        if (proof?.payment_id) {
          // Best-effort OCR; the receipt is already pending review without it.
          analyzeReceipt({ data: { payment_id: proof.payment_id } }).catch(() => {});
        }
        toast.success("Joined — payment pending review", {
          description: "Receipt received. Spot held for 24 h while the organizer verifies it.",
        });
        qc.invalidateQueries({ queryKey: ["flex-me-in-season", season.id] });
        qc.invalidateQueries({ queryKey: ["flex-standings", season.id] });
        qc.invalidateQueries({ queryKey: ["flex-division-players", season.id] });
        onClose();
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "";
        if (msg.includes("already_joined")) toast.error("You're already in this season.");
        else if (msg.includes(CONDUCT_REQUIRED_CODE))
          toast.error("Accept the current Code of Conduct to join.", {
            description: "The code was updated. Re-open the conduct step and accept it again.",
          });
        else if (msg.includes("division_not_found")) toast.error("Pick a different division.");
        else if (msg.includes("rail_not_allowed_for_domain") || msg.includes("rail_not_ready"))
          toast.error("DuitNow is unavailable right now", {
            description: "Pick another payment method or try again shortly.",
          });
        else toast.error("Couldn't join", { description: msg });
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      await joinFn({
        data: {
          season_id: season.id,
          division_code: divisionCode,
          club_id: clubId,
          payment_method: "free",
          conduct_version_hash: conductHash,
        },
      });
      toast.success("You're in", { description: `Welcome to ${leagueName}.` });
      qc.invalidateQueries({ queryKey: ["flex-me-in-season", season.id] });
      qc.invalidateQueries({ queryKey: ["flex-standings", season.id] });
      qc.invalidateQueries({ queryKey: ["flex-division-players", season.id] });
      onClose();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("already_joined")) toast.error("You're already in this season.");
      else if (msg.includes(CONDUCT_REQUIRED_CODE))
        toast.error("Accept the current Code of Conduct to join.", {
          description: "The code was updated. Re-open the conduct step and accept it again.",
        });
      else if (msg.includes("division_not_found")) toast.error("Pick a different division.");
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
                {isPlatformLeague && allowedRails.length === 1 && allowedRails.includes("hitpay") ? (
                  /* HitPay is the only ready rail right now; DuitNow QR is a method inside HitPay. */
                  <div className="rounded-xl border border-primary/40 bg-primary/[0.06] p-3">
                    <div className="font-semibold text-pearl flex items-center gap-1.5 text-sm">
                      <CreditCard className="size-4" /> HitPay secure checkout
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1.5 leading-relaxed">
                      HitPay is the only ready payment method for this platform league right now.
                      Pay with cards, FPX, e-wallets, or DuitNow QR inside the HitPay checkout. Your
                      spot is confirmed automatically the moment payment succeeds.
                    </p>
                  </div>
                ) : (
                  <>
                    {allowedRails.length === 0 ? (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-200">
                        {paymentMethods.isError ? (
                          <>
                            <p>Could not check payment options.</p>
                            <button
                              type="button"
                              className="mt-1 min-h-11 underline"
                              onClick={() => void paymentMethods.refetch()}
                            >
                              Retry payment options
                            </button>
                          </>
                        ) : paymentMethods.isLoading ? (
                          "Checking payment options…"
                        ) : (
                          "Payments are paused — try again shortly."
                        )}
                      </div>
                    ) : (
                      <div
                        className={`grid gap-2 ${
                          allowedRails.length > 1 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1"
                        }`}
                      >
                        {allowedRails.map((allowed) => {
                          const active = rail === allowed;
                          const meta =
                            allowed === "hitpay"
                              ? { label: "HitPay", sub: "Cards · FPX · e-wallets", Icon: CreditCard }
                              : allowed === "duitnow_receipt"
                                ? { label: "DuitNow", sub: "QR + receipt", Icon: QrCode }
                                : { label: "WhatsApp", sub: "Chat to pay", Icon: MessageCircle };
                          return (
                            <button
                              key={allowed}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setRail(allowed)}
                              className={`min-h-11 rounded-xl border p-2.5 text-left text-[12px] transition-colors motion-reduce:transition-none ${
                                active ? "border-primary bg-primary/10" : "border-border bg-card/60"
                              }`}
                            >
                              <div className="flex items-center gap-1 font-semibold text-pearl">
                                <meta.Icon className="size-3.5" />
                                {meta.label}
                              </div>
                              <div className="mt-0.5 text-[10px] text-muted-foreground">{meta.sub}</div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {rail === "duitnow_receipt" && (
                      <div className="mt-3 space-y-2">
                        <div className="rounded-xl border border-border bg-card/60 p-3 text-center">
                          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                            Scan to pay {priceLabel}
                          </p>
                          {currentQrUrl ? (
                            <img src={currentQrUrl} alt="DuitNow QR" className="mx-auto mt-2 w-40 rounded-lg bg-white p-2" />
                          ) : qr.isError || !paymentMethods.isOnline ? (
                            <p className="mt-2 text-sm text-muted-foreground" role="alert">
                              Payment QR is unavailable. We could not check the payment QR. Choose another method or <button type="button" className="underline" onClick={() => void qr.refetch()}>retry</button>.
                            </p>
                          ) : paymentMethods.isOnline && (qr.isFetching || qr.fetchStatus === "paused") ? (
                            <p className="mt-2 text-sm text-muted-foreground" role="status">Checking the payment QR…</p>
                          ) : (
                            <p className="mt-2 text-sm text-muted-foreground" role="alert">
                              Payment QR is unavailable. It is disabled or not configured. Choose another method or <button type="button" className="underline" onClick={() => void qr.refetch()}>retry</button>.
                            </p>
                          )}
                        </div>
                        <label
                          htmlFor="flex-receipt-upload"
                          className="block text-[10px] uppercase tracking-wider text-muted-foreground"
                        >
                          Upload your receipt
                        </label>
                        <input
                          id="flex-receipt-upload"
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/heic,image/heif"
                          onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                        />
                        <p className="text-[10px] text-muted-foreground">
                          Your spot is held for 24 h while the organizer verifies the receipt.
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
                    disabled={
                      busy || !conductHash || !allowedRails.includes(isPlatformLeague ? "hitpay" : rail)
                    }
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
                      : rail === "whatsapp"
                        ? "Send on WhatsApp"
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
