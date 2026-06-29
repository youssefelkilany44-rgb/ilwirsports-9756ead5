/**
 * Pure helper for sessions.gender_restriction ↔ profiles.gender matching.
 *
 * Session `gender_restriction` values: 'men' | 'women' | 'mixed' | null.
 * Profile `gender` values: 'male' | 'female' | null.
 *
 * Wire into the session join + filter paths so men-only / women-only
 * sessions exclude the wrong gender, while 'mixed' / null lets everyone in.
 */
export type SessionGenderRestriction = "men" | "women" | "mixed" | null | undefined;
export type ProfileGender = "male" | "female" | null | undefined;

export function canJoinByGender(
  restriction: SessionGenderRestriction,
  profileGender: ProfileGender,
): { ok: boolean; reason?: "missing_gender" | "restricted_to_men" | "restricted_to_women" } {
  if (!restriction || restriction === "mixed") return { ok: true };
  if (!profileGender) return { ok: false, reason: "missing_gender" };
  if (restriction === "men" && profileGender !== "male") {
    return { ok: false, reason: "restricted_to_men" };
  }
  if (restriction === "women" && profileGender !== "female") {
    return { ok: false, reason: "restricted_to_women" };
  }
  return { ok: true };
}

export function genderRestrictionLabel(r: SessionGenderRestriction): string {
  if (r === "men") return "Men only";
  if (r === "women") return "Women only";
  return "Mixed";
}
