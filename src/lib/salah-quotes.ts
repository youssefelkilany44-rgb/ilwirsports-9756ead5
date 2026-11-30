/**
 * R157 — Verified authentic Qur'an & Sahih Hadith quotes on Salah
 * plus 12-hour prayer-time presentation helper.
 */

export interface SalahQuote {
  id: string;
  arabic: string;
  translation: string;
  source: string;
}

export const VERIFIED_SALAH_QUOTES: readonly SalahQuote[] = [
  {
    id: "quran-2-43",
    arabic: "وَأَقِيمُوا الصَّلَاةَ وَآتُوا الزَّكَاةَ وَارْكَعُوا مَعَ الرَّاكِعِينَ",
    translation: "And establish prayer and give zakah and bow with those who bow.",
    source: "Qur'an 2:43 (Al-Baqarah)",
  },
  {
    id: "quran-29-45",
    arabic: "اتْلُ مَا أُوحِيَ إِلَيْكَ مِنَ الْكِتَابِ وَأَقِمِ الصَّلَاةَ ۖ إِنَّ الصَّلَاةَ تَنْهَىٰ عَنِ الْفَحْشَاءِ وَالْمُنكَرِ",
    translation: "Establish prayer. Indeed, prayer prohibits immorality and wrongdoing.",
    source: "Qur'an 29:45 (Al-'Ankabut)",
  },
  {
    id: "quran-2-153",
    arabic: "يَا أَيُّهَا الَّذِينَ آمَنُوا اسْتَعِينُوا بِالصَّبْرِ وَالصَّلَاةِ ۚ إِنَّ اللَّهَ مَعَ الصَّابِرِينَ",
    translation: "Seek help through patience and prayer. Indeed, Allah is with the patient.",
    source: "Qur'an 2:153 (Al-Baqarah)",
  },
  {
    id: "bukhari-527",
    arabic: "«الصَّلَاةُ عَلَى وَقْتِهَا»",
    translation: "Prayer at its proper time — the most beloved deed to Allah.",
    source: "Sahih al-Bukhari #527 · Sahih Muslim #85",
  },
  {
    id: "bukhari-528",
    arabic: "«فَذَلِكَ مَثَلُ الصَّلَوَاتِ الْخَمْسِ، يَمْحُو اللَّهُ بِهِنَّ الْخَطَايَا»",
    translation: "That is the likeness of the five daily prayers; Allah erases sins through them.",
    source: "Sahih al-Bukhari #528 · Sahih Muslim #667",
  },
  {
    id: "bukhari-8",
    arabic: "«بُنِيَ الْإِسْلَامُ عَلَى خَمْسٍ... وَإِقَامِ الصَّلَاةِ...»",
    translation: "Islam is built upon five pillars... including establishing prayer.",
    source: "Sahih al-Bukhari #8 · Sahih Muslim #16",
  },
];

export function pickDailySalahQuote(dateKey: string): SalahQuote {
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  }
  return VERIFIED_SALAH_QUOTES[hash % VERIFIED_SALAH_QUOTES.length];
}

/**
 * Formats a 24h HH:MM string ("05:52", "13:05", "00:15") as clean 12-hour "5:52 AM", "1:05 PM".
 */
export function formatPrayerTime12h(time24: string | null | undefined): string {
  if (!time24) return "—";
  const match = time24.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return time24;
  const h24 = Number(match[1]);
  const mm = match[2];
  if (!Number.isFinite(h24) || h24 < 0 || h24 > 23) return time24;
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mm} ${period}`;
}
