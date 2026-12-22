/**
 * Ops job monitor alert.
 *
 * Sent when a scheduled job that must be running is not: inactive, has not
 * succeeded inside twice its own interval, or the monitor itself cannot see the
 * run history it depends on. The third case exists because a monitor whose
 * evidence table has gone quiet reports health it cannot verify.
 *
 * Eight jobs sat switched off for at least seventeen days in December 2026 and
 * nothing anywhere noticed. This email is the thing that notices.
 */
import * as React from "react";
import { Body, Container, Head, Heading, Html, Link, Section, Text } from "@react-email/components";
import { Preview } from "./_preheader";
import type { TemplateEntry } from "./registry";

export interface OpsJobMonitorAlertProps {
  checkedAt?: string;
  blind?: string | null;
  violations?: Array<{ job: string; state: string; detail?: string }>;
  dashboardUrl?: string;
}

const STATE_LABEL: Record<string, string> = {
  inactive: "switched off",
  stale: "not succeeding",
  never_ran: "has never run",
  missing: "no longer exists in the scheduler",
};

const Email: React.FC<OpsJobMonitorAlertProps> = ({
  checkedAt = "",
  blind = null,
  violations = [],
  dashboardUrl = "https://ilwirsports.app/admin/errors",
}) => {
  const count = violations.length;
  const headline = blind
    ? "The job monitor is blind"
    : count === 1
      ? "A scheduled job is not running"
      : `${count} scheduled jobs are not running`;
  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>{headline}</Preview>
      <Body style={{ backgroundColor: "#ffffff", fontFamily: "Arial, sans-serif", margin: 0 }}>
        <Container style={{ padding: "24px", maxWidth: 560 }}>
          <Heading style={{ color: "#b91c1c", fontSize: 20, margin: 0 }}>{headline}</Heading>
          {blind ? (
            <Text style={{ marginTop: 16, color: "#111827", fontSize: 14, lineHeight: 1.6 }}>
              The monitor cannot see the scheduler&apos;s run history, so it cannot tell you whether
              the jobs are running. This is not a clean bill of health: treat every job as unknown
              until the run history is back.
            </Text>
          ) : (
            <Text style={{ marginTop: 16, color: "#111827", fontSize: 14, lineHeight: 1.6 }}>
              These jobs are expected to be running and are not. Whatever they do is not happening
              right now.
            </Text>
          )}
          {blind ? (
            <Section
              style={{
                marginTop: 16,
                padding: 16,
                borderRadius: 10,
                background: "#fef2f2",
                border: "1px solid #fecaca",
              }}
            >
              <Text style={{ margin: 0, fontSize: 13, color: "#7f1d1d" }}>
                <strong>Reason:</strong> {blind}
              </Text>
            </Section>
          ) : null}
          {count > 0 ? (
            <Section
              style={{
                marginTop: 16,
                padding: 16,
                borderRadius: 10,
                background: "#fef2f2",
                border: "1px solid #fecaca",
              }}
            >
              {violations.map((v, i) => (
                <Text key={v.job} style={{ margin: i === 0 ? 0 : "10px 0 0", fontSize: 13, color: "#7f1d1d" }}>
                  <strong>{v.job}</strong> — {STATE_LABEL[v.state] ?? v.state}
                  {v.detail ? ` (${v.detail})` : ""}
                </Text>
              ))}
            </Section>
          ) : null}
          <Text style={{ marginTop: 16, fontSize: 12, color: "#6b7280" }}>
            Checked {checkedAt || "just now"}.
          </Text>
          <Text style={{ marginTop: 20, fontSize: 13 }}>
            <Link href={dashboardUrl} style={{ color: "#b91c1c", fontWeight: 600 }}>
              Open the ops board →
            </Link>
          </Text>
        </Container>
      </Body>
    </Html>
  );
};

export const template = {
  component: Email,
  subject: (d: Record<string, any>) => {
    if (d?.blind) return "[ILWIR] Job monitor is blind — cannot verify scheduled jobs";
    const n = Array.isArray(d?.violations) ? d.violations.length : 0;
    return n === 1
      ? `[ILWIR] Scheduled job not running: ${d.violations[0]?.job ?? "unknown"}`
      : `[ILWIR] ${n} scheduled jobs are not running`;
  },
  displayName: "Ops job monitor alert",
  previewData: {
    checkedAt: "2026-12-22T14:00:00Z",
    blind: null,
    violations: [{ job: "session-reminders-every-5min", state: "inactive", detail: "active = false" }],
    dashboardUrl: "https://ilwirsports.app/admin/errors",
  },
} satisfies TemplateEntry;
