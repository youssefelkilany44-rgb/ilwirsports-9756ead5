/**
 * Post-delivery / post-claim product review invitation email.
 * Deep-links directly to `/orders?order=<id>&review=<productId>` and notes the
 * real +10 XP rating-neutral reward on first verified review per product.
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

export interface ProductReviewRequestProps {
  orderId: string;
  productId: string;
  productTitle: string;
  productSlug?: string | null;
  customerName?: string;
  isFreeClaim?: boolean;
}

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
}) => {
  const shortRef = orderId.slice(0, 8).toUpperCase();
  const reviewHref = deepLink(
    `/orders?order=${encodeURIComponent(orderId)}&review=${encodeURIComponent(productId)}`,
  );
  const productHref = productSlug
    ? deepLink(`/product/${encodeURIComponent(productSlug)}?review=1`)
    : reviewHref;

  return (
    <Html>
      <Head />
      <Preview>Share your honest review of {productTitle} (+10 XP)</Preview>
      <Body style={s.body}>
        <Container style={s.container}>
          <Text style={s.eyebrow}>{BRAND.name} · VERIFIED REVIEW</Text>
          <Heading style={s.h1}>How was {productTitle}?</Heading>
          <Text style={s.text}>
            Salam {customerName}, thank you for {isFreeClaim ? "claiming" : "ordering"}{" "}
            <strong>{productTitle}</strong> (Order #{shortRef}).
          </Text>
          <Text style={s.text}>
            Your honest feedback helps fellow ILWIR members choose with confidence — and your first
            verified review for this product automatically awards <strong>+10 XP</strong> regardless
            of star rating.
          </Text>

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
  subject: (data) => `How was ${String(data.productTitle ?? "your ILWIR item")}? (+10 XP)`,
  displayName: "Product review request",
  previewData: {
    orderId: "c3d12a6c-0000-0000-0000-000000000000",
    productId: "00000000-0000-0000-0000-000000000001",
    productTitle: "25 Qur'anic Duas for Kids — Easy to Master",
    productSlug: "25-quranic-duas-for-kids",
    customerName: "Yusuf",
    isFreeClaim: true,
  },
};
