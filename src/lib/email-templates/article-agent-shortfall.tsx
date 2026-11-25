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
import type { TemplateEntry } from "./registry";
import { BRAND, styles as s } from "./_styles";

type Props = {
  day?: string;
  target?: number;
  published?: number;
  verified?: number;
  attempted?: number;
  generated?: number;
  rejected?: number;
  shortfall?: number;
  verificationShortfall?: number;
};
const Email: React.FC<Props> = ({
  day,
  target,
  published,
  verified,
  attempted,
  generated,
  rejected,
  shortfall,
  verificationShortfall,
}) => (
  <Html lang="en">
    <Head />
    <Preview>{`Article Brain publication shortfall for ${day ?? "closed day"} MYT`}</Preview>
    <Body style={s.body}>
      <Container style={s.container}>
        <Text style={s.brandRow}>{BRAND.name}</Text>
        <Section style={s.card}>
          <Text style={s.eyebrow}>Private administrator operations alert</Text>
          <Heading style={s.h1}>Daily article target needs attention</Heading>
          <Text style={s.emphasis}>{day} · Asia/Kuala_Lumpur · complete observed day</Text>
          <Text>
            Target: {target}. Distinct first publications: {published}. Publicly verified:{" "}
            {verified}.
          </Text>
          <Text>
            Publication shortfall: {shortfall}. Public verification shortfall:{" "}
            {verificationShortfall}.
          </Text>
          <Text>
            Writing attempts: {attempted}. Generated articles: {generated}. Rejected articles:{" "}
            {rejected}.
          </Text>
          <Text>
            Review the recorded source, quality, capacity and worker blockers before changing
            policy. Paid attempts remain spent; publication quality gates remain required.
          </Text>
          <Link href="https://ilwirsports.app/admin/article-agent" style={s.buttonPrimary}>
            Review Article Brain receipts
          </Link>
          <Text>
            These receipts describe public availability, not Google indexing or ranking. Email
            provider acceptance is not a delivery receipt.
          </Text>
        </Section>
        <Text style={s.motto}>{BRAND.motto}</Text>
      </Container>
    </Body>
  </Html>
);
export const template = {
  component: Email,
  subject: (data: Record<string, unknown>) =>
    `[ILWIR] Article Brain shortfall · ${String(data.day ?? "closed MYT day")}`,
  displayName: "Article Brain daily administrator shortfall",
  previewData: {
    day: "2026-11-25",
    target: 10,
    published: 7,
    verified: 6,
    attempted: 10,
    generated: 8,
    rejected: 2,
    shortfall: 3,
    verificationShortfall: 4,
  },
} satisfies TemplateEntry;
