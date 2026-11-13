import { describe, expect, it } from "vitest";
import { crc16CcittFalse } from "@/lib/payment-qr-payload";
import { verifyReusableSplitHalvesQr } from "@/lib/sessions/split-halves-qr";

function tlv(tag: string, value: string) {
  return tag + String(value.length).padStart(2,"0") + value;
}
function emv({ method = "11", amount, country = "MY", currency = "458" }: {
  method?: "11" | "12"; amount?: string; country?: string; currency?: string;
}) {
  const body = tlv("00","01") + tlv("01",method) + tlv("26","MY.COM.PAYNET") +
    tlv("53",currency) + tlv("58",country) + tlv("59","ILWIR SPORTS") +
    tlv("60","KUALA LUMPUR") + (amount == null ? "" : tlv("54",amount));
  return body + "6304" + crc16CcittFalse(body + "6304");
}

describe("A102 single host QR must be reusable for each selected fee", () => {
  it("accepts static MYR DuitNow QR with no embedded amount", () => {
    expect(verifyReusableSplitHalvesQr(emv({}))).toEqual({ ok: true });
  });
  it("rejects dynamic fixed-fee QR even if it scans successfully", () => {
    const result = verifyReusableSplitHalvesQr(emv({ method:"12", amount:"18.00" }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/locked payment amount/);
  });
  it("rejects static QR that has an embedded full-match amount", () => {
    expect(verifyReusableSplitHalvesQr(emv({ amount:"18.00" })).ok).toBe(false);
  });
  it("rejects links or foreign currency/country QR", () => {
    expect(verifyReusableSplitHalvesQr("https://paynet.my/pay").ok).toBe(false);
    expect(verifyReusableSplitHalvesQr(emv({currency:"840"})).ok).toBe(false);
    expect(verifyReusableSplitHalvesQr(emv({country:"SG"})).ok).toBe(false);
  });
  it("does not allow unknown raw text to masquerade as a payment QR", () => {
    expect(verifyReusableSplitHalvesQr("RM18 for full").ok).toBe(false);
  });
});
