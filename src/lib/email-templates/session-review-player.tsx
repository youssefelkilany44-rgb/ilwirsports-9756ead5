/**
 * Review prompt for a player who joined or attended a session and has not
 * reviewed yet. One button leads to the review page. Every line comes from
 * src/lib/session-review/copy.ts.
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

export interface SessionReviewPlayerProps {
  sessionTitle?: string;
  headline?: string;
  intro?: string;
  reviewUrl?: string;
  closesLine?: string;
}

const SessionReviewPlayer: React.FC<SessionReviewPlayerProps> = ({
  sessionTitle = "Your session",
  headline = "How was your session?",
  intro = "",
  reviewUrl = `${BRAND.url}/sessions`,
  closesLine = "",
}) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{headline}</Preview>
    <Body style={s.body}>
      <Container style={s.container}>
        <Text style={s.brandRow}>{BRAND.name}</Text>
        <Section style={s.card}>
          <Text style={s.eyebrow}>Session review</Text>
          <Heading style={s.h1}>{headline}</Heading>
          <Text style={s.metaValue}>{sessionTitle}</Text>
          {intro ? <Text style={s.emphasis}>{intro}</Text> : null}
          {closesLine ? <Text style={s.text}>{closesLine}</Text> : null}
          <Section style={{ textAlign: "center", margin: "26px 0 6px" }}>
            <Link href={reviewUrl} style={s.buttonPrimary}>
              Leave your review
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
  component: SessionReviewPlayer,
  subject: (data: Record<string, any>) =>
    data?.sessionTitle ? `How was ${data.sessionTitle}?` : "How was your session?",
  displayName: "Session review prompt (player)",
  previewData: {
    sessionTitle: "Saturday futsal",
    headline: "How was Saturday futsal?",
    intro: "Leave an honest review. Eligible joined non-host player reviews confirm community attendance (+40 XP) and earn 10 review XP. This is not QR verification.",
    reviewUrl: `${BRAND.url}/sessions/preview/review`,
    closesLine: "Reviews stay open until 21 Nov 2026, 21:00 MYT.",
  },
} satisfies TemplateEntry;
