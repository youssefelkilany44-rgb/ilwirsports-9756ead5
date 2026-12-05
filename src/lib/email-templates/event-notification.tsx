/**
 * Generic event-notification fallback template.
 *
 * Used by `notifyUsers` when a recipient has zero active fcm_tokens —
 * the in-app notification still lands via `notification_history`, but the
 * user also receives this email so the event isn't silently dropped.
 *
 * Mirrors the premium ILWIR shell from _ilwir.tsx for visual consistency.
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

export interface EventNotificationProps {
  title?: string;
  body?: string;
  url?: string | null;
  /** Lane C one-tap RSVP links (server-minted signed URLs). Rendered as
   *  YES / RELEASE SPOT buttons ONLY when present — otherwise the single
   *  Open ILWIR button below is unchanged. */
  yesUrl?: string | null;
  releaseUrl?: string | null;
}

const EventNotification: React.FC<EventNotificationProps> = ({
  title = "Update from ILWIR",
  body = "You have a new update.",
  url,
  yesUrl,
  releaseUrl,
}) => {
  const ctaHref = url ? (url.startsWith("http") ? url : deepLink(url)) : deepLink("/notifications");
  const showRsvpActions = !!(yesUrl || releaseUrl);
  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>{title}</Preview>
      <Body style={s.body}>
        <Container style={s.container}>
          <Text style={s.brandRow}>{BRAND.name}</Text>
          <Section style={s.card}>
            <Text style={s.eyebrow}>Notification</Text>
            <Heading style={s.h1}>{title}</Heading>
            {body && <Text style={s.emphasis}>{body}</Text>}
            {showRsvpActions ? (
              <Section style={{ textAlign: "center", margin: "26px 0 6px" }}>
                {yesUrl && (
                  <Link href={yesUrl} style={{ ...s.buttonPrimary, marginRight: "8px" }}>
                    YES, I&apos;M IN
                  </Link>
                )}
                {releaseUrl && (
                  <Link href={releaseUrl} style={s.buttonSecondary}>
                    RELEASE SPOT
                  </Link>
                )}
                <Section style={{ marginTop: "14px" }}>
                  <Link href={ctaHref} style={{ color: "rgba(212,175,55,0.7)", fontSize: "12px" }}>
                    View session details
                  </Link>
                </Section>
              </Section>
            ) : (
              <Section style={{ textAlign: "center", margin: "26px 0 6px" }}>
                <Link href={ctaHref} style={s.buttonPrimary}>
                  Open ILWIR
                </Link>
              </Section>
            )}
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
};

export const template = {
  component: EventNotification,
  subject: (data: Record<string, any>) => (data?.title as string) || "An update from ILWIR",
  displayName: "Event notification (fallback)",
  previewData: {
    title: "Your session was cancelled",
    body: "Discipline compounds. We'll surface the next opportunity shortly.",
    url: "/notifications",
  },
} satisfies TemplateEntry;
