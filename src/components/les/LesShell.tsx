// LES shell chrome rendered once for every /littleegyptshop* page by the
// layout route: skip link (first in DOM) and the offline banner (S0 X state).
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";

export function LesSkipLink() {
  const { t } = useI18n();
  return (
    <a className="les-skiplink" href="#les-main">
      {t("les.skipLink")}
    </a>
  );
}

export function LesOfflineBanner() {
  const { t } = useI18n();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let alive = true;
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    const probe = async () => {
      if (typeof navigator !== "undefined" && navigator.onLine) { if (alive) setOffline(false); return; }
      try { await fetch(`/favicon.ico?probe=${Date.now()}`, { method: "HEAD", cache: "no-store" }); if (alive) setOffline(false); }
      catch { if (alive) setOffline(true); }
    };
    void probe();
    return () => { alive = false; window.removeEventListener("offline", goOffline); window.removeEventListener("online", goOnline); };
  }, []);

  if (!offline) return null;
  return (
    <div className="les-offline" role="status">
      <span>{t("les.offline")}</span>
      <button type="button" className="les-offline-retry" onClick={() => window.location.reload()}>
        {t("les.retry")}
      </button>
    </div>
  );
}
