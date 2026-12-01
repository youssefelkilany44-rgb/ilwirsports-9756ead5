/**
 * DEEN-09 / R160 — Verified Morning & Evening Adhkar (Adhkar al-Sabah wal-Masa')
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

export type AdhkarAudioMode = "sheikh" | "evening-text-only";

/**
 * Resolve verified HTTPS MP3 track list + reciter attribution for any Adhkar item.
 * Qur'an entries (Ayat al-Kursi, Three Quls, Amanar-Rasulu) stream from the user-selected
 * official Qur'an Sheikh on everyayah.com; Hisn al-Muslim Adhkar stream exact-match tracks
 * from Sheikh Hamad Al-Durayhim. Evening wording entries whose Hisn MP3 only records
 * morning wording ("asbahna") are truthfully gated as `evening-text-only`.
 */
export function resolveAdhkarAudio(
  entryId: string,
  sheikhId: QuranSheikhId = "alafasy",
): { urls: string[]; reciter: string; audioMode: AdhkarAudioMode } {
  const sheikh = QURAN_SHEIKHS.find((s) => s.id === sheikhId) ?? QURAN_SHEIKHS[0];
  const base = `https://everyayah.com/data/${sheikh.everyAyahFolder}`;

  if (entryId === "ayat-al-kursi") {
    return {
      urls: [`${base}/002255.mp3`],
      reciter: sheikh.name,
      audioMode: "sheikh",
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
      audioMode: "sheikh",
    };
  }
  if (entryId === "evening-amanar-rasulu") {
    return {
      urls: [`${base}/002285.mp3`, `${base}/002286.mp3`],
      reciter: sheikh.name,
      audioMode: "sheikh",
    };
  }

  // Truthful evening gate: Hisn al-Muslim #77 & #78 audio files recite morning wording ("asbahna").
  if (entryId === "evening-amsayna" || entryId === "evening-bika-amsayna") {
    return {
      urls: [],
      reciter: "Evening wording — read text (no mismatched morning audio)",
      audioMode: "evening-text-only",
    };
  }

  // Live-verified against https://www.hisnmuslim.com/api/en/27.json & /api/ar/27.json
  const hisnMap: Record<string, number> = {
    "morning-asbahna": 77,
    "morning-bika-asbahna": 78,
    "sayyid-al-istighfar": 79,
    "allahumma-innee-asaluka-al-afiyah": 84,
    "bismillah-protection": 86,
    "radiytu-billahi-rabban": 87,
    "ya-hayyu-ya-qayyum": 88,
    "subhanallah-wa-bihamdihi": 91,
    "la-ilaha-illallahu-wahdahu": 92,
    "audhu-bikalimatillah": 97,
  };
  const trackNo = hisnMap[entryId] ?? 75;
  return {
    urls: [`https://www.hisnmuslim.com/audio/ar/${trackNo}.mp3`],
    reciter: HISN_AL_MUSLIM_SHEIKH,
    audioMode: "sheikh",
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
      "Allahu la ilaha illa Huwal-Hayyul-Qayyum. La ta'khudhuhu sinatun wa la nawm. Lahu ma fis-samawati wa ma fil-ard. Man dhal-ladhi yashfa'u 'indahu illa bi-idhnih. Ya'lamu ma bayna aydihim wa ma khalfahum, wa la yuhituna bishay'in min 'ilmihi illa bima sha'. Wasi'a kursiyyuhus-samawati wal-ard, wa la ya'uduhu hifdhuhuma, wa Huwal-'Aliyyul-'Adhim.",
    translation:
      "Allah — there is no deity except Him, the Ever-Living, the Sustainer of all existence. Neither drowsiness overtakes Him nor sleep. To Him belongs whatever is in the heavens and whatever is on the earth. Who is it that can intercede with Him except by His permission? He knows what is presently before them and what will be after them, and they encompass not a thing of His knowledge except for what He wills. His Kursi extends over the heavens and the earth, and their preservation tires Him not. And He is the Most High, the Most Great.",
    targetCount: 1,
    source: "Qur'an 2:255 (Al-Baqarah) · Hisn al-Muslim #75",
    benefit: "Recited once in the morning and once in the evening for protection until the next period.",
  },
  {
    id: "three-quls",
    period: "both",
    title: "Al-Ikhlas, Al-Falaq & An-Nas",
    arabic:
      "قُلْ هُوَ اللَّهُ أَحَدٌ ﴿١﴾ اللَّهُ الصَّمَدُ ﴿٢﴾ لَمْ يَلِدْ وَلَمْ يُولَدْ ﴿٣﴾ وَلَمْ يَكُن لَّهُ كُفُوًا أَحَدٌ ﴿٤﴾\n\nقُلْ أَعُوذُ بِرَبِّ الْفَلَقِ ﴿١﴾ مِن شَرِّ مَا خَلَقَ ﴿٢﴾ وَمِن شَرِّ غَاسِقٍ إِذَا وَقَبَ ﴿٣﴾ وَمِن شَرِّ النَّفَّاثَاتِ فِي الْعُقَدِ ﴿٤﴾ وَمِن شَرِّ حَاسِدٍ إِذَا حَسَدَ ﴿٥﴾\n\nقُلْ أَعُوذُ بِرَبِّ النَّاسِ ﴿١﴾ مَلِكِ النَّاسِ ﴿٢﴾ إِلَٰهِ النَّاسِ ﴿٣﴾ مِن شَرِّ الْوَسْوَاسِ الْخَنَّاسِ ﴿٤﴾ الَّذِي يُوَسْوِسُ فِي صُدُورِ النَّاسِ ﴿٥﴾ مِنَ الْجِنَّةِ وَالنَّاسِ ﴿٦﴾",
    transliteration:
      "Al-Ikhlas: Qul Huwa Allahu Ahad, Allahus-Samad, lam yalid wa lam yulad, wa lam yakun lahu kufuwan ahad. — Al-Falaq: Qul a'udhu bi-Rabbil-falaq, min sharri ma khalaq, wa min sharri ghasiqin idha waqab, wa min sharrin-naffathati fil-'uqad, wa min sharri hasidin idha hasad. — An-Nas: Qul a'udhu bi-Rabbin-nas, Malikin-nas, Ilahin-nas, min sharril-waswasil-khannas, alladhi yuwaswisu fi sudurin-nas, minal-jinnati wan-nas.",
    translation:
      "Al-Ikhlas: Say, 'He is Allah, the One. Allah, the Eternal Refuge. He neither begets nor is born, nor is there to Him any equivalent.' Al-Falaq: Say, 'I seek refuge in the Lord of daybreak, from the evil of that which He created, from the evil of darkness when it settles, from the evil of the blowers in knots, and from the evil of an envier when he envies.' An-Nas: Say, 'I seek refuge in the Lord of mankind, the Sovereign of mankind, the God of mankind, from the evil of the retreating whisperer who whispers into the breasts of mankind, from among the jinn and mankind.'",
    targetCount: 3,
    source: "Qur'an 112, 113, 114 · Sunan Abu Dawud #5082, Jami' at-Tirmidhi #3575",
    benefit: "Recited three times morning and evening; suffices as protection in all affairs.",
  },
  {
    id: "evening-amanar-rasulu",
    period: "evening",
    title: "Last Two Verses of Al-Baqarah (Amanar-Rasulu)",
    arabic:
      "آمَنَ الرَّسُولُ بِمَا أُنزِلَ إِلَيْهِ مِن رَّبِّهِ وَالْمُؤْمِنُونَ ۚ كُلٌّ آمَنَ بِاللَّهِ وَمَلَائِكَتِهِ وَكُتُبِهِ وَرُسُلِهِ لَا نُفَرِّقُ بَيْنَ أَحَدٍ مِّن رُّسُلِهِ ۚ وَقَالُوا سَمِعْنَا وَأَطَعْنَا ۖ غُفْرَانَكَ رَبَّنَا وَإِلَيْكَ الْمَصِيرُ ﴿٢٨٥﴾ لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا ۚ لَهَا مَا كَسَبَتْ وَعَلَيْهَا مَا اكْتَسَبَتْ ۗ رَبَّنَا لَا تُؤَاخِذْنَا إِن نَّسِينَا أَوْ أَخْطَأْنَا ۚ رَبَّنَا وَلَا تَحْمِلْ عَلَيْنَا إِصْرًا كَمَا حَمَلْتَهُ عَلَى الَّذِينَ مِن قَبْلِنَا ۚ رَبَّنَا وَلَا تُحَمِّلْنَا مَا لَا طَاقَةَ لَنَا بِهِ ۖ وَاعْفُ عَنَّا وَاغْفِرْ لَنَا وَارْحَمْنَا ۚ أَنتَ مَوْلَانَا فَانصُرْنَا عَلَى الْقَوْمِ الْكَافِرِينَ ﴿٢٨٦﴾",
    transliteration:
      "Amanar-rasulu bima unzila ilayhi min Rabbihi wal-mu'minun. Kullun amana billahi wa mala'ikatihi wa kutubihi wa rusulih, la nufarriqu bayna ahadin min rusulih. Wa qalu sami'na wa ata'na, ghufranaka Rabbana wa ilaykal-masir. La yukallifullahu nafsan illa wus'aha, laha ma kasabat wa 'alayha maktasabat. Rabbana la tu'akhidhna in nasina aw akhta'na. Rabbana wa la tahmil 'alayna isran kama hamaltahu 'alal-ladhina min qablina. Rabbana wa la tuhammilna ma la taqata lana bih, wa'fu 'anna waghfir lana warhamna, Anta Mawlana fansurna 'alal-qawmil-kafirin.",
    translation:
      "The Messenger has believed in what was revealed to him from his Lord, and so have the believers. All of them have believed in Allah and His angels and His books and His messengers, saying, 'We make no distinction between any of His messengers.' And they say, 'We hear and we obey. We seek Your forgiveness, our Lord, and to You is the final destination.' Allah does not charge a soul except with that within its capacity. It will have the consequence of what good it has gained, and it will bear the consequence of what evil it has earned. 'Our Lord, do not impose blame upon us if we have forgotten or erred. Our Lord, and lay not upon us a burden like that which You laid upon those before us. Our Lord, and burden us not with that which we have no ability to bear. And pardon us; and forgive us; and have mercy upon us. You are our protector, so give us victory over the disbelieving people.'",
    targetCount: 1,
    source: "Qur'an 2:285–286 (Al-Baqarah) · Sahih al-Bukhari #5009, Sahih Muslim #807",
    benefit: "Whoever recites these two verses at night, they will suffice him.",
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
    source: "Sahih al-Bukhari #6306 · Hisn al-Muslim #79",
    benefit: "Recited with conviction in the morning and evening.",
  },
  {
    id: "morning-asbahna",
    period: "morning",
    title: "Morning Entering the Sovereignty of Allah",
    arabic:
      "أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ، رَبِّ أَسْأَلُكَ خَيْرَ مَا فِي هَذَا الْيَوْمِ وَخَيْرَ مَا بَعْدَهُ، وَأَعُوذُ بِكَ مِنْ شَرِّ مَا فِي هَذَا الْيَوْمِ وَشَرِّ مَا بَعْدَهُ، رَبِّ أَعُوذُ بِكَ مِنَ الْكَسَلِ وَسُوءِ الْكِبَرِ، رَبِّ أَعُوذُ بِكَ مِنْ عَذَابٍ فِي النَّارِ وَعَذَابٍ فِي الْقَبْرِ",
    transliteration:
      "Asbahna wa asbahal-mulku lillah, walhamdu lillah, la ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamdu wa Huwa 'ala kulli shay'in Qadir. Rabbi as'aluka khayra ma fi hadhal-yawmi wa khayra ma ba'dahu, wa a'udhu bika min sharri ma fi hadhal-yawmi wa sharri ma ba'dahu. Rabbi a'udhu bika minal-kasali wa su'il-kibar. Rabbi a'udhu bika min 'adhabin fin-nari wa 'adhabin fil-qabr.",
    translation:
      "We have reached the morning and at this very time unto Allah belongs all sovereignty, and all praise is for Allah. None has the right to be worshipped except Allah alone, without partner; to Him belongs all sovereignty and praise, and He is over all things omnipotent. My Lord, I ask You for the good of this day and the good of what follows it, and I take refuge in You from the evil of this day and the evil of what follows it. My Lord, I take refuge in You from laziness and senility. My Lord, I take refuge in You from torment in the Fire and punishment in the grave.",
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
      "أَمْسَيْنَا وَأَمْسَى الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ، رَبِّ أَسْأَلُكَ خَيْرَ مَا فِي هَذِهِ اللَّيْلَةِ وَخَيْرَ مَا بَعْدَهَا، وَأَعُوذُ بِكَ مِنْ شَرِّ مَا فِي هَذِهِ اللَّيْلَةِ وَشَرِّ مَا بَعْدَهَا، رَبِّ أَعُوذُ بِكَ مِنَ الْكَسَلِ وَسُوءِ الْكِبَرِ، رَبِّ أَعُوذُ بِكَ مِنْ عَذَابٍ فِي النَّارِ وَعَذَابٍ فِي الْقَبْرِ",
    transliteration:
      "Amsayna wa amsal-mulku lillah, walhamdu lillah, la ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamdu wa Huwa 'ala kulli shay'in Qadir. Rabbi as'aluka khayra ma fi hadhihil-laylati wa khayra ma ba'daha, wa a'udhu bika min sharri ma fi hadhihil-laylati wa sharri ma ba'daha. Rabbi a'udhu bika minal-kasali wa su'il-kibar. Rabbi a'udhu bika min 'adhabin fin-nari wa 'adhabin fil-qabr.",
    translation:
      "We have reached the evening and at this very time unto Allah belongs all sovereignty, and all praise is for Allah. None has the right to be worshipped except Allah alone, without partner; to Him belongs all sovereignty and praise, and He is over all things omnipotent. My Lord, I ask You for the good of this night and the good of what follows it, and I take refuge in You from the evil of this night and the evil of what follows it. My Lord, I take refuge in You from laziness and senility. My Lord, I take refuge in You from torment in the Fire and punishment in the grave.",
    targetCount: 1,
    source: "Sahih Muslim #2723 · Hisn al-Muslim #77 (Evening wording)",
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
    source: "Jami' at-Tirmidhi #3391 · Hisn al-Muslim #78 (Evening wording)",
    benefit: "Closes the day in serenity and tawakkul.",
  },
  {
    id: "radiytu-billahi-rabban",
    period: "both",
    title: "Contentment with Allah, Islam & the Prophet",
    arabic:
      "رَضِيتُ بِاللَّهِ رَبًّا، وَبِالْإِسْلَامِ دِينًا، وَبِمُحَمَّدٍ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ نَبِيًّا",
    transliteration:
      "Radiytu billahi Rabban, wa bil-Islami dinan, wa bi-Muhammadin sallallahu 'alayhi wa sallama nabiyya.",
    translation:
      "I am pleased with Allah as a Lord, and Islam as a religion, and Muhammad (peace and blessings of Allah be upon him) as a Prophet.",
    targetCount: 3,
    source: "Musnad Ahmad #18967, Sunan Abu Dawud #5072 · Hisn al-Muslim #87",
    benefit: "Whoever recites this three times morning and evening, Allah has promised to please him on the Day of Resurrection.",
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
    source: "Sunan Abu Dawud #5088, Jami' at-Tirmidhi #3388 · Hisn al-Muslim #86",
    benefit: "Recited three times morning and evening for steadfast protection.",
  },
  {
    id: "ya-hayyu-ya-qayyum",
    period: "both",
    title: "O Ever-Living, O Sustainer (Seeking Mercy)",
    arabic:
      "يَا حَيُّ يَا قَيُّومُ بِرَحْمَتِكَ أَسْتَغِيثُ أَصْلِحْ لِي شَأْنِي كُلَّهُ وَلَا تَكِلْنِي إِلَى نَفْسِي طَرْفَةَ عَيْنٍ",
    transliteration:
      "Ya Hayyu ya Qayyumu birahmatika astaghithu aslih li sha'ni kullahu wa la takilni ila nafsi tarfata 'ayn.",
    translation:
      "O Ever-Living, O Sustainer and Protector of all that exists, in Your mercy I seek relief; rectify for me all of my affairs and do not leave me to myself even for the blink of an eye.",
    targetCount: 1,
    source: "Al-Hakim #2000 · Hisn al-Muslim #88",
    benefit: "Prophetic supplication for total guidance and reliance upon Allah.",
  },
  {
    id: "allahumma-innee-asaluka-al-afiyah",
    period: "both",
    title: "Supplication for Pardon & Well-Being (Al-'Afiyah)",
    arabic:
      "اللَّهُمَّ إِنِّي أَسْأَلُكَ الْعَفْوَ وَالْعَافِيَةَ فِي الدُّنْيَا وَالْآخِرَةِ، اللَّهُمَّ إِنِّي أَسْأَلُكَ الْعَفْوَ وَالْعَافِيَةَ فِي دِينِي وَدُنْيَايَ وَأَهْلِي وَمَالِي، اللَّهُمَّ اسْتُرْ عَوْرَاتِي، وَآمِنْ رَوْعَاتِي، اللَّهُمَّ احْفَظْنِي مِنْ بَيْنِ يَدَيَّ، وَمِنْ خَلْفِي، وَعَنْ يَمِينِي، وَعَنْ شِمَالِي، وَمِنْ فَوْقِي، وَأَعُوذُ بِعَظَمَتِكَ أَنْ أُغْتَالَ مِنْ تَحْتِي",
    transliteration:
      "Allahumma inni as'alukal-'afwa wal-'afiyata fid-dunya wal-akhirah. Allahumma inni as'alukal-'afwa wal-'afiyata fi dini wa dunyaya wa ahli wa mali. Allahummastur 'awrati wa amin raw'ati. Allahummah-fadhni min bayni yadayya, wa min khalfi, wa 'an yamini, wa 'an shimali, wa min fawqi, wa a'udhu bi-'adhamatika an ughtala min tahti.",
    translation:
      "O Allah, I ask You for pardon and well-being in this life and the next. O Allah, I ask You for pardon and well-being in my religious and worldly affairs, and my family and my wealth. O Allah, veil my weaknesses and set at ease my dismay. O Allah, preserve me from the front and from behind and on my right and on my left and from above, and I take refuge with You lest I be swallowed up by the earth.",
    targetCount: 1,
    source: "Sunan Abu Dawud #5074, Sunan Ibn Majah #3871 · Hisn al-Muslim #84",
    benefit: "Comprehensive Sunnah protection for faith, health, family, and livelihood.",
  },
  {
    id: "subhanallah-wa-bihamdihi",
    period: "both",
    title: "Tasbih & Praise",
    arabic: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ",
    transliteration: "SubhanAllahi wa bihamdihi.",
    translation: "Glory is to Allah and praise is to Him.",
    targetCount: 100,
    source: "Sahih Muslim #2692 · Hisn al-Muslim #91 (Sunnah 100×)",
    benefit: "Light on the tongue, heavy on the scale.",
  },
  {
    id: "la-ilaha-illallahu-wahdahu",
    period: "both",
    title: "Tahlil of Sovereignty & Praise",
    arabic:
      "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ",
    transliteration:
      "La ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamdu wa Huwa 'ala kulli shay'in Qadir.",
    translation:
      "None has the right to be worshipped except Allah alone, without partner; to Him belongs all sovereignty and praise, and He is over all things omnipotent.",
    targetCount: 100,
    source: "Sahih al-Bukhari #3293, Sahih Muslim #2691 · Hisn al-Muslim #92 (Sunnah 100×)",
    benefit: "Recited 100× morning and evening for immense reward and protection.",
  },
  {
    id: "audhu-bikalimatillah",
    period: "evening",
    title: "Refuge in the Perfect Words of Allah",
    arabic: "أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ",
    transliteration: "A'udhu bikalimatillahit-tammati min sharri ma khalaq.",
    translation: "I take refuge in Allah's perfect words from the evil He has created.",
    targetCount: 3,
    source: "Sahih Muslim #2709 · Hisn al-Muslim #97",
    benefit: "Recited three times in the evening for protection throughout the night.",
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
    arabic: "فَإِنَّ مَعَ الْعُسْرِ يُسْرًا ﴿٥﴾ إِنَّ مَعَ الْعُسْرِ يُسْرًا ﴿٦﴾",
    translation: "For indeed, with hardship comes ease. Indeed, with hardship comes ease.",
    reflection:
      "When training or life feels heavy, ease is not waiting at the finish line — it walks beside the effort.",
    theme: "Perseverance",
  },
  {
    id: "fallback-al-baqarah-152",
    ayah_ref: "Qur'an 2:152 (Al-Baqarah)",
    arabic: "فَاذْكُرُونِي أَذْكُرْكُمْ وَاشْكُرُوا لِي وَلَا تَكْفُرُونِ ﴿١٥٢﴾",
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
