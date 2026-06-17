/**
 * Deterministic per-user accent color for group chat sender names.
 * Hashes the user_id into a fixed palette so the same person always gets
 * the same color across sessions and devices. Tuned for legibility on the
 * onyx background (saturated mid-tones, no pale washes).
 */
const PALETTE = [
  "text-[#5EE6C0]", // mint
  "text-[#7AB8FF]", // sky
  "text-[#FFB86B]", // amber
  "text-[#FF8AB8]", // rose
  "text-[#B79CFF]", // lavender
  "text-[#FFD86B]", // sun
  "text-[#6BE3FF]", // cyan
  "text-[#FF9C7A]", // coral
  "text-[#9BE36B]", // lime
  "text-[#E36BFF]", // magenta
] as const;

export function userColor(userId: string | null | undefined): string {
  if (!userId) return "text-mist";
  let h = 0;
  for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) | 0;
  return PALETTE[Math.abs(h) % PALETTE.length];
}
