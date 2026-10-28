import { ReactNode } from "react";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { AdminAccessDeniedNotice, isAdminDenied } from "@/components/admin/AdminAccessDeniedNotice";

export interface StoreAdminSurfaceStateProps {
  surfaceId: string;
  surfaceName: string;
  isLoading: boolean;
  isRestricted?: boolean;
  error?: unknown;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyMessage?: string;
  emptyIcon?: ReactNode;
  onRetry?: () => void;
  /** Only rendered on success, so a route that keeps its own loading/empty JSX may omit it. */
  children?: ReactNode;
  skeleton?: ReactNode;
}

/**
 * Enforces Constitution Principle V and FR-056 across Store Admin routes:
 * 1. Loading: distinct loading indicator / skeleton
 * 2. Restricted: distinct admin role refusal
 * 3. Failed: loud "Couldn't load ..." alert with error message & retry — NEVER swallowed as empty
 * 4. Empty: honest absence explanation with rationale
 * 5. Success: active rendered controls & data
 */
export function StoreAdminSurfaceState({
  surfaceId,
  surfaceName,
  isLoading,
  isRestricted,
  error,
  isEmpty,
  emptyTitle,
  emptyMessage,
  emptyIcon,
  onRetry,
  children,
  skeleton,
}: StoreAdminSurfaceStateProps) {
  if (isLoading) {
    return (
      <div data-testid={`${surfaceId}-loading`}>
        {skeleton || (
          <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground/80">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
            <span>Loading {surfaceName}…</span>
          </div>
        )}
      </div>
    );
  }

  if (isRestricted || (error && isAdminDenied(error))) {
    return (
      <div data-testid={`${surfaceId}-restricted`}>
        <AdminAccessDeniedNotice
          surface={surfaceName}
          error={error ?? new Error("Admin access required")}
        />
      </div>
    );
  }

  if (error) {

    const errMsg = error instanceof Error ? error.message : String(error ?? "");
    return (
      <div
        role="alert"
        data-testid={`${surfaceId}-failed`}
        className="flex items-start gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5 text-sm text-rose-100"
      >
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-300" />
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-rose-200">Couldn't load {surfaceName}</p>
          <p className="mt-1 text-xs text-rose-200/80 break-words">
            {errMsg || "The service is temporarily unavailable. Please try again."}
          </p>
          {onRetry && (
            <button
              onClick={onRetry}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
            >
              <RefreshCw className="h-3 w-3" /> Retry
            </button>
          )}
        </div>
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div
        data-testid={`${surfaceId}-empty`}
        className="rounded-3xl border border-dashed border-border bg-card/40 p-10 text-center"
      >
        {emptyIcon}
        <p className="mt-3 font-medium text-foreground">
          {emptyTitle || `No ${surfaceName} yet.`}
        </p>
        {emptyMessage && (
          <p className="mt-1 text-xs text-muted-foreground max-w-md mx-auto">
            {emptyMessage}
          </p>
        )}
      </div>
    );
  }

  return <div data-testid={`${surfaceId}-success`}>{children}</div>;
}
