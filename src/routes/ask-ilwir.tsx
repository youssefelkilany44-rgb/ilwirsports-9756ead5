import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/ask-ilwir")({
  head: () => ({
    meta: [
      { title: "Ask ILWIR — Your Premium Player Assistant" },
      { name: "description", content: "Ask ILWIR finds the session, shows the venue, remembers your QR check-in, and keeps you match-day ready. Connected to your real ILWIR account." },
      { property: "og:title", content: "Ask ILWIR — Your Premium Player Assistant" },
      { property: "og:description", content: "Find the session. Show up ready. Earn it." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AskIlwirPage,
});

const PROMPTS: ReadonlyArray<{ q: string; note: string }> = [
  { q: "Find me a futsal session near KL tonight.", note: "Ask ILWIR searches real public sessions and shows spots left." },
  { q: "What sessions am I joining this week?", note: "See every session you've joined or you're hosting, with the next best action." },
  { q: "Can I still join this match?", note: "Get a preview of what happens before you confirm — no silent joins." },
  { q: "What time should I arrive?", note: "Match-day checklist gives you a 15-min-early arrival plan." },
  { q: "Where is the venue?", note: "Real venue name, address, and directions link." },
  { q: "Is there a mosque nearby?", note: "Prayer-aware guidance and nearest mosque from the Deen tab." },
  { q: "What do I need before check-in?", note: "QR check-in, fee, modest kit, water — baby-step ready." },
  { q: "Show my XP and next level.", note: "Live XP, tier, streaks, and your next progression move." },
  { q: "Find clubs for badminton.", note: "Real ILWIR clubs by city and sport." },
  { q: "Find tournaments I can join.", note: "Leagues, tournaments, and flex ladders — real ones only." },
];

const PILLARS = ["Iman", "Leadership", "Workrate", "Ikhlas", "Respect"];

function AskIlwirPage() {
  return (
    <main className="min-h-dvh bg-background pb-24 text-pearl">
      <section className="relative overflow-hidden px-5 pt-10 pb-8">
        <div className="mx-auto max-w-3xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.35em] text-emerald-glow">Ask ILWIR</p>
          <h1 className="mt-2 font-display text-4xl font-bold leading-tight md:text-5xl">
            Ask ILWIR. Find the session. Show up ready. Earn it.
          </h1>
          <p className="mt-4 max-w-2xl text-base text-pearl/75">
            Your premium player assistant — connected to your real ILWIR account. No ego. No noise. Just the next move.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {PILLARS.map((p) => (
              <span key={p} className="rounded-full border border-emerald-glow/30 bg-emerald-glow/5 px-3 py-1 text-xs font-semibold text-emerald-glow">
                {p}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-5">
        <h2 className="font-display text-xl font-bold">What can Ask ILWIR do?</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {PROMPTS.map((p) => (
            <li key={p.q} className="rounded-2xl border border-pearl/10 bg-pearl/[0.02] p-4">
              <p className="font-semibold text-pearl">“{p.q}”</p>
              <p className="mt-1 text-sm text-pearl/70">{p.note}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto mt-10 max-w-3xl rounded-2xl border border-emerald-glow/20 bg-emerald-glow/[0.04] px-5 py-6">
        <h2 className="font-display text-lg font-bold">Safe by design</h2>
        <p className="mt-2 text-sm text-pearl/80">
          Ask ILWIR never joins or leaves a session silently. Every action shows a preview first and needs your confirmation. Your data stays yours.
        </p>
      </section>

      <footer className="mx-auto mt-8 max-w-3xl px-5 text-xs text-pearl/40">
        Powered by the ILWIR MCP · connect from Claude, ChatGPT, Cursor.
      </footer>
    </main>
  );
}
