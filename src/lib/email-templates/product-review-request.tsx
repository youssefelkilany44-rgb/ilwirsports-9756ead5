/**
 * Post-delivery / post-claim product review invitation email (R2, owner spec
 * 2026-12-06): premium, product-generic framing with a tappable star row.
 *
 * - Each star deep-links to `/orders?order=<id>&review=<productId>&rating=N`;
 *   the page PRESELECTS that rating and the review is only created by the
 *   in-page submit (submitProductReview POST). No AMP forms: a GET link never
 *   creates a review.
 * - Incentive copy: the real +10 XP rating-neutral reward on the first
 *   verified review per product, PLUS the recipient's existing unused
 *   free-reward code (commerce_free_reward_grants, the 14-day reminder
 *   mechanic) when they still have one. No new discount mechanic.
 * - Product-generic: one template for every physical and digital product,
 *   with a "Popular right now" rail fed by the reward showcase query.
 */
import * as React from "react";
import {
  Body,
  Container,
  Head,
  Heading,
  Html,
  Link,
  Section,
  Text,
} from "@react-email/components";
import { Preview } from "./_preheader";
import { BRAND, styles as s, deepLink } from "./_styles";
import type { TemplateEntry } from "./registry";

export interface ProductReviewRewardProps {
  percent: number;
  code: string;
  expiresAt: string;
}

export interface ProductReviewTopProduct {
  name: string;
  slug: string;
}

export interface ProductReviewRequestProps {
  orderId: string;
  productId: string;
  productTitle: string;
  productSlug?: string | null;
  customerName?: string;
  isFreeClaim?: boolean;
  /** Digital/free fulfilment: the "now that you've tried it" copy branch. */
  isDigital?: boolean;
  /** Existing unused free-reward grant; null when the recipient has none. */
  reward?: ProductReviewRewardProps | null;
  /** "Popular right now" rail; empty array hides the rail. */
  topProducts?: ProductReviewTopProduct[];
}

const GOLD = "#d4af37";

const STAR_STYLE: React.CSSProperties = {
  display: "inline-block",
  fontSize: "34px",
  lineHeight: "40px",
  color: "#f59e0b",
  textDecoration: "none",
  padding: "0 7px",
};

const CTA_STYLE: React.CSSProperties = {
  display: "inline-block",
  backgroundColor: "#f59e0b",
  color: "#090d0e",
  fontWeight: 700,
  fontSize: "14px",
  padding: "12px 22px",
  borderRadius: "9999px",
  textDecoration: "none",
};

const ProductReviewRequest: React.FC<ProductReviewRequestProps> = ({
  orderId,
  productId,
  productTitle,
  productSlug,
  customerName = "there",
  isFreeClaim = false,
  isDigital = false,
  reward = null,
  topProducts = [],
}) => {
  const shortRef = orderId.slice(0, 8).toUpperCase();
  const baseHref = `/orders?order=${encodeURIComponent(orderId)}&review=${encodeURIComponent(productId)}`;
  const starHref = (n: number) => deepLink(`${baseHref}&rating=${n}`);
  const reviewHref = deepLink(baseHref);
  const productHref = productSlug
    ? deepLink(`/product/${encodeURIComponent(productSlug)}?review=1`)
    : reviewHref;
  const timingLine = isDigital || isFreeClaim
    ? "now that you've had a chance to try it"
    : "now that it has been delivered";
  const rewardExpiry = reward
    ? new Date(reward.expiresAt).toLocaleDateString("en-MY", {
        day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur",
      })
    : null;

  return (
    <Html>
      <Head />
      <Preview>Tap a star to rate your order (+10 XP)</Preview>
      <Body style={s.body}>
        <Container style={s.container}>
          <Text style={s.eyebrow}>{BRAND.name} · VERIFIED REVIEW</Text>
          <Heading style={s.h1}>How was your order?</Heading>
          <Text style={s.text}>
            Salam {customerName}, thank you for {isFreeClaim ? "claiming" : "ordering"}{" "}
            <strong>{productTitle}</strong> (Order #{shortRef}) — {timingLine}, your honest
            rating helps fellow ILWIR members choose with confidence.
          </Text>

          <Section style={{ textAlign: "center", marginTop: "8px" }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Link key={n} href={starHref(n)} style={STAR_STYLE}>
                ★
              </Link>
            ))}
            <Text style={{ ...s.text, fontSize: "13px", color: "#94a3b8", marginTop: "6px" }}>
              Tap a star — your review opens with that rating preselected, then add a comment
              and submit. Your first verified review for this product automatically awards{" "}
              <strong>+10 XP</strong> regardless of star rating, and it appears on the product
              page right away.
            </Text>
          </Section>

          {reward ? (
            <Section
              style={{
                marginTop: "22px",
                padding: "16px",
                border: `1px dashed ${GOLD}`,
                borderRadius: "6px",
              }}
            >
              <Text
                style={{
                  ...s.text,
                  fontSize: "11px",
                  letterSpacing: "0.22em",
                  color: GOLD,
                  fontWeight: 700,
                  textTransform: "uppercase",
                  marginBottom: "6px",
                }}
              >
                Your reward is still waiting
              </Text>
              <Text style={s.text}>
                Your personal <strong>{reward.percent}%</strong> code for your first paid
                purchase is still unused:
              </Text>
              <Text
                style={{
                  ...s.text,
                  textAlign: "center",
                  fontFamily: "Menlo,Consolas,monospace",
                  fontSize: "15px",
                  letterSpacing: "0.06em",
                  color: "#f0d78c",
                }}
              >
                {reward.code}
              </Text>
              <Text style={{ ...s.text, fontSize: "13px", color: "#94a3b8" }}>
                Enter it in the reward box at checkout. Valid until {rewardExpiry}. First paid
                order only.
              </Text>
            </Section>
          ) : null}

          {topProducts.length > 0 ? (
            <Section style={{ marginTop: "22px" }}>
              <Text
                style={{
                  ...s.text,
                  fontSize: "11px",
                  letterSpacing: "0.22em",
                  color: GOLD,
                  fontWeight: 700,
                  textTransform: "uppercase",
                  marginBottom: "6px",
                }}
              >
                Popular right now
              </Text>
              {topProducts.map((p) => (
                <Text key={p.slug} style={{ ...s.text, marginBottom: "4px" }}>
                  <Link
                    href={deepLink(`/product/${encodeURIComponent(p.slug)}`)}
                    style={{ color: "#34d399", textDecoration: "underline" }}
                  >
                    {p.name}
                  </Link>
                </Text>
              ))}
            </Section>
          ) : null}

          <Section style={{ marginTop: "20px" }}>
            <Link href={reviewHref} style={CTA_STYLE}>
              Leave a review · +10 XP
            </Link>
            <Text style={{ ...s.text, fontSize: "13px", color: "#94a3b8", marginTop: "12px" }}>
              Prefer reviewing on the product page?{" "}
              <Link href={productHref} style={{ color: "#34d399", textDecoration: "underline" }}>
                Open {productTitle}
              </Link>
              .
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
};

export const template: TemplateEntry = {
  component: ProductReviewRequest,
  subject: () => "How was your ILWIR order? (+10 XP)",
  displayName: "Product review request",
  previewData: {
    orderId: "c3d12a6c-0000-0000-0000-000000000000",
    productId: "00000000-0000-0000-0000-000000000001",
    productTitle: "25 Qur'anic Duas for Kids — Easy to Master",
    productSlug: "25-quranic-duas-for-kids",
    customerName: "Yusuf",
    isFreeClaim: true,
    isDigital: true,
    reward: {
      percent: 10,
      code: "ILWIR-ABC234",
      expiresAt: "2026-12-20T00:00:00.000Z",
    },
    topProducts: [
      { name: "Obsidian Energy — Match-Day Boost", slug: "obsidian-energy" },
      { name: "Momentum 2x XP", slug: "momentum-2x-xp" },
    ],
  },
};
