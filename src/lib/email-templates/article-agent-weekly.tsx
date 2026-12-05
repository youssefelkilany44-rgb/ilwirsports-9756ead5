/** Private weekly editorial operations summary for verified ILWIR admins. */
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
import type { TemplateEntry } from "./registry";
import { BRAND, styles as s } from "./_styles";

export type ArticleWeeklyReportProps = {
  week?: string;
  summary?: string;
  published?: Array<{ title: string; url: string }>;
  dashboardUrl?: string;
};

const Email: React.FC<ArticleWeeklyReportProps> = ({
  week = "Recent week",
  summary = "No new publishing receipts recorded.",
  published = [],
  dashboardUrl = "https://ilwirsports.app/admin/article-agent",
}) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>ILWIR Article Brain: weekly publishing record for {week}</Preview>
    <Body style={s.body}>
      <Container style={s.container}>
        <Text style={s.brandRow}>{BRAND.name}</Text>
        <Section style={s.card}>
          <Text style={s.eyebrow}>Private admin report</Text>
          <Heading style={s.h1}>Article Brain · Weekly report</Heading>
          <Text style={{ ...s.emphasis, fontSize: 14 }}>{week}</Text>
          <Text style={{ fontSize: 14, lineHeight: 1.8, whiteSpace: "pre-line", color: "#e5e7eb" }}>{summary}</Text>
          {published.slice(0, 8).map((item, index) => (
            <Text key={index} style={{ fontSize: 14, lineHeight: 1.6 }}>
              <Link href={item.url} style={{ color: "#c5a75e" }}>{item.title}</Link>
            </Text>
          ))}
          <Section style={{ marginTop: 20 }}>
            <Link href={dashboardUrl} style={s.buttonPrimary}>View private agent dashboard</Link>
          </Section>
          <Text style={{ marginTop: 18, fontSize: 12, lineHeight: 1.6, color: "#94a3b8" }}>
            This report describes recorded jobs and public articles; a provider accepted email is not a delivery receipt.
            Search Console clicks and impressions do not guarantee Google indexing or AdSense approval.
          </Text>
        </Section>
        <Text style={s.motto}>{BRAND.motto}</Text>
      </Container>
    </Body>
  </Html>
);

export const template = {
  component: Email,
  subject: (d: Record<string, any>) => `[ILWIR] Article Brain weekly report · ${String(d.week ?? "recent week")}`,
  displayName: "Article Brain weekly admin report",
  previewData: {
    week: "2–8 Nov 2026",
    summary: "Published: 2\nAI generation claims: 1\nGoogle Search Console: available as of 8 Nov",
    published: [{ title: "Example ILWIR club guide", url: "https://ilwirsports.app/blog/example" }],
  },
} satisfies TemplateEntry;
