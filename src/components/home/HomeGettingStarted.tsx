import { Link } from "@tanstack/react-router";

/**
 * Useful, indexable first-visit instructions for anonymous visitors.
 * Renders in the SSR home fallback AND the hydrated public homepage, without
 * relying on a session feed, geolocation permission, or marketing claims.
 * Do not insert account counts, fabricated venue rankings or duplicate H1s.
 */
export function HomeGettingStarted() {
  return (
    <section className="mx-5 my-8 rounded-3xl border border-border/60 bg-card/35 px-5 py-7 sm:px-7"
      aria-labelledby="home-how-to-join">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-glow">
        Start with a real game
      </p>
      <h2 id="home-how-to-join" className="mt-2 font-display text-2xl font-bold leading-tight text-pearl">
        How to find and join a session
      </h2>
      <p className="mt-3 max-w-3xl text-sm leading-7 text-mist">
        ILWIR SPORTS brings public community games and practical sports guides into one place.
        You can explore a match without signing in, then decide whether its location, time,
        playing format and participation rules work for you. Listings come from hosts, so
        check the current session details before making plans.
      </p>
      <ol className="mt-6 grid gap-5 sm:grid-cols-3">
        <li className="rounded-2xl border border-border/50 bg-background/45 p-4">
          <h3 className="font-semibold text-pearl">1. Choose a game</h3>
          <p className="mt-2 text-sm leading-6 text-mist">
            Open the public session directory and compare sport, venue, start time, team format,
            availability and any displayed fee. A future session might be changed by its host,
            so use its own page as the source of the latest details.
          </p>
        </li>
        <li className="rounded-2xl border border-border/50 bg-background/45 p-4">
          <h3 className="font-semibold text-pearl">2. Check entry requirements</h3>
          <p className="mt-2 text-sm leading-6 text-mist">
            Sign in only when you choose to request a place. A host may set eligibility or
            capacity rules. Free and paid sessions have different confirmation steps; a payment
            receipt or pay-at-venue request is not the same as a confirmed payment.
          </p>
        </li>
        <li className="rounded-2xl border border-border/50 bg-background/45 p-4">
          <h3 className="font-semibold text-pearl">3. Prepare for match day</h3>
          <p className="mt-2 text-sm leading-6 text-mist">
            Confirm the venue, equipment, arrival expectations and contact instructions on your
            session page. Bring suitable footwear and water, respect fellow players and the
            host, and follow the community guidelines throughout the game.
          </p>
        </li>
      </ol>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link to="/discover" className="inline-flex min-h-11 items-center rounded-full bg-emerald-core px-5 py-2 text-sm font-semibold text-onyx">
          Browse upcoming sessions
        </Link>
        <Link to="/guidelines" className="inline-flex min-h-11 items-center rounded-full border border-border px-5 py-2 text-sm font-semibold text-pearl">
          Community guidelines
        </Link>
      </div>
      <p className="mt-6 max-w-3xl text-sm leading-7 text-mist">
        New to social games? Read the{" "}
        <Link to="/blog/$slug" params={{ slug: "first-social-futsal-match-preparation-malaysia" }}
          className="text-emerald-glow underline underline-offset-4">
          first-time futsal preparation guide
        </Link>{" "}
        for equipment and communication basics, or the{" "}
        <Link to="/blog/$slug" params={{ slug: "11v11-social-football-host-checklist-malaysia" }}
          className="text-emerald-glow underline underline-offset-4">
          11-a-side host checklist
        </Link>{" "}
        for organizing a full football session.
      </p>
    </section>
  );
}
