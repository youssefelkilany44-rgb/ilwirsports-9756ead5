/**
 * FR-015 WhatsApp list builder. Pure text, no server imports.
 *
 * Only the fields named in `WhatsAppListInput` are read. Anything else on the
 * input object (a phone, an email, a payment reference, a receipt path) is never
 * copied into the text. Display names are the only personal data shown.
 */
import type { TickResult } from "./payment-tick";

export type WhatsAppSlot = {
  /** Slot label, for example "Goalkeeper" or "Fixo". */
  label: string;
  /** The player's display name, or null when the slot is open. */
  displayName: string | null;
  tick: TickResult;
  /** Public-facing selected package badge from the authorized session view. */
  packageLabel?: "FULL" | `${number}H` | null;
};

export type WhatsAppTeam = {
  name: string;
  slots: readonly WhatsAppSlot[];
};

export type WhatsAppListInput = {
  title: string;
  /** Day as shown to people, for example "Sat 1 Nov". */
  dayLabel: string;
  /** Start time in Malaysia time, for example "8:30 PM". */
  timeLabel: string;
  venue?: string | null;
  /** Host display name. The only personal data added by this builder. */
  hostName?: string | null;
  teams: readonly WhatsAppTeam[];
  /** Relative join path, for example "/join/<slug>". */
  joinPath: string;
  /** Optional origin, for example "https://ilwirsports.app", prefixed to joinPath. */
  origin?: string;
};

/** Brand truth. Fixed order, never localised, never abbreviated. */
export const ILWIR_PILLARS_LINE = "Iman • Leadership • Workrate • Ikhlas • Respect";

const STANDARD_LABELS = new Set(["Confirmed", "Paid"]);

function slotLine(slot: WhatsAppSlot): string {
  if (!slot.displayName) return `  ${slot.label}  open`;
  const tick = slot.tick ? ` ${slot.tick.symbol}` : "";
  const packageText = slot.packageLabel && /^(?:FULL|[1-4]H)$/.test(slot.packageLabel)
    ? ` · ${slot.packageLabel}` : "";
  const note = slot.tick && !STANDARD_LABELS.has(slot.tick.label)
    ? ` (${slot.tick.label}${packageText})`
    : packageText ? ` (${slot.packageLabel})` : "";
  return `  ${slot.label}  ${slot.displayName}${tick}${note}`;
}

/** The plain-text lineup message for WhatsApp. Open spots are counted from the slots. */
export function buildWhatsAppListText(input: WhatsAppListInput): string {
  const lines: string[] = [input.title, `${input.dayLabel}, ${input.timeLabel} MYT`];
  if (input.venue) lines.push(`Venue: ${input.venue}`);
  const host = input.hostName?.trim();
  if (host) lines.push(`Hosted by: ${host}`);

  let openSpots = 0;
  for (const team of input.teams) {
    lines.push("", team.name);
    for (const slot of team.slots) {
      if (!slot.displayName) openSpots += 1;
      lines.push(slotLine(slot));
    }
  }

  lines.push(
    "",
    `Open spots: ${openSpots}`,
    "",
    `Join: ${input.origin ?? ""}${input.joinPath}`,
    "",
    ILWIR_PILLARS_LINE,
  );
  return lines.join("\n");
}

/**
 * The `whatsapp://send` share link. WhatsApp opens and the user picks the
 * group. Never `wa.me` — it 302s to `api.whatsapp.com`, which refuses to load
 * inside the in-app webview.
 */
export function buildWhatsAppShareUrl(text: string): string {
  return `whatsapp://send?text=${encodeURIComponent(text)}`;
}
