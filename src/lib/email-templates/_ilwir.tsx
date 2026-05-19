/**
 * Premium ILWIR session-email components.
 * One file, many named exports, each consumed by a tiny wrapper in the
 * registry so previewData and subjects stay co-located with template logic.
 *
 * Tone: disciplined, motivational, minimal. Never salesy.
 */
import * as React from "react";
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import { BRAND, styles as s, greet, deepLink } from "./_styles";

/** Common scaffold used by every ILWIR transactional template. */
function Shell({
  preview,
  eyebrow,
  children,
}: {
  preview: string;
  eyebrow: string;
  children: React.ReactNode;
}) {
  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={s.body}>
        <Container style={s.container}>
          <Text style={s.brandRow}>{BRAND.name}</Text>
          <Section style={s.card}>
            <Text style={s.eyebrow}>{eyebrow}</Text>
            {children}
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
}

function PrimaryCTA({ href, label }: { href: string; label: string }) {
  return (
    <Section style={{ textAlign: "center", margin: "26px 0 6px" }}>
      <Link href={href} style={s.buttonPrimary}>
        {label}
      </Link>
    </Section>
  );
}

function MetaBlock({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <>
      <Text style={s.metaRow}>{label}</Text>
      <Text style={s.metaValue}>{value}</Text>
    </>
  );
}

// -----------------------------------------------------------------------------
// Session Confirmation — sent when a user joins a session
// -----------------------------------------------------------------------------

export interface SessionConfirmationProps {
  name?: string;
  sessionTitle?: string;
  sessionWhen?: string;
  venueName?: string;
  arrivalTime?: string;
  sessionUrl?: string;
}
export const SessionConfirmation: React.FC<SessionConfirmationProps> = ({
  name,
  sessionTitle = "Your session",
  sessionWhen = "Soon",
  venueName,
  arrivalTime,
  sessionUrl,
}) => (
  <Shell
    preview={`${sessionTitle} is confirmed — ${sessionWhen}`}
    eyebrow="Session Confirmed"
  >
    <Heading style={s.h1}>{sessionTitle} is confirmed</Heading>
    <Text style={s.text}>{greet(name)}</Text>
    <Text style={s.emphasis}>
      Your session begins {sessionWhen}.
      <br />
      Prepare with discipline. Lead with workrate.
    </Text>
    <Hr style={s.divider} />
    {venueName && <MetaBlock label="Venue" value={venueName} />}
    {arrivalTime && (
      <MetaBlock label="Arrival recommended" value={arrivalTime} />
    )}
    <PrimaryCTA href={sessionUrl || deepLink("/")} label="Open Session" />
    <Text style={{ ...s.text, marginTop: "24px" }}>{BRAND.signature}</Text>
  </Shell>
);

// -----------------------------------------------------------------------------
// 24h Preparation Reminder
// -----------------------------------------------------------------------------

export interface SessionPrepProps {
  name?: string;
  sessionTitle?: string;
  whenLine?: string;
  venueName?: string;
  jerseyColor?: string;
  sessionUrl?: string;
}
export const SessionPrep: React.FC<SessionPrepProps> = ({
  name,
  sessionTitle = "Tomorrow's session",
  whenLine = "Tomorrow",
  venueName,
  jerseyColor,
  sessionUrl,
}) => (
  <Shell
    preview={`${sessionTitle} — prepare with discipline`}
    eyebrow="24-Hour Preparation"
  >
    <Heading style={s.h1}>{sessionTitle}</Heading>
    <Text style={s.text}>{greet(name)}</Text>
    <Text style={s.emphasis}>
      {whenLine}. Hydrate early. Rest well. Show up disciplined.
    </Text>
    <Hr style={s.divider} />
    {venueName && <MetaBlock label="Venue" value={venueName} />}
    {jerseyColor && (
      <MetaBlock label="Bring" value={`Your ${jerseyColor} ILWIR jersey`} />
    )}
    <PrimaryCTA href={sessionUrl || deepLink("/")} label="View Session" />
    <Text style={{ ...s.text, marginTop: "24px" }}>
      Lead with workrate. Respect the game.
    </Text>
  </Shell>
);

// -----------------------------------------------------------------------------
// 3h Arrival Reminder
// -----------------------------------------------------------------------------

export interface SessionArrivalProps {
  name?: string;
  sessionTitle?: string;
  startTime?: string;
  venueName?: string;
  sessionUrl?: string;
}
export const SessionArrival: React.FC<SessionArrivalProps> = ({
  name,
  sessionTitle = "Tonight's session",
  startTime = "in 3 hours",
  venueName,
  sessionUrl,
}) => (
  <Shell
    preview={`${sessionTitle} starts ${startTime}`}
    eyebrow="Arrival Reminder"
  >
    <Heading style={s.h1}>{sessionTitle} starts {startTime}</Heading>
    <Text style={s.text}>{greet(name)}</Text>
    <Text style={s.emphasis}>
      Hydrate early.
      <br />
      Bring your ILWIR kit.
      <br />
      Respect the game.
    </Text>
    {venueName && (
      <>
        <Hr style={s.divider} />
        <MetaBlock label="Venue" value={venueName} />
      </>
    )}
    <PrimaryCTA href={sessionUrl || deepLink("/")} label="View Venue" />
    <Text style={{ ...s.text, marginTop: "20px" }}>See you tonight.</Text>
  </Shell>
);

// -----------------------------------------------------------------------------
// Check-in Open
// -----------------------------------------------------------------------------

export interface CheckInOpenProps {
  name?: string;
  sessionTitle?: string;
  checkInUrl?: string;
}
export const CheckInOpen: React.FC<CheckInOpenProps> = ({
  name,
  sessionTitle = "Your session",
  checkInUrl,
}) => (
  <Shell preview="Check-in is now open" eyebrow="Check-In Open">
    <Heading style={s.h1}>Check-in is open</Heading>
    <Text style={s.text}>{greet(name)}</Text>
    <Text style={s.emphasis}>
      Scan your QR or tap below to mark attendance for {sessionTitle}.
    </Text>
    <PrimaryCTA href={checkInUrl || deepLink("/")} label="Check In Now" />
  </Shell>
);

// -----------------------------------------------------------------------------
// Thank You — sent after session
// -----------------------------------------------------------------------------

export interface ThankYouProps {
  name?: string;
  sessionTitle?: string;
  highlightLine?: string;
  sessionUrl?: string;
}
export const SessionThankYou: React.FC<ThankYouProps> = ({
  name,
  sessionTitle = "tonight's session",
  highlightLine,
  sessionUrl,
}) => (
  <Shell
    preview="Thank you for showing up"
    eyebrow="After the Session"
  >
    <Heading style={s.h1}>Thank you for showing up</Heading>
    <Text style={s.text}>{greet(name)}</Text>
    <Text style={s.emphasis}>
      Discipline compounds. Thank you for joining {sessionTitle}.
      <br />
      Your consistency builds leadership.
    </Text>
    {highlightLine && (
      <>
        <Hr style={s.divider} />
        <Text style={s.metaRow}>Highlight</Text>
        <Text style={s.metaValue}>{highlightLine}</Text>
      </>
    )}
    <PrimaryCTA
      href={sessionUrl || deepLink("/")}
      label="View Highlights"
    />
  </Shell>
);

// -----------------------------------------------------------------------------
// Cancelled / Rescheduled
// -----------------------------------------------------------------------------

export interface SessionCancelledProps {
  name?: string;
  sessionTitle?: string;
  reason?: string;
  sessionUrl?: string;
}
export const SessionCancelled: React.FC<SessionCancelledProps> = ({
  name,
  sessionTitle = "Your session",
  reason,
  sessionUrl,
}) => (
  <Shell preview={`${sessionTitle} has been cancelled`} eyebrow="Session Cancelled">
    <Heading style={s.h1}>{sessionTitle} is cancelled</Heading>
    <Text style={s.text}>{greet(name)}</Text>
    <Text style={s.emphasis}>
      We've had to cancel this session.{reason ? ` Reason: ${reason}.` : ""}
    </Text>
    <Text style={s.text}>
      We respect your time. You'll be notified the moment a replacement opens.
    </Text>
    <PrimaryCTA href={sessionUrl || deepLink("/")} label="Open Session" />
  </Shell>
);

export interface SessionRescheduledProps {
  name?: string;
  sessionTitle?: string;
  newWhen?: string;
  venueName?: string;
  sessionUrl?: string;
}
export const SessionRescheduled: React.FC<SessionRescheduledProps> = ({
  name,
  sessionTitle = "Your session",
  newWhen = "soon",
  venueName,
  sessionUrl,
}) => (
  <Shell
    preview={`${sessionTitle} rescheduled — ${newWhen}`}
    eyebrow="Session Rescheduled"
  >
    <Heading style={s.h1}>{sessionTitle} has a new time</Heading>
    <Text style={s.text}>{greet(name)}</Text>
    <Text style={s.emphasis}>It now begins {newWhen}.</Text>
    {venueName && (
      <>
        <Hr style={s.divider} />
        <MetaBlock label="Venue" value={venueName} />
      </>
    )}
    <PrimaryCTA href={sessionUrl || deepLink("/")} label="Open Session" />
  </Shell>
);

// -----------------------------------------------------------------------------
// Venue Update / Weather Alert / Generic Host Announcement
// -----------------------------------------------------------------------------

export interface VenueUpdateProps {
  name?: string;
  sessionTitle?: string;
  venueName?: string;
  note?: string;
  sessionUrl?: string;
}
export const VenueUpdate: React.FC<VenueUpdateProps> = ({
  name,
  sessionTitle = "Your session",
  venueName = "the venue",
  note,
  sessionUrl,
}) => (
  <Shell preview={`Venue update — ${venueName}`} eyebrow="Venue Update">
    <Heading style={s.h1}>Venue update</Heading>
    <Text style={s.text}>{greet(name)}</Text>
    <Text style={s.emphasis}>
      For {sessionTitle}, please note the venue change below.
    </Text>
    <Hr style={s.divider} />
    <MetaBlock label="New venue" value={venueName} />
    {note && <Text style={s.text}>{note}</Text>}
    <PrimaryCTA href={sessionUrl || deepLink("/")} label="View Venue" />
  </Shell>
);

export interface WeatherAlertProps {
  name?: string;
  sessionTitle?: string;
  forecast?: string;
  guidance?: string;
  sessionUrl?: string;
}
export const WeatherAlert: React.FC<WeatherAlertProps> = ({
  name,
  sessionTitle = "Your session",
  forecast = "Rain expected",
  guidance,
  sessionUrl,
}) => (
  <Shell preview={`Weather alert — ${forecast}`} eyebrow="Weather Alert">
    <Heading style={s.h1}>Weather alert</Heading>
    <Text style={s.text}>{greet(name)}</Text>
    <Text style={s.emphasis}>
      {forecast} for {sessionTitle}.
    </Text>
    {guidance && <Text style={s.text}>{guidance}</Text>}
    <PrimaryCTA href={sessionUrl || deepLink("/")} label="Open Session" />
  </Shell>
);

export interface HostAnnouncementProps {
  name?: string;
  sessionTitle?: string;
  headline?: string;
  bodyText?: string;
  ctaLabel?: string;
  ctaUrl?: string;
}
export const HostAnnouncement: React.FC<HostAnnouncementProps> = ({
  name,
  sessionTitle,
  headline = "A note from your host",
  bodyText = "",
  ctaLabel,
  ctaUrl,
}) => (
  <Shell
    preview={headline}
    eyebrow={sessionTitle ? `Host Update · ${sessionTitle}` : "Host Update"}
  >
    <Heading style={s.h1}>{headline}</Heading>
    <Text style={s.text}>{greet(name)}</Text>
    {bodyText && <Text style={s.emphasis}>{bodyText}</Text>}
    {ctaLabel && ctaUrl && <PrimaryCTA href={ctaUrl} label={ctaLabel} />}
  </Shell>
);

// -----------------------------------------------------------------------------
// MVP Announcement
// -----------------------------------------------------------------------------

export interface MvpAnnouncementProps {
  name?: string;
  sessionTitle?: string;
  mvpName?: string;
  citation?: string;
  sessionUrl?: string;
}
export const MvpAnnouncement: React.FC<MvpAnnouncementProps> = ({
  name,
  sessionTitle = "tonight's session",
  mvpName = "Today's MVP",
  citation,
  sessionUrl,
}) => (
  <Shell preview={`MVP — ${mvpName}`} eyebrow="MVP Announced">
    <Heading style={s.h1}>{mvpName} — MVP</Heading>
    <Text style={s.text}>{greet(name)}</Text>
    <Text style={s.emphasis}>
      The team has spoken. {mvpName} led {sessionTitle} with workrate and ihsan.
    </Text>
    {citation && (
      <>
        <Hr style={s.divider} />
        <Text style={s.metaRow}>Citation</Text>
        <Text style={s.metaValue}>{citation}</Text>
      </>
    )}
    <PrimaryCTA href={sessionUrl || deepLink("/")} label="View Highlights" />
  </Shell>
);

// -----------------------------------------------------------------------------
// Ramadan timing adjustment
// -----------------------------------------------------------------------------

export interface RamadanAdjustmentProps {
  name?: string;
  sessionTitle?: string;
  newWhen?: string;
  sessionUrl?: string;
}
export const RamadanAdjustment: React.FC<RamadanAdjustmentProps> = ({
  name,
  sessionTitle = "Your session",
  newWhen = "after Tarawih",
  sessionUrl,
}) => (
  <Shell
    preview={`Ramadan timing — ${sessionTitle}`}
    eyebrow="Ramadan Timing"
  >
    <Heading style={s.h1}>Ramadan timing update</Heading>
    <Text style={s.text}>{greet(name)}</Text>
    <Text style={s.emphasis}>
      For Ramadan, {sessionTitle} will now begin {newWhen}.
    </Text>
    <Text style={s.text}>
      Pray well. Eat well. Show up with intention.
    </Text>
    <PrimaryCTA href={sessionUrl || deepLink("/")} label="Open Session" />
  </Shell>
);
