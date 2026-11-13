/**
 * 026 T035 — the guided walks, surfaced where a new player actually looks.
 *
 * The guides link directly to real destinations. AskMessageList owns the
 * empty-state scroll region, so a fourth compact photo guide can be scrolled
 * without moving the sticky composer off a 375 px screen.
 */
import { getGuide, type Guide, type WalkthroughId } from "@/lib/ask-ilwir/walkthrough-guides";
import type { Locale } from "@/lib/i18n";

/** The three that answer "I just opened the app, now what?". */
export const HOME_GUIDE_IDS: readonly WalkthroughId[] = [
  "join_session",
  "check_in_qr",
  "create_session",
];

/**
 * A compact fourth guide answers the photo-specific question without changing
 * the existing generic update_profile walkthrough (which also teaches phone
 * and city editing). The real edit page persists the cropped photo immediately.
 */
export function photoGuide(locale: Locale): Guide {
  const title = locale === "ms" ? "Tukar foto profil" : locale === "ar" ? "تغيير صورة الملف الشخصي" : "Change profile photo";
  const intro = locale === "ms"
    ? "Profil → Edit profil → Camera atau Gallery → potong foto → sahkan."
    : locale === "ar"
      ? "الملف الشخصي ← تعديل الملف ← الكاميرا أو المعرض ← قص الصورة ← تأكيد."
      : "Profile → Edit profile → Camera or Gallery → crop → confirm. The photo saves automatically.";
  return {
    title,
    intro,
    steps: locale === "ms"
      ? ["Buka tab Profil dan Edit profil.", "Pilih Camera atau Gallery, kemudian potong foto.", "Sahkan. Foto disimpan secara automatik."]
      : locale === "ar"
        ? ["افتح الملف الشخصي ثم تعديل الملف.", "اختر الكاميرا أو المعرض واقصص الصورة.", "أكد ليتم حفظ الصورة تلقائياً."]
        : ["Open Profile, then Edit profile.", "Choose Camera or Gallery and crop your photo.", "Confirm your crop; the photo saves automatically."],
    destination: { to: "/settings/account/edit", label: locale === "ms" ? "Edit profil" : "Edit profile photo" },
  };
}

/** Resolve concise, real-route guides for the empty Ask ILWIR conversation. */
export function homeGuides(locale: Locale): Guide[] {
  const guides: Guide[] = [];
  for (const id of HOME_GUIDE_IDS) {
    const guide = getGuide(id, locale);
    if (guide) guides.push(guide);
  }
  return [...guides, photoGuide(locale)];
}
