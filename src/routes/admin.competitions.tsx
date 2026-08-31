/**
 * /admin/competitions — the operations hub for everything competitive.
 *
 * The review queue (/admin/competitions-queue) stays the approvals surface;
 * this is the wider console: five live exception strips, one-click publish
 * for draft leagues, and the dispute override modal. Server functions assert
 * admin, so the route itself only renders.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { MatchExceptionsCenter } from "@/components/admin/MatchExceptionsCenter";

export const Route = createFileRoute("/admin/competitions")({
  head: () => ({
    meta: [
      { title: "Competitions Ops · ILWIR Admin" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <header className="mb-5 flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-emerald-glow">
            Admin
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-pearl">
            Competitions ops
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Approvals, payments, disputes, missing scores — everything that needs a human.
          </p>
        </div>
        <Link
          to="/admin/competitions-queue"
          className="shrink-0 rounded-full border border-gold/40 bg-gold/10 px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-gold"
        >
          Review queue
        </Link>
      </header>
      <MatchExceptionsCenter />
    </main>
  );
}
