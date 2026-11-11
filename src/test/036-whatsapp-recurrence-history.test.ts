import { describe, expect, it } from "vitest";
import { canonicalWhatsAppGroupInvite } from "@/lib/whatsapp-group-invite";
import {
  nextSessionSeriesBoundary,
  singleVisibleSeriesOccurrence,
} from "@/lib/session-series-visibility";
import { deriveMineList, deriveNearbyList } from "@/lib/sessions-list-derive";
import { occurrenceStarts } from "@/lib/session-recurrence";

const CODE = "AbCdEfGhIjKlMnOpQrStUv";
const ROOT = {
  id: "root",
  title: "RSX 9pm to 11pm",
  start_at: "2026-11-11T13:00:00.000Z",
  end_at: "2026-11-11T15:00:00.000Z",
  recurrence_rule: "FREQ=WEEKLY",
  parent_session_id: null,
  status: "scheduled",
};
const CHILD = {
  ...ROOT,
  id: "child-1",
  start_at: "2026-11-18T13:00:00.000Z",
  end_at: "2026-11-18T15:00:00.000Z",
  parent_session_id: ROOT.id,
};
const CHILD2 = {
  ...ROOT,
  id: "child-2",
  start_at: "2026-11-25T13:00:00.000Z",
  end_at: "2026-11-25T15:00:00.000Z",
  parent_session_id: ROOT.id,
};
const t = (iso: string) => Date.parse(iso);

describe("Spec036 A67 WhatsApp copied group invites", () => {
  it("accepts and strips real WhatsApp sharing parameter SHAPES", () => {
    const base = `https://chat.whatsapp.com/${CODE}`;
    expect(canonicalWhatsAppGroupInvite(`${base}?s=cl&p=a&iam=2`)).toBe(base);
    expect(canonicalWhatsAppGroupInvite(`  ${base}?s=cl&p=a&iam=2#group  `)).toBe(base);
    expect(canonicalWhatsAppGroupInvite(base + "/")).toBe(base);
    expect(canonicalWhatsAppGroupInvite(base)).toBe(base);
  });
  it("refuses host spoofing, credentials, non-HTTPS and corrupt invite paths", () => {
    for (const bad of [
      `http://chat.whatsapp.com/${CODE}`,
      `https://chat.whatsapp.com.evil.test/${CODE}`,
      `https://attacker@chat.whatsapp.com/${CODE}`,
      `https://chat.whatsapp.com:444/${CODE}`,
      `https://chat.whatsapp.com/${CODE}/extra`,
      `https://chat.whatsapp.com/%2F${CODE}`,
      "https://chat.whatsapp.com/short",
      " ",
    ]) {
      expect(canonicalWhatsAppGroupInvite(bad)).toBeNull();
    }
  });
  it("always returns the database CHECK-approved bare invite", () => {
    const base = canonicalWhatsAppGroupInvite(`https://chat.whatsapp.com/${CODE}?q=1`);
    expect(base).toMatch(/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,}$/);
  });
});

describe("Spec036 A66 recurrence one visible occurrence at a time", () => {
  it("uses the live/next game until exactly 11pm MYT, then next Wednesday", () => {
    const rows = [ROOT, CHILD, CHILD2];
    expect(singleVisibleSeriesOccurrence(rows, t("2026-11-11T14:59:59.999Z")).map((s) => s.id)).toEqual(["root"]);
    expect(singleVisibleSeriesOccurrence(rows, t("2026-11-11T15:00:00.000Z")).map((s) => s.id)).toEqual(["child-1"]);
    expect(singleVisibleSeriesOccurrence(rows, t("2026-11-18T15:00:00.000Z")).map((s) => s.id)).toEqual(["child-2"]);
    expect(nextSessionSeriesBoundary(rows, t("2026-11-11T14:00:00Z"))).toBe(t("2026-11-11T15:00:00Z"));
  });
  it("does not mutate rows, and leaves unrelated one-off games untouched", () => {
    const oneOff = { ...ROOT, id: "unrelated", recurrence_rule: null, parent_session_id: null };
    const source = [CHILD2, oneOff, ROOT, CHILD];
    const before = source.map((x) => x.id);
    expect(singleVisibleSeriesOccurrence(source, t("2026-11-11T14:00:00Z")).map((s) => s.id)).toEqual(["unrelated", "root"]);
    expect(source.map((x) => x.id)).toEqual(before);
  });
  it("does not show cancelled occurrences; moves to next remaining scheduled row", () => {
    expect(singleVisibleSeriesOccurrence([{ ...ROOT, status: "cancelled" }, CHILD], t("2026-11-11T14:00:00Z")).map((s) => s.id)).toEqual(["child-1"]);
  });
  it.each([
    ["FREQ=DAILY", "2026-11-12T13:00:00.000Z"],
    ["FREQ=WEEKLY", "2026-11-18T13:00:00.000Z"],
    ["FREQ=WEEKLY;INTERVAL=2", "2026-11-25T13:00:00.000Z"],
    ["FREQ=MONTHLY", "2026-12-11T13:00:00.000Z"],
  ])("%s keeps local 9pm clock in Malaysia", (rule, next) => {
    expect(occurrenceStarts(rule, ROOT.start_at, 2)[1]).toBe(next);
  });
  it("collapses nearby and My Sessions hosting but retains every completed history record", () => {
    const filters = { skill: "any", gender: "any", visibility: "any", barakah: false, liveOnly: false, sortMode: "soonest" as const };
    expect(deriveNearbyList([ROOT, CHILD], filters, { sortMode: "soonest", subTab: "nearby", isMineTab: false }, t("2026-11-11T14:00:00Z")).map((s) => s.id)).toEqual(["root"]);
    expect(deriveMineList({ hosting: [ROOT, CHILD] }, { subTab: "hosting", now: t("2026-11-11T14:00:00Z") }).map((s) => (s as any).id)).toEqual(["root"]);
    expect(deriveMineList({ completed: [ROOT], archived: [CHILD] }, { subTab: "history", now: t("2026-12-01T12:00:00Z") }).map((s) => (s as any).id)).toEqual(["child-1", "root"]);
  });
  it("does not change SSR-stable order before the viewer clock mounts", () => {
    expect(singleVisibleSeriesOccurrence([ROOT, CHILD], null).map((s) => s.id)).toEqual(["root", "child-1"]);
  });
});

describe("Spec036 A65 History is globally newest-to-oldest across statuses", () => {
  it("places September before cancelled July and May", () => {
    const sep = { id: "sep", start_at: "2026-09-16T12:15:00Z", end_at: "2026-09-16T13:45:00Z" };
    const july = { id: "july", start_at: "2026-07-08T04:04:00+08:00", end_at: "2026-07-08T05:04:00+08:00" };
    const may = { id: "may", start_at: "2026-05-26T08:00:00+08:00", end_at: "2026-05-26T09:30:00+08:00" };
    const out = deriveMineList({ completed: [sep], archived: [july, may] }, { subTab: "history", now: t("2026-11-11T10:00:00Z") });
    expect(out.map((s: any) => s.id)).toEqual(["sep", "july", "may"]);
  });
});
