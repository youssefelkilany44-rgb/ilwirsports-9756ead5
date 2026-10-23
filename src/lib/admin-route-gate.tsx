import type { ReactNode } from "react";
import { AdminAccessDeniedNotice, isAdminDenied } from "@/components/admin/AdminAccessDeniedNotice";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createServerFn } from "@tanstack/react-start";

/** Resolve admin access before an admin-only route starts its protected query. */
export const checkAdminRouteAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin, error } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });

    if (error) throw new Error(error.message);
    return { allowed: isAdmin === true };
  });

/** Keep an intentional role denial in the page, instead of the route boundary. */
export function AdminRouteGate({
  allowed,
  surface,
  error,
  children,
}: {
  allowed: boolean;
  surface: string;
  error?: unknown;
  children?: ReactNode;
}) {
  if (!allowed || isAdminDenied(error)) {
    return (
      <AdminAccessDeniedNotice
        surface={surface}
        error={isAdminDenied(error) ? error : new Error("Admin access required")}
      />
    );
  }

  return <>{children}</>;
}
