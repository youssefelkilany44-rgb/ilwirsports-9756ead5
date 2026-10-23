/**
 * SportHubBody — renders long-form copy + FAQs + internal-link grid
 * for /sports/$sport and /sports/$sport/$city hubs. SSR-rendered,
 * crawlable, ILWIR aesthetic (obsidian + emerald + gold).
 */
import type { SportHubContent } from "@/lib/sport-hub-content";

export function SportHubBody({
  content,
  showIntro = true,
}: {
  content: SportHubContent;
  showIntro?: boolean;
}) {
  return (
    <div className="mt-10">
      {showIntro && (
        <section aria-label="Quick answer" className="max-w-3xl rounded-xl border border-border/60 bg-card/30 p-4">
          <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-gold">Quick answer</h2>
          <p className="mt-2 text-base text-muted-foreground">{content.intro}</p>
        </section>
      )}

      <article className="mt-10 space-y-8">
        {content.sections.map((s) => (
          <section key={s.heading}>
            <h2 className="font-display text-2xl font-semibold text-foreground">{s.heading}</h2>
            <p className="mt-3 max-w-3xl text-[15px] leading-7 text-muted-foreground">{s.body}</p>
          </section>
        ))}
      </article>

      {content.faqs.length > 0 && <section className="mt-14">
        <div className="text-[10px] font-bold uppercase tracking-[0.35em] text-gold">FAQ</div>
        <h2 className="mt-2 font-display text-2xl font-semibold">Frequently asked</h2>
        <dl className="mt-6 divide-y divide-border/60 rounded-2xl border border-border/60 bg-card/30">
          {content.faqs.map((f) => (
            <div key={f.q} className="p-5">
              <dt className="font-semibold text-foreground">{f.q}</dt>
              <dd className="mt-2 text-sm leading-6 text-muted-foreground">{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>}

      {content.internalLinks.length > 0 && (
        <section className="mt-14">
          <div className="text-[10px] font-bold uppercase tracking-[0.35em] text-gold">EXPLORE</div>
          <h2 className="mt-2 font-display text-2xl font-semibold">Keep going</h2>
          <ul className="mt-5 flex flex-wrap gap-2">
            {content.internalLinks.map((l) => (
              <li key={`${l.label}-${l.href}`}>
                <a
                  href={l.href}
                  className="inline-flex items-center rounded-full border border-gold/20 bg-card/40 px-3 py-1.5 text-[12px] text-foreground transition hover:border-gold/40 hover:text-gold"
                >
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
