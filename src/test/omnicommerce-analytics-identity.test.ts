// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  actor: { authConfirmed: true, actorRevision: 0, user: { id: "actor-a" } as { id: string } | null },
  insert: vi.fn(),
  conversion: vi.fn(),
}));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { getState: () => harness.actor } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ insert: (...args: unknown[]) => harness.insert(...args) }) },
}));
vi.mock("@/lib/ga4-session-conversions", () => ({
  emitGa4SessionConversion: (...args: unknown[]) => harness.conversion(...args),
}));
import {
  track, flushAnalytics, getAnalyticsBuffer, getAnalyticsPersistenceHealth,
  __getPendingAnalyticsForTests, __resetAnalyticsBufferForTests,
} from "@/lib/analytics";
import { snapshotAnalyticsProps } from "@/lib/analytics-payload";
import { safeAnalyticsRoute } from "@/lib/analytics-route";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-24T15:59:55.000Z"));
  harness.actor = { authConfirmed: true, actorRevision: 0, user: { id: "actor-a" } };
  harness.insert.mockReset().mockResolvedValue({ error: null });
  harness.conversion.mockReset();
  __resetAnalyticsBufferForTests();
  window.localStorage.clear();
  window.history.replaceState({}, "", "/store");
  vi.spyOn(console, "debug").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  __resetAnalyticsBufferForTests();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("emission-bound analytics identity", () => {
  it("drops A's queued rows after switching to B and persists only B as B", async () => {
    track("actor_a_event");
    harness.actor = { authConfirmed: true, actorRevision: 1, user: { id: "actor-b" } };
    track("actor_b_event");
    await flushAnalytics();
    const rows = harness.insert.mock.calls[0][0];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "actor_b_event", user_id: "actor-b" });
    expect(getAnalyticsPersistenceHealth()).toMatchObject({ droppedStaleActor: 1, persisted: 1 });
  });

  it("does not resurrect A's old queue after A to B to A", async () => {
    track("old_a_event");
    harness.actor = { authConfirmed: true, actorRevision: 2, user: { id: "actor-a" } };
    track("new_a_event");
    await flushAnalytics();
    expect(harness.insert.mock.calls[0][0].map((r: { name: string }) => r.name)).toEqual(["new_a_event"]);
    expect(getAnalyticsPersistenceHealth().droppedStaleActor).toBe(1);
  });

  it("does not convert an unconfirmed boot identity into a later signed-in actor", async () => {
    harness.actor = { authConfirmed: false, actorRevision: 0, user: null };
    track("boot_event");
    harness.actor = { authConfirmed: true, actorRevision: 0, user: { id: "actor-a" } };
    await flushAnalytics();
    expect(harness.insert).not.toHaveBeenCalled();
    expect(getAnalyticsPersistenceHealth().droppedUnconfirmedActor).toBe(1);
  });

  it("keeps confirmed anonymous events anonymous and drops them across sign-in", async () => {
    harness.actor = { authConfirmed: true, actorRevision: 1, user: null };
    track("anonymous_event");
    await flushAnalytics();
    expect(harness.insert.mock.calls[0][0][0].user_id).toBeNull();
    track("before_login_event");
    harness.actor = { authConfirmed: true, actorRevision: 2, user: { id: "actor-b" } };
    await flushAnalytics();
    expect(harness.insert).toHaveBeenCalledTimes(1);
    expect(getAnalyticsPersistenceHealth().droppedStaleActor).toBe(1);
  });

  it("keeps emission time and path across midnight, delayed flush and navigation", async () => {
    const emittedAt = Date.now();
    track("delayed_event");
    vi.setSystemTime(new Date("2026-11-24T16:00:05.000Z"));
    window.history.replaceState({}, "", "/articles");
    await flushAnalytics();
    expect(harness.insert.mock.calls[0][0][0]).toMatchObject({
      created_at: new Date(emittedAt).toISOString(), path: "/store", user_id: "actor-a",
      props: { __analytics: { version: 2, timestamp_basis: "client_emitted", auth: "signed_in" } },
    });
  });

  it("rotates the tab analytics session across actor tenures and scopes short dedupe", () => {
    track("shared_action", { __dedupe_key: "same-button" });
    const first = getAnalyticsBuffer()[0];
    harness.actor = { authConfirmed: true, actorRevision: 1, user: { id: "actor-b" } };
    track("shared_action", { __dedupe_key: "same-button" });
    expect(getAnalyticsBuffer()).toHaveLength(2);
    expect(getAnalyticsBuffer()[1].context.sessionId).not.toBe(first.context.sessionId);
  });

  it("captures identity before an analytics subscriber switches the actor", async () => {
    const switchActor = () => {
      harness.actor = { authConfirmed: true, actorRevision: 1, user: { id: "actor-b" } };
    };
    window.addEventListener("ilwir:analytics", switchActor, { once: true });
    track("subscriber_race");
    expect(__getPendingAnalyticsForTests()[0].user_id).toBe("actor-a");
    expect(getAnalyticsBuffer()[0].context).not.toHaveProperty("userId");
    expect(getAnalyticsBuffer()[0].context).not.toHaveProperty("actorRevision");
    await flushAnalytics();
    expect(harness.insert).not.toHaveBeenCalled();
    expect(getAnalyticsPersistenceHealth().droppedStaleActor).toBe(1);
  });

  it("does not change a captured row when the caller mutates nested properties", async () => {
    const props = { source: { label: "original" }, items: [{ id: "item-1" }] };
    track("immutable_event", props);
    props.source.label = "changed";
    props.items[0].id = "item-2";
    await flushAnalytics();
    expect(harness.insert.mock.calls[0][0][0].props).toMatchObject({
      source: { label: "original" }, items: [{ id: "item-1" }],
    });
  });

  it("keeps only one DB insert in flight while bounding newly queued work", async () => {
    let finish!: (value: { error: null }) => void;
    harness.insert.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    for (let i = 0; i < 20; i++) track("first_batch", { i });
    const firstFlush = flushAnalytics();
    for (let i = 0; i < 250; i++) track("next_batch", { i });
    expect(harness.insert).toHaveBeenCalledTimes(1);
    expect(__getPendingAnalyticsForTests()).toHaveLength(200);
    expect(getAnalyticsPersistenceHealth().droppedOverflow).toBe(50);
    finish({ error: null });
    await firstFlush;
    await flushAnalytics();
    expect(harness.insert).toHaveBeenCalledTimes(2);
    expect(harness.insert.mock.calls[1][0]).toHaveLength(200);
  });

  it("drops failed insert batches, preserves backpressure and never retries an unknown outcome", async () => {
    harness.insert.mockResolvedValueOnce({ error: { message: "network outcome unknown" } });
    track("uncertain_insert");
    await flushAnalytics();
    track("later_event");
    await flushAnalytics();
    expect(harness.insert).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(61_000);
    expect(harness.insert).toHaveBeenCalledTimes(2);
    expect(harness.insert.mock.calls[1][0].map((r: { name: string }) => r.name)).toEqual(["later_event"]);
    expect(getAnalyticsPersistenceHealth()).toMatchObject({ failedBatches: 1, persisted: 1 });
  });
});

describe("consent provenance and privacy", () => {
  it.each([
    ["/invite/FixtureLongCapability_1234567890", "/invite/:code", "FixtureLongCapability_1234567890"],
    ["/invite/CODE123-Signature456", "/invite/:code", "CODE123-Signature456"],
    ["/admin/invite/StaffBearerCapability_123456", "/admin/invite/:token", "StaffBearerCapability_123456"],
    ["/ar/invite/LocalizedCapability_123456", "/invite/:code", "LocalizedCapability_123456"],
  ])("redacts actual capability route %s before every analytics observer", async (path, template, secret) => {
    window.history.replaceState({}, "", path);
    const observer=vi.fn();window.addEventListener("ilwir:analytics",observer,{once:true});
    track(path.startsWith("/admin") ? "auth.gate.result" : "invite.opened", {
      code:secret,signature:"private-signature",source:"invite",
      nested:{href:`https://user:password@ilwirsports.app${path}?token=query-secret#hash-secret`,path},
    });
    expect(getAnalyticsBuffer()[0].context.path).toBe(template);
    expect(__getPendingAnalyticsForTests()[0].path).toBe(template);
    expect(getAnalyticsBuffer()[0].props).toMatchObject({code:"[redacted]",nested:{href:template,path:template}});
    const observed=JSON.stringify([getAnalyticsBuffer(),observer.mock.calls,__getPendingAnalyticsForTests()]);
    expect(observed).not.toContain(secret);expect(observed).not.toMatch(/private-signature|query-secret|hash-secret|password@/);
    await flushAnalytics();expect(JSON.stringify(harness.insert.mock.calls)).not.toContain(secret);
  });

  it("templates private resource identifiers and path-like nested values",()=>{
    const entitlement="fixture-entitlement-private";
    const props=snapshotAnalyticsProps({nested:{url:`/api/store/download/${entitlement}?guest_token=guest-secret`,src:"/api/public/og/invite/SIGNED-CAPABILITY",referrer:"https://private.example/product/private-slug#receipt"},target:"/admin/invite/capability-other"});
    expect(props).toEqual({nested:{url:"/api/store/download/:entitlementId",src:"/api/public/og/invite/:code",referrer:"/product/:slug"},target:"/admin/invite/:token"});
    expect(JSON.stringify(props)).not.toMatch(/fixture-entitlement|guest-secret|SIGNED-CAPABILITY|private-slug|private.example/);
  });

  it("keeps registered static routes and drops unknown or malformed paths",()=>{
    expect(safeAnalyticsRoute("https://username:password@ilwirsports.app/store?token=secret#fragment")).toBe("/store");
    expect(safeAnalyticsRoute("/unregistered-path/unknown-capability")).toBeNull();
    expect(safeAnalyticsRoute("javascript:secret")).toBeNull();
    expect(safeAnalyticsRoute("/invite/%ZZ")).toBeNull();
    expect(safeAnalyticsRoute("/i%6evite/encoded-capability")).toBe("/invite/:code");
  });

  it("rejects absolute and percent-encoded worship paths before any event",async()=>{
    track("page_view",{path:"https://ilwirsports.app/ar/deen/prayer?token=private"});
    window.history.replaceState({},"","/ar/de%65n/prayer");track("page_view");
    await flushAnalytics();expect(getAnalyticsBuffer()).toEqual([]);expect(harness.insert).not.toHaveBeenCalled();
  });

  it("does not upgrade previously denied events when consent is later granted", async () => {
    window.localStorage.setItem("ilwir.ads_consent", "denied");
    track("join_success", { flow: "free", outcome: "free" });
    window.localStorage.setItem("ilwir.ads_consent", "granted");
    await flushAnalytics();
    expect(harness.conversion).not.toHaveBeenCalled();
    expect(harness.insert.mock.calls[0][0][0].props.__analytics.advertising_consent).toBe("denied");
    track("join_success", { flow: "free", outcome: "free" });
    expect(harness.conversion).toHaveBeenCalledTimes(1);
  });

  it("does not call the advertising bridge when a subscriber withdraws consent", () => {
    window.localStorage.setItem("ilwir.ads_consent", "granted");
    window.addEventListener("ilwir:analytics", () => {
      window.localStorage.setItem("ilwir.ads_consent", "denied");
    }, { once: true });
    track("join_success", { flow: "free", outcome: "free" });
    expect(harness.conversion).not.toHaveBeenCalled();
  });

  it("never treats unset or malformed advertising choices as permission", () => {
    track("join_success", { flow: "free", outcome: "free" });
    window.localStorage.setItem("ilwir.ads_consent", "true");
    track("join_success", { flow: "paid", outcome: "paid" });
    expect(harness.conversion).not.toHaveBeenCalled();
    expect(getAnalyticsBuffer().every((event) => event.context.advertisingConsent === "unset")).toBe(true);
  });

  it("keeps all worship exclusions before the buffer, subscriber, conversion and DB", async () => {
    const observer = vi.fn();
    window.addEventListener("ilwir:analytics", observer);
    for (const name of ["prayer_saved", "deen.view", "barakah.action", "settings.barakah_toggled"]) {
      track(name);
    }
    track("page_view", { path: "/deen" });
    window.history.replaceState({}, "", "/ar/deen/prayer");
    track("page_view");
    await flushAnalytics();
    window.removeEventListener("ilwir:analytics", observer);
    expect(observer).not.toHaveBeenCalled();
    expect(getAnalyticsBuffer()).toEqual([]);
    expect(harness.insert).not.toHaveBeenCalled();
    expect(harness.conversion).not.toHaveBeenCalled();
  });

  it("removes credential, contact, private-message and query-capability payloads before observation", async () => {
    track("error_outcome", {
      code: "checkout_timeout",
      email: "person@example.invalid",
      token: "private-capability",
      details: { password: "not-a-real-password", message: "private customer message", status: 503 },
      path: "/orders?token=private-capability#secret",
      note: "person@example.invalid",
    });
    const props = getAnalyticsBuffer()[0].props;
    expect(props).toEqual({
      code: "checkout_timeout", details: { status: 503 }, path: "/orders", note: "[redacted]",
    });
    await flushAnalytics();
    expect(JSON.stringify(harness.insert.mock.calls[0])).not.toMatch(/private-capability|private customer|person@example/);
  });

  it("bounds recursive, cyclic and oversized payloads without blocking the caller", () => {
    const cycle: Record<string, unknown> = { number: 1 };
    cycle.self = cycle;
    expect(snapshotAnalyticsProps(cycle)).toEqual({ number: 1 });
    const bounded = snapshotAnalyticsProps({ items: Array.from({ length: 100 }, (_, i) => i), long: "a".repeat(1_000) });
    expect(bounded?.items).toHaveLength(20);
    expect(bounded?.long).toHaveLength(256);
  });
});
