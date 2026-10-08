/**
 * Spec 017 FR-017-22 — server-safe DuitNow / EMVCo QR payload validation.
 *
 * The browser validator (qr-validator.ts) decodes the IMAGE with jsQR and only
 * regex-checks the payload. This module validates the DECODED TEXT properly,
 * with no DOM and no wasm, so the server and the MCP connector can trust it:
 *   - EMVCo Merchant-Presented QR (DuitNow / Malaysia National QR): TLV parse,
 *     CRC-16/CCITT-FALSE check (tag 63), country (58), currency (53),
 *     merchant name (59), merchant city (60), DuitNow/merchant account tags.
 *   - Payment links (http/https) from known Malaysian rails: accepted with the
 *     host as evidence.
 * Never invents a merchant: everything returned is read from the payload.
 */

export type ParsedPaymentQr =
  | {
      ok: true;
      kind: "emvco";
      merchantName: string | null;
      merchantCity: string | null;
      countryCode: string | null;
      currencyNumeric: string | null;
      isDuitNow: boolean;
      isStatic: boolean;
      fixedAmount: string | null;
    }
  | { ok: true; kind: "payment_url"; host: string }
  | { ok: false; code: QrPayloadError; reason: string };

export type QrPayloadError =
  | "empty"
  | "not_payment_qr"
  | "bad_tlv"
  | "bad_crc"
  | "test_or_fake"
  | "not_malaysian";

const SUSPICIOUS = ["example.com", "test", "dummy", "lorem", "sample", "fake"];
const PAYMENT_HOSTS = [
  "duitnow.my", "paynet.my", "tngdigital.com.my", "touchngo.com.my", "boost.my", "myboost.com.my",
  "shopeepay.com.my", "grab.com", "maybank2u.com.my", "cimbclicks.com.my", "cimb.com.my",
  "publicbank.com.my", "rhbgroup.com", "hlb.com.my", "ambank.com.my", "bankislam.com",
  "bsn.com.my", "hit-pay.com", "securecheckout.hit-pay.com",
];

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) — the EMVCo QR checksum. */
export function crc16CcittFalse(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Parse top-level EMVCo TLV: 2-digit id, 2-digit length, value. */
export function parseTlv(payload: string): Map<string, string> | null {
  const out = new Map<string, string>();
  let i = 0;
  while (i < payload.length) {
    if (i + 4 > payload.length) return null;
    const id = payload.slice(i, i + 2);
    const len = Number(payload.slice(i + 2, i + 4));
    if (!/^\d{2}$/.test(id) || !Number.isFinite(len)) return null;
    const value = payload.slice(i + 4, i + 4 + len);
    if (value.length !== len) return null;
    out.set(id, value);
    i += 4 + len;
  }
  return out;
}

export function parsePaymentQrPayload(raw: string | null | undefined): ParsedPaymentQr {
  const payload = String(raw ?? "").trim();
  if (!payload) return { ok: false, code: "empty", reason: "No QR content was provided." };
  const lower = payload.toLowerCase();
  if (SUSPICIOUS.some((t) => lower.includes(t))) {
    return { ok: false, code: "test_or_fake", reason: "That looks like a test or sample QR, not a real payment QR." };
  }

  if (/^https?:\/\//i.test(payload)) {
    let host = "";
    try {
      host = new URL(payload).hostname.toLowerCase();
    } catch {
      return { ok: false, code: "not_payment_qr", reason: "The QR link is malformed." };
    }
    if (PAYMENT_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
      return { ok: true, kind: "payment_url", host };
    }
    return {
      ok: false,
      code: "not_payment_qr",
      reason: `The QR opens ${host}, which is not a recognised Malaysian payment provider. Upload your DuitNow / bank QR.`,
    };
  }

  // Tag 00 (Payload Format Indicator), length 02. EMVCo MPM uses "01";
  // PayNet's DuitNow QR spec v1.5 issues "02". Both are valid; the CRC and
  // TLV checks below still apply to either.
  if (!/^00020[12]/.test(payload)) {
    return { ok: false, code: "not_payment_qr", reason: "This is not a DuitNow / Malaysia National QR." };
  }
  const tlv = parseTlv(payload);
  if (!tlv) return { ok: false, code: "bad_tlv", reason: "The QR data is damaged (invalid EMVCo structure)." };
  const crc = tlv.get("63");
  const crcIdx = payload.lastIndexOf("6304");
  if (!crc || crcIdx < 0 || crcIdx + 8 !== payload.length) {
    return { ok: false, code: "bad_tlv", reason: "The QR is missing its checksum." };
  }
  if (crc16CcittFalse(payload.slice(0, crcIdx + 4)) !== crc.toUpperCase()) {
    return { ok: false, code: "bad_crc", reason: "The QR checksum does not match — the image is damaged or edited." };
  }

  const country = tlv.get("58") ?? null;
  const currency = tlv.get("53") ?? null;
  if (country && country !== "MY") {
    return { ok: false, code: "not_malaysian", reason: `This QR is for country ${country}, not Malaysia.` };
  }
  // Merchant account templates live in tags 26–51; DuitNow uses a GUID like
  // "A0000006150001" / "MY.COM.PAYNET" inside one of them.
  let isDuitNow = false;
  for (let t = 26; t <= 51; t++) {
    const v = tlv.get(String(t));
    if (v && /paynet|duitnow|A000000615/i.test(v)) isDuitNow = true;
  }
  return {
    ok: true,
    kind: "emvco",
    merchantName: tlv.get("59") ?? null,
    merchantCity: tlv.get("60") ?? null,
    countryCode: country,
    currencyNumeric: currency,
    isDuitNow,
    isStatic: tlv.get("01") !== "12",
    fixedAmount: tlv.get("54") ?? null,
  };
}
