/**
 * Owner-approved delivery wording (26 Dec 2026) while no supplier has confirmed
 * preparation or delivery times. Use this exact sentence (EN + AR) anywhere the
 * store or the welcome page would otherwise show a shipping duration.
 *
 * After a supplier confirms the terms, split it clearly:
 * - preparation/production = working days until the order is handed to the courier
 * - delivery = working days from dispatch to arrival, by destination
 */
export const SHIPPING_TIME_UNCONFIRMED = {
  en: "Preparation and delivery time not confirmed yet — contact us for an estimate before ordering.",
  ar: "مدة تجهيز الطلب والتوصيل لم تُؤكَّد بعد. تواصل معنا لمعرفة التقدير قبل الطلب.",
  ms: "Masa penyediaan dan penghantaran belum disahkan — hubungi kami untuk anggaran sebelum membuat pesanan.",
  id: "Waktu persiapan dan pengiriman belum dikonfirmasi — hubungi kami untuk perkiraan sebelum memesan.",
  tr: "Hazırlık ve teslimat süresi henüz onaylanmadı — sipariş vermeden önce tahmin için bizimle iletişime geçin.",
  ur: "تیاری اور ڈیلیوری کا وقت ابھی یقینی نہیں — آرڈر کرنے سے پہلے اندازے کے لیے ہم سے رابطہ کریں۔",
  fr: "Le délai de préparation et de livraison n’est pas encore confirmé — contactez-nous pour une estimation avant de commander.",
  zh: "备货和配送时间尚未确认——下单前请联系我们获取预估时间。",
} as const;

export type ShippingWordingLocale = keyof typeof SHIPPING_TIME_UNCONFIRMED;

export function shippingUnconfirmedText(locale: string): string {
  return (
    SHIPPING_TIME_UNCONFIRMED[locale as ShippingWordingLocale] ??
    SHIPPING_TIME_UNCONFIRMED.en
  );
}
