/**
 * Short original supplications/reflections for the session page.
 * These are not attributed to the Qur'an or a hadith. English is LTR,
 * Arabic is RTL. Changes are optional presentation, never a prayer timer.
 */
import { useEffect, useState } from "react";
import { QUICK_STRIP_LINE } from "@/lib/session-quick-strip";

export const SESSION_REFLECTIONS = [
  {
    en: QUICK_STRIP_LINE,
    ar: "الصَّلَاةُ فِي وَقْتِهَا، وَاللَّعِبُ بِإِخْلَاصٍ.",
  },
  {
    en: "O Allah, bless our time and our efforts.",
    ar: "اللَّهُمَّ بَارِكْ لَنَا فِي أَوْقَاتِنَا وَجُهُودِنَا.",
  },
  {
    en: "O Allah, grant us patience and good character.",
    ar: "اللَّهُمَّ ارْزُقْنَا الصَّبْرَ وَحُسْنَ الْخُلُقِ.",
  },
  {
    en: "O Allah, keep our intentions sincere.",
    ar: "اللَّهُمَّ اجْعَلْ نِيَّاتِنَا خَالِصَةً لِوَجْهِكَ.",
  },
] as const;

export function RotatingSessionDua({ compact = false }: { compact?: boolean }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setIndex((value) => (value + 1) % SESSION_REFLECTIONS.length);
      }
    }, 9_000);
    return () => window.clearInterval(id);
  }, [paused]);

  const reflection = SESSION_REFLECTIONS[index];
  return (
    <div
      data-testid="session-reflection"
      role="note"
      aria-label="Prayer and sports reflection"
      aria-live="off"
      className="min-w-0 overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div
        key={index}
        data-motion-direction={index % 2 === 0 ? "rtl" : "ltr"}
        className="session-dua-slide"
      >
        <p
          dir="rtl"
          lang="ar"
          className={`font-medium leading-relaxed text-gold/90 ${compact ? "text-[12px]" : "text-[13px]"}`}
        >
          {reflection.ar}
        </p>
        <p
          dir="ltr"
          lang="en"
          className={`italic leading-relaxed text-mist ${compact ? "text-[11px]" : "text-[12px]"}`}
        >
          {reflection.en}
        </p>
      </div>
    </div>
  );
}
