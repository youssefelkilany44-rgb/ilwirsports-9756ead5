import { Link } from "@tanstack/react-router";
import { LogIn } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

/**
 * Standardized empty state shown when an authenticated query falls back due
 * to a 401/403 lapse. Used across cart, clubs, deen, orders, sessions, and
 * the sports filter so every tab looks consistent during the brief window
 * before the auth guard redirects to /login.
 */
export function AuthLapseEmpty({
  title = "Sign in to continue",
  description = "Your session expired. Sign in again to see this content.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <EmptyState
      icon={LogIn}
      title={title}
      description={description}
      action={
        <Link
          to="/login"
          className="inline-flex items-center rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground"
        >
          Go to login
        </Link>
      }
    />
  );
}
