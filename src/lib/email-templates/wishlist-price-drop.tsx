/**
 * Wishlist: PRICE DROP alert. Fires when real price_cents decreases on a
 * wishlisted product or variant.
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
import { BRAND, styles as s } from "./_styles";
import type { TemplateEntry } from "./registry";

export interface WishlistPriceDropProps {
  productTitle: string;
  productUrl: string;
  oldPrice: string;
  newPrice: string;
  unsubscribeUrl: string;
}

const Email: React.FC<WishlistPriceDropProps> = ({
  productTitle,
  productUrl,
  oldPrice,
  newPrice,
  unsubscribeUrl,
}) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>
      {productTitle} just dropped to {newPrice}.
    </Preview>
    <Body style={s.body}>
      <Container style={s.container}>
        <Text style={s.eyebrow}>Price drop</Text>
        <Heading as="h1" style={s.h1}>
          {productTitle} — new price.
        </Heading>
        <Section style={s.card}>
          <Text style={s.metaRow}>Was</Text>
          <Text
            style={{
              ...s.metaValue,
              textDecoration: "line-through",
              color: "rgba(219,238,229,0.55)",
            }}
          >
            {oldPrice}
          </Text>
          <Text style={s.metaRow}>Now</Text>
          <Text style={{ ...s.metaValue, color: "#f7d774", fontSize: 22 }}>{newPrice}</Text>
        </Section>
        <Section style={{ marginTop: 24 }}>
          <Link href={productUrl} style={s.buttonPrimary}>
            Shop the drop
          </Link>
        </Section>
        <Text style={s.footer}>{BRAND.signature}</Text>
        <Text style={s.motto}>
          {BRAND.motto} · {BRAND.url}
        </Text>
        <Text style={s.footer}>
          <Link href={unsubscribeUrl} style={{ color: "rgba(180,200,190,0.6)" }}>
            Manage alerts or unsubscribe
          </Link>
        </Text>
      </Container>
    </Body>
  </Html>
);

export const template = {
  component: Email,
  subject: (d: Record<string, any>) =>
    `Price drop: ${d?.productTitle ?? "your saved item"} · ${d?.newPrice ?? ""}`.trim(),
  displayName: "Wishlist · Price drop",
  previewData: {
    productTitle: "ILWIR Match Jersey",
    productUrl: "https://ilwirsports.app/store/ilwir-match-jersey",
    oldPrice: "MYR 199.00",
    newPrice: "MYR 149.00",
    unsubscribeUrl: "https://ilwirsports.app/wishlist/manage?token=demo",
  },
} satisfies TemplateEntry;
