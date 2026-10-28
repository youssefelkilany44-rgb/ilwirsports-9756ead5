// Spec 026 N3: Ask ILWIR copy introduced by the thread extraction (T031/T032),
// the never-dead-end chips (T034) and the guided walks (T035).
//
// The chips are a display label + a canonical English prompt: the label is
// localised, the prompt is what gets classified, so tapping "ابحث عن جلسة" still
// routes to find_sessions instead of falling into the unknown branch.
export const askCopy = {
  en: {
    "ask.pill.greeting": "As-Salāmu 'Alaykum — pick a topic or ask anything.",
    "ask.pill.thinking": "Thinking…",
    "ask.pill.guides": "Guided walks",
    "ask.chips.findSession": "Find a session",
    "ask.chips.myProfile": "My profile",
    "ask.chips.checkin": "How check-in works",
  },
  ms: {
    "ask.pill.greeting": "As-Salāmu 'Alaykum — pilih topik atau tanya apa sahaja.",
    "ask.pill.thinking": "Sedang berfikir…",
    "ask.pill.guides": "Panduan langkah",
    "ask.chips.findSession": "Cari sesi",
    "ask.chips.myProfile": "Profil saya",
    "ask.chips.checkin": "Cara daftar masuk",
  },
  ar: {
    "ask.pill.greeting": "السلام عليكم — اختر موضوعًا أو اسأل أي شيء.",
    "ask.pill.thinking": "جارٍ التفكير…",
    "ask.pill.guides": "جولات إرشادية",
    "ask.chips.findSession": "ابحث عن جلسة",
    "ask.chips.myProfile": "ملفي",
    "ask.chips.checkin": "كيف يعمل تسجيل الحضور",
  },
  id: {
    "ask.pill.greeting": "As-Salāmu 'Alaykum — pilih topik atau tanya apa saja.",
    "ask.pill.thinking": "Sedang berpikir…",
    "ask.pill.guides": "Panduan langkah",
    "ask.chips.findSession": "Cari sesi",
    "ask.chips.myProfile": "Profil saya",
    "ask.chips.checkin": "Cara check-in",
  },
  tr: {
    "ask.pill.greeting": "Selamün aleyküm — bir konu seç ya da her şeyi sor.",
    "ask.pill.thinking": "Düşünüyor…",
    "ask.pill.guides": "Adım adım rehber",
    "ask.chips.findSession": "Seans bul",
    "ask.chips.myProfile": "Profilim",
    "ask.chips.checkin": "Check-in nasıl çalışır",
  },
  ur: {
    "ask.pill.greeting": "السلام علیکم — کوئی موضوع چنیں یا کچھ بھی پوچھیں۔",
    "ask.pill.thinking": "سوچ رہا ہے…",
    "ask.pill.guides": "قدم بہ قدم رہنمائی",
    "ask.chips.findSession": "سیشن تلاش کریں",
    "ask.chips.myProfile": "میرا پروفائل",
    "ask.chips.checkin": "چیک اِن کیسے ہوتا ہے",
  },
  fr: {
    "ask.pill.greeting": "As-Salāmu 'Alaykum — choisis un thème ou pose ta question.",
    "ask.pill.thinking": "Réflexion…",
    "ask.pill.guides": "Parcours guidés",
    "ask.chips.findSession": "Trouver une session",
    "ask.chips.myProfile": "Mon profil",
    "ask.chips.checkin": "Comment fonctionne le check-in",
  },
} as const;
