/**
 * Host email for collecting session reviews. It holds a WhatsApp-ready message
 * the host can paste into the group, the plain review link, and one button to
 * the review page. Every line comes from src/lib/session-review/copy.ts.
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

export interface SessionReviewHostProps {
  sessionTitle?: string;
  headline?: string;
  intro?: string;
  reviewUrl?: string;
  whatsappText?: string;
}

const shareBox = {
  backgroundColor: "#031a13",
  border: "1px solid rgba(16,185,129,0.25)",
  borderRadius: "14px",
  padding: "14px 16px",
  margin: "8px 0 18px",
} as const;

const SessionReviewHost: React.FC<SessionReviewHostProps> = ({
  sessionTitle = "Your session",
  headline = "Send the review link to your players",
  intro = "",
  reviewUrl = `${BRAND.url}/sessions`,
  whatsappText = "",
}) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{headline}</Preview>
    <Body style={s.body}>
      <Container style={s.container}>
        <Text style={s.brandRow}>{BRAND.name}</Text>
        <Section style={s.card}>
          <Text style={s.eyebrow}>Host: collect reviews</Text>
          <Heading style={s.h1}>{headline}</Heading>
          <Text style={s.metaValue}>{sessionTitle}</Text>
          {intro ? <Text style={s.emphasis}>{intro}</Text> : null}
          {whatsappText ? (
            <Section style={shareBox}>
              <Text style={s.metaRow}>Message for your players</Text>
              <Text style={s.text}>{whatsappText}</Text>
            </Section>
          ) : null}
          <Text style={s.metaRow}>Review link</Text>
          <Text style={s.text}>
            <Link href={reviewUrl} style={{ color: "#f0d78c" }}>
              {reviewUrl}
            </Link>
          </Text>
          <Section style={{ textAlign: "center", margin: "26px 0 6px" }}>
            <Link href={reviewUrl} style={s.buttonPrimary}>
              Open the review link
            </Link>
          </Section>
        </Section>
        <Text style={s.motto}>{BRAND.motto}</Text>
        <Text style={s.footer}>
          {BRAND.tagline}
          <br />
          <Link href={BRAND.url} style={{ color: "rgba(212,175,55,0.7)" }}>
            ilwirsports.app
          </Link>
        </Text>
      </Container>
    </Body>
  </Html>
);

export const template = {
  component: SessionReviewHost,
  subject: (data: Record<string, any>) =>
    data?.sessionTitle
      ? `Send the review link for ${data.sessionTitle}`
      : "Send the review link to your players",
  displayName: "Session review share (host)",
  previewData: {
    sessionTitle: "Saturday futsal",
    headline: "Send the review link to your players",
    intro: "Saturday futsal has ended and reviews are open. Share the link so each player can leave an honest review.",
    reviewUrl: `${BRAND.url}/session/saturday-futsal/review`,
    whatsappText:
      "Thanks for joining Saturday futsal. Please leave your honest review here: https://ilwirsports.app/session/saturday-futsal/review. Reviews are feedback, not proof of attendance.",
  },
} satisfies TemplateEntry;
