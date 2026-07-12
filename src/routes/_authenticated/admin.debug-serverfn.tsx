import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { getLastServerFnFailureDebug } from "@/lib/debug-serverfn.functions";

export const Route = createFileRoute("/_authenticated/admin/debug-serverfn")({
  head: () => ({ meta: [{ title: "Debug · Server functions — ILWIR" }] }),
  component: DebugServerFnPage,
});

function DebugServerFnPage() {
  const fn = useServerFn(getLastServerFnFailureDebug);
  const q = useQuery({
    queryKey: ["debug-serverfn-last-failure"],
    queryFn: () => fn(),
    refetchOnWindowFocus: false,
  });
  const failure = q.data?.lastFailure;

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 text-emerald-50">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Debug · Server functions</h1>
          <p className="mt-1 text-sm text-emerald-200/60">
            Admin only. Shows the last server-fn dispatcher failure captured by the server runtime.
          </p>
        </div>
        <button
          onClick={() => q.refetch()}
          disabled={q.isFetching}
          className="inline-flex items-center gap-2 rounded-lg border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-200 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${q.isFetching ? "animate-spin" : ""}`} /> Refresh
        </button>
      </header>

      {q.isError && (
        <section className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-100">
          {(q.error as Error).message}
        </section>
      )}

      {!q.isLoading && !failure && (
        <section className="rounded-xl border border-emerald-900/30 bg-black/40 p-5">
          <h2 className="font-semibold">No server-fn failures captured</h2>
          <p className="mt-2 text-sm text-emerald-200/60">
            Reload the affected page, then refresh this view if a blank-screen server-fn issue
            appears.
          </p>
        </section>
      )}

      {failure && (
        <>
          <section
            className="rounded-xl border border-emerald-900/30 bg-black/40 p-5"
            data-testid="serverfn-last-failure"
          >
            <h2 className="text-sm font-semibold uppercase tracking-wider text-emerald-300/80">
              Last failure
            </h2>
            <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <Row k="Captured" v={failure.at} />
              <Row k="Source" v={failure.source} />
              <Row k="Route name" v={failure.routeName ?? "unknown"} />
              <Row k="Method" v={failure.method} />
              <Row k="Path" v={failure.pathname} mono />
              <Row k="Message" v={failure.message} />
              <Row k="File" v={failure.routeKey?.file ?? "unknown"} mono wide />
              <Row k="Export" v={failure.routeKey?.export ?? "unknown"} mono wide />
            </dl>
          </section>

          <section
            className="rounded-xl border border-emerald-900/30 bg-black/40 p-5"
            data-testid="serverfn-query-debug"
          >
            <h2 className="text-sm font-semibold uppercase tracking-wider text-emerald-300/80">
              Underlying database query
            </h2>
            {failure.supabaseQuery ? (
              <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <Row k="Table" v={failure.supabaseQuery.table} />
                <Row k="Operation" v={failure.supabaseQuery.operation} />
                <Row k="Select" v={failure.supabaseQuery.select ?? "—"} wide />
                <Row k="Filters" v={failure.supabaseQuery.filters.join(" · ")} wide />
                <Row k="Note" v={failure.supabaseQuery.note ?? "—"} wide />
              </dl>
            ) : (
              <p className="mt-2 text-sm text-emerald-200/60">
                No query map is known for this handler. The failure likely happened before the
                handler reached database code.
              </p>
            )}
          </section>

          <section className="rounded-xl border border-emerald-900/30 bg-black/40 p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-emerald-300/80">
              Decoded payload
            </h2>
            <pre
              className="mt-4 max-h-72 overflow-auto rounded-lg bg-black/50 p-3 text-xs text-emerald-100"
              data-testid="serverfn-payload"
            >
              {failure.decodedPayloadPreview ?? "No decoded payload"}
            </pre>
            <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-emerald-300/60">
              Raw dispatcher payload
            </h3>
            <pre
              className="mt-2 max-h-48 overflow-auto rounded-lg bg-black/50 p-3 text-xs text-emerald-100"
              data-testid="serverfn-raw-payload"
            >
              {failure.payloadPreview ?? "No payload"}
            </pre>
          </section>

          <section className="rounded-xl border border-emerald-900/30 bg-black/40 p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-emerald-300/80">
              Stack trace
            </h2>
            <pre
              className="mt-4 max-h-96 overflow-auto rounded-lg bg-black/50 p-3 text-xs text-emerald-100"
              data-testid="serverfn-stack"
            >
              {failure.stack ?? "No stack captured"}
            </pre>
          </section>
        </>
      )}

      {q.data?.consumers && (
        <section className="rounded-xl border border-emerald-900/30 bg-black/40 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-emerald-300/80">
            Consumers
          </h2>
          <ul className="mt-3 space-y-2 text-sm text-emerald-100">
            {q.data.consumers.map((c) => (
              <li
                key={c.surface}
                className="rounded-lg border border-emerald-900/30 bg-black/30 p-3"
              >
                <strong>{c.surface}</strong> · <span className="font-mono text-xs">{c.route}</span>
                <div className="mt-1 text-xs text-emerald-200/60">{c.serverFns.join(", ")}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Row({ k, v, mono, wide }: { k: string; v: string; mono?: boolean; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <dt className="text-xs uppercase tracking-wider text-emerald-300/50">{k}</dt>
      <dd className={`mt-1 break-words text-emerald-50 ${mono ? "font-mono text-xs" : ""}`}>{v}</dd>
    </div>
  );
}
