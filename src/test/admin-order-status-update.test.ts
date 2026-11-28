import { requireOrderWriteAck } from "@/lib/store/order-write-ack";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { checkOrderTransition } from "@/lib/order-transitions";

describe("S-A01 and S-A02: Admin Order Status Update (Mark Packed)", () => {
  describe("Static code contracts", () => {
    it("admin.orders.tsx mutation has an onError handler to prevent crashing to router defaultErrorComponent", () => {
      const src = readFileSync("src/routes/admin.orders.tsx", "utf8");
      const start = src.indexOf("const mutation = useMutation(");
      const end = src.indexOf("function advance(", start);
      expect(start).toBeGreaterThan(-1);
      expect(end).toBeGreaterThan(start);
      const mutBody = src.slice(start, end);
      expect(mutBody).toContain("onError");
    });

    it("the paid-order action reads 'Mark Packed' (not 'Mark Processing')", () => {
      // The label moved out of the route when admin.orders.$id.tsx was decomposed
      // (990 -> 617 lines). Assert it where it now lives, and assert the label table
      // that drives it, so the check survives the next component split. The union of
      // both files is searched rather than one path, because a grep against a single
      // route file measures file layout, not behaviour.
      const label = readFileSync("src/lib/order-status-flow.ts", "utf8");
      const actions = readFileSync("src/components/admin/OrderDetailActions.tsx", "utf8");
      const route = readFileSync("src/routes/admin.orders.$id.tsx", "utf8");
      const all = [label, actions, route].join(" ");
      expect(all).not.toContain("Mark Processing");
      expect(label).toMatch(/paid:\s*\{\s*label:\s*"Mark Packed",\s*next:\s*"packed"\s*\}/);
      expect(actions).toContain("Mark Packed");
    });

    it("STAFF_ROLES in admin.functions.ts includes 'super_admin'", () => {
      const src = readFileSync("src/lib/admin.functions.ts", "utf8");
      const staffRolesMatch = src.match(/const\s+STAFF_ROLES\s*=\s*\[([\s\S]*?)\]\s*as\s*const/);
      expect(staffRolesMatch).not.toBeNull();
      expect(staffRolesMatch![1]).toContain('"super_admin"');
    });

    it("updateOrderStatus in admin.functions.ts accepts 'super_admin'", () => {
      const src = readFileSync("src/lib/admin.functions.ts", "utf8");
      const fnStart = src.indexOf("export const updateOrderStatus");
      const fnBody = src.slice(fnStart, fnStart + 1200);
      expect(fnBody).toMatch(/assertStaff\([^)]*super_admin/);
    });
  });

  describe("Fulfilment transition flow (S-A02)", () => {
    it("allows legal fulfilment progression: paid -> packed -> shipped -> delivered", () => {
      expect(checkOrderTransition("paid", "packed")).toEqual({ ok: true, noop: false });
      expect(checkOrderTransition("packed", "shipped")).toEqual({ ok: true, noop: false });
      expect(checkOrderTransition("shipped", "delivered")).toEqual({ ok: true, noop: false });
    });

    it("forbids illegal backwards transition from packed to paid or pending", () => {
      expect(checkOrderTransition("packed", "paid").ok).toBe(false);
      expect(checkOrderTransition("packed", "pending").ok).toBe(false);
    });
  });

  describe("Database migration triggers for guest orders", () => {
    it("migration exists to fix orders_post_status_to_support and post_order_support_message for guest orders", () => {
      const fixMigrationPath = "supabase/migrations/20260904030800_fix_guest_order_support_trigger.sql";
      let content = "";
      try {
        content = readFileSync(fixMigrationPath, "utf8");
      } catch {
        content = "";
      }
      expect(content).toContain("orders_post_status_to_support");
      expect(content).toContain("NEW.user_id IS NOT NULL");
      expect(content).toContain("post_order_support_message");
      expect(content).toContain("_user_id IS NULL");
    });
  });
});

 describe("R110 admin write acknowledgement",()=> {
 it("both order views require a positive write acknowledgement before success",()=>{
  const list=readFileSync("src/routes/admin.orders.tsx","utf8");
  const detail=readFileSync("src/routes/admin.orders.$id.tsx","utf8");
  expect(list).toMatch(/requireOrderWriteAck\(await update\(/);
  expect(detail).toMatch(/requireOrderWriteAck\(await transitionFn\(/);
 });
 });

 it("rejects failure envelopes and mismatched detail acknowledgements",()=>{
  expect(()=>requireOrderWriteAck({fallback:true,error:"SERVER_FN_TRANSIENT_FAILURE"})).toThrow();
  expect(()=>requireOrderWriteAck({ok:true,fallback:true})).toThrow();
  expect(()=>requireOrderWriteAck({ok:true,order:{id:"other",status:"packed"}},{id:"expected",status:"packed"})).toThrow();
  expect(()=>requireOrderWriteAck({ok:true,order:{id:"expected",status:"paid"}},{id:"expected",status:"packed"})).toThrow();
  expect(requireOrderWriteAck({ok:true})).toEqual({ok:true});
  expect(requireOrderWriteAck({ok:true,order:{id:"expected",status:"packed"}},{id:"expected",status:"packed"}).order.status).toBe("packed");
 });
