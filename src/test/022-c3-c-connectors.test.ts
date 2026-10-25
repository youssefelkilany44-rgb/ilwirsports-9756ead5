import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { summarizeConnectorEvidence } from "@/lib/admin-connector-status";
import { LOCALES, translate, translationCoverage } from "@/lib/i18n";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

const CONNECTOR_COPY_KEYS = [
  "admin.connectors.nav",
  "admin.connectors.pin",
  "admin.connectors.unpin",
  "admin.connectors.pinTitle",
  "admin.connectors.unpinTitle",
  "admin.connectors.title",
  "admin.connectors.intro",
  "admin.connectors.refresh",
  "admin.connectors.refreshing",
  "admin.connectors.loading",
  "admin.connectors.deniedTitle",
  "admin.connectors.errorTitle",
  "admin.connectors.deniedBody",
  "admin.connectors.errorBody",
  "admin.connectors.retry",
  "admin.connectors.empty",
  "admin.connectors.unknownStateIntro",
  "admin.connectors.observed",
  "admin.connectors.providerStatus",
  "admin.connectors.state.connected",
  "admin.connectors.state.attention",
  "admin.connectors.state.configured",
  "admin.connectors.state.notConfigured",
  "admin.connectors.state.unknown",
  "admin.connectors.lastSuccess",
  "admin.connectors.lastError",
  "admin.connectors.lastError.historyUnavailable",
  "admin.connectors.lastError.untracked",
  "admin.connectors.lastError.none",
  "admin.connectors.lastError.gsc",
  "admin.connectors.manage.seo",
  "admin.connectors.manage.analytics",
  "admin.connectors.manage.storeFeeds",
  "admin.connectors.manage.payments",
  "admin.connectors.manage.emailHealth",
  "admin.connectors.manage.emailDomains",
  "admin.connectors.manage.pushDiagnostics",
  "admin.connectors.howToConnect",
  "admin.connectors.footer",
  "admin.connectors.time.notRecorded",
  "admin.connectors.time.recorded",
  "admin.connectors.name.gsc",
  "admin.connectors.name.ga4",
  "admin.connectors.name.metaPixel",
  "admin.connectors.name.tiktokPixel",
  "admin.connectors.name.googleMerchant",
  "admin.connectors.name.metaFeed",
  "admin.connectors.name.tiktokFeed",
  "admin.connectors.name.hitpay",
  "admin.connectors.name.email",
  "admin.connectors.name.resend",
  "admin.connectors.name.fcm",
  "admin.connectors.name.lovable",
  "admin.connectors.detail.gsc",
  "admin.connectors.detail.ga4",
  "admin.connectors.detail.metaPixel",
  "admin.connectors.detail.tiktokPixel",
  "admin.connectors.detail.googleMerchant",
  "admin.connectors.detail.metaFeed",
  "admin.connectors.detail.tiktokFeed",
  "admin.connectors.detail.email",
  "admin.connectors.detail.resend",
  "admin.connectors.detail.fcm",
  "admin.connectors.detail.lovable",
  "admin.connectors.note.feedEnabled",
  "admin.connectors.note.feedDisabled",
  "admin.connectors.note.hitpay",
  "admin.connectors.note.hitpayReady",
  "admin.connectors.note.hitpayIncomplete",
  "admin.connectors.note.gscPartial",
  "admin.connectors.note.fcmConfigurationIssue",
  "admin.connectors.note.fcmWebConfigurationIncomplete",
] as const;

describe("C3-C connector health evidence", () => {
  it("uses the latest recorded provider outcome without treating configuration as a connection", () => {
    const result = summarizeConnectorEvidence({
      configured: true,
      historyAvailable: true,
      tracksFailures: true,
      events: [
        { occurredAt: "2026-10-25T12:00:00.000Z", outcome: "failure" },
        { occurredAt: "2026-10-26T12:00:00.000Z", outcome: "success" },
      ],
    });
    expect(result.state).toBe("connected");
    expect(result.lastSuccessAt).toBe("2026-10-26T12:00:00.000Z");
    expect(result.lastErrorAt).toBe("2026-10-25T12:00:00.000Z");
  });

  it("surfaces the most recent failure even when a prior success exists", () => {
    const result = summarizeConnectorEvidence({
      configured: true,
      historyAvailable: true,
      tracksFailures: true,
      events: [
        { occurredAt: "2026-10-26T12:00:00.000Z", outcome: "failure" },
        { occurredAt: "2026-10-25T12:00:00.000Z", outcome: "success" },
      ],
    });
    expect(result.state).toBe("attention");
    expect(result.lastSuccessAt).toBe("2026-10-25T12:00:00.000Z");
    expect(result.lastErrorAt).toBe("2026-10-26T12:00:00.000Z");
  });

  it("does not claim a configured connector is connected when the app stores no success event", () => {
    const result = summarizeConnectorEvidence({
      configured: true,
      historyAvailable: true,
      tracksFailures: false,
      events: [],
    });
    expect(result.state).toBe("configured");
    expect(result.lastSuccessAt).toBeNull();
    expect(result.lastErrorAt).toBeNull();
    expect(result.tracksFailures).toBe(false);
  });

  it("distinguishes known missing configuration from unknown health", () => {
    expect(
      summarizeConnectorEvidence({
        configured: false,
        historyAvailable: true,
        tracksFailures: false,
        events: [],
      }).state,
    ).toBe("not_configured");
    expect(
      summarizeConnectorEvidence({
        configured: null,
        historyAvailable: false,
        tracksFailures: false,
        events: [],
      }).state,
    ).toBe("unknown");
  });

  it("keeps partial configuration in attention even when an older success exists", () => {
    const result = summarizeConnectorEvidence({
      configured: null,
      configurationIssue: true,
      historyAvailable: true,
      tracksFailures: false,
      events: [{ occurredAt: "2026-10-26T12:00:00.000Z", outcome: "success" }],
    });
    expect(result.state).toBe("attention");

    const route = read("src/routes/admin.connectors.tsx");
    expect(route).toContain('attention: "admin.connectors.state.attention"');
  });

  it("uses connector screen copy translated for all seven locales", () => {
    const route = read("src/routes/admin.connectors.tsx");
    const nav = read("src/routes/admin.tsx");
    expect(route).toContain('t("admin.connectors.title")');
    expect(nav).toContain('t("admin.connectors.nav")');

    for (const key of CONNECTOR_COPY_KEYS) {
      expect(route + nav).toContain(key);
      for (const locale of LOCALES) {
        expect(translate(locale, key)).not.toBe(key);
        expect(translationCoverage(locale).missing).not.toContain(key);
      }
    }
  });

  it("adds a guarded connectors route to admin navigation with recoverable data states", () => {
    const route = read("src/routes/admin.connectors.tsx");
    const nav = read("src/routes/admin.tsx");
    expect(route).toContain('createFileRoute("/admin/connectors")');
    expect(route).toContain("getAdminConnectorStatuses");
    expect(route).toContain("query.isLoading");
    expect(route).toContain("query.isError");
    expect(route).toContain('t("admin.connectors.retry")');
    expect(route).toContain('role="alert"');
    expect(nav).toContain('to: "/admin/connectors"');
  });

  it("guards connector health server-side and selects only operational evidence", () => {
    const server = read("src/lib/admin-connectors.functions.ts");
    expect(server).toContain("requireSupabaseAuth");
    expect(server).toContain("assertAdmin");
    expect(server).toContain('.from("gsc_snapshots")');
    expect(server).toContain('.from("webhook_events")');
    expect(server).toContain('.from("push_dispatch_attempts")');
    expect(server).toContain('.from("email_send_log")');
    expect(server).not.toMatch(/select\(["'][^"']*(?:recipient_email|recipient_user_id|error_message|raw_payload|secret|api_key)/i);
    expect(server).not.toContain("fcm.serviceAccountError,");
    expect(server).not.toContain("fcm.serviceAccountError)");
  });

  it("names channels whose provider receipts are not stored as unverified", () => {
    const route = read("src/routes/admin.connectors.tsx");
    expect(route).toContain('detailKey: "admin.connectors.detail.metaPixel"');
    expect(route).toContain('detailKey: "admin.connectors.detail.googleMerchant"');
    expect(route).toContain('"admin.connectors.note.feedEnabled"');
    expect(route).toContain('"admin.connectors.note.feedDisabled"');
    expect(translate("en", "admin.connectors.detail.metaPixel")).toMatch(/provider delivery is not tracked/i);
    expect(translate("en", "admin.connectors.detail.googleMerchant")).toMatch(/external feed pulls are not tracked/i);
    expect(translate("en", "admin.connectors.note.feedEnabled")).toMatch(/does not track external feed pulls/i);
    expect(route).toContain("https://docs.lovable.dev/integrations/introduction");
  });
});
