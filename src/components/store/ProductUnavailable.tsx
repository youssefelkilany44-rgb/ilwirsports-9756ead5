import { Link } from "@tanstack/react-router";
import { ArrowRight, ShoppingBag } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export function ProductUnavailable() {
  const { t } = useI18n();

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-16 text-center">
      <div className="mx-auto w-full max-w-md rounded-2xl border border-border/80 bg-card/60 p-8 backdrop-blur-md shadow-2xl">
        <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-full border border-gold/30 bg-gold/10 text-gold shadow-[0_0_24px_rgba(212,175,55,0.2)]">
          <ShoppingBag className="h-6 w-6" />
        </div>
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          {t("store.pdp.unavailableTitle")}
        </h1>
        <p className="mt-3 text-sm text-mist/80 leading-relaxed">
          {t("store.pdp.unavailableBody")}
        </p>
        <div className="mt-8">
          <Link
            to="/store"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-gradient-gold px-6 font-mono text-xs font-bold uppercase tracking-[0.15em] text-onyx shadow-[0_0_20px_rgba(212,175,55,0.35)] transition hover:scale-105"
          >
            <span>{t("store.pdp.browseStore")}</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}
