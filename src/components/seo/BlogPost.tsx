/**
 * Public, indexable long-form blog post shell. Pure presentation —
 * no auth, no app chrome, optimized for crawlability and reading.
 */
import { APP_BRAND } from "@/lib/routes";

export interface BlogPostProps {
  eyebrow: string;
  title: string;
  intro: string;
  sections: { heading: string; body: string[] }[];
  cta?: { label: string; to: string };
}

export function BlogPost({ eyebrow, title, intro, sections, cta }: BlogPostProps) {
  return (
    <div className="relative min-h-dvh overflow-hidden bg-background text-pearl">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(60% 50% at 50% 10%, oklch(0.78 0.15 92 / 0.12), transparent 70%)",
        }}
      />
      <main className="relative z-10 mx-auto max-w-2xl px-6 pb-24 pt-16">
        <p className="text-[10px] font-bold uppercase tracking-[0.4em] text-gold">
          {eyebrow}
        </p>
        <h1 className="mt-3 font-display text-4xl font-bold leading-tight md:text-5xl">
          {title}
        </h1>
        <p className="mt-5 text-base leading-relaxed text-mist">{intro}</p>

        <article className="mt-12 space-y-10">
          {sections.map((s) => (
            <section key={s.heading}>
              <h2 className="font-display text-2xl font-bold">{s.heading}</h2>
              <div className="mt-4 space-y-4">
                {s.body.map((p, i) => (
                  <p key={i} className="text-[15px] leading-relaxed text-mist">
                    {p}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </article>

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

        <nav className="mt-12 text-sm text-mist">
          <a href="/blog" className="text-gold hover:underline">
            ← All articles
          </a>
        </nav>
      </main>
    </div>
  );
}
