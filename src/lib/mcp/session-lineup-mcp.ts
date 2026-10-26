/**
 * 023 T18 (FR-017): shared helpers for the lineup and payment-by-name MCP tools.
 *
 * Lives outside `tools/` on purpose: the registry guard counts every non-underscore file in `tools/`
 * as a tool. Authority stays where it already is: lineup.server.ts (the lineup RPCs and their guards)
 * and session-payment-ops.server.ts (the host payment rules). This file only resolves a player name
 * inside ONE session, fingerprints previews, and shapes outputs so that no phone, email or payment
 * reference can leak through an MCP result.
 */
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formationsFor, type Formation } from "@/lib/lineup/formations";
import type { LineupSpot, LineupView } from "@/lib/lineup/lineup.server";

/** Participant statuses that may hold a lineup spot (same set the lineup server counts). */
export const ACTIVE_LINEUP_STATUSES = ["joined", "attended"] as const;

/** The bench slot. It is valid on every formation and never appears in the formation's slot list. */
export const BENCH_SLOT = "SUB";

/** Shape check for a slot key, mirroring the lineup server's SLOT_KEY rule. */
export const SLOT_KEY_PATTERN = /^[A-Z][A-Z0-9]{0,7}$/;

/** Shape pre-check for a WhatsApp invite link. The lineup server remains the authority and re-checks it. */
export const WHATSAPP_INVITE_PATTERN = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,}$/;

export type PlayerResolution =
  | { ok: true; userId: string; displayName: string }
  | {
      ok: false;
      code: "player_required" | "player_not_found" | "player_ambiguous" | "read_failed";
      message: string;
      /** Display names only, and only for an ambiguous match. Never ids, phones or emails. */
      candidates: string[];
    };

export function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Public display names for a set of user ids. Reads only id and display_name. */
async function displayNames(sb: SupabaseClient, userIds: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (userIds.length === 0) return names;
  const { data } = await sb.from("profiles").select("id, display_name").in("id", userIds);
  for (const row of (data ?? []) as Array<{ id: string; display_name?: string | null }>) {
    names.set(String(row.id), String(row.display_name ?? "").trim() || "Player");
  }
  return names;
}

/**
 * Resolve a player to exactly one participant of THIS session. Matching is on the exact display name
 * (case and extra spaces ignored). Zero matches, or more than one, is refused: the caller never picks.
 * `statuses` null means every participant row of the session counts.
 */
export async function resolveSessionPlayer(
  sb: SupabaseClient,
  sessionId: string,
  input: { player_name?: string; user_id?: string },
  statuses: readonly string[] | null,
): Promise<PlayerResolution> {
  const wantedName = (input.player_name ?? "").trim();
  if (!input.user_id && !wantedName) {
    return {
      ok: false,
      code: "player_required",
      message: "Give the player's exact display name, or their user_id.",
      candidates: [],
    };
  }

  let query = sb.from("session_participants").select("user_id, status").eq("session_id", sessionId);
  if (statuses) query = query.in("status", [...statuses]);
  if (input.user_id) query = query.eq("user_id", input.user_id);
  const { data, error } = await query;
  if (error) {
    return {
      ok: false,
      code: "read_failed",
      message: "Could not read the roster.",
      candidates: [],
    };
  }

  const ids = [
    ...new Set(((data ?? []) as Array<{ user_id: string }>).map((row) => String(row.user_id))),
  ];
  const names = await displayNames(sb, ids);

  if (input.user_id) {
    if (ids.length === 0) {
      return {
        ok: false,
        code: "player_not_found",
        message: "That player is not in this session.",
        candidates: [],
      };
    }
    return { ok: true, userId: input.user_id, displayName: names.get(input.user_id) ?? "Player" };
  }

  const wanted = normalizeName(wantedName);
  const matches = ids.filter((id) => normalizeName(names.get(id) ?? "") === wanted);
  if (matches.length === 0) {
    return {
      ok: false,
      code: "player_not_found",
      message:
        "No player in this session has that exact name. Check the spelling, or use host_get_lineup to see the names.",
      candidates: [],
    };
  }
  if (matches.length > 1) {
    return {
      ok: false,
      code: "player_ambiguous",
      message: `${matches.length} players in this session share that name. Ask the host which one, or use the player's user_id.`,
      candidates: matches.map((id) => names.get(id) ?? "Player"),
    };
  }
  return { ok: true, userId: matches[0], displayName: names.get(matches[0]) ?? "Player" };
}

/** The formation of a lineup view, matched by name (case-insensitive). Null when none fits. */
export function formationFor(
  view: Pick<LineupView, "sport" | "format">,
  name: string,
): Formation | null {
  const wanted = name.trim().toLowerCase();
  return (
    formationsFor(view.sport, view.format).find((f) => f.name.toLowerCase() === wanted) ?? null
  );
}

/** Every slot key a player may be placed on: the formation's slots plus the bench. */
export function validSlotKeys(formation: Formation | null): string[] {
  return [...(formation?.slots.map((slot) => slot.key) ?? []), BENCH_SLOT];
}

/** Open formation slots per team (the bench is never listed as open). */
export function openSlotsByTeam(
  view: LineupView,
  formation: Formation | null,
): Array<{ team_index: number; open_slots: string[] }> {
  const slotKeys = formation?.slots.map((slot) => slot.key) ?? [];
  return Array.from({ length: view.teamCount }, (_, teamIndex) => {
    const taken = new Set(
      view.spots.filter((spot) => spot.teamIndex === teamIndex).map((spot) => spot.slot),
    );
    return { team_index: teamIndex, open_slots: slotKeys.filter((key) => !taken.has(key)) };
  });
}

/** Stable, id-bearing snapshot of the lineup for fingerprinting. Used only inside a hash. */
export function lineupSnapshot(view: LineupView): Array<[string, number, string]> {
  return view.spots
    .map((spot): [string, number, string] => [spot.userId, spot.teamIndex, spot.slot])
    .sort((a, b) => (a[0] + a[2]).localeCompare(b[0] + b[2]));
}

/** SHA-256 digest of a URL, so a fingerprint never carries the link itself. */
export function digestUrl(url: string | null): string | null {
  return url ? createHash("sha256").update(url, "utf8").digest("hex") : null;
}

/** Output row for one spot. Shared by the host and the player views; no user id unless `withUserId`. */
export function spotOutput(spot: LineupSpot, withUserId: boolean) {
  return {
    ...(withUserId ? { user_id: spot.userId } : {}),
    team_index: spot.teamIndex,
    slot: spot.slot,
    player: spot.displayName,
    tick: spot.tick?.label ?? null,
  };
}
