/**
 * Labels for the /sessions date + city filter rails.
 * Kept in a small module so the filter UI does not need to touch the
 * 700 KB i18n dictionary for seven short strings.
 */
export type SessionsCityLabelKey =
  | "dateAny"
  | "dateToday"
  | "dateTomorrow"
  | "dateWeek"
  | "byDate"
  | "allCities"
  | "byCity";

type LabelSet = Record<SessionsCityLabelKey, string>;

const EN: LabelSet = {
  dateAny: "Any date",
  dateToday: "Today",
  dateTomorrow: "Tomorrow",
  dateWeek: "This week",
  byDate: "Filter by date",
  allCities: "All cities",
  byCity: "Filter by city",
};

const LABELS: Record<string, LabelSet> = {
  en: EN,
  ms: {
    dateAny: "Mana-mana tarikh",
    dateToday: "Hari ini",
    dateTomorrow: "Esok",
    dateWeek: "Minggu ini",
    byDate: "Tapis mengikut tarikh",
    allCities: "Semua bandar",
    byCity: "Tapis mengikut bandar",
  },
  ar: {
    dateAny: "أي تاريخ",
    dateToday: "اليوم",
    dateTomorrow: "غداً",
    dateWeek: "هذا الأسبوع",
    byDate: "تصفية حسب التاريخ",
    allCities: "كل المدن",
    byCity: "تصفية حسب المدينة",
  },
  id: {
    dateAny: "Semua tanggal",
    dateToday: "Hari ini",
    dateTomorrow: "Besok",
    dateWeek: "Minggu ini",
    byDate: "Filter berdasarkan tanggal",
    allCities: "Semua kota",
    byCity: "Filter berdasarkan kota",
  },
  tr: {
    dateAny: "Tüm tarihler",
    dateToday: "Bugün",
    dateTomorrow: "Yarın",
    dateWeek: "Bu hafta",
    byDate: "Tarihe göre filtrele",
    allCities: "Tüm şehirler",
    byCity: "Şehre göre filtrele",
  },
  ur: {
    dateAny: "کوئی بھی تاریخ",
    dateToday: "آج",
    dateTomorrow: "کل",
    dateWeek: "اس ہفتے",
    byDate: "تاریخ کے لحاظ سے فلٹر کریں",
    allCities: "تمام شہر",
    byCity: "شہر کے لحاظ سے فلٹر کریں",
  },
  fr: {
    dateAny: "Toutes les dates",
    dateToday: "Aujourd'hui",
    dateTomorrow: "Demain",
    dateWeek: "Cette semaine",
    byDate: "Filtrer par date",
    allCities: "Toutes les villes",
    byCity: "Filtrer par ville",
  },
  zh: {
    dateAny: "任意日期",
    dateToday: "今天",
    dateTomorrow: "明天",
    dateWeek: "本周",
    byDate: "按日期筛选",
    allCities: "所有城市",
    byCity: "按城市筛选",
  },
};

export function sessionsCityLabel(locale: string, key: SessionsCityLabelKey): string {
  return (LABELS[locale] ?? EN)[key] ?? EN[key];
}

export const SESSIONS_DATE_OPTIONS = ["any", "today", "tomorrow", "week"] as const;
