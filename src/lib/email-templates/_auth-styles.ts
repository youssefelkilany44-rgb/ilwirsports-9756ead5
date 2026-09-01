/**
 * Shared ILWIR auth-email design tokens.
 *
 * Auth emails (signup, magic-link, recovery, invite, email-change,
 * reauthentication) must use a WHITE body background per Lovable's auth
 * email guidelines — even though the in-app theme is dark. Brand identity
 * is carried through ILWIR's emerald + gold accent system inside the card.
 */

import { MAIL_DOMAIN } from "@/lib/email/router";

export const BRAND = {
  name: "ILWIR SPORTS",
  shortName: "ILWIR",
  tagline: "Iman · Leadership · Workrate · Ikhlās · Respect",
  motto: "No Ego. Just ILWIR.",
  url: "https://ilwirsports.app",
  supportEmail: `support@${MAIL_DOMAIN}`,
};

const fontStack =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", "Helvetica Neue", Arial, sans-serif';

export const authStyles = {
  body: {
    backgroundColor: "#ffffff",
    margin: 0,
    padding: 0,
    fontFamily: fontStack,
    color: "#0f1714",
  } as const,

  container: {
    width: "100%",
    maxWidth: "560px",
    margin: "0 auto",
    padding: "32px 20px 48px",
  } as const,

  brandRow: {
    display: "block" as const,
    fontSize: "11px",
    letterSpacing: "0.4em",
    textTransform: "uppercase" as const,
    color: "#047857",
    margin: "0 0 14px",
    fontWeight: 700,
    textAlign: "center" as const,
  } as const,

  card: {
    backgroundColor: "#ffffff",
    border: "1px solid #e5e7eb",
    borderRadius: "20px",
    padding: "36px 30px",
    boxShadow: "0 1px 2px rgba(15, 23, 20, 0.04), 0 20px 50px -30px rgba(4, 78, 56, 0.18)",
  } as const,

  eyebrow: {
    fontSize: "10px",
    letterSpacing: "0.3em",
    textTransform: "uppercase" as const,
    color: "#b8860b",
    margin: "0 0 14px",
    fontWeight: 700,
  } as const,

  h1: {
    fontSize: "26px",
    lineHeight: 1.2,
    fontWeight: 700,
    color: "#0f1714",
    margin: "0 0 16px",
    letterSpacing: "-0.01em",
  } as const,

  text: {
    fontSize: "15px",
    lineHeight: 1.6,
    color: "#384842",
    margin: "0 0 14px",
  } as const,

  textMuted: {
    fontSize: "13px",
    lineHeight: 1.6,
    color: "#6b7976",
    margin: "0 0 10px",
  } as const,

  link: {
    color: "#047857",
    textDecoration: "underline",
    fontWeight: 600,
  } as const,

  buttonPrimary: {
    display: "inline-block" as const,
    backgroundColor: "#047857",
    backgroundImage: "linear-gradient(135deg, #059669 0%, #047857 100%)",
    color: "#ffffff",
    fontWeight: 700,
    fontSize: "14px",
    letterSpacing: "0.08em",
    textTransform: "uppercase" as const,
    padding: "14px 30px",
    borderRadius: "999px",
    textDecoration: "none",
    boxShadow: "0 8px 24px -10px rgba(4, 120, 87, 0.55)",
  } as const,

  ctaSection: {
    textAlign: "center" as const,
    margin: "26px 0 10px",
  } as const,

  codeBlock: {
    display: "inline-block" as const,
    backgroundColor: "#f3faf7",
    border: "1px solid #c8ead9",
    borderRadius: "12px",
    padding: "18px 28px",
    fontSize: "28px",
    fontWeight: 700,
    letterSpacing: "0.4em",
    color: "#04241a",
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
    margin: "16px 0 8px",
  } as const,

  divider: {
    border: "none",
    borderTop: "1px solid #eef2ef",
    margin: "26px 0 18px",
  } as const,

  motto: {
    fontSize: "10px",
    letterSpacing: "0.4em",
    textTransform: "uppercase" as const,
    color: "#b8860b",
    textAlign: "center" as const,
    margin: "24px 0 6px",
    fontWeight: 700,
  } as const,

  footer: {
    fontSize: "11px",
    lineHeight: 1.6,
    color: "#8a958f",
    textAlign: "center" as const,
    margin: "8px 0 0",
    letterSpacing: "0.04em",
  } as const,

  footerLink: {
    color: "#b8860b",
    textDecoration: "none",
    fontWeight: 600,
  } as const,
};
