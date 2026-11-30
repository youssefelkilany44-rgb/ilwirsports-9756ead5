/**
 * DEEN-09 — Verified Morning & Evening Adhkar (Adhkar al-Sabah wal-Masa')
 * and approved Quran reflection fallback cards.
 *
 * Every entry cites its exact canonical Quran or Sahih Hadith reference
 * (Hisn al-Muslim / Sahih al-Bukhari / Sahih Muslim / Sunan Abu Dawud).
 * Zero fabricated verses, hadiths, or religious rulings.
 */

export type AdhkarPeriod = "morning" | "evening";

export type QuranSheikhId = "alafasy" | "husary" | "abdul_basit" | "ghamdi";

export interface QuranSheikh {
  id: QuranSheikhId;
  name: string;
  shortName: string;
  everyAyahFolder: string;
}

/**
 * R159 — Verified HTTPS open-source official Sheikh reciters (everyayah.com).
 */
export const QURAN_SHEIKHS: readonly QuranSheikh[] = [
  {
    id: "alafasy",
    name: "Sheikh Mishary Rashid Alafasy",
    shortName: "Alafasy",
    everyAyahFolder: "Alafasy_128kbps",
  },
  {
    id: "husary",
    name: "Sheikh Mahmoud Khalil Al-Husary",
    shortName: "Al-Husary",
    everyAyahFolder: "Husary_128kbps",
  },
  {
    id: "abdul_basit",
    name: "Sheikh Abdul Basit 'Abd us-Samad",
    shortName: "Abdul Basit",
    everyAyahFolder: "Abdul_Basit_Murattal_192kbps",
  },
  {
    id: "ghamdi",
    name: "Sheikh Saad Al-Ghamdi",
    shortName: "Al-Ghamdi",
    everyAyahFolder: "Ghamadi_40kbps",
  },
];

export const HISN_AL_MUSLIM_SHEIKH = "Sheikh Hamad Al-Durayhim · Hisn al-Muslim";

/**
 * Resolve verified HTTPS MP3 track list + reciter attribution for any Adhkar item.
 * Qur'an entries (Ayat al-Kursi, Three Quls) stream from the user-selected official
 * Qur'an Sheikh on everyayah.com; Hisn al-Muslim Adhkar stream Sheikh Hamad Al-Durayhim.
 */
export function resolveAdhkarAudio(
  entryId: string,
  sheikhId: QuranSheikhId = "alafasy",
): { urls: string[]; reciter: string } {
  const sheikh = QURAN_SHEIKHS.find((s) => s.id === sheikhId) ?? QURAN_SHEIKHS[0];
  const base = `https://everyayah.com/data/${sheikh.everyAyahFolder}`;

  if (entryId === "ayat-al-kursi") {
    return {
      urls: [`${base}/002255.mp3`],
      reciter: sheikh.name,
    };
  }
  if (entryId === "three-quls") {
    return {
      urls: [
        `${base}/112001.mp3`, `${base}/112002.mp3`, `${base}/112003.mp3`, `${base}/112004.mp3`,
        `${base}/113001.mp3`, `${base}/113002.mp3`, `${base}/113003.mp3`, `${base}/113004.mp3`, `${base}/113005.mp3`,
        `${base}/114001.mp3`, `${base}/114002.mp3`, `${base}/114003.mp3`, `${base}/114004.mp3`, `${base}/114005.mp3`, `${base}/114006.mp3`,
      ],
      reciter: sheikh.name,
    };
  }

  const hisnMap: Record<string, number> = {
    "morning-asbahna": 77,
    "evening-amsayna": 77,
    "morning-bika-asbahna": 78,
    "evening-bika-amsayna": 78,
    "sayyid-al-istighfar": 81,
    "bismillah-protection": 88,
    "subhanallah-wa-bihamdihi": 92,
  };
  const trackNo = hisnMap[entryId] ?? 75;
  return {
    urls: [`https://www.hisnmuslim.com/audio/ar/${trackNo}.mp3`],
    reciter: HISN_AL_MUSLIM_SHEIKH,
  };
}

export interface AdhkarEntry {
  id: string;
  period: "both" | AdhkarPeriod;
  title: string;
  arabic: string;
  transliteration: string;
  translation: string;
  targetCount: number;
  source: string;
  benefit: string;
}

export const ADHKAR_CATALOG: readonly AdhkarEntry[] = [
  {
    id: "ayat-al-kursi",
    period: "both",
    title: "Ayat al-Kursi",
    arabic:
      "اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ ۚ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ ۚ لَّهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ ۗ مَن ذَا الَّذِي يَشْفَعُ عِندَهُ إِلَّا بِإِذْنِهِ ۚ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ ۖ وَلَا يُحِيطُونَ بِشَيْءٍ مِّنْ عِلْمِهِ إِلَّا بِمَا شَاءَ ۚ وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ ۖ وَلَا يَئُودُهُ حِفْظُهُمَا ۚ وَهُوَ الْعَلِيُّ الْعَظِيمُ",
    transliteration:
      "Allahu la ilaha illa Huwal-Hayyul-Qayyum. La ta'khudhuhu sinatun wa la nawm. Lahu ma fis-samawati wa ma fil-ard...",
    translation:
      "Allah — there is no deity except Him, the Ever-Living, the Sustainer of all existence. Neither drowsiness overtakes Him nor sleep. To Him belongs whatever is in the heavens and whatever is on the earth.",
    targetCount: 1,
    source: "Qur'an 2:255 (Al-Baqarah) · Hisn al-Muslim #75",
    benefit: "Recited once in the morning and once in the evening for protection until the next period.",
  },
  {
    id: "three-quls",
    period: "both",
    title: "Al-Ikhlas, Al-Falaq & An-Nas",
    arabic:
      "قُلْ هُوَ اللَّهُ أَحَدٌ ۝ اللَّهُ الصَّمَدُ ۝ لَمْ يَلِدْ وَلَمْ يُولَدْ ۝ وَلَمْ يَكُن لَّهُ كُفُوًا أَحَدٌ",
    transliteration:
      "Qul Huwa Allahu Ahad, Allahus-Samad, lam yalid wa lam yulad, wa lam yakun lahu kufuwan ahad. (Followed by Al-Falaq & An-Nas)",
    translation:
      "Say, 'He is Allah, the One. Allah, the Eternal Refuge. He neither begets nor is born, nor is there to Him any equivalent.'",
    targetCount: 3,
    source: "Qur'an 112, 113, 114 · Sunan Abu Dawud #5082, Jami' at-Tirmidhi #3575",
    benefit: "Recited three times morning and evening; suffices as protection in all affairs.",
  },
  {
    id: "sayyid-al-istighfar",
    period: "both",
    title: "Sayyid al-Istighfar (Master Supplication for Forgiveness)",
    arabic:
      "اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ بِذَنْبِي فَاغْفِرْ لِي فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ",
    transliteration:
      "Allahumma Anta Rabbi la ilaha illa Anta, khalaqtani wa ana 'abduka, wa ana 'ala 'ahdika wa wa'dika mastata'tu, a'udhu bika min sharri ma sana'tu, abu'u laka bini'matika 'alayya, wa abu'u bidhanbi faghfir li fa'innahu la yaghfirudh-dhunuba illa Anta.",
    translation:
      "O Allah, You are my Lord; none has the right to be worshipped except You. You created me and I am Your servant, and I abide by Your covenant and promise as best I can. I seek refuge in You from the evil of what I have done. I acknowledge Your favor upon me and I acknowledge my sin, so forgive me, for verily none can forgive sins except You.",
    targetCount: 1,
    source: "Sahih al-Bukhari #6306 · Hisn al-Muslim #81",
    benefit: "Recited with conviction in the morning and evening.",
  },
  {
    id: "morning-asbahna",
    period: "morning",
    title: "Morning Entering the Sovereignty of Allah",
    arabic:
      "أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ",
    transliteration:
      "Asbahna wa asbahal-mulku lillah, walhamdu lillah, la ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamdu wa Huwa 'ala kulli shay'in Qadir.",
    translation:
      "We have reached the morning and at this very time unto Allah belongs all sovereignty, and all praise is for Allah. None has the right to be worshipped except Allah alone, without partner; to Him belongs all sovereignty and praise, and He is over all things omnipotent.",
    targetCount: 1,
    source: "Sahih Muslim #2723 · Hisn al-Muslim #77",
    benefit: "Opening remembrance of the morning after Fajr.",
  },
  {
    id: "morning-bika-asbahna",
    period: "morning",
    title: "Morning Gratitude & Return",
    arabic:
      "اللَّهُمَّ بِكَ أَصْبَحْنَا، وَبِكَ أَمْسَيْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ النُّشُورُ",
    transliteration:
      "Allahumma bika asbahna, wa bika amsayna, wa bika nahya, wa bika namutu, wa ilaykan-nushur.",
    translation:
      "O Allah, by Your leave we have reached the morning and by Your leave we have reached the evening, by Your leave we live and die, and unto You is our resurrection.",
    targetCount: 1,
    source: "Jami' at-Tirmidhi #3391 · Hisn al-Muslim #78",
    benefit: "Grounds the start of your day in gratitude and reliance on Allah.",
  },
  {
    id: "evening-amsayna",
    period: "evening",
    title: "Evening Entering the Sovereignty of Allah",
    arabic:
      "أَمْسَيْنَا وَأَمْسَى الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ",
    transliteration:
      "Amsayna wa amsal-mulku lillah, walhamdu lillah, la ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamdu wa Huwa 'ala kulli shay'in Qadir.",
    translation:
      "We have reached the evening and at this very time unto Allah belongs all sovereignty, and all praise is for Allah. None has the right to be worshipped except Allah alone, without partner; to Him belongs all sovereignty and praise, and He is over all things omnipotent.",
    targetCount: 1,
    source: "Sahih Muslim #2723 · Hisn al-Muslim #77",
    benefit: "Opening remembrance of the evening after Asr / Maghrib.",
  },
  {
    id: "evening-bika-amsayna",
    period: "evening",
    title: "Evening Reliance & Return",
    arabic:
      "اللَّهُمَّ بِكَ أَمْسَيْنَا، وَبِكَ أَصْبَحْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ الْمَصِيرُ",
    transliteration:
      "Allahumma bika amsayna, wa bika asbahna, wa bika nahya, wa bika namutu, wa ilaykal-masir.",
    translation:
      "O Allah, by Your leave we have reached the evening and by Your leave we have reached the morning, by Your leave we live and die, and unto You is our return.",
    targetCount: 1,
    source: "Jami' at-Tirmidhi #3391 · Hisn al-Muslim #78",
    benefit: "Closes the day in serenity and tawakkul.",
  },
  {
    id: "bismillah-protection",
    period: "both",
    title: "In the Name of Allah (Protection)",
    arabic:
      "بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ",
    transliteration:
      "Bismillahil-ladhi la yadurru ma'as-mihi shay'un fil-ardi wa la fis-sama'i wa Huwas-Sami'ul-'Alim.",
    translation:
      "In the name of Allah, with whose name nothing can cause harm on earth or in the heavens, and He is the All-Hearing, the All-Knowing.",
    targetCount: 3,
    source: "Sunan Abu Dawud #5088, Jami' at-Tirmidhi #3388 · Hisn al-Muslim #88",
    benefit: "Recited three times morning and evening for steadfast protection.",
  },
  {
    id: "subhanallah-wa-bihamdihi",
    period: "both",
    title: "Tasbih & Praise",
    arabic: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ",
    transliteration: "SubhanAllahi wa bihamdihi.",
    translation: "Glory is to Allah and praise is to Him.",
    targetCount: 33,
    source: "Sahih Muslim #2692 · Hisn al-Muslim #92 (full Sunnah 100×, quick set 33×)",
    benefit: "Light on the tongue, heavy on the scale.",
  },
];

export interface FallbackQuranCard {
  id: string;
  ayah_ref: string;
  arabic: string;
  translation: string;
  reflection: string;
  theme: string;
}

/**
 * Approved, accurately sourced Quran reflections shown only when the database
 * `quran_cards` table returns empty (DEEN-09 empty-state improvement).
 */
export const APPROVED_FALLBACK_QURAN_CARDS: readonly FallbackQuranCard[] = [
  {
    id: "fallback-ash-sharh-5-6",
    ayah_ref: "Qur'an 94:5–6 (Ash-Sharh)",
    arabic: "فَإِنَّ مَعَ الْعُسْرِ يُسْرًا ۝ إِنَّ مَعَ الْعُسْرِ يُسْرًا",
    translation: "For indeed, with hardship comes ease. Indeed, with hardship comes ease.",
    reflection:
      "When training or life feels heavy, ease is not waiting at the finish line — it walks beside the effort.",
    theme: "Perseverance",
  },
  {
    id: "fallback-al-baqarah-152",
    ayah_ref: "Qur'an 2:152 (Al-Baqarah)",
    arabic: "فَاذْكُرُونِي أَذْكُرْكُمْ وَاشْكُرُوا لِي وَلَا تَكْفُرُونِ",
    translation: "So remember Me; I will remember you. And be grateful to Me and do not deny Me.",
    reflection:
      "Gratitude turns every breath, every match, and every quiet morning into remembrance.",
    theme: "Remembrance",
  },
];

export function getAdhkarForPeriod(period: AdhkarPeriod): AdhkarEntry[] {
  return ADHKAR_CATALOG.filter((item) => item.period === "both" || item.period === period);
}

/** Account-scoped & local-day-scoped storage key so repetition counts stay private per user. */
export function buildAdhkarStorageKey(actorId: string, localDateKey: string, period: AdhkarPeriod): string {
  return `ilwir:deen:adhkar:v1:${actorId}:${localDateKey}:${period}`;
}

export function readAdhkarProgress(
  actorId: string,
  localDateKey: string,
  period: AdhkarPeriod,
): Record<string, number> {
  if (typeof window === "undefined" || !actorId) return {};
  try {
    const raw = window.localStorage.getItem(buildAdhkarStorageKey(actorId, localDateKey, period));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) clean[k] = Math.trunc(v);
    }
    return clean;
  } catch {
    return {};
  }
}

export function writeAdhkarProgress(
  actorId: string,
  localDateKey: string,
  period: AdhkarPeriod,
  progress: Record<string, number>,
): void {
  if (typeof window === "undefined" || !actorId) return;
  try {
    window.localStorage.setItem(
      buildAdhkarStorageKey(actorId, localDateKey, period),
      JSON.stringify(progress),
    );
  } catch {
    /* ignore quota errors */
  }
}
