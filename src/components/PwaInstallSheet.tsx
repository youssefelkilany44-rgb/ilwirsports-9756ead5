import { AnimatePresence, motion } from "framer-motion";
import { Download, Share, Plus, Home, Zap, Bell, Maximize2, RefreshCw, X, CheckCircle2 } from "lucide-react";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import { claimOverlay, releaseOverlay } from "@/lib/overlay-coordinator";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { useEffect, useState } from "react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

const BENEFITS = [
  { icon: Home, label: "Home screen access" },
  { icon: Zap, label: "Faster loading" },
  { icon: Maximize2, label: "Full-screen experience" },
  { icon: Bell, label: "Push notifications" },
  { icon: RefreshCw, label: "Instant updates" },
];

export function PwaInstallSheet() {
  const { open, setOpen, platform, bipReady, config, acceptInstall, maybeLater, neverShow } =
    usePwaInstall();
  const { reduced } = useMotionPreference();
  const [success, setSuccess] = useState(false);

  // Contrast pass: while the install sheet is up it is the only floating
  // overlay - the Playbook pill, Ask pill and FABs stay out of its way.
  useEffect(() => {
    if (!open) return;
    claimOverlay("pwa-install", 50);
    return () => releaseOverlay("pwa-install");
  }, [open]);

  useEffect(() => {
    const onInstalled = () => {
      setSuccess(true);
      setTimeout(() => setOpen(false), 1800);
    };
    window.addEventListener("ilwir:installed", onInstalled);
    return () => window.removeEventListener("ilwir:installed", onInstalled);
  }, [setOpen]);

  const handleInstall = async () => {
    await acceptInstall();
    if (platform === "android" && bipReady) setSuccess(true);
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-md"
            onClick={maybeLater}
          />
          <motion.div
            key="sheet"
            initial={{ y: "100%", opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={{ type: "spring", damping: 28, stiffness: 320 }}
            className="fixed inset-x-0 bottom-0 z-[121] mx-auto max-w-md px-3 pb-[max(env(safe-area-inset-bottom),16px)]"
            role="dialog"
            aria-modal="true"
            aria-label="Install ILWIR SPORTS"
          >
            <div
              className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.08] to-black/85 p-5 shadow-[0_20px_70px_-20px_rgba(16,185,129,0.35)] backdrop-blur-md"
              style={{
                boxShadow:
                  "0 0 0 1px rgba(255,255,255,0.04) inset, 0 30px 60px -30px rgba(212,175,55,0.18), 0 -10px 60px -20px rgba(34,197,94,0.25)",
              }}
            >
              {/* Static accent corners (no loops) */}
              <div
                aria-hidden
                className="pointer-events-none absolute -top-20 left-1/2 h-44 w-44 -translate-x-1/2 rounded-full bg-emerald-400/20 blur-3xl"
              />
              <div
                aria-hidden
                className="pointer-events-none absolute -bottom-20 right-0 h-44 w-44 rounded-full bg-amber-300/15 blur-3xl"
              />

              <button
                onClick={maybeLater}
                aria-label="Close"
                className="absolute right-3 top-3 rounded-full bg-white/5 p-2 text-white/70 hover:bg-white/10"
              >
                <X size={16} />
              </button>

              <AnimatePresence mode="wait">
                {success ? (
                  <motion.div
                    key="success"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    className="flex flex-col items-center gap-3 py-10 text-center"
                  >
                    <motion.div
                      initial={{ scale: 0 }}
                      animate={{ scale: 1, rotate: reduced ? 0 : 360 }}
                      transition={{ type: "spring", damping: 12 }}
                      className="rounded-full bg-emerald-500/20 p-4 ring-2 ring-emerald-400"
                    >
                      <CheckCircle2 className="h-10 w-10 text-emerald-300" />
                    </motion.div>
                    <h3 className="text-lg font-bold text-white">Installed!</h3>
                    <p className="text-sm text-white/70">Welcome to the full ILWIR experience.</p>
                  </motion.div>
                ) : (
                  <motion.div
                    key="main"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                  >
                    <div className="flex items-center gap-3">
                      <motion.div
                        initial={{ scale: 0.92, rotate: reduced ? 0 : -6 }}
                        animate={{ scale: 1, rotate: 0 }}
                        transition={{ type: "spring", damping: 12 }}
                        className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl ring-2 ring-emerald-400/40"
                      >
                        <img
                          src="/icon-192.png"
                          alt="ILWIR"
                          className="h-full w-full object-cover"
                          loading="eager"
                          decoding="async"
                        />
                      </motion.div>
                      <div className="min-w-0">
                        <h2 className="truncate text-base font-bold text-white">{config.title}</h2>
                        <p className="truncate text-xs text-white/70">{config.subtitle}</p>
                      </div>
                    </div>

                    {/* Benefits — 5 items, one-shot stagger in (no loops) */}
                    <ul className="mt-5 space-y-1.5">
                      {BENEFITS.map((b, i) => (
                        <motion.li
                          key={b.label}
                          initial={{ opacity: 0, x: reduced ? 0 : -6 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: 0.04 * i, duration: 0.25 }}
                          className="flex items-center gap-2.5 rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2"
                        >
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-emerald-500/15 text-emerald-300">
                            <b.icon className="h-3.5 w-3.5" />
                          </span>
                          <span className="text-[12px] font-medium text-white/90">{b.label}</span>
                        </motion.li>
                      ))}
                    </ul>

                    {platform === "ios" && (
                      <motion.div
                        initial={{ opacity: 0, y: reduced ? 0 : 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.18 }}
                        className="mt-5 rounded-2xl border border-amber-300/20 bg-gradient-to-br from-amber-200/[0.06] to-emerald-300/[0.04] p-4"
                      >
                        <p className="text-xs font-semibold uppercase tracking-wider text-amber-200/90">
                          Add to Home Screen
                        </p>
                        <ol className="mt-3 space-y-2 text-sm text-white/85">
                          <li className="flex items-center gap-2">
                            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/10">
                              <Share className="h-4 w-4 text-sky-300" />
                            </span>
                            <span>
                              Tap <b>Share</b> in Safari
                            </span>
                          </li>
                          <li className="flex items-center gap-2">
                            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/10">
                              <Plus className="h-4 w-4 text-emerald-300" />
                            </span>
                            <span>
                              Choose <b>Add to Home Screen</b>
                            </span>
                          </li>
                          <li className="flex items-center gap-2">
                            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/10">
                              <DiamondIcon className="h-4 w-4 text-amber-300" />
                            </span>
                            <span>
                              Tap <b>Add</b> to finish
                            </span>
                          </li>
                        </ol>
                      </motion.div>
                    )}

                    <div className="mt-5 space-y-2">
                      {platform === "android" && (
                        <button
                          onClick={handleInstall}
                          disabled={!bipReady}
                          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 to-emerald-500 px-4 py-3.5 font-bold text-emerald-950 shadow-[0_10px_30px_-10px_rgba(16,185,129,0.6)] transition active:scale-[0.98] disabled:opacity-60"
                        >
                          <Download className="h-4 w-4" />
                          {bipReady ? "Install Now" : "Preparing install…"}
                        </button>
                      )}
                      {platform === "ios" && (
                        <button
                          onClick={handleInstall}
                          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-300 to-amber-400 px-4 py-3.5 font-bold text-amber-950 shadow-[0_10px_30px_-10px_rgba(251,191,36,0.6)] transition active:scale-[0.98]"
                        >
                          <DiamondIcon className="h-4 w-4" />
                          Install Now
                        </button>
                      )}
                      <button
                        onClick={maybeLater}
                        className="w-full rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-3 text-sm font-medium text-white/85 hover:bg-white/[0.08]"
                      >
                        Continue in Browser
                      </button>
                      <button
                        onClick={neverShow}
                        className="block w-full px-3 py-1.5 text-center text-[11px] font-medium uppercase tracking-wider text-white/40 hover:text-white/70"
                      >
                        Don't show again
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
