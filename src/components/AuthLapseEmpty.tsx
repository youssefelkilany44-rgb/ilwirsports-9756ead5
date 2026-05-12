import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LogIn, RefreshCw, RotateCw } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { supabase } from "@/integrations/supabase/client";
import { clearAuthLapse } from "@/lib/auth-lapse";

/**
 * Standardized empty state shown when an authenticated query falls back due
 * to a 401/403 lapse. Includes "Try again" (re-runs queries / loaders) and
 * "Refresh session" (forces a Supabase token refresh) so users can recover
 * without restarting the app.
 */
export function AuthLapseEmpty({
  title = "Sign in to continue",
  description = "Your session expired. Sign in again to see this content.",
}: {
  title?: string;
  description?: string;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);

  const handleRetry = () => {
    clearAuthLapse();
    void qc.invalidateQueries();
    router.invalidate();
  };

  const handleRefreshSession = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const { data, error } = await supabase.auth.refreshSession();
      if (!error && data?.session?.user) {
        clearAuthLapse();
        void qc.invalidateQueries();
        router.invalidate();
      }
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <EmptyState
      icon={LogIn}
      title={title}
      description={description}
      action={
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            onClick={handleRetry}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-foreground"
          >
            <RotateCw className="h-3 w-3" /> Try again
          </button>
          <button
            onClick={handleRefreshSession}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-foreground disabled:opacity-60"
          >
            <RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`} />
            {refreshing ? "Refreshing…" : "Refresh session"}
          </button>
          <Link
            to="/login"
            className="inline-flex items-center rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground"
          >
            Go to login
          </Link>
        </div>
      }
    />
  );
}
