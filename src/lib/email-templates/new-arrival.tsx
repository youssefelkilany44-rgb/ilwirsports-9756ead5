/**
 * Spec 019 FR-019-09 / T206 — the one-time store launch announcement.
 *
 * Copy for a product-publish marketing email. The current `store_launch`
 * notification suppresses generic email fallback until it uses the compliant
 * marketing dispatcher; this template does not enforce email consent itself.
 */
import * as React from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Link,
  Section,
  Text,
} from "@react-email/components";
import { Preview } from "./_preheader";
import { styles as s } from "./_styles";
import type { TemplateEntry } from "./registry";

export interface NewArrivalProps {
  productTitle: string;
  productUrl: string;
  productSummary?: string;
  unsubscribeUrl: string;
}

const Email: React.FC<NewArrivalProps> = ({
  productTitle,
  productUrl,
  productSummary,
  unsubscribeUrl,
}) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>New in the ILWIR store: {productTitle}</Preview>
    <Body style={s.body}>
      <Container style={s.container}>
        <Text style={s.eyebrow}>New arrival</Text>
        <Heading as="h1" style={s.h1}>
          {productTitle} just landed.
        </Heading>
        <Text style={s.text}>
          {productSummary || "Fresh in the ILWIR Sports store — built on the five ILWIR pillars."}
        </Text>
        <Section style={{ marginTop: "20px" }}>
          <Button href={productUrl} style={s.buttonPrimary}>
            View it in the store
          </Button>
        </Section>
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
  subject: (d: Record<string, any>) => `New in the ILWIR store: ${d?.productTitle ?? "new arrival"}`,
  displayName: "Store · New arrival",
  previewData: {
    productTitle: "ILWIR Home Kit",
    productUrl: "https://ilwirsports.app/product/ilwir-home-kit",
    productSummary: "The match-day kit, in sizes XS–6XL.",
    unsubscribeUrl: "https://ilwirsports.app/settings/notifications",
  },
} satisfies TemplateEntry;
