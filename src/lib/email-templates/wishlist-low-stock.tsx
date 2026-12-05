/**
 * Wishlist: LOW STOCK alert. Fires when real stock crosses below 10 (and
 * stays above 0) on a wishlisted variant.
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

export interface WishlistLowStockProps {
  productTitle: string;
  productUrl: string;
  stockLeft: number;
  newPrice?: string;
  unsubscribeUrl: string;
}

const Email: React.FC<WishlistLowStockProps> = ({
  productTitle,
  productUrl,
  stockLeft,
  newPrice,
  unsubscribeUrl,
}) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{`Only ${stockLeft} left of ${productTitle}.`}</Preview>
    <Body style={s.body}>
      <Container style={s.container}>
        <Text style={s.eyebrow}>Running low</Text>
        <Heading as="h1" style={s.h1}>
          Only {stockLeft} left of {productTitle}.
        </Heading>
        <Text style={s.text}>You saved this. It's nearly gone — grab it before it goes.</Text>
        {newPrice ? (
          <Section style={s.card}>
            <Text style={s.metaRow}>Price</Text>
            <Text style={s.metaValue}>{newPrice}</Text>
          </Section>
        ) : null}
        <Section style={{ marginTop: 24 }}>
          <Link href={productUrl} style={s.buttonPrimary}>
            Shop now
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
    `Only ${d?.stockLeft ?? "a few"} left: ${d?.productTitle ?? "your saved item"}`,
  displayName: "Wishlist · Low stock",
  previewData: {
    productTitle: "ILWIR Match Jersey",
    productUrl: "https://ilwirsports.app/store/ilwir-match-jersey",
    stockLeft: 3,
    newPrice: "MYR 149.00",
    unsubscribeUrl: "https://ilwirsports.app/wishlist/manage?token=demo",
  },
} satisfies TemplateEntry;
