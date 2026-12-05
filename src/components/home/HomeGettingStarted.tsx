import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";

/**
 * Useful, indexable first-visit instructions for anonymous visitors.
 * Renders in the SSR home fallback AND the hydrated public homepage, without
 * relying on a session feed, geolocation permission, or marketing claims.
 * Do not insert account counts, fabricated venue rankings or duplicate H1s.
 */
export function HomeGettingStarted() {
  const { t } = useI18n();
  return (
    <section className="mx-5 my-8 rounded-3xl border border-border/60 bg-card/35 px-5 py-7 sm:px-7"
      aria-labelledby="home-how-to-join">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-glow">
        {t("hgs.eyebrow")}
      </p>
      <h2 id="home-how-to-join" className="mt-2 font-display text-2xl font-bold leading-tight text-pearl">
        {t("hgs.title")}
      </h2>
      <p className="mt-3 max-w-3xl text-sm leading-7 text-mist">
        {t("hgs.intro")}
      </p>
      <ol className="mt-6 grid gap-5 sm:grid-cols-3">
        <li className="rounded-2xl border border-border/50 bg-background/45 p-4">
          <h3 className="font-semibold text-pearl">{t("hgs.s1.t")}</h3>
          <p className="mt-2 text-sm leading-6 text-mist">
            {t("hgs.s1.b")}
          </p>
        </li>
        <li className="rounded-2xl border border-border/50 bg-background/45 p-4">
          <h3 className="font-semibold text-pearl">{t("hgs.s2.t")}</h3>
          <p className="mt-2 text-sm leading-6 text-mist">
            {t("hgs.s2.b")}
          </p>
        </li>
        <li className="rounded-2xl border border-border/50 bg-background/45 p-4">
          <h3 className="font-semibold text-pearl">{t("hgs.s3.t")}</h3>
          <p className="mt-2 text-sm leading-6 text-mist">
            {t("hgs.s3.b")}
          </p>
        </li>
      </ol>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link to="/discover" className="inline-flex min-h-11 items-center rounded-full bg-emerald-core px-5 py-2 text-sm font-semibold text-onyx">
          {t("hgs.cta1")}
        </Link>
        <Link to="/guidelines" className="inline-flex min-h-11 items-center rounded-full border border-border px-5 py-2 text-sm font-semibold text-pearl">
          {t("hgs.cta2")}
        </Link>
      </div>
      <p className="mt-6 max-w-3xl text-sm leading-7 text-mist">
        {t("hgs.o.pre")}{" "}
        <Link to="/blog/$slug" params={{ slug: "first-social-futsal-match-preparation-malaysia" }}
          className="text-emerald-glow underline underline-offset-4">
          {t("hgs.o.l1")}
        </Link>{" "}
        {t("hgs.o.mid")}{" "}
        <Link to="/blog/$slug" params={{ slug: "11v11-social-football-host-checklist-malaysia" }}
          className="text-emerald-glow underline underline-offset-4">
          {t("hgs.o.l2")}
        </Link>{" "}
        {t("hgs.o.post")}
      </p>
    </section>
  );
}
