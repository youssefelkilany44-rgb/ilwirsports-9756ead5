import { AnimatePresence, motion } from "framer-motion";
import { Compass, ExternalLink, ShieldAlert, Smartphone, X } from "lucide-react";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import { useI18n } from "@/lib/i18n";

/**
 * Fallback shown when the user is on a mobile browser that CAN'T install the
 * PWA (e.g., Firefox on iOS, in-app webviews like Instagram/Facebook,
 * Opera Mini). Explains why and suggests opening in a supported browser.
 */
export function PwaUnsupportedSheet() {
  const { unsupportedOpen, platform, browser, maybeLater, neverShow } = usePwaInstall();
  const { t } = useI18n();

  const isWebview = browser === "webview";
  const recommendation =
    platform === "ios"
      ? "Open this site in Safari to add ILWIR to your Home Screen."
      : platform === "android"
        ? "Open this site in Chrome, Edge, Brave, Samsung Internet, or Opera to install the app."
        : "Open this site in a supported mobile browser to install the app.";

  return (
    <AnimatePresence>
      {unsupportedOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-md"
            onClick={maybeLater}
          />
          <motion.div
            initial={{ y: "100%", opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={{ type: "spring", damping: 28, stiffness: 320 }}
            className="fixed inset-x-0 bottom-0 z-[121] mx-auto max-w-md px-3 pb-[max(env(safe-area-inset-bottom),16px)]"
            role="dialog"
            aria-modal="true"
            aria-label="Install not available in this browser"
          >
            <div
              className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.08] to-black/85 p-5 backdrop-blur-2xl"
              style={{
                boxShadow:
                  "0 0 0 1px rgba(255,255,255,0.04) inset, 0 30px 60px -30px rgba(212,175,55,0.25), 0 -10px 60px -20px rgba(245,158,11,0.18)",
              }}
            >
              <div
                aria-hidden
                className="pointer-events-none absolute -top-24 right-0 h-48 w-48 rounded-full bg-amber-300/25 blur-3xl"
              />
              <button
                onClick={maybeLater}
                aria-label={t("common.close")}
                className="absolute right-3 top-3 grid min-h-[44px] min-w-[44px] place-items-center rounded-full bg-white/5 p-2 text-white/70 hover:bg-white/10"
              >
                <X size={16} />
              </button>

              <div className="flex items-center gap-3">
                <motion.div
                  initial={{ scale: 0.85, rotate: -8 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: "spring", damping: 12 }}
                  className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-amber-400/15 ring-1 ring-amber-300/30"
                >
                  <ShieldAlert className="h-6 w-6 text-amber-300" />
                </motion.div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-white">Install not available here</h2>
                  <p className="text-xs text-white/60">
                    {isWebview
                      ? "You're in an in-app browser that blocks installs."
                      : "This browser doesn't support installing web apps."}
                  </p>
                </div>
              </div>

              <div className="mt-5 rounded-2xl border border-white/5 bg-white/[0.03] p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-200/90">
                  What to do
                </p>
                <p className="mt-2 flex items-start gap-2 text-sm text-white/85">
                  <Compass className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                  <span>{recommendation}</span>
                </p>
                {isWebview && (
                  <p className="mt-2 flex items-start gap-2 text-sm text-white/85">
                    <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
                    <span>
                      Tap the <b>•••</b> menu and choose <b>Open in browser</b>.
                    </span>
                  </p>
                )}
                <p className="mt-2 flex items-start gap-2 text-sm text-white/85">
                  <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                  <span>
                    ILWIR lives on the web — no download needed. Open it in a
                    supported browser and add it to your Home Screen.
                  </span>
                </p>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2">
                <button
                  onClick={maybeLater}
                  className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm font-medium text-white/80 hover:bg-white/[0.08]"
                >
                  Got it
                </button>
                <button
                  onClick={neverShow}
                  className="rounded-2xl border border-white/5 bg-transparent px-3 py-2.5 text-sm font-medium text-white/50 hover:text-white/80"
                >
                  Don't show again
                </button>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
