/**
 * Public, indexable long-form blog post shell. Pure presentation —
 * no auth, no app chrome, optimized for crawlability and reading.
 */
import { Link } from "@tanstack/react-router";
import { relatedStaticGuides } from "@/lib/static-guides";
import { APP_BRAND } from "@/lib/routes";
import { BadgeCheck } from "lucide-react";

export interface BlogPostProps {
  eyebrow: string;
  title: string;
  intro: string;
  sections: { heading: string; body: string[] }[];
  cta?: { label: string; to: string };
  /** Named author for the E-E-A-T byline badge. `profileSlug` links the name to /authors/<slug>. */
  author?: { name: string; role: string; profileSlug?: string };
  /** ISO yyyy-mm-dd; rendered next to the byline. */
  datePublished?: string;
  /** Route slug (without /blog/); enables the related-guides block. */
  slug?: string;
}

export function BlogPost({
  eyebrow,
  title,
  intro,
  sections,
  cta,
  author,
  datePublished,
  slug,
}: BlogPostProps) {
  const related = slug ? relatedStaticGuides(slug) : [];
  return (
    <div className="relative min-h-dvh overflow-hidden bg-background text-pearl">
      <div className="sticky top-0 z-10 border-b border-border/30 bg-background/90 px-4 py-3 backdrop-blur-md">
        <a
          href="/blog"
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.22em] text-gold hover:text-gold/80"
        >
          ← Blog
        </a>
      </div>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(60% 50% at 50% 10%, oklch(0.78 0.15 92 / 0.12), transparent 70%)",
        }}
      />
      <main className="relative z-10 mx-auto max-w-2xl px-6 pb-24 pt-16">
        <p className="text-[10px] font-bold uppercase tracking-[0.4em] text-gold">{eyebrow}</p>
        <h1 className="mt-3 font-display text-4xl font-bold leading-tight md:text-5xl">{title}</h1>

        {author && (
          <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3 py-1 font-semibold text-pearl">
              <BadgeCheck className="h-4 w-4 text-emerald-glow" aria-hidden />
              Written by{" "}
              {author.profileSlug ? (
                <Link
                  to="/authors/$slug"
                  params={{ slug: author.profileSlug }}
                  className="underline underline-offset-4 hover:text-emerald-glow"
                >
                  {author.name}
                </Link>
              ) : (
                author.name
              )}
            </span>
            <span className="text-mist">
              {author.role}
            </span>
            {datePublished && (
              <>
                <span aria-hidden className="text-mist">
                  ·
                </span>
                <time dateTime={datePublished} className="text-mist">
                  {new Date(datePublished).toLocaleDateString("en-MY", {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                    timeZone: "Asia/Kuala_Lumpur",
                  })}
                </time>
              </>
            )}
          </div>
        )}

        <section
          aria-label="Quick answer"
          className="mt-6 rounded-xl border border-border/60 bg-card/30 p-4"
        >
          <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-gold">Quick answer</h2>
          <p className="mt-2 text-base leading-relaxed text-mist">{intro}</p>
        </section>

        {/* Permanent editorial guides share the same long-form typography as
            CMS product stories and public session recaps. Each heading and
            paragraph remains semantic, crawlable and authored—not rewritten. */}
        <article className="mx-auto mt-12 space-y-12">
          {sections.map((s) => (
            <section key={s.heading} className="ilwir-reading-content">
              <h2>{s.heading}</h2>
              {s.body.map((paragraph, i) => (
                <p key={i}>{paragraph}</p>
              ))}
            </section>
          ))}
        </article>

        {related.length > 0 && (
          <nav aria-label="Related guides" className="mt-12">
            <h2 className="font-display text-xl font-semibold">Related guides</h2>
            <ul className="mt-4 grid gap-3">
              {related.map((g) => (
                <li key={g.slug}>
                  <a
                    href={`/blog/${g.slug}`}
                    className="block rounded-2xl border border-gold/20 bg-card/40 px-5 py-4 text-sm font-semibold text-pearl transition hover:border-gold/40 hover:text-gold"
                  >
                    {g.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}

        {cta && (
          <section className="mt-14 rounded-3xl border border-gold/30 bg-card/40 p-6 text-center backdrop-blur-md">
            <h2 className="font-display text-xl font-bold">Ready to play?</h2>
            <p className="mt-2 text-sm text-mist">
              Join {APP_BRAND} — premium, prayer-aware, no ego.
            </p>
            <a
              href={cta.to}
              className="mt-5 inline-flex items-center justify-center rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-background transition hover:bg-gold/90"
            >
              {cta.label}
            </a>
          </section>
        )}

        <section className="mt-14 rounded-3xl border border-gold/30 bg-card/40 p-6 text-center backdrop-blur-md">
          <p className="font-display text-xs font-bold uppercase tracking-[0.3em] text-gold">
            ILWIR SPORTS
          </p>
          <h2 className="mt-2 font-display text-xl font-bold text-pearl">Find a game tonight.</h2>
          <p className="mt-2 text-sm text-mist">
            Premium, prayer-aware, no ego. Real players near you — right now.
          </p>
          <a
            href="/sessions"
            className="mt-5 inline-flex items-center justify-center rounded-2xl bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-3 text-sm font-semibold text-background transition hover:opacity-90"
          >
            Find sessions →
          </a>
        </section>
      </main>
    </div>
  );
}
