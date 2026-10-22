import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { requireAdminSession } from "@/lib/admin-guard";
import { listAdminUsers } from "@/lib/admin-users.functions";

export const Route = createFileRoute("/admin/signups")({
  beforeLoad: ({ location }) => requireAdminSession("admin-signups", location.pathname),
  head: () => ({ meta: [{ title: "Signups · ILWIR SPORTS Admin" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: AdminSignupsPage,
});

export function AdminSignupsPage() {
  const list = useServerFn(listAdminUsers);
  const [search, setSearch] = useState("");
  const [city, setCity] = useState("");
  const [since, setSince] = useState("");
  const [offset, setOffset] = useState(0);
  const data = { search: search || undefined, city: city || undefined,
    signupSince: since ? `${since}T00:00:00.000Z` : undefined, limit: 25, offset };
  const query = useQuery({ queryKey: ["admin-signups", data], queryFn: () => list({ data }) });
  const field = "min-h-11 rounded-lg border border-white/15 bg-black/20 px-3 py-2";
  return <main className="mx-auto max-w-5xl space-y-5 p-4 text-pearl">
    <h1 className="font-display text-2xl font-bold">Signups</h1>
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="grid gap-1">Search signups<input className={field} value={search} onChange={(event) => { setSearch(event.target.value); setOffset(0); }} /></label>
      <label className="grid gap-1">City<input className={field} value={city} onChange={(event) => { setCity(event.target.value); setOffset(0); }} /></label>
      <label className="grid gap-1">Signed up since<input className={field} type="date" value={since} onChange={(event) => { setSince(event.target.value); setOffset(0); }} /></label>
    </div>
    {query.isPending ? <p role="status">Loading signups…</p> : query.isError ? <div role="alert">
      <p>Could not load signups. Your access may have changed.</p>
      <button className={field} onClick={() => query.refetch()}>Retry signups</button>
    </div> : query.data.rows.length === 0 ? <p>No signups match these filters.</p> : <>
      <p>{query.data.total} matching signups</p>
      <ul className="space-y-2">{query.data.rows.map((person) => <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 p-4">
        <div><h2 className="font-semibold">{person.display_name || person.username || "Player"}</h2>
          <p className="text-sm text-mist">{person.city || "City not set"} · {new Date(person.created_at).toLocaleDateString()}</p></div>
        <a className={field} href={`/admin/users?userId=${encodeURIComponent(person.id)}`}>Manage user</a>
      </li>)}</ul>
      <nav aria-label="Signup pages" className="flex items-center gap-3">
        <button className={field} disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous</button>
        <span>Page {Math.floor(offset / 25) + 1}</span>
        <button className={field} disabled={offset + 25 >= query.data.total} onClick={() => setOffset(offset + 25)}>Next</button>
      </nav>
    </>}
  </main>;
}
