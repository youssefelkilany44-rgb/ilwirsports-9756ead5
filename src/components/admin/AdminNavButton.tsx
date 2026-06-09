/**
 * AdminNavButton — reliable navigation CTA for admin SEO tabs.
 *
 * Wraps useNavigate with:
 *  - pre-flight Supabase session check (so we skip the silent
 *    requireAdminSession redirect that makes Links feel "dead")
 *  - pending state + sonner toast feedback
 *  - explicit redirect to /admin/login with `?redirect=<from>` when the
 *    session is missing
 *  - module-level signal (lastNavBlock) the AdminTabDiagnostics panel can
 *    surface so the operator can see why a click went nowhere
 */
import { useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type NavBlock = { at: number; from: string; to: string; reason: string } | null;
let _lastBlock: NavBlock = null;
const _listeners = new Set<(b: NavBlock) => void>();

export function getLastNavBlock(): NavBlock {
  return _lastBlock;
}

export function subscribeNavBlock(fn: (b: NavBlock) => void): () => void {
  _listeners.add(fn);
  return () => _listeners.delete(fn);
}

function setLastBlock(b: NavBlock) {
  _lastBlock = b;
  _listeners.forEach((l) => l(b));
}

export interface AdminNavButtonProps {
  to: string;
  params?: Record<string, string>;
  search?: Record<string, unknown>;
  children: React.ReactNode;
  variant?: "primary" | "secondary";
  className?: string;
  pendingLabel?: string;
}

export function AdminNavButton({
  to,
  params,
  search,
  children,
  variant = "primary",
  className,
  pendingLabel = "Opening…",
}: AdminNavButtonProps) {
  const navigate = useNavigate();
  const from = useRouterState({ select: (s) => s.location.pathname });
  const [pending, setPending] = useState(false);

  const base =
    variant === "primary"
      ? "rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
      : "rounded-md border border-border px-4 py-2 text-sm text-foreground hover:border-primary disabled:opacity-60";

  async function handleClick() {
    if (pending) return;
    setPending(true);
    const t = toast.loading(pendingLabel);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        setLastBlock({
          at: Date.now(),
          from,
          to,
          reason: "no-session",
        });
        toast.error("Session expired — sign in again", { id: t });
        await navigate({
          to: "/admin/login" as never,
          search: { redirect: from } as never,
        });
        return;
      }
      await navigate({ to: to as never, params: params as never, search: search as never });
      toast.dismiss(t);
    } catch (err: any) {
      setLastBlock({
        at: Date.now(),
        from,
        to,
        reason: err?.message ?? "navigation-failed",
      });
      toast.error(`Navigation failed: ${err?.message ?? "unknown error"}`, { id: t });
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      className={className ?? base}
      data-admin-nav-button
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
