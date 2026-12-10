import type { VenuePrayerContext } from "@/lib/rsvp.functions";

type TranslateFn = (key: string, params?: Record<string, string | number>) => string;

/** Never confuse an official source with certainty about the selected zone. */
export function describePrayerProvenance(context: VenuePrayerContext, t: TranslateFn): string {
  const authority = context.authority;
  if (!authority) return t("pp.approx");
  if (authority.kind === "calculated") {
    return t("pp.provenance.calculated", { method: authority.method.name });
  }
  const key = context.zone_assignment ? "pp.provenance.authorityZone" : "pp.provenance.authority";
  return t(key, { label: authority.label, sublabel: authority.sublabel });
}
