import type { ReactNode } from "react";

/** Visually premium, still clearly labelled advertising rather than editorial. */
export function PremiumPublisherFrame({
  provider, title, children,
}: {
  provider: string; title: string; children: ReactNode;
}) {
  return (
    <section data-testid={"premium-publisher-" + provider}
      data-publisher={provider}
      aria-label={title + " advertising placement"}
      className="relative isolate mx-auto w-full max-w-[540px] overflow-hidden rounded-[22px] border border-amber-300/25 bg-gradient-to-br from-[#071a15] via-[#07110f] to-[#080b10] p-[1px] shadow-[0_18px_45px_-28px_rgba(212,175,55,0.45),inset_0_1px_0_rgba(253,230,138,0.12)]">
      <div className="pointer-events-none absolute -left-8 -top-10 size-32 rounded-full bg-emerald-500/10 blur-[45px]" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-20 -right-12 size-40 rounded-full bg-amber-400/10 blur-[52px]" aria-hidden="true" />
      <div className="relative rounded-[21px] border border-white/[0.045] bg-black/35 px-3 py-3 sm:px-5">
        <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-amber-200/85">Advertisement</span>
          <span className="rounded-full border border-emerald-400/20 bg-emerald-400/[0.045] px-2.5 py-1 text-[10px] font-semibold text-emerald-100/85">{title}</span>
        </div>
        <div className="mx-auto flex w-full min-h-[48px] max-w-[480px] flex-col items-center justify-center gap-2">
          {children}
        </div>
      </div>
    </section>
  );
}
