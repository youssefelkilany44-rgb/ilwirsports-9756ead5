/**
 * Shared ILWIR email styles.
 * AMOLED-inspired luxury: deep black background, emerald glow, gold accents,
 * cinematic spacing, premium typography. Apple-meets-elite-sports.
 *
 * RULE: The outermost <Body> background must remain near-black for ILWIR's
 * cinematic identity. Most providers (Gmail, Apple Mail) respect this even
 * in light mode for transactional emails when the colors are inline.
 */

import { MAIL_DOMAIN } from "@/lib/email/router";

export const BRAND = {
  name: "ILWIR SPORTS",
  tagline: "Iman · Leadership · Workrate · Ikhlās · Respect",
  motto: "No Ego. Just ILWIR.",
  url: "https://ilwirsports.app",
  supportEmail: `support@${MAIL_DOMAIN}`,
  signature: "JazakAllahu khair for being part of ILWIR.",
};

const fontStack =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", "Helvetica Neue", Arial, sans-serif';

export const styles = {
  body: {
    backgroundColor: "#050505",
    margin: 0,
    padding: 0,
    fontFamily: fontStack,
    color: "#e9e2d0",
  } as const,

  container: {
    width: "100%",
    maxWidth: "560px",
    margin: "0 auto",
    padding: "32px 20px 48px",
  } as const,

  // Glass card
  card: {
    backgroundColor: "#0c0b09",
    border: "1px solid rgba(212,175,55,0.38)",
    borderRadius: "4px",
    padding: "40px 32px",
    boxShadow: "0 0 0 1px rgba(212,175,55,0.06), 0 40px 90px -50px rgba(212,175,55,0.35)",
  } as const,

  brandRow: {
    display: "block",
    fontSize: "11px",
    letterSpacing: "0.32em",
    textTransform: "uppercase" as const,
    color: "#d4af37",
    margin: "0 0 4px",
    fontWeight: 600,
  } as const,

  eyebrow: {
    fontSize: "10px",
    letterSpacing: "0.28em",
    textTransform: "uppercase" as const,
    color: "rgba(212,175,55,0.85)",
    margin: "0 0 18px",
    fontWeight: 700,
  } as const,

  h1: {
    fontFamily: 'Georgia, "Times New Roman", serif',
    fontSize: "28px",
    lineHeight: 1.2,
    fontWeight: 700,
    color: "#faf5e6",
    margin: "0 0 18px",
    letterSpacing: "0.01em",
  } as const,

  // Standard body text
  text: {
    fontSize: "15px",
    lineHeight: 1.7,
    color: "rgba(233,226,208,0.8)",
    margin: "0 0 14px",
  } as const,

  // Emphasis text (quotes / motivational lines)
  emphasis: {
    fontSize: "15px",
    lineHeight: 1.7,
    color: "#f3ecd8",
    margin: "0 0 14px",
    fontWeight: 500,
  } as const,

  divider: {
    border: "none",
    borderTop: "1px solid rgba(212,175,55,0.22)",
    margin: "28px 0",
  } as const,

  metaRow: {
    fontSize: "12px",
    letterSpacing: "0.06em",
    color: "rgba(212,175,55,0.78)",
    textTransform: "uppercase" as const,
    margin: "0 0 6px",
    fontWeight: 600,
  } as const,

  metaValue: {
    fontSize: "16px",
    lineHeight: 1.5,
    color: "#faf5e6",
    margin: "0 0 18px",
    fontWeight: 500,
  } as const,

  buttonPrimary: {
    display: "inline-block",
    backgroundColor: "#d4af37",
    backgroundImage: "linear-gradient(135deg, #f0d78c 0%, #d4af37 55%, #b8902a 100%)",
    color: "#14100a",
    fontWeight: 700,
    fontSize: "14px",
    letterSpacing: "0.06em",
    textTransform: "uppercase" as const,
    padding: "14px 26px",
    borderRadius: "2px",
    textDecoration: "none",
    boxShadow: "0 14px 34px -14px rgba(212,175,55,0.55)",
  } as const,

  buttonSecondary: {
    display: "inline-block",
    backgroundColor: "transparent",
    border: "1px solid rgba(212,175,55,0.45)",
    color: "#f0d78c",
    fontWeight: 600,
    fontSize: "13px",
    letterSpacing: "0.06em",
    textTransform: "uppercase" as const,
    padding: "12px 22px",
    borderRadius: "2px",
    textDecoration: "none",
    marginLeft: "10px",
  } as const,

  footer: {
    fontSize: "11px",
    lineHeight: 1.6,
    color: "rgba(200,190,165,0.5)",
    textAlign: "center" as const,
    margin: "28px 0 0",
    letterSpacing: "0.04em",
  } as const,

  motto: {
    fontSize: "10px",
    letterSpacing: "0.4em",
    textTransform: "uppercase" as const,
    color: "rgba(212,175,55,0.7)",
    textAlign: "center" as const,
    margin: "20px 0 6px",
    fontWeight: 700,
  } as const,
};

/** Salaam helper — uses the name when known. */
export function greet(name?: string | null) {
  const trimmed = (name ?? "").trim();
  return trimmed ? `As-salāmu \u2018alaykum, ${trimmed}.` : "As-salāmu \u2018alaykum.";
}

/** Build a deep link into ilwirsports.app, never broken. */
export function deepLink(path: string) {
  const base = BRAND.url.replace(/\/+$/, "");
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${base}${p}`;
}
