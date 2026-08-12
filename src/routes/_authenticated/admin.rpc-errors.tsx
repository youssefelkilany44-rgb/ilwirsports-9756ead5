import { createFileRoute, useRouter } from "@tanstack/react-router";
import { goBackOr } from "@/lib/safe-back";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { listAdminRpcErrors, type AdminRpcErrorRow } from "@/lib/admin/rpc-errors.functions";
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

export const Route = createFileRoute("/_authenticated/admin/rpc-errors")({
  component: RpcErrorsPage,
  head: () => ({ meta: [{ title: "Admin RPC Errors · Admin · ILWIR" }] }),
});

function RpcErrorsPage() {
  const router = useRouter();
  const fetchRows = useServerFn(listAdminRpcErrors);
  const [action, setAction] = useState("");
  const [critical, setCritical] = useState<"all" | "true" | "false">("all");

  const args = useMemo(
    () => ({ limit: 200, action: action || undefined, critical }),
    [action, critical],
  );

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-rpc-errors", args],
    queryFn: () => fetchRows({ data: args }),
  });

  return (
    <div className="container max-w-6xl py-6 space-y-6">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Admin RPC Errors</h1>
          <p className="text-sm text-muted-foreground">
            Failures reported by admin server functions via <code>withAdminErrorReporting</code>.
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
          <label className="text-xs text-muted-foreground">Action</label>
          <Input
            placeholder="e.g. backfillMissionXp"
            value={action}
            onChange={(e) => setAction(e.target.value)}
          />
        </div>
        <div>
          <label className="text-xs text-muted-foreground">Critical</label>
          <Select value={critical} onValueChange={(v) => setCritical(v as typeof critical)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="true">Critical only</SelectItem>
              <SelectItem value="false">Non-critical</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="md:col-span-2 flex items-end">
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
          No admin RPC errors for these filters.
        </Card>
      ) : (
        <ul className="space-y-2">
          {data.map((r) => (
            <RpcErrorItem key={r.id} row={r} />
          ))}
        </ul>
      )}
    </div>
  );
}

function RpcErrorItem({ row }: { row: AdminRpcErrorRow }) {
  const ctx = (row.context ?? {}) as Record<string, unknown>;
  const isCritical = ctx.critical === true;
  return (
    <li>
      <Card className="p-4 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{String(ctx.action ?? "—")}</Badge>
          {isCritical ? (
            <Badge variant="destructive">CRITICAL</Badge>
          ) : (
            <Badge variant="secondary">non-critical</Badge>
          )}
          <span className="text-xs text-muted-foreground ml-auto">
            ×{row.occurrences} · {new Date(row.last_seen_at).toLocaleString()}
          </span>
        </div>
        <p className="text-sm font-medium break-words">{row.message}</p>
        {ctx.args ? (
          <details>
            <summary className="text-xs text-muted-foreground cursor-pointer">
              Sanitized args
            </summary>
            <pre className="text-xs bg-muted/40 p-2 rounded mt-2 overflow-x-auto whitespace-pre-wrap">
              {JSON.stringify(ctx.args, null, 2)}
            </pre>
          </details>
        ) : null}
        {row.stack ? (
          <details>
            <summary className="text-xs text-muted-foreground cursor-pointer">Stack trace</summary>
            <pre className="text-xs bg-muted/40 p-2 rounded mt-2 overflow-x-auto whitespace-pre-wrap">
              {row.stack}
            </pre>
          </details>
        ) : null}
      </Card>
    </li>
  );
}
