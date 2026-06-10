import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { debugClubMembersForUser } from "@/lib/debug-clubs.functions";

export const Route = createFileRoute("/_authenticated/admin/debug-clubs")({
  head: () => ({ meta: [{ title: "Debug · Clubs by user — ILWIR" }] }),
  component: DebugClubsPage,
});

function DebugClubsPage() {
  const [userId, setUserId] = useState("");
  const [submitted, setSubmitted] = useState<string | null>(null);
  const fn = useServerFn(debugClubMembersForUser);
  const q = useQuery({
    queryKey: ["debug-clubs", submitted],
    queryFn: () => fn({ data: { userId: submitted! } }),
    enabled: !!submitted,
  });

  return (
    <div className="mx-auto max-w-3xl p-6 space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Debug · Clubs by user_id</h1>
        <p className="text-sm text-muted-foreground">
          Admin only. Lists raw club_members rows for a user_id and shows every
          tab/component that consumes that data.
        </p>
      </header>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (userId.trim()) setSubmitted(userId.trim());
        }}
      >
        <input
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          placeholder="user_id (uuid)"
          className="flex-1 rounded-lg border bg-background px-3 py-2 text-sm"
        />
        <button
          type="submit"
          className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground"
        >
          Inspect
        </button>
      </form>

      {q.isLoading && <p className="text-sm">Loading…</p>}
      {q.isError && (
        <p className="text-sm text-destructive">{(q.error as Error).message}</p>
      )}
      {q.data && (
        <>
          <section className="rounded-xl border p-4">
            <h2 className="font-semibold">Memberships ({q.data.count})</h2>
            {q.data.count === 0 ? (
              <p className="text-sm text-muted-foreground mt-2">
                No club_members rows. Every "Clubs" stat in the app must
                render <strong>0</strong> for this user.
              </p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm">
                {q.data.rows.map((r: any) => (
                  <li key={r.club_id}>
                    <span className="font-mono text-xs">{r.club_id}</span> ·{" "}
                    {r.clubs?.name ?? "(unknown)"} · role={r.role}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border p-4">
            <h2 className="font-semibold">Consumers of this data</h2>
            <ul className="mt-2 space-y-2 text-sm">
              {q.data.consumers.map((c: any) => (
                <li key={c.tab}>
                  <strong>{c.tab}</strong> — {c.surface}
                  <div className="text-xs font-mono text-muted-foreground">
                    {c.source}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
