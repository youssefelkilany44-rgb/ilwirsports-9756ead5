/**
 * Order receipt email — sent after a paid order (guest or member).
 * Includes a magic link so guests can log in and track the order.
 */
import * as React from "react";
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Section,
  Text,
} from "@react-email/components";
import { Preview } from "./_preheader";
import { BRAND, styles as s, deepLink } from "./_styles";
import type { TemplateEntry } from "./registry";
import type { FreeClaimRewardEmail } from "@/lib/store/free-reward-receipt-presentation";
import type { RewardShowcase } from "@/lib/store/reward-showcase.server";

export interface OrderReceiptProps {
  orderId: string;
  totalFormatted?: string;
  currency?: string;
  itemsSummary?: string;
  shippingName?: string;
  magicLink?: string;
  isGuest?: boolean;
  subtotalFormatted?: string;
  discountFormatted?: string;
  shippingFormatted?: string;
  taxFormatted?: string;
  /** True when the order contains a digital_download line (T023). */
  hasDigitalItems?: boolean;
  /**
   * Phase E — true when some line in the order actually ships
   * (`orderNeedsShipping` over the persisted quote lines). Only then may this
   * email promise shipping and tracking. Defaults to `true` so a legacy caller
   * that has not been updated keeps its old copy rather than silently telling a
   * jersey buyer there is nothing to ship.
   */
  needsShipping?: boolean;
  /**
   * Phase E Task 3 (fix round 1) — whether this guest actually HAS an ILWIR
   * account. The paid guest path creates or links one, so it defaults to
   * `true` and that email renders exactly as before. A FREE guest claim creates
   * no auth user and its entitlement has no `user_id`, so the library is empty
   * for them: pass `false` and the email offers the token receipt link — the
   * one place their file actually is — instead of an account it never made.
   * Ignored for members.
   */
  accountCreated?: boolean;
  freeClaim?: boolean;
  freeClaimReward?: FreeClaimRewardEmail;
  /**
   * Owner decision 2026-12-05: the reward code is shown WITH the paid
   * catalog — recently updated paid products with photos in gold framing.
   * Power-ups appear as a text mention only, never with photos.
   */
  freeClaimRewardShowcase?: RewardShowcase;
}

const OrderReceipt: React.FC<OrderReceiptProps> = ({
  orderId,
  totalFormatted = "—",
  currency = "MYR",
  itemsSummary = "Your ILWIR order",
  shippingName = "there",
  magicLink,
  isGuest = false,
  subtotalFormatted,
  discountFormatted,
  shippingFormatted,
  taxFormatted,
  hasDigitalItems = false,
  needsShipping = true,
  accountCreated = true,
  freeClaim = false,
  freeClaimReward,
  freeClaimRewardShowcase,
}) => {
  const shortRef = orderId.slice(0, 8).toUpperCase();
  const reward = freeClaim && !isGuest && freeClaimReward &&
    (freeClaimReward.percent===5||freeClaimReward.percent===10) &&
    /^ILWIR-[2-9A-HJ-KM-NP-Z]{6}$/.test(freeClaimReward.code) &&
    Number.isFinite(Date.parse(freeClaimReward.expires_at)) ? freeClaimReward : undefined;
  const rewardExpiry = reward ? new Intl.DateTimeFormat("en-MY",{timeZone:"Asia/Kuala_Lumpur",dateStyle:"medium",timeStyle:"short"}).format(new Date(reward.expires_at))+" MYT" : "";
  // A guest with no account has no library and nothing to sign in to.
  const guestWithoutAccount = isGuest && !accountCreated;
  const curUpper = (currency || "MYR").toUpperCase();
  const displayTotal =
    totalFormatted !== "—" && totalFormatted.includes(curUpper)
      ? totalFormatted
      : totalFormatted !== "—"
        ? `${curUpper} ${totalFormatted}`
        : "—";

  return (
    <Html lang="en" dir="ltr">
      <Head>
        {/* Email-safe CSS only (no JS): a slow sheen on the gold hairline.
            Clients without keyframe support show the static gradient. */}
        <style>{"@keyframes ilwir-sheen{0%{background-position:200% 0}100%{background-position:-200% 0}}"}</style>
      </Head>
      <Preview>
        Bismillah — order {shortRef} confirmed · {displayTotal}
      </Preview>
      <Body style={s.body}>
        <Container style={s.container}>
          <Text style={{ ...s.brandRow, textAlign: "center", fontSize: 13, letterSpacing: "0.42em", margin: "0 0 6px" }}>ILWIR</Text>
          <Text style={{ ...s.motto, margin: "0 0 26px" }}>Sports</Text>
          <Text style={s.eyebrow}>{freeClaim?"Free claim confirmed":"Order confirmed"}</Text>
          <Heading as="h1" style={s.h1}>
            Alhamdulillah, {shippingName}.
          </Heading>
          {/*
            Phase E: only an order with a shipping line may promise shipping and
            tracking. A digital-only receipt said "We'll ship it soon" about a
            PDF, which is simply untrue.
          */}
          <Text style={s.text}>
            Your ILWIR order <b style={{ color: "#d4af37" }}>#{shortRef}</b> is in.{" "}
            {needsShipping
              ? "We'll ship it soon and email you tracking as soon as it moves."
              : hasDigitalItems && guestWithoutAccount
                ? "Your download is ready on your receipt — nothing to ship."
                : hasDigitalItems
                ? "Your download is ready in your library — nothing to ship."
                : // An account unlock (Power-Up) has no file and no parcel.
                  "It's applied to your ILWIR account — nothing to ship."}
          </Text>

          <Section style={s.card}>
            <Text style={s.eyebrow}>Summary</Text>
            <Text style={s.text}>{itemsSummary}</Text>
            {subtotalFormatted ? (
              <Text style={s.text}>Subtotal · {subtotalFormatted}</Text>
            ) : null}
            {discountFormatted ? (
              <Text style={s.text}>Discount · {discountFormatted}</Text>
            ) : null}
            {/* A digital-only order has no shipping money row to show. */}
            {needsShipping && shippingFormatted ? (
              <Text style={s.text}>Shipping · {shippingFormatted}</Text>
            ) : null}
            {taxFormatted ? (
              <Text style={s.text}>Tax / SST · {taxFormatted}</Text>
            ) : null}
            <Text style={s.emphasis}>
              Total · {displayTotal}
            </Text>
            {freeClaim && <Text style={s.text}>No payment was charged.</Text>}
          </Section>

          {guestWithoutAccount ? (
            // Free guest claim: the token receipt is the ONLY way to the file.
            <Section style={{ marginTop: 24 }}>
              {magicLink ? (
                <>
                  <Text style={s.text}>
                    {hasDigitalItems
                      ? "Your file is listed on your secure receipt. Tap the button below to open it — no password and no account needed."
                      : "Your secure receipt has the full details of this order. Tap the button below to open it."}
                  </Text>
                  <Link href={magicLink} style={s.buttonPrimary}>
                    {hasDigitalItems ? "Open your receipt to download" : "Open your receipt"}
                  </Link>
                </>
              ) : (
                <Text style={s.text}>
                  This email does not include a secure receipt link. Reply to this email or contact
                  ILWIR support with order #{shortRef} and we will send it to you.
                </Text>
              )}
            </Section>
          ) : hasDigitalItems ? (
            <Section style={{ marginTop: 24 }}>
              <Text style={s.text}>
                Your order includes a digital download — it is waiting in your library, no
                shipping needed.
              </Text>
              <Link href={deepLink("/library")} style={s.buttonPrimary}>
                Open my library
              </Link>
            </Section>
          ) : null}

          {guestWithoutAccount ? null : isGuest && magicLink ? (
            <Section style={{ marginTop: 24 }}>
              <Text style={s.text}>
                We've set up an ILWIR account for you so you can track this order. Tap the button
                below — no password required.
              </Text>
              <Link href={magicLink} style={s.buttonPrimary}>
                Track my order
              </Link>
            </Section>
          ) : isGuest ? (
            <Section style={{ marginTop: 24 }}>
              <Text style={s.text}>
                Your payment is confirmed. This receipt does not include a secure order link. Sign
                in to ILWIR using the email you used at checkout. If your order is not listed,
                contact ILWIR support.
              </Text>
            </Section>
          ) : (
            <Section style={{ marginTop: 24 }}>
              <Link href={deepLink("/orders")} style={s.buttonPrimary}>
                View order
              </Link>
            </Section>
          )}

          {reward && <Section style={{...s.card,marginTop:24}}>
            <Text style={s.eyebrow}>Your account reward</Text>
            <Text style={{ ...s.h1, fontSize: 24, margin: "0 0 14px" }}>{reward.percent}% off your first eligible paid purchase</Text>
            <Text style={{ margin: "0 0 14px", padding: "14px 16px", border: "1px dashed rgba(212,175,55,0.6)", color: "#f0d78c", fontFamily: "Menlo, Consolas, monospace", fontSize: 15, letterSpacing: "0.06em", textAlign: "center", wordBreak: "break-all" }}>{reward.code}</Text>
            <Text style={s.text}>Expires {rewardExpiry}. One account-bound redemption; eligible items, combination rules and final savings are checked at checkout.</Text>
            <Link href={deepLink("/library")} style={s.buttonPrimary}>View my reward</Link>
            {freeClaimRewardShowcase && (freeClaimRewardShowcase.featured.length > 0 || freeClaimRewardShowcase.powerUpNames.length > 0) && (
              <Section style={{ margin: "22px 0 0", padding: 0 }}>
                <Hr style={{ height: 2, border: "none", margin: "0 0 18px", background: "linear-gradient(90deg,#050505,#f0d78c,#d4af37,#f0d78c,#050505)", backgroundSize: "200% 100%", animation: "ilwir-sheen 6s linear infinite" }} />
                {freeClaimRewardShowcase.featured.length > 0 && (
                  <>
                    <Text style={{ ...s.eyebrow, margin: "0 0 12px" }}>Use it on the latest drop</Text>
                    {freeClaimRewardShowcase.featured.map((item) => (
                      <Link key={item.slug} href={deepLink(`/product/${item.slug}`)} style={{ textDecoration: "none" }}>
                        <Img src={item.imageUrl} alt={item.alt} width="496" style={{ display: "block", width: "100%", maxWidth: 496, height: "auto", border: "1px solid rgba(212,175,55,0.55)", borderRadius: 4, margin: "0 0 6px" }} />
                        <Text style={{ fontFamily: 'Georgia, "Times New Roman", serif', fontSize: 17, color: "#faf5e6", margin: "0 0 16px" }}>{item.name}</Text>
                      </Link>
                    ))}
                  </>
                )}
                {freeClaimRewardShowcase.powerUpNames.length > 0 && (
                  <Text style={{ ...s.text, margin: 0 }}>Your code also applies to XP power-ups: {freeClaimRewardShowcase.powerUpNames.join(", ")}.</Text>
                )}
              </Section>
            )}
          </Section>}
          <Text style={s.footer}>{BRAND.signature}</Text>
          <Text style={s.motto}>
            {BRAND.motto} · {BRAND.url}
          </Text>
        </Container>
      </Body>
    </Html>
  );
};

export const template = {
  component: OrderReceipt,
  subject: (d: Record<string, any>) =>
    `ILWIR order #${String(d?.orderId ?? "")
      .slice(0, 8)
      .toUpperCase()} confirmed`,
  displayName: "Order receipt",
  previewData: {
    orderId: "00000000-0000-0000-0000-000000000000",
    totalFormatted: "129.00",
    currency: "MYR",
    itemsSummary: "ILWIR Home Kit × 1",
    shippingName: "Yusuf",
    isGuest: true,
    magicLink: "https://ilwirsports.app/auth/callback",
    subtotalFormatted: "MYR 129.00",
    discountFormatted: "-MYR 10.00",
    shippingFormatted: "MYR 10.00",
    taxFormatted: "MYR 6.00",
  },
} satisfies TemplateEntry;

export default OrderReceipt;
