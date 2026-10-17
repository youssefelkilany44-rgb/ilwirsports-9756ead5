/**
 * notifyAdmins fan-out + the HitPay "new sale" admin ping.
 *
 * A solo store owner must be notified on every paid order. The webhook already
 * notifies the BUYER; this pins the ADMIN-side ping so it can't silently
 * regress: (1) the shared notifyAdmins helper resolves admin ids and forwards
 * to notifyUsers, fails closed on error, and no-ops with zero admins; (2) the
 * HitPay webhook actually wires it into the succeeded branch, deduped by order.
 */
import { readFileSync } from "fs";
import { join } from "path";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const notifyUsers = vi.fn().mockResolvedValue({ ok: true });
  const inRoles = vi.fn();
  const select = vi.fn(() => ({ in: inRoles }));
  const from = vi.fn(() => ({ select }));
  const getUserById = vi.fn();
  const sendEmail = vi.fn().mockResolvedValue({ sent: true, messageId: "m1" });
  return { notifyUsers, inRoles, select, from, getUserById, sendEmail };
});
const { notifyUsers, inRoles, select, from, getUserById, sendEmail } = h;

vi.mock("@/lib/notify.server", () => ({ notifyUsers: h.notifyUsers }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: h.from, auth: { admin: { getUserById: h.getUserById } } },
}));
vi.mock("@/lib/email/send.server", () => ({ sendTransactionalEmailServer: h.sendEmail }));

import { notifyAdmins } from "@/lib/notify-admins.server";

afterEach(() => {
  notifyUsers.mockClear();
  inRoles.mockReset();
  notifyUsers.mockResolvedValue({ ok: true });
  select.mockClear();
  from.mockClear();
  getUserById.mockReset();
  sendEmail.mockClear();
});

describe("notifyAdmins", () => {
  it("resolves admin ids (deduped) and forwards to notifyUsers", async () => {
    inRoles.mockResolvedValueOnce({
      data: [{ user_id: "a1", role: "admin" }, { user_id: "a2", role: "super_admin" }, { user_id: "a1", role: "super_admin" }],
    });
    const res = await notifyAdmins({
      title: "New sale 🛒",
      body: "MYR 149.00 order paid by a member.",
      url: "/admin/store/preview/order/o1",
      dedupeKey: "admin_store_sale:o1",
      event: "admin_store_sale",
    });
    expect(from).toHaveBeenCalledWith("user_roles");
    expect(inRoles).toHaveBeenCalledWith("role", ["admin", "super_admin"]);
    expect(res).toEqual({ admins: 2, delivered: true, emailed: 0 });
    expect(notifyUsers).toHaveBeenCalledTimes(1);
    const arg = notifyUsers.mock.calls[0][0];
    expect(arg.userIds).toEqual(["a1", "a2"]);
    expect(arg.dedupeKey).toBe("admin_store_sale:o1");
    expect(arg.suppressEmailFallback).toBe(false);
    expect(arg.title).toBe("New sale 🛒");
    // No alsoEmail → no email path.
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("alsoEmail: true → emails every admin via the event-notification template (deduped, absolute url)", async () => {
    inRoles.mockResolvedValueOnce({ data: [{ user_id: "a1", role: "admin" }, { user_id: "a2", role: "super_admin" }] });
    getUserById.mockImplementation(async (uid: string) => ({
      data: { user: { email: `${uid}@ilwir.test` } },
    }));
    const res = await notifyAdmins({
      title: "New sale 🛒",
      body: "MYR 149.00 order paid by a guest.",
      url: "/admin/orders/o1",
      dedupeKey: "admin_store_sale:o1",
      alsoEmail: true,
    });
    expect(res).toEqual({ admins: 2, delivered: true, emailed: 2 });
    expect(sendEmail).toHaveBeenCalledTimes(2);
    const c0 = sendEmail.mock.calls[0][0];
    expect(c0.templateName).toBe("event-notification");
    expect(c0.recipientEmail).toBe("a1@ilwir.test");
    expect(c0.idempotencyKey).toBe("admin_store_sale:o1:email:a1");
    expect(c0.templateData.url).toBe("https://ilwirsports.app/admin/orders/o1");
    expect(notifyUsers.mock.calls[0][0].suppressEmailFallback).toBe(true);
  });

  it("alsoEmail: true skips admins with no email, still counts the ones sent", async () => {
    inRoles.mockResolvedValueOnce({ data: [{ user_id: "a1", role: "admin" }, { user_id: "a2", role: "super_admin" }] });
    getUserById.mockImplementation(async (uid: string) => ({
      data: { user: { email: uid === "a1" ? "a1@ilwir.test" : null } },
    }));
    const res = await notifyAdmins({
      title: "t",
      body: "b",
      url: "/admin/orders/o2",
      dedupeKey: "admin_store_sale:o2",
      alsoEmail: true,
    });
    expect(res.emailed).toBe(1);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("no-ops (no notifyUsers) when there are zero admins", async () => {
    inRoles.mockResolvedValueOnce({ data: [] });
    const res = await notifyAdmins({
      title: "x",
      body: "y",
      url: "/z",
      dedupeKey: "k",
    });
    expect(res).toEqual({ admins: 0, delivered: false, emailed: 0 });
    expect(notifyUsers).not.toHaveBeenCalled();
  });

  it("fails closed (never throws) when the query rejects", async () => {
    inRoles.mockRejectedValueOnce(new Error("db down"));
    const res = await notifyAdmins({ title: "x", body: "y", url: "/z", dedupeKey: "k" });
    expect(res).toEqual({ admins: 0, delivered: false, emailed: 0 });
    expect(notifyUsers).not.toHaveBeenCalled();
  });

  it("does not claim delivery when history enqueue fails, while still emailing admins", async () => {
    inRoles.mockResolvedValueOnce({ data: [{ user_id: "a1", role: "admin" }] });
    notifyUsers.mockResolvedValueOnce({ ok: false });
    getUserById.mockResolvedValueOnce({ data: { user: { email: "a1@ilwir.test" } } });
    const res = await notifyAdmins({ title: "Sale", body: "Paid", url: "/admin/orders/o1", dedupeKey: "k1", alsoEmail: true });
    expect(res).toEqual({ admins: 1, delivered: false, emailed: 1 });
  });

  it("still emails every admin when the push/history call throws", async () => {
    inRoles.mockResolvedValueOnce({ data: [{ user_id: "a1", role: "admin" }, { user_id: "a2", role: "super_admin" }] });
    notifyUsers.mockRejectedValueOnce(new Error("push unavailable"));
    getUserById.mockImplementation(async (uid: string) => ({
      data: { user: { email: `${uid}@ilwir.test` } },
    }));

    const res = await notifyAdmins({
      title: "Sale",
      body: "Paid",
      url: "/admin/orders/o1",
      dedupeKey: "admin_store_sale:o1",
      alsoEmail: true,
    });

    expect(res).toEqual({ admins: 2, delivered: false, emailed: 2 });
    expect(sendEmail).toHaveBeenCalledTimes(2);
  });

  it("continues to the next admin when one merchant email fails", async () => {
    inRoles.mockResolvedValueOnce({ data: [{ user_id: "a1", role: "admin" }, { user_id: "a2", role: "super_admin" }] });
    getUserById.mockImplementation(async (uid: string) => ({
      data: { user: { email: `${uid}@ilwir.test` } },
    }));
    sendEmail.mockRejectedValueOnce(new Error("provider unavailable"));
    sendEmail.mockResolvedValueOnce({ sent: true });

    const res = await notifyAdmins({
      title: "Sale",
      body: "Paid",
      url: "/admin/orders/o1",
      dedupeKey: "admin_store_sale:o1",
      alsoEmail: true,
    });

    expect(res).toEqual({ admins: 2, delivered: true, emailed: 1 });
    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(sendEmail.mock.calls[1][0].recipientEmail).toBe("a2@ilwir.test");
  });
});

describe("HitPay webhook wires the admin sale ping", () => {
  const src = readFileSync(
    join(process.cwd(), "src/routes/api.public.webhooks.hitpay.ts"),
    "utf8",
  );

  it("imports the shared notify-admins helper", () => {
    expect(src).toMatch(/import\(\s*["']@\/lib\/notify-admins\.server["']\s*\)/);
  });

  it("uses the same per-order admin email key on paid and replay paths", () => {
    const helper = src.slice(
      src.indexOf("async function deliverPaidStoreMessages"),
      src.indexOf("async function replayPaidStoreMessages"),
    );
    // The paid path notifies through notifyAdminsWithRetry, which delegates to notifyAdmins.
    // The per-order dedupe key and the email flag are asserted on the wrapper and the helper.
    expect(helper).toMatch(/notifyAdminsWithRetry\(/);
    expect(src).toMatch(/notifyAdmins\(args\)/);
    expect(helper).toMatch(/dedupeKey:\s*`admin_store_sale:\$\{orderId\}`/);
    expect(src).toMatch(/suppressEmailFallback|alsoEmail:\s*true/);
    const paidBranch = src.slice(src.lastIndexOf('if (newPaymentStatus === "succeeded") {'));
    expect(paidBranch).toMatch(/await deliverPaidStoreMessages\(orderId, order/);
    const replay = src.slice(src.indexOf("async function replayPaidStoreMessages"), src.indexOf("export const Route"));
    expect(replay).toMatch(/await deliverPaidStoreMessages\(orderId, order/);
  });
});
