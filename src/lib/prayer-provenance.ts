import type { VenuePrayerContext } from "@/lib/rsvp.functions";

/** Never confuse an official source with certainty about the selected zone. */
export function describePrayerProvenance(context: VenuePrayerContext): string {
  const authority = context.authority;
  if (!authority) return "Approximate — prayer source unavailable";
  if (authority.kind === "calculated") return `Estimated calculation · ${authority.method.name}`;
  const zone = context.zone_assignment ? " · approximate zone assignment" : "";
  return `${authority.label} · ${authority.sublabel}${zone}`;
}
