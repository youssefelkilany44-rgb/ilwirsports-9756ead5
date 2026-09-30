import { createHmac, timingSafeEqual } from "crypto";

function key(): string | null {
  const base = process.env.PUSH_TRACK_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  return base ? `push-track:v1:${base}` : null;
}

/** Server-signed capability proving the caller received this notification's push. */
export function signPushTrackToken(notificationId: string): string | null {
  const k = key();
  if (!k) return null;
  return createHmac("sha256", k).update(notificationId).digest("base64url");
}

export function verifyPushTrackToken(notificationId: string, token?: string | null): boolean {
  if (!token) return false;
  const expected = signPushTrackToken(notificationId);
  if (!expected) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
