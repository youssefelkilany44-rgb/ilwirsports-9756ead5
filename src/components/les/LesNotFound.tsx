// LES-owned 404 and error boundary (design spec S0): the ILWIR "Find a
// session" 404 is wrong-brand under /littleegyptshop/*. Crest + honest copy
// + Back to shop + WhatsApp; the error view reassures the cart is safe.
import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { lesWhatsAppLink } from "@/lib/les/catalog";
import { LesLogo } from "@/components/les/LesLogo";
import { LesLangSelect } from "@/components/les/LesLangSelect";

function LesNotFoundShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="les">
      <header className="les-header">
        <Link to="/littleegyptshop" aria-label={t("les.eyebrow")}>
          <LesLogo className="les-logo" />
        </Link>
        <div className="les-headericons">
          <LesLangSelect />
        </div>
      </header>
      {children}
    </div>
  );
}

export function LesNotFound() {
  const { t } = useI18n();
  return (
    <LesNotFoundShell>
      <section className="les-notfound" id="les-main">
        <img src="/les/main-logo.webp" alt="" className="les-notfound-crest" width="104" height="104" />
        <h1>{t("les.notFound.title")}</h1>
        <Link to="/littleegyptshop" className="les-buynow les-buynow-link">{t("les.backToShop")}</Link>
        <a className="les-wa" href={lesWhatsAppLink([t("les.orderGreeting")])} target="_blank" rel="noreferrer">
          {t("les.whatsapp")}
        </a>
      </section>
    </LesNotFoundShell>
  );
}

export function LesErrorView({ onReload }: { onReload?: () => void }) {
  const { t } = useI18n();
  return (
    <LesNotFoundShell>
      <section className="les-errorbound" id="les-main" role="alert">
        <img src="/les/main-logo.webp" alt="" className="les-notfound-crest" width="104" height="104" />
        <h1>{t("les.error.title")}</h1>
        <button
          type="button"
          className="les-buynow"
          onClick={() => (onReload ? onReload() : window.location.reload())}
        >
          {t("les.error.reload")}
        </button>
        <a className="les-wa" href={lesWhatsAppLink([t("les.orderGreeting")])} target="_blank" rel="noreferrer">
          {t("les.whatsapp")}
        </a>
      </section>
    </LesNotFoundShell>
  );
}
