import { cleanup, renderHook, act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({
  actor: "staff-a", revision: 1, subscriptions: [] as Array<{options: any; callback: () => void}>,
  status: null as null | ((status: string) => void), stop: vi.fn(), invalidate: vi.fn(),
}));
vi.mock("@/lib/auth-boot", () => ({authBoot: {getState: () => ({authConfirmed: true, user: {id:h.actor}, actorRevision:h.revision})}}));
vi.mock("@tanstack/react-query", () => ({useQueryClient: () => ({invalidateQueries: h.invalidate})}));
vi.mock("@/integrations/supabase/safe-channel", () => ({
  createSafeChannel: (_topic: string, configure: (ch: any) => void, status: (value:string)=>void) => {
    const ch = {on: (_event:string, options:any, callback:()=>void) => {h.subscriptions.push({options, callback}); return ch;}};
    configure(ch); h.status = status; return h.stop;
  }
}));
import { useAdminOrderDetailRealtime } from "@/hooks/use-admin-order-detail-realtime";
const id = "12d48a5a-c91e-4e07-8fa6-690dfc922d99";
beforeEach(() => {h.actor="staff-a";h.revision=1;h.subscriptions=[];h.status=null;h.stop.mockClear();h.invalidate.mockClear();});
afterEach(cleanup);
describe("R119 scoped order detail invalidation", () => {
  it("refetches authoritative order detail and list after order/payment events and reconnection", () => {
    const {unmount}=renderHook(()=>useAdminOrderDetailRealtime(id,"staff-a",1,true));
    expect(h.subscriptions.map(s=>[s.options.table,s.options.filter])).toEqual([["orders","id=eq."+id],["payments","order_id=eq."+id],["payments","order_id=eq."+id]]);
    act(()=>h.status?.("SUBSCRIBED"));
    expect(h.invalidate).toHaveBeenCalledWith({queryKey:["admin-order-detail",id,"staff-a",1],exact:true});
    expect(h.invalidate).toHaveBeenCalledWith({queryKey:["admin-orders"]});
    h.invalidate.mockClear();
    act(()=>h.subscriptions[1].callback());
    expect(h.invalidate).toHaveBeenCalledTimes(2);
    unmount(); expect(h.stop).toHaveBeenCalledOnce();
    h.invalidate.mockClear(); act(()=>h.subscriptions[0].callback()); expect(h.invalidate).not.toHaveBeenCalled();
  });
  it("does not subscribe without a successful authorized read or matching actor", () => {
    renderHook(()=>useAdminOrderDetailRealtime(id,"staff-a",1,false));
    renderHook(()=>useAdminOrderDetailRealtime(id,"staff-b",1,true));
    expect(h.subscriptions).toHaveLength(0);
  });
  it("discards old callbacks on account change", () => {
    renderHook(()=>useAdminOrderDetailRealtime(id,"staff-a",1,true));
    h.actor="staff-b"; h.revision=2;
    act(()=>h.status?.("SUBSCRIBED"));
    act(()=>h.subscriptions[0].callback());
    expect(h.invalidate).not.toHaveBeenCalled();
  });
});
