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
import { useRef, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { currentSession } from "@/lib/current-user";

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
  actionName?: string;
  onDiagnostic?: (diagnostic: AdminNavDiagnostic) => void;
}

export type AdminNavDiagnostic = {
  action: string;
  at: number;
  phase: "started" | "succeeded" | "failed" | "blocked";
  requestParams: Record<string, unknown>;
  statusCode: number | null;
  responseSummary: Record<string, unknown>;
  errorMessage: string | null;
};

export function AdminNavButton({
  to,
  params,
  search,
  children,
  variant = "primary",
  className,
  pendingLabel = "Opening…",
  actionName = "Admin navigation",
  onDiagnostic,
}: AdminNavButtonProps) {
  const navigate = useNavigate();
  const from = useRouterState({ select: (s) => s.location.pathname });
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);

  const base =
    variant === "primary"
      ? "rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
      : "rounded-md border border-border px-4 py-2 text-sm text-foreground hover:border-primary disabled:opacity-60";

  function emit(partial: Omit<AdminNavDiagnostic, "action" | "at" | "requestParams">) {
    onDiagnostic?.({
      action: actionName,
      at: Date.now(),
      requestParams: { from, to, params: params ?? null, search: search ?? null },
      ...partial,
    });
  }

  async function handleClick() {
    if (pendingRef.current) {
      emit({
        phase: "blocked",
        statusCode: 409,
        responseSummary: {
          duplicateBlocked: true,
          reason: "request-already-in-progress",
          creditsUsed: false,
        },
        errorMessage: "Duplicate click blocked while the create action is already in progress.",
      });
      toast.warning("Duplicate request blocked — the first click is still opening.");
      return;
    }
    pendingRef.current = true;
    setPending(true);
    const t = toast.loading(pendingLabel);
    emit({
      phase: "started",
      statusCode: null,
      responseSummary: { state: "session preflight started", creditsUsed: false },
      errorMessage: null,
    });
    try {
      const session = await currentSession();
      if (!session) {
        setLastBlock({
          at: Date.now(),
          from,
          to,
          reason: "no-session",
        });
        emit({
          phase: "failed",
          statusCode: 401,
          responseSummary: {
            sessionPresent: false,
            redirect: "/admin/login",
            blockedReason: "no-session",
            articleCreated: false,
            creditsUsed: false,
          },
          errorMessage: "No active admin session returned by auth preflight.",
        });
        toast.error("Session expired — sign in again", { id: t });
        await navigate({
          to: "/admin/login" as never,
          search: { redirect: from } as never,
        });
        return;
      }
      emit({
        phase: "succeeded",
        statusCode: 200,
        responseSummary: {
          sessionPresent: true,
          navigation: "allowed",
          articleCreated: false,
          creditsUsed: false,
        },
        errorMessage: null,
      });
      await navigate({ to: to as never, params: params as never, search: search as never });
      toast.dismiss(t);
    } catch (err: any) {
      setLastBlock({
        at: Date.now(),
        from,
        to,
        reason: err?.message ?? "navigation-failed",
      });
      emit({
        phase: "failed",
        statusCode: typeof err?.status === "number" ? err.status : 500,
        responseSummary: {
          sessionPresent: false,
          navigation: "failed",
          articleCreated: false,
          creditsUsed: false,
        },
        errorMessage: err?.message ?? "unknown error",
      });
      toast.error(`Navigation failed: ${err?.message ?? "unknown error"}`, { id: t });
    } finally {
      pendingRef.current = false;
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
