/**
 * C3-E Task 2 — the exact editable record that a lifecycle preview binds into its confirm token.
 *
 * The MCP tool and the admin server functions both read through this module, so the columns that
 * a token fingerprints are the same columns the database re-checks under the row lock. A second
 * column list elsewhere is how a confirm starts to bind less than the preview showed.
 */

export type LifecycleTargetType = "league" | "season";

export type LifecycleSnapshot = {
  targetType: LifecycleTargetType;
  row: Record<string, unknown>;
  parent: Record<string, unknown> | null;
};

/** Minimal query surface shared by the service-role Supabase client and the MCP service client. */
export type LifecycleSnapshotClient = {
  from(table: string): any;
};

export const LEAGUE_SNAPSHOT_COLUMNS =
  "id,name,status,is_hidden,review_status,slug,sport,format,city,region,description,logo_url";
export const SEASON_SNAPSHOT_COLUMNS =
  "id,league_id,name,status,is_hidden,registration_open,starts_at,ends_at,max_teams,code_of_conduct_md,entry_fee_cents";
export const PARENT_LEAGUE_SNAPSHOT_COLUMNS = "id,status,is_hidden,review_status,slug,format";

export async function readLifecycleSnapshot(
  sb: LifecycleSnapshotClient,
  targetType: LifecycleTargetType,
  targetId: string,
): Promise<LifecycleSnapshot> {
  const table = targetType === "league" ? "leagues" : "league_seasons";
  const columns = targetType === "league" ? LEAGUE_SNAPSHOT_COLUMNS : SEASON_SNAPSHOT_COLUMNS;
  const { data: row, error } = await sb.from(table).select(columns).eq("id", targetId).maybeSingle();
  if (error) throw new Error(`Could not read the ${targetType}. Try again.`);
  if (!row) throw new Error(`${targetType === "league" ? "League" : "Season"} not found.`);
  if (targetType === "league") return { targetType, row, parent: null };

  const { data: parent, error: parentError } = await sb
    .from("leagues")
    .select(PARENT_LEAGUE_SNAPSHOT_COLUMNS)
    .eq("id", row.league_id)
    .maybeSingle();
  if (parentError) throw new Error("Could not read the league. Try again.");
  if (!parent) throw new Error("The season's league was not found.");
  return { targetType, row, parent };
}
