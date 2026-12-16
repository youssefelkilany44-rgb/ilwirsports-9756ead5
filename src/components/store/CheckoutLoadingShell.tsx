import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Lock } from "lucide-react";

/**
 * How long the shell may honestly claim to be preparing before it admits it is
 * not. A checkout that waits forever with no error and no way out is worse than
 * an error: the buyer cannot tell whether it is them or us, and there is
 * nothing to press. Twelve seconds is longer than a healthy prepare takes and
 * short enough that nobody sits there wondering.
 */
const SLOW_AFTER_MS = 12_000;

/** No prices or private details are invented while the authoritative read is pending. */
export function CheckoutLoadingShell({ label = "Preparing checkout" }: { label?: string } = {}) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  if (slow) {
    return (
      <section aria-live="polite" aria-label="Checkout is taking longer than it should" className="mx-auto min-h-[60dvh] max-w-2xl space-y-5 px-5 py-5">
        <header>
          <p className="text-[10px] font-semibold uppercase tracking-[0.26em] text-gold">ILWIR Atelier</p>
          <h1 className="font-display text-3xl font-bold text-pearl">Checkout</h1>
        </header>
        <div className="space-y-3 rounded-2xl border border-border bg-card/70 p-5">
          <p className="text-sm font-semibold text-pearl">Checkout is taking longer than it should</p>
          <p className="text-sm leading-relaxed text-mist">
            Nothing has been charged and your bag is still yours. This is slow on our side, not something
            you did. Try again, or message us and we will finish the order with you.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex min-h-11 items-center rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-5 text-xs font-bold uppercase tracking-[0.18em] text-background"
            >
              Try again
            </button>
            <Link
              to="/contact"
              className="inline-flex min-h-11 items-center rounded-full border border-emerald-core px-5 text-xs font-bold uppercase tracking-[0.18em] text-pearl"
            >
              Message support
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-busy="true" aria-label={label} className="mx-auto min-h-[60dvh] max-w-2xl space-y-5 px-5 py-5">
      <header>
        <p className="text-[10px] font-semibold uppercase tracking-[0.26em] text-gold">ILWIR Atelier</p>
        <h1 className="font-display text-3xl font-bold text-pearl">Checkout</h1>
        <p role="status" className="mt-2 flex items-center gap-2 text-sm text-mist"><Lock className="h-4 w-4" aria-hidden="true" />{label}</p>
      </header>
      <div aria-hidden="true" className="space-y-4 motion-safe:animate-pulse">
        <div className="flex items-center gap-3"><div className="h-8 w-8 rounded-full bg-gold/20"/><div className="h-px flex-1 bg-border"/><div className="h-8 w-8 rounded-full bg-card"/></div>
        <div className="space-y-4 rounded-2xl border border-border bg-card/70 p-5">
          <div className="h-4 w-2/5 rounded bg-white/10"/>
          {[0,1,2].map(n=><div key={n} className="flex justify-between gap-8"><div className="h-3 w-1/3 rounded bg-white/10"/><div className="h-3 w-1/5 rounded bg-white/10"/></div>)}
          <div className="border-t border-border pt-4"><div className="h-5 w-1/2 rounded bg-gold/15"/></div>
        </div>
        <div className="grid grid-cols-2 gap-3"><div className="h-16 rounded-2xl border border-border bg-card"/><div className="h-16 rounded-2xl border border-border bg-card"/></div>
        <div className="h-12 rounded-xl bg-gold/15"/>
      </div>
    </section>
  );
}
