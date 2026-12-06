// 023 T27: marketing email footer copy. Kept in its own domain file because
// these two strings are the compliance surface — they must exist in every
// locale, and the parity test in `023-marketing-send.test.ts` fails if one is
// missing rather than silently rendering English.
//
// Locale order is the app's order (src/lib/i18n.tsx:19): en, ms, ar, id, tr, ur, fr.
// The brand name stays in Latin script in ar/ur, as brand names normally do.
export const marketingCopy = {
  en: {
    "marketing.footer.why":
      "You are receiving this because you opted in to ILWIR SPORTS marketing emails.",
    "marketing.footer.unsubscribe": "Unsubscribe",
  },
  ms: {
    "marketing.footer.why":
      "Anda menerima ini kerana anda memilih untuk menerima e-mel pemasaran ILWIR SPORTS.",
    "marketing.footer.unsubscribe": "Berhenti melanggan",
  },
  ar: {
    "marketing.footer.why": "تصلك هذه الرسالة لأنك وافقت على استلام رسائل التسويق من ILWIR SPORTS.",
    "marketing.footer.unsubscribe": "إلغاء الاشتراك",
  },
  id: {
    "marketing.footer.why":
      "Anda menerima ini karena Anda memilih untuk menerima email pemasaran ILWIR SPORTS.",
    "marketing.footer.unsubscribe": "Berhenti berlangganan",
  },
  tr: {
    "marketing.footer.why":
      "Bu e-postayı ILWIR SPORTS pazarlama e-postalarını kabul ettiğiniz için alıyorsunuz.",
    "marketing.footer.unsubscribe": "Abonelikten çık",
  },
  ur: {
    "marketing.footer.why":
      "آپ کو یہ اس لیے موصول ہو رہا ہے کہ آپ نے ILWIR SPORTS کی مارکیٹنگ ای میلز وصول کرنے کی اجازت دی تھی۔",
    "marketing.footer.unsubscribe": "رکنیت ختم کریں",
  },
  fr: {
    "marketing.footer.why":
      "Vous recevez ce message parce que vous avez accepté les e-mails marketing d'ILWIR SPORTS.",
    "marketing.footer.unsubscribe": "Se désabonner",
  },
  zh: {},
} as const;
