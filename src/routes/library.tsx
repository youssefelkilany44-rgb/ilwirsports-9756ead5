import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { listMyLibrary, getLibraryDownloadUrl } from "@/lib/store/library.functions";
import { withAuthFallback } from "@/lib/query-client";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";
import { BackButton } from "@/components/navigation/BackButton";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { startSignedDownload } from "@/lib/store/library-download";

export const Route = createFileRoute("/library")({
  head: () => ({ meta: [{ title: "My library — ILWIR" }] }),
  component: LibraryPage,
});

export function LibraryPage() {
  const { t } = useI18n();
  const fn = useServerFn(listMyLibrary);
  const authLapsed = useIsAuthLapsed();
  // F-004: a signed-out visitor has no library — never fire the read (it can
  // only 401); render the same sign-in empty state as an auth lapse.
  const { user, authConfirmed } = useAuth();
  const lapsed = authLapsed || (authConfirmed && !user);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["my-library"],
    // T085: listMyLibrary resolves { items }, not an array — the array
    // helper coerced that to [] and the page could never list anything.
    // The nullable form preserves the object (null on lapse/auth-error).
    queryFn: withAuthFallback(() => fn() as any),
    enabled: !lapsed && authConfirmed && !!user,
  });
  const items = (data as { items?: any[] } | undefined)?.items ?? [];

  // Phase C (C3): a plain <a href> to the API route carries no bearer token
  // (the session lives in localStorage), so signed-in downloads were 401. The
  // server fn runs behind auth and returns a one-use app-domain download ticket.
  const downloadFn = useServerFn(getLibraryDownloadUrl);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  // C2-03: a refused or failed tap stays on this page as a plain message with a
  // retry, instead of navigating the tab away or leaving the tap silent.
  const [downloadFailedId, setDownloadFailedId] = useState<string | null>(null);
  const startDownload = async (entitlementId: string) => {
    if (downloadingId) return;
    setDownloadingId(entitlementId);
    setDownloadFailedId(null);
    try {
      const res = await downloadFn({ data: { entitlementId } });
      if (res.ok) {
        // Same tab, served as an attachment: the page stays put. A link that is
        // not https is refused by startSignedDownload and shown as a failure.
        if (!startSignedDownload(res.url)) setDownloadFailedId(entitlementId);
        void refetch();
        return;
      }
      if (res.reason === "limit_reached") toast.error(t("library.limitReached"));
      else setDownloadFailedId(entitlementId);
      void refetch();
    } catch {
      setDownloadFailedId(entitlementId);
    } finally {
      setDownloadingId(null);
    }
  };

  if (lapsed) {
    return (
      <div className="mx-auto max-w-2xl pb-[calc(var(--bottom-nav-h)+3rem)]">
        <div className="sticky top-0 z-20 flex items-center gap-2 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
          <BackButton fallbackTo="/profile" />
          <h1 className="font-display text-sm font-bold text-pearl">{t("library.title")}</h1>
        </div>
        <div className="p-5" data-testid="library-restricted">
          <AuthLapseEmpty />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl pb-[calc(var(--bottom-nav-h)+3rem)]">
      <div className="sticky top-0 z-20 flex items-center gap-2 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/orders" />
        <h1 className="font-display text-sm font-bold text-pearl">{t("library.title")}</h1>
      </div>
      <div className="space-y-3 p-4">
        {isLoading ? (
          <div className="space-y-3" data-testid="library-loading" aria-label="Loading">
            {[0, 1].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-card" />
            ))}
          </div>
        ) : isError ? (
          <div className="rounded-2xl border border-border bg-card p-5 text-center" data-testid="library-failed">
            <p className="text-sm text-pearl">{t("library.failed")}</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-3 inline-flex min-h-[44px] items-center rounded-xl border border-border px-4 text-sm font-medium text-pearl"
            >
              {t("library.retry")}
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card p-5 text-center" data-testid="library-empty">
            <p className="text-sm font-medium text-pearl">{t("library.empty")}</p>
            <Link
              to="/store"
              className="mt-3 inline-flex min-h-[44px] items-center rounded-xl bg-emerald-500/90 px-4 text-sm font-medium text-black"
            >
              {t("library.browseStore")}
            </Link>
          </div>
        ) : (
          <ul className="space-y-3" data-testid="library-list">
            {items.map((it: any) => {
              const exhausted = Number(it.downloadsLeft ?? 0) <= 0;
              return (
                <li
                  key={it.entitlementId}
                  className="rounded-2xl border border-border bg-card p-4"
                >
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-pearl">
                        {it.product?.title ?? "Digital product"}
                      </p>
                      <p className="mt-0.5 text-[11px] text-mist">
                        {it.version != null ? `v${it.version} · ` : ""}
                        {it.downloadsLeft} left
                      </p>
                    </div>
                    {exhausted ? (
                      <span className="shrink-0 text-[11px] font-semibold uppercase tracking-widest text-mist">
                        {t("library.limitReached")}
                      </span>
                    ) : (
                      <button
                        type="button"
                        data-testid="library-download"
                        disabled={downloadingId === it.entitlementId}
                        aria-busy={downloadingId === it.entitlementId}
                        onClick={() => void startDownload(it.entitlementId)}
                        className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500/90 px-4 text-sm font-medium text-black disabled:opacity-60"
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        {t("library.download")}
                      </button>
                    )}
                  </div>
                  {downloadFailedId === it.entitlementId ? (
                    <div
                      role="alert"
                      className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2"
                    >
                      <p className="text-xs text-rose-100">{t("library.downloadFailed")}</p>
                      <button
                        type="button"
                        onClick={() => void startDownload(it.entitlementId)}
                        className="inline-flex min-h-[44px] items-center rounded-xl border border-border px-4 text-sm font-medium text-pearl"
                      >
                        {t("library.retry")}
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
