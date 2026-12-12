
import { PremiumSheet, PremiumButton } from "@/components/ui/ilwir";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

const DUA = {
  arabic: "بِسْمِ اللَّهِ تَوَكَّلْتُ عَلَى اللَّهِ وَلَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ",
  transliteration: "Bismillāhi tawakkaltu ʿala-llāh, wa lā ḥawla wa lā quwwata illā billāh.",
  meaning:
    "In the name of Allah, I place my trust in Allah; there is no might nor power except with Allah.",
};

export function DuaBeforeLeavingModal({
  open,
  onClose,
  onConfirm,
  onSkip,
  loading,
  mode = "leave",
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  /** "Not now" means skip the dua, not abandon the join: continue the intent. */
  onSkip?: () => void;
  loading?: boolean;
  mode?: "leave" | "join";
}) {
  const eyebrowLabel = mode === "join" ? "Begin with intention" : "Dua before leaving home";
  return (
    <PremiumSheet
      open={open}
      onClose={onClose}
      tone="emerald"
      eyebrow={
        <>
          <DiamondIcon className="h-3.5 w-3.5" />
          {eyebrowLabel}
        </>
      }
    >
      <p
        dir="rtl"
        lang="ar"
        className="text-right font-display text-2xl leading-relaxed text-pearl"
      >
        {DUA.arabic}
      </p>
      <p className="mt-4 text-sm italic text-mist">{DUA.transliteration}</p>
      <p className="mt-3 text-sm text-pearl/80">{DUA.meaning}</p>

      <PremiumButton
        variant="primary"
        size="lg"
        loading={loading}
        onClick={onConfirm}
        className="mt-6 w-full uppercase tracking-[0.22em]"
      >
        {loading ? "Joining…" : "Ameen, Let's Play"}
      </PremiumButton>
      <button
        onClick={onSkip ?? onClose}
        className="mt-2 w-full rounded-full py-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-mist transition-colors hover:text-pearl"
      >
        Not now
      </button>
    </PremiumSheet>
  );
}
