import { createFileRoute, Link, Outlet, isRedirect, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getStaffRole } from "@/lib/admin.functions";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import {
  LayoutDashboard,
  Flag,
  Users,
  Megaphone,
  Star,
  ShoppingBag,
  Receipt,
  CreditCard,
  Building2,
  QrCode,
  Truck,
  LineChart,
  ShieldCheck,
  LogOut,
  Menu,
  Search,
  Bell,
  Command,
} from "lucide-react";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Admin · ILWIR" }, { name: "robots", content: "noindex,nofollow" }] }),
  beforeLoad: async () => {
    // Never run auth checks during SSR — Supabase session lives in localStorage
    // on the client. Letting SSR throw a redirect here is what produces the
    // ERR_TOO_MANY_REDIRECTS chain.
    if (typeof window === "undefined") return;

    const { data: sessionRes } = await supabase.auth.getSession();
    if (!sessionRes.session) {
      throw redirect({ to: "/admin/login" as any });
    }

    try {
      const res = await getStaffRole();
      if (!res?.isStaff) {
        throw redirect({ to: "/admin/login" as any });
      }
    } catch (e: any) {
      if (isRedirect(e)) throw e;
      // Network / transient errors: do NOT redirect (that causes the loop).
      // Surface the error in the route's errorComponent instead.
      console.error("[admin] staff check failed", e);
      throw new Error(e?.message ?? "Failed to verify admin access");
    }
  },
  component: AdminShell,
  errorComponent: ({ error }) => (
    <div className="min-h-dvh flex items-center justify-center bg-[#02080a] text-emerald-50 p-6">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">Admin unavailable</h1>
        <p className="mt-2 text-sm text-emerald-200/60">{error.message}</p>
        <Link to={"/admin/login" as any} className="mt-4 inline-block text-emerald-300 underline">
          Back to admin sign-in
        </Link>
      </div>
    </div>
  ),
});

const NAV = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { to: "/admin/analytics", label: "Analytics", icon: LineChart },
  { to: "/admin/reports", label: "Reports", icon: Flag },
  { to: "/admin/users", label: "Users", icon: Users },
  { to: "/admin/roles", label: "Roles", icon: ShieldCheck },
  { to: "/admin/sponsors", label: "Sponsors", icon: Building2 },
  { to: "/admin/store", label: "Store", icon: ShoppingBag },
  { to: "/admin/orders", label: "Orders", icon: Receipt },
  { to: "/admin/payments", label: "Payments", icon: CreditCard },
  { to: "/admin/shipping", label: "Shipping", icon: Truck },
  { to: "/admin/featured", label: "Featured", icon: Star },
  { to: "/admin/announcements", label: "Announcements", icon: Megaphone },
  { to: "/admin/qr", label: "DuitNow QR", icon: QrCode },
];

function AdminShell() {
  const navigate = useNavigate();
  async function logout() {
    await supabase.auth.signOut();
    navigate({ to: "/admin/login" as any });
  }
  return (
    <div className="min-h-dvh bg-[#02080a] text-emerald-50">
      <div className="mx-auto flex max-w-7xl">
        <aside className="hidden md:flex w-60 shrink-0 flex-col border-r border-emerald-900/30 bg-black/40 p-4 min-h-dvh sticky top-0">
          <div className="mb-6 px-2">
            <p className="font-display text-lg font-bold tracking-wide text-emerald-200">ILWIR Admin</p>
            <p className="text-[11px] text-emerald-200/40">Staff console</p>
          </div>
          <nav className="flex flex-col gap-1">
            {NAV.map((n) => (
              <Link
                key={n.to}
                to={n.to as any}
                activeOptions={{ exact: !!n.exact }}
                className="group flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-emerald-100/70 hover:bg-emerald-500/10 hover:text-emerald-50"
                activeProps={{ className: "bg-emerald-500/15 text-emerald-50 ring-1 ring-emerald-400/30" }}
              >
                <n.icon className="h-4 w-4" />
                {n.label}
              </Link>
            ))}
          </nav>
          <button
            onClick={logout}
            className="mt-auto flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-emerald-200/60 hover:bg-rose-500/10 hover:text-rose-200"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </aside>
        <main className="flex-1 min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
