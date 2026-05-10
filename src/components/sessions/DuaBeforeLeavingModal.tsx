import { motion, AnimatePresence } from "framer-motion";
import { Sparkles, X } from "lucide-react";

const DUA = {
  arabic:
    "بِسْمِ اللَّهِ تَوَكَّلْتُ عَلَى اللَّهِ وَلَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ",
  transliteration:
    "Bismillāhi tawakkaltu ʿala-llāh, wa lā ḥawla wa lā quwwata illā billāh.",
  meaning:
    "In the name of Allah, I place my trust in Allah; there is no might nor power except with Allah.",
};

export function DuaBeforeLeavingModal({
  open,
  onClose,
  onConfirm,
  loading,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  loading?: boolean;
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-end justify-center bg-onyx/80 backdrop-blur-md sm:items-center"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: 60, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 60, opacity: 0 }}
            transition={{ type: "spring", damping: 24, stiffness: 280 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md overflow-hidden rounded-t-[2rem] border border-emerald-core/30 bg-gradient-onyx p-6 shadow-emerald-soft sm:rounded-3xl"
          >
            <div
              aria-hidden
              className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-emerald-core/20 blur-3xl"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute -bottom-16 -left-16 h-48 w-48 rounded-full bg-gold/10 blur-3xl"
            />

            <button
              onClick={onClose}
              className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full border border-border bg-card text-mist"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2 text-emerald-glow">
              <Sparkles className="h-4 w-4" />
              <span className="text-[10px] font-bold uppercase tracking-[0.3em]">
                Dua before leaving home
              </span>
            </div>

            <p
              dir="rtl"
              lang="ar"
              className="mt-5 text-right font-display text-2xl leading-relaxed text-pearl"
            >
              {DUA.arabic}
            </p>
            <p className="mt-4 text-sm italic text-mist">{DUA.transliteration}</p>
            <p className="mt-3 text-sm text-pearl/80">{DUA.meaning}</p>

            <button
              onClick={onConfirm}
              disabled={loading}
              className="mt-6 w-full rounded-full bg-gradient-emerald py-3.5 text-sm font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft disabled:opacity-60"
            >
              {loading ? "Joining…" : "Ameen, Let's Play"}
            </button>
            <button
              onClick={onClose}
              className="mt-2 w-full rounded-full py-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-mist"
            >
              Not now
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
