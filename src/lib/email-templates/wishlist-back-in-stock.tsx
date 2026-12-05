/**
 * Wishlist: BACK IN STOCK alert. Fires when a wishlisted variant transitions
 * from stock=0 to stock>0.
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

export interface WishlistBackInStockProps {
  productTitle: string;
  productUrl: string;
  newPrice?: string;
  unsubscribeUrl: string;
}

const Email: React.FC<WishlistBackInStockProps> = ({
  productTitle,
  productUrl,
  newPrice,
  unsubscribeUrl,
}) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{productTitle} is back in stock — move quick.</Preview>
    <Body style={s.body}>
      <Container style={s.container}>
        <Text style={s.eyebrow}>Back in stock</Text>
        <Heading as="h1" style={s.h1}>
          {productTitle} is back.
        </Heading>
        <Text style={s.text}>
          You saved this one — and it just returned to stock. Ready when you are.
        </Text>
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
  subject: (d: Record<string, any>) => `Back in stock: ${d?.productTitle ?? "your saved item"}`,
  displayName: "Wishlist · Back in stock",
  previewData: {
    productTitle: "ILWIR Match Jersey",
    productUrl: "https://ilwirsports.app/store/ilwir-match-jersey",
    newPrice: "MYR 149.00",
    unsubscribeUrl: "https://ilwirsports.app/wishlist/manage?token=demo",
  },
} satisfies TemplateEntry;
