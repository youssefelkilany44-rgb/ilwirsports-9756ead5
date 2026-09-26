import { z } from "zod";
import { CommerceLineRequestSchema } from "@/lib/commerce-line-request";

const PREFIX = "ilwir_guest_kit:";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const DraftSchema = z.object({
  variant_id: z.string().uuid(),
  slug: z.string().min(1).max(180),
  quantity: z.number().int().min(1).max(20),
  customization: CommerceLineRequestSchema.shape.customization.unwrap(),
  saved_at: z.number().int(),
}).strict();

export type GuestPersonalizationDraft = z.infer<typeof DraftSchema>;

export function saveGuestPersonalizationDraft(
  input: Omit<GuestPersonalizationDraft, "saved_at">,
  storage: Pick<Storage, "setItem">,
  nonce: string = crypto.randomUUID(),
  now = Date.now(),
): string | null {
  if (!z.string().uuid().safeParse(nonce).success) return null;
  const draft = DraftSchema.parse({ ...input, saved_at: now });
  try {
    storage.setItem(PREFIX + nonce, JSON.stringify(draft));
    return nonce;
  } catch {
    return null;
  }
}

export function readGuestPersonalizationDraft(
  nonce: string | undefined,
  variantId: string,
  storage: Pick<Storage, "getItem">,
  now = Date.now(),
): GuestPersonalizationDraft | null {
  if (!nonce || !z.string().uuid().safeParse(nonce).success) return null;
  try {
    const raw = storage.getItem(PREFIX + nonce);
    if (!raw) return null;
    const parsed = DraftSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.variant_id !== variantId ||
        parsed.data.saved_at > now || now - parsed.data.saved_at > MAX_AGE_MS) return null;
    return parsed.data;
  } catch {
    return null;
  }
}
