import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ShoppingBag, RefreshCw, Trash2, ArrowRight } from "lucide-react";
import { clearCart } from "@/lib/cart.functions";
import { useI18n } from "@/lib/i18n";

/**
 * Recoverable fallback for the cart route. A cart must NEVER hard-crash to the
 * global white screen — that traps the shopper with no way out. This gives them
 * a working escape: empty the bag and retry, or head back to the store. The
 * short technical detail stays visible (muted) only so launch-phase crashes are
 * diagnosable from a screenshot; remove once the cart is stable.
 */
export function CartBoundaryFallback({ reset, error }: { reset: () => void; error: Error }) {
  const { t } = useI18n();
  const clear = useServerFn(clearCart);
  const [busy, setBusy] = useState(false);

  const clearAndRetry = async () => {
    setBusy(true);
    try {
      await clear();
    } catch {
      /* even if clear fails, still let them retry */
    } finally {
      setBusy(false);
      reset();
    }
  };

  return (
    <div className="mx-auto max-w-md p-6 pt-16 text-center">
      <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-gold/10 ring-1 ring-gold/30">
        <ShoppingBag className="h-6 w-6 text-gold" />
      </div>
      <h1 className="mt-4 font-display text-2xl font-bold text-pearl">
        {t("store.cart.recoverTitle")}
      </h1>
      <p className="mt-2 text-sm text-mist">{t("store.cart.recoverBody")}</p>

      <div className="mt-6 flex flex-col gap-2">
        <button
          onClick={clearAndRetry}
          disabled={busy}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-gold to-amber-400 px-6 text-sm font-semibold text-emerald-950 transition hover:from-amber-300 hover:to-gold disabled:opacity-60"
        >
          {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          {t("store.cart.clearAndRetry")}
        </button>
        <button
          onClick={reset}
          disabled={busy}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-border text-sm text-mist transition hover:text-gold disabled:opacity-60"
        >
          <RefreshCw className="h-4 w-4" /> {t("common.tryAgain")}
        </button>
        <Link
          to="/store"
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full text-sm text-mist transition hover:text-gold"
        >
          {t("cart.browse")} <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {error?.message && (
        <pre className="mt-6 max-h-24 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/40 p-3 text-left text-[10px] leading-snug text-mist/50">
          {error.message}
        </pre>
      )}
    </div>
  );
}
