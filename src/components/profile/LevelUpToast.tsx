import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Crown } from "lucide-react";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";

export function LevelUpToast({ level }: { level: number }) {
  const { t } = useI18n();
  const prev = useRef<number | null>(null);
  const [show, setShow] = useState<number | null>(null);

  useEffect(() => {
    if (prev.current != null && level > prev.current) {
      setShow(level);
      const t = setTimeout(() => setShow(null), 3500);
      return () => clearTimeout(t);
    }
    prev.current = level;
  }, [level]);

  return (
    <AnimatePresence>
      {show != null && (
        <motion.div
          initial={{ opacity: 0, y: -20, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -20, scale: 0.9 }}
          transition={{ type: "spring", stiffness: 220, damping: 20 }}
          className="pointer-events-none fixed inset-x-0 top-20 z-[80] mx-auto flex w-fit items-center gap-3 rounded-2xl border border-gold/60 px-5 py-3"
          style={{
            background:
              "linear-gradient(135deg, oklch(0.18 0.02 80 / 0.95), oklch(0.12 0.01 160 / 0.95))",
            boxShadow:
              "0 0 0 1px oklch(0.86 0.08 84 / 0.4), 0 30px 80px -20px oklch(0.78 0.12 82 / 0.7)",
          }}
        >
          <Crown className="h-5 w-5 text-gold" />
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-gold">{t("profile.level.up")}</p>
            <p className="font-display text-lg font-black text-pearl">{t("profile.level.unlocked", { level: show })}</p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
