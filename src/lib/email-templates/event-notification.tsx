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
  Preview,
  Section,
  Text,
} from "@react-email/components";
import { BRAND, styles as s, deepLink } from "./_styles";
import type { TemplateEntry } from "./registry";

export interface EventNotificationProps {
  title?: string;
  body?: string;
  url?: string | null;
}

const EventNotification: React.FC<EventNotificationProps> = ({
  title = "Update from ILWIR",
  body = "You have a new update.",
  url,
}) => {
  const ctaHref = url ? (url.startsWith("http") ? url : deepLink(url)) : deepLink("/notifications");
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
            <Section style={{ textAlign: "center", margin: "26px 0 6px" }}>
              <Link href={ctaHref} style={s.buttonPrimary}>
                Open ILWIR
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
};

export const template = {
  component: EventNotification,
  subject: (data: Record<string, any>) =>
    (data?.title as string) || "An update from ILWIR",
  displayName: "Event notification (fallback)",
  previewData: {
    title: "Your session was cancelled",
    body: "Discipline compounds. We'll surface the next opportunity shortly.",
    url: "/notifications",
  },
} satisfies TemplateEntry;
