/**
 * Pre-session headsup about session reviews, for a host or a player. It says
 * reviews open when the session ends. Every line comes from
 * src/lib/session-review/copy.ts, so nothing here is invented.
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

export interface SessionReviewHeadsupProps {
  sessionTitle?: string;
  headline?: string;
  intro?: string;
  startsLine?: string;
  ctaLabel?: string;
  ctaUrl?: string;
}

const SessionReviewHeadsup: React.FC<SessionReviewHeadsupProps> = ({
  sessionTitle = "Your session",
  headline = "Reviews open after your session",
  intro = "",
  startsLine = "",
  ctaLabel = "Open the session",
  ctaUrl = BRAND.url,
}) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{headline}</Preview>
    <Body style={s.body}>
      <Container style={s.container}>
        <Text style={s.brandRow}>{BRAND.name}</Text>
        <Section style={s.card}>
          <Text style={s.eyebrow}>Session reviews</Text>
          <Heading style={s.h1}>{headline}</Heading>
          <Text style={s.metaValue}>{sessionTitle}</Text>
          {intro ? <Text style={s.emphasis}>{intro}</Text> : null}
          {startsLine ? <Text style={s.text}>{startsLine}</Text> : null}
          <Section style={{ textAlign: "center", margin: "26px 0 6px" }}>
            <Link href={ctaUrl} style={s.buttonPrimary}>
              {ctaLabel}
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
  component: SessionReviewHeadsup,
  subject: (data: Record<string, any>) =>
    data?.sessionTitle ? `Reviews open after ${data.sessionTitle}` : "Reviews open after your session",
  displayName: "Session review headsup",
  previewData: {
    sessionTitle: "Saturday futsal",
    headline: "Reviews open after your session",
    intro: "Reviews open when the session ends. Joined non-host player reviews confirm community attendance (+40 XP) and earn 10 review XP; QR verification is separate.",
    startsLine: "Starts 7 Nov 2026, 18:00 MYT.",
    ctaLabel: "Open the session",
    ctaUrl: `${BRAND.url}/sessions/preview`,
  },
} satisfies TemplateEntry;
