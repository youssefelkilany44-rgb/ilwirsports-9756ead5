// LES public store settings (whatsapp_number, pickup terms, showroom notes).
// Reads the public projection (les_public_store_settings) that excludes
// updated_by; returns null when the view is not deployed yet so callers can
// fall back to the confirmed constant.
import { LES_WHATSAPP_NUMBER } from "@/lib/les/catalog";

export type LesStoreSettings = Record<string, unknown>;

export async function fetchLesStoreSettings(): Promise<LesStoreSettings | null> {
  try {
    const client = (await import("@/integrations/supabase/client")).supabase;
    const { data, error } = await client
      .from("les_public_store_settings")
      .select("key, value");
    if (error) return null;
    const out: LesStoreSettings = {};
    for (const row of (data ?? []) as Array<{ key: string; value: unknown }>) {
      out[row.key] = row.value;
    }
    return out;
  } catch {
    return null;
  }
}

export function lesSettingsWhatsAppNumber(settings: LesStoreSettings | null | undefined): string {
  const v = settings?.whatsapp_number;
  return typeof v === "string" && v.trim() ? v.trim() : LES_WHATSAPP_NUMBER;
}

/** Build a wa.me deep link with a readable prefilled message. */
export function lesWhatsAppLinkWithNumber(number: string, lines: string[]): string {
  const text = lines.filter(Boolean).join("\n");
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
