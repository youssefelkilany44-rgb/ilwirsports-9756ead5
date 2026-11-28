import { Lock } from "lucide-react";

/** No prices or private details are invented while the authoritative read is pending. */
export function CheckoutLoadingShell({ label = "Preparing checkout" }: { label?: string } = {}) {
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
