import { FreeRewardReceiptCard } from "@/components/store/FreeRewardReceiptCard";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";
import { BookOpen, Download, FileText, LibraryBig, LifeBuoy, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import {
  listMyLibrary,
  getLibraryDownloadUrl,
  type LibraryItem,
} from "@/lib/store/library.functions";
import {
  libraryAccessPresentation,
  libraryTicketFailureCopy,
} from "@/lib/store/library-presentation";
import { withAuthFallback } from "@/lib/query-client";
import {authBoot} from "@/lib/auth-boot";
import {customerReadKey,readForCustomer} from "@/lib/store/customer-read-scope";
import {useCustomerCommerceRealtime} from "@/hooks/use-customer-commerce-realtime";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";
import { BackButton } from "@/components/navigation/BackButton";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { startSignedDownload } from "@/lib/store/library-download";
import { verifiedLibraryTicket } from "@/lib/store/digital-journey-evidence";
import { LibraryPdfReader } from "@/components/store/LibraryPdfReader";

export const Route = createFileRoute("/library")({
  head: () => ({ meta: [{ title: "My library — ILWIR" }] }),
  component: LibraryPage,
});

export function LibraryPage() {
  const authLapsed = useIsAuthLapsed();
  const { user, authConfirmed, actorRevision } = useAuth();
  const actor = authConfirmed && !authLapsed ? user?.id ?? null : null;
  const authPending = !authConfirmed && !authLapsed;
  return <LibraryActorPage key={actor ? actor+":"+actorRevision : (authPending ? "pending" : "restricted")} actor={actor} revision={actorRevision} authPending={authPending} authLapsed={authLapsed} />;
}

function LibraryActorPage({actor,revision,authPending,authLapsed}:{actor:string|null;revision:number;authPending:boolean;authLapsed:boolean}) {
  const { t } = useI18n();
  const fn = useServerFn(listMyLibrary);
  const lapsed = !actor && !authPending;
  useCustomerCommerceRealtime(actor,revision);
  const mounted = useRef(false);
  useLayoutEffect(() => { mounted.current=true; return () => { mounted.current=false; }; }, []);
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: customerReadKey("my-library",actor,revision),
    queryFn: ({signal})=>withAuthFallback(async () => {
      const result=await readForCustomer({actor,revision,signal,current:()=>authBoot.getState(),read:transport=>fn(transport)});
      if(!actor || result?.viewerId!==actor || !Array.isArray(result.items)) throw new Error("library_unavailable");
      return result;
    })(),
    enabled: !!actor,
    placeholderData: undefined,
    staleTime:30_000,retry:1,refetchOnWindowFocus:"always",refetchOnReconnect:"always",
  });
  // An auth-fallback NULL is not an empty library. Treat it as restricted.
  const authUnavailable = lapsed || data === null;
  const scopeMismatch = !!data && (data.viewerId !== actor || !Array.isArray(data.items));
  const items: LibraryItem[] = data && !scopeMismatch && data.viewerId === actor ? data.items : [];
  const downloadFn = useServerFn(getLibraryDownloadUrl);
  const [readingId,setReadingId]=useState<string|null>(null);
  const readerTrigger=useRef<HTMLButtonElement|null>(null);
  const reading=items.find(item=>item.entitlementId===readingId&&item.readablePdf===true&&item.assetReady!==false&&item.accessStatus!=="revoked");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadFailure, setDownloadFailure] = useState<{ id: string; reason: string } | null>(
    null,
  );

  const startDownload = async (entitlementId: string) => {
    if (!actor || !mounted.current || downloadingId || scopeMismatch) return;
    setDownloadingId(entitlementId);
    setDownloadFailure(null);
    try {
      const res = await downloadFn({ data: { entitlementId } });
      if (!mounted.current) return;
      if (res.ok) {
        if(res.viewerId!==actor){ setDownloadFailure({ id: entitlementId, reason: "delivery_unavailable" }); return; }
        const ticket = verifiedLibraryTicket(res, globalThis.location?.origin ?? "");
        if (!ticket || !startSignedDownload(ticket)) {
          setDownloadFailure({ id: entitlementId, reason: "delivery_unavailable" });
        }
        // R122 charges only after private bytes are prepared by the server, not
        // on ticket issuance. Realtime and refetch reconcile the allowance.
        void refetch();
        return;
      }
      if (res.reason === "limit_reached") toast.error(t("library.limitReached"));
      else setDownloadFailure({ id: entitlementId, reason: res.reason });
      void refetch();
    } catch {
      if(mounted.current) setDownloadFailure({ id: entitlementId, reason: "delivery_unavailable" });
    } finally {
      if(mounted.current) setDownloadingId(null);
    }
  };

  const header = (
    <header className="sticky top-0 z-20 flex min-h-14 items-center gap-3 border-b border-border bg-background/95 px-4 py-2 backdrop-blur-md">
      <BackButton fallbackTo={lapsed ? "/profile" : "/orders"} />
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-[0.17em] text-gold/90">
          ILWIR digital collection
        </p>
        <h1 className="font-display text-lg font-bold text-pearl">{t("library.title")}</h1>
      </div>
      {!authUnavailable && (
        <Link
          to="/settings/support/contact"
          className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-semibold text-pearl hover:border-gold/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
        >
          <LifeBuoy className="h-4 w-4" aria-hidden="true" /> <span>Help</span>
        </Link>
      )}
    </header>
  );

  if (authUnavailable) {
    return (
      <div className="mx-auto max-w-5xl pb-[calc(var(--bottom-nav-h)+3rem)]">
        {header}
        <div className="p-5" data-testid="library-restricted">
          {authLapsed || data === null ? <AuthLapseEmpty /> : (
            <div className="rounded-2xl border border-border bg-card p-6 text-center">
              <LibraryBig className="mx-auto h-10 w-10 text-gold/80" aria-hidden="true" />
              <h2 className="mt-3 font-display text-lg font-semibold text-pearl">Sign in to access your library</h2>
              <p className="mt-2 text-sm text-mist">Your purchased and claimed digital products are saved to your account.</p>
              <Link to="/login" className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-500 px-5 text-sm font-semibold text-black">Sign in</Link>
              <Link to="/store" className="ml-2 inline-flex min-h-11 items-center rounded-xl border border-border px-4 text-sm text-pearl">Browse store</Link>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl pb-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom,0px)+3rem)]">
      {header}
      <main className="px-4 py-6 sm:px-6">
        <section
          className="mb-5 rounded-2xl border border-border bg-card/70 p-5 sm:flex sm:items-center sm:justify-between sm:gap-5"
          aria-label="Digital library overview"
        >
          <div className="flex items-start gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-emerald-500/30 bg-emerald-500/10">
              <LibraryBig className="h-6 w-6 text-emerald-300" aria-hidden="true" />
            </span>
            <div>
              <p className="font-display text-xl font-semibold text-pearl">Your digital locker</p>
              <p className="mt-1 text-sm text-mist">
                Your purchased and claimed digital products, ready whenever you need them.
              </p>
            </div>
          </div>
          {!isLoading && data !== undefined && !scopeMismatch && (
            <p role="status" className="mt-3 shrink-0 text-xs font-semibold text-mist sm:mt-0">
              {items.length} owned {items.length === 1 ? "item" : "items"}
            </p>
          )}
        </section>

        {isLoading || (authPending && data === undefined) ? (
          <div
            className="grid gap-3 sm:grid-cols-2"
            data-testid="library-loading"
            role="status"
            aria-label="Loading"
          >
            {[0, 1].map((i) => (
              <div
                key={i}
                className="h-44 animate-pulse rounded-2xl border border-border bg-card motion-reduce:animate-none"
              />
            ))}
          </div>
        ) : ((isError && data === undefined) || scopeMismatch) ? (
          <div
            className="rounded-2xl border border-rose-500/30 bg-card p-6 text-center"
            data-testid="library-failed"
            role="alert"
          >
            <p className="text-sm font-semibold text-pearl">{t("library.failed")}</p>
            <p className="mt-2 text-xs text-mist">
              We could not load your digital products. Your access has not changed.
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border px-4 text-sm font-medium text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> {t("library.retry")}
            </button>
          </div>
        ) : items.length === 0 ? (
          <div
            className="rounded-2xl border border-border bg-card p-8 text-center"
            data-testid="library-empty"
          >
            <FileText className="mx-auto h-10 w-10 text-gold/80" aria-hidden="true" />
            <p className="mt-3 font-display text-lg font-semibold text-pearl">
              {t("library.empty")}
            </p>
            <p className="mt-2 text-sm text-mist">
              Purchased and claimed digital files appear here once access is granted.
            </p>
            <Link
              to="/store"
              className="mt-4 inline-flex min-h-[44px] items-center rounded-xl bg-emerald-500 px-5 text-sm font-semibold text-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              {t("library.browseStore")}
            </Link>
          </div>
        ) : (
          <ul
            className="grid gap-4 sm:grid-cols-2"
            data-testid="library-list"
            aria-label="Owned digital products"
          >
            {items.map((it) => {
              const title = it.product?.title?.trim() || "Digital product";
              const access = libraryAccessPresentation(it);
              const art = (it.product?.product_images ?? [])
                .slice()
                .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
                .find((img) => typeof img.url === "string" && img.url.length > 0)?.url;
              return (
                <li
                  key={it.entitlementId}
                  className="flex min-w-0 flex-col rounded-2xl border border-border bg-card/90 p-4 shadow-sm"
                >
                  <div className="flex min-w-0 gap-3">
                    <div className="grid h-28 w-24 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-background">
                      {art ? (
                        <img
                          src={art}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <FileText className="h-9 w-9 text-gold/70" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-display text-base font-semibold text-pearl">
                        {title}
                      </p>
                      <p className="mt-1 text-xs text-mist">
                        {it.version != null ? `Version ${it.version}` : "Version unavailable"}
                      </p>
                      <p
                        className={`mt-2 text-xs font-medium ${access.canDownload ? "text-emerald-300" : "text-amber-300"}`}
                        role="status"
                      >
                        {access.kind === "exhausted" ? "No downloads remaining" : access.label}
                      </p>
                    </div>
                  </div>
                  <div className="mt-auto space-y-2 pt-4">
                    {it.readablePdf===true&&it.assetReady!==false&&it.accessStatus!=="revoked"&&(
                      <button type="button" data-testid="library-read" aria-label={"Read "+title} onClick={event=>{readerTrigger.current=event.currentTarget;setReadingId(it.entitlementId);}} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-gold/40 bg-gold/10 px-4 text-sm font-semibold text-pearl hover:bg-gold/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"><BookOpen className="h-4 w-4" aria-hidden="true"/> Read</button>
                    )}
                    {access.canDownload ? (
                      <button
                        type="button"
                        data-testid="library-download"
                        disabled={downloadingId !== null}
                        aria-busy={downloadingId === it.entitlementId}
                        aria-label={`Download ${title}`}
                        onClick={() => void startDownload(it.entitlementId)}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-black hover:bg-emerald-400 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        {downloadingId === it.entitlementId
                          ? "Preparing secure download…"
                          : t("library.download")}
                      </button>
                    ) : (
                      <p className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-xs text-mist">
                        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {access.kind === "exhausted" ? t("library.limitReached") : access.label}
                      </p>
                    )}
                    {downloadFailure?.id === it.entitlementId && (
                      <div
                        role="alert"
                        className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3"
                      >
                        <p className="text-xs text-rose-100">
                          {libraryTicketFailureCopy(downloadFailure.reason)}
                        </p>
                        <button
                          type="button"
                          onClick={() => void startDownload(it.entitlementId)}
                          className="mt-2 inline-flex min-h-[44px] items-center rounded-lg border border-border px-4 text-xs font-semibold text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
                        >
                          {t("library.retry")}
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {actor && <FreeRewardReceiptCard key={actor} quiet />}
        {actor&&reading&&!scopeMismatch&&<LibraryPdfReader key={actor+":"+revision+":"+reading.entitlementId} entitlementId={reading.entitlementId} actor={actor} revision={revision} title={reading.product?.title||"Digital product"} onClose={()=>{setReadingId(null);requestAnimationFrame(()=>readerTrigger.current?.focus());}}/>}
      </main>
    </div>
  );
}
