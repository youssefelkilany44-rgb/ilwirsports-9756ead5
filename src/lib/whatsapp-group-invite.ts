/**
 * WhatsApp group invites copied from WhatsApp can carry sharing parameters
 * (?s=cl&p=a&iam=2). These are NOT part of the group code.
 * Canonicalize the URL once before saving it; the DB intentionally accepts
 * only a bare, trusted HTTPS chat.whatsapp.com/<invite-code> link.
 */
export function canonicalWhatsAppGroupInvite(input: string | null | undefined): string | null {
  if (typeof input !== "string") return null;
  const raw = input.trim();
  if (!raw || raw.length > 2048) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.hostname !== "chat.whatsapp.com") return null;
    if (url.username || url.password || url.port) return null;
    const code = /^\/([A-Za-z0-9]{10,64})\/?$/.exec(url.pathname)?.[1];
    if (!code) return null;
    // Query strings/fragments are intentionally discarded, never persisted.
    return `https://chat.whatsapp.com/${code}`;
  } catch {
    return null;
  }
}
