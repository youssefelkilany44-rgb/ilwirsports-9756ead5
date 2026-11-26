import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const migrations = "supabase/migrations/";
const sql = (version: string) => {
  const names = readdirSync(migrations).filter((x) => x.startsWith(version + "_"));
  if (names.length !== 1) throw new Error("Missing or duplicate migration: " + version);
  return readFileSync(migrations + names[0], "utf8");
};
const fixture = (name: string) => {
  const source = readFileSync("scripts/test-omnicommerce-" + name + "-native-pg.sh", "utf8");
  const match = /q <<'SQL'\r?\n([\s\S]*?)\r?\nSQL/.exec(source);
  if (!match) throw new Error("Missing isolated fixture");
  return match[1];
};
const admin = "00000000-0000-4000-8000-000000000001";
const user = "00000000-0000-4000-8000-000000000002";
const product = "00000000-0000-4000-8000-000000000010";
const variant = "00000000-0000-4000-8000-000000000011";
let db: PGlite;
const one = async <T = unknown>(query: string, params: unknown[] = []) =>
  (await db.query<{ result: T }>(query, params)).rows[0]?.result;
const queue = (actor: string, nonce: string) =>
  one<{ campaign_id: string; status: string; approved_recipients: number }>(
    "SELECT omni_create_marketing_email_campaign($1,'Kit launch','New kit',NULL,'{\"type\":\"all\"}','en',ARRAY[$2]::uuid[],now(),$3,repeat('a',64),ARRAY[$2]::uuid[]) AS result",
    [actor, user, nonce],
  );

async function apply(version: string, content = sql(version)) {
  try {
    await db.exec(content);
  } catch (error) {
    const e = error as {
      message?: string;
      position?: string;
      internalQuery?: string;
      internalPosition?: string;
      where?: string;
    };
    const pos = Number(e.position);
    throw new Error(
      version +
        ": " +
        e.message +
        " position=" +
        e.position +
        " context=" +
        (pos ? content.slice(Math.max(0, pos - 120), pos + 120) : "") +
        " internal=" +
        e.internalQuery +
        " where=" +
        e.where,
    );
  }
}
beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(fixture("marketing"));
  await apply("20261026130300");
  await apply("20261029120000");
  await apply("20261102170000", sql("20261102170000").split("-- Keep the legacy enqueue path")[0]);
  await apply("20261022099000");
  await apply("20261124224300");
  await db.exec(fixture("wishlist"));
  await apply("20260705233844");
  await db.exec(
    `INSERT INTO auth.users VALUES('${admin}','admin@example.invalid',now()),('${user}','user@example.invalid',now()); INSERT INTO user_roles VALUES('${admin}','admin'); INSERT INTO marketing_email_consent(user_id,opted_in,opted_in_at) VALUES('${user}',true,now()); INSERT INTO products VALUES('${product}','kit','Kit','MYR',1000,'one_time','physical',false,false,true,NULL); INSERT INTO product_variants VALUES('${variant}','${product}',NULL,'M','Green',NULL,12,12); INSERT INTO wishlists(user_id,product_id,created_at) VALUES('${user}','${product}',now()-interval '1 hour'); INSERT INTO wishlist_alert_events(kind,product_id,old_value,new_value,event_key) VALUES('price_drop','${product}',1200,1000,'legacy@example.invalid');`,
  );
  await apply("20261124224700");
}, 60000);
afterAll(async () => {
  await db?.close();
});
describe("actual forward marketing and wishlist SQL in a disposable PGlite fixture", () => {
  it("defaults both provider channels disabled; excludes legacy event identity", async () => {
    await expect(queue(admin, "a".repeat(22))).rejects.toThrow("marketing_campaign_disabled");
    expect(await one("SELECT omni_wishlist_alert_claim()->>'state' AS result")).toBe("disabled");
    const health = await one<{ enabled: boolean; recentEvents: unknown[]; topProducts: unknown[] }>(
      "SELECT omni_wishlist_alert_health() AS result",
    );
    expect(health?.enabled).toBe(false);
    expect(health?.recentEvents[0]).toMatchObject({
      delivery_state: "legacy_unverified",
      event_key: "legacy_redacted",
    });
    expect(JSON.stringify(health)).not.toContain("example.invalid");
  });
  it("requires admin approval, persists one nonce, rejects changed replay", async () => {
    await db.exec("UPDATE omni_marketing_email_policy SET enabled=true");
    await expect(queue(user, "a".repeat(22))).rejects.toThrow("campaign_admin_required");
    const receipt = await queue(admin, "a".repeat(22));
    expect(receipt).toMatchObject({ status: "queued", approved_recipients: 1 });
    expect((await queue(admin, "a".repeat(22)))?.campaign_id).toBe(receipt?.campaign_id);
    expect(await one("SELECT count(*)::int AS result FROM mcp_confirm_token_uses")).toBe(1);
    await expect(
      one(
        "SELECT omni_create_marketing_email_campaign($1,'Changed','New kit',NULL,'{\"type\":\"all\"}','en',ARRAY[$2]::uuid[],now(),$3,repeat('a',64),ARRAY[$2]::uuid[]) AS result",
        [admin, user, "a".repeat(22)],
      ),
    ).rejects.toThrow("marketing_approval_replay_mismatch");
    expect(
      await one(
        "SELECT has_function_privilege('authenticated','omni_marketing_email_claim_next(uuid)','EXECUTE') AS result",
      ),
    ).toBe(false);
  });
  it("does not claim unapproved campaign, and suppression changes eligibility", async () => {
    await db.exec(
      "INSERT INTO notification_campaigns(title,campaign_type,category,status,scheduled_for) VALUES('Unapproved','marketing_email','promos','queued',now())",
    );
    expect(
      await one("SELECT jsonb_array_length(omni_marketing_email_due_campaigns(3)) AS result"),
    ).toBe(1);
    await db.exec("INSERT INTO suppressed_emails VALUES('USER@EXAMPLE.INVALID')");
    expect(
      await one(
        "SELECT omni_marketing_email_preview(ARRAY[$1]::uuid[])->>'other_suppressed' AS result",
        [user],
      ),
    ).toBe("1");
    await expect(queue(admin, "b".repeat(22))).rejects.toThrow("marketing_audience_changed");
    await db.exec("DELETE FROM suppressed_emails");
  });
  it("records real sellable transitions but cannot deliver with the policy off", async () => {
    await db.query("UPDATE product_variants SET reserved=10 WHERE id=$1", [variant]);
    expect(
      await one(
        "SELECT count(*)::int AS result FROM wishlist_alert_events WHERE source_contract='sellable_v2' AND kind='back_in_stock' AND old_value=0 AND new_value=2",
      ),
    ).toBe(1);
    expect(await one("SELECT omni_wishlist_alert_claim()->>'state' AS result")).toBe("disabled");
    expect(
      await one(
        "SELECT has_function_privilege('authenticated','omni_wishlist_alert_claim()','EXECUTE') AS result",
      ),
    ).toBe(false);
    expect(
      await one(
        "SELECT has_table_privilege('service_role','wishlist_alert_log','INSERT') AS result",
      ),
    ).toBe(false);
  });
  it("excludes QA offers from current truth even if the legacy view exposes one", async () => {
    await db.query("UPDATE products SET slug='qa-free-dua-card' WHERE id=$1", [product]);
    expect(
      await one(
        "SELECT omni_wishlist_alert_current(e) IS NULL AS result FROM wishlist_alert_events e WHERE source_contract='sellable_v2' LIMIT 1",
      ),
    ).toBe(true);
    expect(
      (
        await one<{ enabled: boolean; recentEvents: unknown[]; topProducts: unknown[] }>(
          "SELECT omni_wishlist_alert_health() AS result",
        )
      )?.topProducts,
    ).toEqual([]);
  });
});
