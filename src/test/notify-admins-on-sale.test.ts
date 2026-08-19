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
  const eq = vi.fn();
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  return { notifyUsers, eq, select, from };
});
const { notifyUsers, eq, select, from } = h;

vi.mock("@/lib/notify.server", () => ({ notifyUsers: h.notifyUsers }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: h.from } }));

import { notifyAdmins } from "@/lib/notify-admins.server";

afterEach(() => {
  notifyUsers.mockClear();
  eq.mockReset();
  select.mockClear();
  from.mockClear();
});

describe("notifyAdmins", () => {
  it("resolves admin ids (deduped) and forwards to notifyUsers", async () => {
    eq.mockResolvedValueOnce({
      data: [{ user_id: "a1" }, { user_id: "a2" }, { user_id: "a1" }],
    });
    const res = await notifyAdmins({
      title: "New sale 🛒",
      body: "MYR 149.00 order paid by a member.",
      url: "/admin/store/preview/order/o1",
      dedupeKey: "admin_store_sale:o1",
      event: "admin_store_sale",
    });
    expect(from).toHaveBeenCalledWith("user_roles");
    expect(eq).toHaveBeenCalledWith("role", "admin");
    expect(res).toEqual({ admins: 2, delivered: true });
    expect(notifyUsers).toHaveBeenCalledTimes(1);
    const arg = notifyUsers.mock.calls[0][0];
    expect(arg.userIds).toEqual(["a1", "a2"]);
    expect(arg.dedupeKey).toBe("admin_store_sale:o1");
    expect(arg.title).toBe("New sale 🛒");
  });

  it("no-ops (no notifyUsers) when there are zero admins", async () => {
    eq.mockResolvedValueOnce({ data: [] });
    const res = await notifyAdmins({
      title: "x",
      body: "y",
      url: "/z",
      dedupeKey: "k",
    });
    expect(res).toEqual({ admins: 0, delivered: false });
    expect(notifyUsers).not.toHaveBeenCalled();
  });

  it("fails closed (never throws) when the query rejects", async () => {
    eq.mockRejectedValueOnce(new Error("db down"));
    const res = await notifyAdmins({ title: "x", body: "y", url: "/z", dedupeKey: "k" });
    expect(res).toEqual({ admins: 0, delivered: false });
    expect(notifyUsers).not.toHaveBeenCalled();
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

  it("calls notifyAdmins with a per-order dedupe key inside the paid branch", () => {
    const paidIdx = src.indexOf('newPaymentStatus === "succeeded"');
    expect(paidIdx).toBeGreaterThan(-1);
    const branch = src.slice(paidIdx);
    expect(branch).toMatch(/notifyAdmins\(/);
    expect(branch).toMatch(/dedupeKey:\s*`admin_store_sale:\$\{orderId\}`/);
  });
});
