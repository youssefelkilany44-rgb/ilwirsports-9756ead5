import { AnimatePresence, motion } from "framer-motion";
import { Download, Share, Plus, Sparkles, Zap, Bell, Maximize2, X, CheckCircle2 } from "lucide-react";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import { useEffect, useState } from "react";

const BENEFITS = [
  { icon: Zap, label: "Faster experience" },
  { icon: Maximize2, label: "Full-screen, no browser bars" },
  { icon: Bell, label: "Better notifications" },
  { icon: Sparkles, label: "Opens like a real app" },
];

export function PwaInstallSheet() {
  const {
    open,
    setOpen,
    platform,
    bipReady,
    config,
    acceptInstall,
    maybeLater,
    neverShow,
  } = usePwaInstall();
  const [success, setSuccess] = useState(false);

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
              className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.08] to-black/80 p-5 shadow-[0_20px_70px_-20px_rgba(0,255,150,0.25)] backdrop-blur-2xl"
              style={{
                boxShadow:
                  "0 0 0 1px rgba(255,255,255,0.04) inset, 0 30px 60px -30px rgba(212,175,55,0.18), 0 -10px 60px -20px rgba(34,197,94,0.25)",
              }}
            >
              {/* neon ring */}
              <div
                aria-hidden
                className="pointer-events-none absolute -top-24 left-1/2 h-48 w-48 -translate-x-1/2 rounded-full bg-emerald-400/30 blur-3xl"
              />
              <div
                aria-hidden
                className="pointer-events-none absolute -bottom-24 right-0 h-48 w-48 rounded-full bg-amber-300/20 blur-3xl"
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
                      animate={{ scale: 1, rotate: 360 }}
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
                    {/* Header */}
                    <div className="flex items-center gap-3">
                      <motion.div
                        initial={{ scale: 0.9, rotate: -6 }}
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
                        <h2 className="truncate text-base font-bold text-white">
                          {config.title}
                        </h2>
                        <p className="truncate text-xs text-white/60">{config.subtitle}</p>
                      </div>
                    </div>

                    {/* Benefits */}
                    <ul className="mt-5 grid grid-cols-2 gap-2">
                      {BENEFITS.map((b, i) => (
                        <motion.li
                          key={b.label}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.05 * i }}
                          className="flex items-center gap-2 rounded-xl border border-white/5 bg-white/[0.03] p-2"
                        >
                          <b.icon className="h-4 w-4 text-emerald-300" />
                          <span className="text-[11px] font-medium text-white/85">{b.label}</span>
                        </motion.li>
                      ))}
                    </ul>

                    {/* iOS guide */}
                    {platform === "ios" && (
                      <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.2 }}
                        className="mt-5 rounded-2xl border border-amber-300/20 bg-gradient-to-br from-amber-200/[0.06] to-emerald-300/[0.04] p-4"
                      >
                        <p className="text-xs font-semibold uppercase tracking-wider text-amber-200/90">
                          Add to Home Screen
                        </p>
                        <ol className="mt-3 space-y-2 text-sm text-white/85">
                          <li className="flex items-center gap-2">
                            <motion.span
                              animate={{ y: [0, -3, 0] }}
                              transition={{ repeat: Infinity, duration: 1.6 }}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/10"
                            >
                              <Share className="h-4 w-4 text-sky-300" />
                            </motion.span>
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
                              <Sparkles className="h-4 w-4 text-amber-300" />
                            </span>
                            <span>
                              Tap <b>Add</b> to finish
                            </span>
                          </li>
                        </ol>
                      </motion.div>
                    )}

                    {/* Buttons */}
                    <div className="mt-5 space-y-2">
                      {platform === "android" && (
                        <button
                          onClick={handleInstall}
                          disabled={!bipReady}
                          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 to-emerald-500 px-4 py-3 font-bold text-emerald-950 shadow-[0_10px_30px_-10px_rgba(16,185,129,0.6)] transition active:scale-[0.98] disabled:opacity-60"
                        >
                          <Download className="h-4 w-4" />
                          {bipReady ? "Install now" : "Preparing install…"}
                        </button>
                      )}
                      {platform === "ios" && (
                        <button
                          onClick={handleInstall}
                          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-300 to-amber-400 px-4 py-3 font-bold text-amber-950 shadow-[0_10px_30px_-10px_rgba(251,191,36,0.6)] transition active:scale-[0.98]"
                        >
                          <Sparkles className="h-4 w-4" />
                          Got it
                        </button>
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={maybeLater}
                          className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm font-medium text-white/80 hover:bg-white/[0.08]"
                        >
                          Maybe later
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
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
