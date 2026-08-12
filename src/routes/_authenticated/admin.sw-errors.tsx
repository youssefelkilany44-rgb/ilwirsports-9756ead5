import { createFileRoute, useRouter } from "@tanstack/react-router";
import { goBackOr } from "@/lib/safe-back";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { listSwErrors, type SwErrorRow } from "@/lib/admin/sw-errors.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/admin/sw-errors")({
  component: SwErrorsPage,
  head: () => ({
    meta: [{ title: "Service Worker Errors · Admin · ILWIR" }],
  }),
});

const KIND_OPTIONS = [
  "all",
  "error",
  "unhandledrejection",
  "fetch",
  "notificationclick",
  "backgroundmessage",
] as const;

function SwErrorsPage() {
  const router = useRouter();
  const fetchRows = useServerFn(listSwErrors);
  const [kind, setKind] = useState<(typeof KIND_OPTIONS)[number]>("all");
  const [permissionState, setPermissionState] = useState("");
  const [contextFilter, setContextFilter] = useState("");

  const args = useMemo(
    () => ({
      limit: 200,
      kind: kind === "all" ? undefined : kind,
      permissionState: permissionState || undefined,
      context: contextFilter || undefined,
    }),
    [kind, permissionState, contextFilter],
  );

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["sw-errors", args],
    queryFn: () => fetchRows({ data: args }),
  });

  return (
    <div className="container max-w-6xl py-6 space-y-6">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Service Worker Errors</h1>
          <p className="text-sm text-muted-foreground">
            Recent reports from <code>firebase-messaging-sw.js</code>.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => goBackOr(() => router.navigate({ to: "/admin" as any }))}
        >
          Back
        </Button>
      </header>

      <Card className="p-4 grid gap-3 md:grid-cols-4">
        <div>
          <label className="text-xs text-muted-foreground">Kind</label>
          <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {KIND_OPTIONS.map((k) => (
                <SelectItem key={k} value={k}>
                  {k}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-xs text-muted-foreground">Permission state</label>
          <Input
            placeholder="denied, default, granted…"
            value={permissionState}
            onChange={(e) => setPermissionState(e.target.value)}
          />
        </div>
        <div>
          <label className="text-xs text-muted-foreground">Context</label>
          <Input
            placeholder="bootstrap, onBackgroundMessage, push"
            value={contextFilter}
            onChange={(e) => setContextFilter(e.target.value)}
          />
        </div>
        <div className="flex items-end">
          <Button onClick={() => refetch()} disabled={isFetching} className="w-full">
            {isFetching ? "Loading…" : "Refresh"}
          </Button>
        </div>
      </Card>

      {error ? (
        <Card className="p-4 text-sm text-destructive">{(error as Error).message}</Card>
      ) : isLoading ? (
        <Card className="p-6 text-sm text-muted-foreground">Loading…</Card>
      ) : !data || data.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">
          No service-worker errors recorded for these filters.
        </Card>
      ) : (
        <ul className="space-y-2">
          {data.map((r) => (
            <SwErrorItem key={r.id} row={r} />
          ))}
        </ul>
      )}
    </div>
  );
}

function SwErrorItem({ row }: { row: SwErrorRow }) {
  const ctx = (row.context ?? {}) as Record<string, unknown>;
  return (
    <li>
      <Card className="p-4 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{String(ctx.kind ?? "error")}</Badge>
          {ctx.permissionState ? (
            <Badge variant="secondary">perm: {String(ctx.permissionState)}</Badge>
          ) : null}
          {ctx.context ? <Badge variant="secondary">{String(ctx.context)}</Badge> : null}
          {ctx.status ? <Badge variant="destructive">HTTP {String(ctx.status)}</Badge> : null}
          {ctx.swVersion ? (
            <span className="text-xs text-muted-foreground ml-auto">{String(ctx.swVersion)}</span>
          ) : null}
        </div>
        <p className="text-sm font-medium">{row.message}</p>
        {ctx.failedUrl ? (
          <p className="text-xs text-muted-foreground break-all">URL: {String(ctx.failedUrl)}</p>
        ) : null}
        {ctx.responseBody ? (
          <pre className="text-xs bg-muted/40 p-2 rounded overflow-x-auto whitespace-pre-wrap">
            {String(ctx.responseBody)}
          </pre>
        ) : null}
        {row.stack ? (
          <details>
            <summary className="text-xs text-muted-foreground cursor-pointer">Stack trace</summary>
            <pre className="text-xs bg-muted/40 p-2 rounded mt-2 overflow-x-auto whitespace-pre-wrap">
              {row.stack}
            </pre>
          </details>
        ) : null}
        <div className="text-xs text-muted-foreground flex gap-3">
          <span>×{row.occurrences}</span>
          <span>last seen: {new Date(row.last_seen_at).toLocaleString()}</span>
        </div>
      </Card>
    </li>
  );
}
