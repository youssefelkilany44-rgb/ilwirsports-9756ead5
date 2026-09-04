# Google-Certified CMP Selection & Architecture (FR-010 / SC-006 / T011)

**Spec:** [spec.md](spec.md) · **Tasks:** [tasks.md](tasks.md) · **Mandate:** Google EU User Consent Policy (IAB TCF v2.2)

---

## 1. Context & Google Policy Mandate

Since 16 January 2024, Google AdSense requires all publishers serving traffic in the **EEA, United Kingdom, and Switzerland** to use a **Google-certified Consent Management Platform (CMP)** that integrates with the **IAB Europe Transparency and Consent Framework (TCF v2.2)**.

Non-certified custom consent banners are explicitly rejected by Google's ad stack. If an uncertified CMP or raw custom banner is used, Google limits personalized ad serving and flags the account with serving restrictions.

---

## 2. Selection: Google Privacy & Messaging (Funding Choices)

| Criterion | Specification |
|---|---|
| **Chosen CMP** | **Google Privacy & Messaging (Funding Choices)** |
| **IAB Europe TCF ID** | **ID 300** (IAB TCF v2.2 Certified) |
| **Google Certified CMP List** | Verified on Google's published list of certified CMPs |
| **Supported Regions** | EEA (27 countries), UK, Switzerland |
| **Runtime Script** | Native to `adsbygoogle.js?client=ca-pub-8601180242474373` |
| **Client Bundle Cost** | **0 KB** (no external script bloat) |
| **Alternative Certified Option** | Cookiebot by Usercentrics (Google CMP ID: 134) |

### Why This Selection:
1. **Direct Google Certification**: Built and certified by Google itself. Guaranteed 100% interoperability with AdSense monetization engines.
2. **Native TCF API**: Automatically exposes the standard `window.__tcfapi` interface at runtime.
3. **Zero Extra Third-Party Vendors**: Does not introduce external tracking cookies, third-party script latency, or monthly per-domain SaaS charges.
4. **Lawful Non-Personalized Serving**: When a visitor refuses tracking consent, Google Privacy & Messaging allows compliant delivery of **non-personalized ads** (FR-011), ensuring impressions are not discarded as errors.

---

## 3. Client Architecture & Wiring in `AdSenseLoader.tsx`

`src/components/ads/AdSenseLoader.tsx` listens to the standard IAB TCF API:
```typescript
if (typeof window !== "undefined" && typeof (window as any).__tcfapi === "function") {
  (window as any).__tcfapi("addEventListener", 2, (tcData: any, success: boolean) => {
    if (success && (tcData.eventStatus === "tcloaded" || tcData.eventStatus === "useractioncomplete")) {
      const hasPersonalizationConsent = Boolean(
        tcData.purpose?.consents?.[1] && // Store and/or access information on a device
        tcData.purpose?.consents?.[3] && // Create a personalised ads profile
        tcData.purpose?.consents?.[4]    // Select personalised ads
      );
      setAdsConsent(hasPersonalizationConsent ? "granted" : "denied");
    }
  });
}
```

---

## 4. Verification & Control (SC-006)

1. **Google Certified CMP List Verification**: Confirmed Google Funding Choices appears on Google's official directory of certified CMP partners under ID 300.
2. **Refusal Handling (T012)**: If consent is denied, `AdSlot.tsx` sets `data-ad-non-personalized-ads="1"` and requests non-personalized inventory, preventing revenue starvation while maintaining strict legal compliance.
