#!/usr/bin/env node
/**
 * Spec 022 T164 — guarded store MCP runner.
 *
 * The default is a no-network plan. `--run` uses the real /mcp streamable-HTTP
 * route and a staff bearer supplied outside the repository. It creates one
 * hidden `[QA]` draft for each supported product kind, reads each back through
 * the staff MCP tool, archives it through the product authority, and verifies
 * the archived row. It never publishes a product or creates an order.
 */
import { assert, createMcpClient, getRunMode, shortId } from "./dsm-mcp-client.mjs";

const PRODUCT_KINDS = ["physical", "power_up", "digital_download", "external_link"];

function productInput(kind, suffix) {
  const common = {
    title: `[QA] DSM store ${kind} ${suffix}`,
    slug: `qa-dsm-${kind}-${suffix}`,
    description: "[QA] Disposable Spec 022 MCP runner draft. Never publish this fixture.",
    price_cents: 100,
    currency: "MYR",
    billing_model: "one_time",
    product_kind: kind,
  };
  if (kind === "power_up") return { ...common, metadata: { power_up: { multiplier: 1.1, duration_hours: 1 } } };
  if (kind === "external_link") return { ...common, external_url: `https://qa.invalid/${suffix}` };
  return common;
}

async function findByTitle(client, title) {
  const list = await client.call("admin_list_products", { search: title, limit: 200 });
  return (list.products ?? []).filter((row) => row.title === title);
}

async function archiveAndVerify(client, fixture) {
  const { id, title } = fixture;
  const detail = await client.call("admin_get_product_detail", { product_id: id });
  if (detail.product?.status !== "archived") {
    const preview = await client.call("store_set_product_active", { product_id: id, mode: "archive", confirm: false });
    if (preview.unchanged !== true) {
      assert(typeof preview.diff_hash === "string" && preview.diff_hash.length >= 16, `Archive preview missing diff_hash for ${title}.`);
      const archived = await client.call("store_set_product_active", {
        product_id: id,
        mode: "archive",
        confirm: true,
        diff_hash: preview.diff_hash,
      });
      assert(archived.status === "archived" && archived.is_active === false, `Archive confirmation did not archive ${title}.`);
    }
  }
  const after = await client.call("admin_get_product_detail", { product_id: id });
  assert(after.product?.title === title, `Product read-back did not match ${title}.`);
  assert(after.product?.status === "archived" && after.product?.is_active === false, `${title} remains unarchived.`);
  fixture.archived = true;
}

async function main() {
  const mode = getRunMode(process.argv.slice(2));
  if (mode === "dry-run") {
    console.log("DSM STORE MCP — planned real checks:");
    console.log(`  create, admin-read, archive, and verify [QA] drafts for ${PRODUCT_KINDS.join(", ")}`);
    console.log("  no publish, public feed exposure, or order creation");
    console.log("DRY RUN (Phase B): no network calls or writes; NOT EXECUTED and no pass is claimed.");
    console.log("Run later with --run, PHASE_D=1, DSM_STORE_MCP_URL, and DSM_STORE_ACCESS_TOKEN set privately.");
    return;
  }

  const client = await createMcpClient({ endpointEnv: "DSM_STORE_MCP_URL", tokenEnv: "DSM_STORE_ACCESS_TOKEN" });
  const fixtures = [];
  let failure;
  try {
    for (const kind of PRODUCT_KINDS) {
      const suffix = shortId();
      const title = `[QA] DSM store ${kind} ${suffix}`;
      const fixture = { id: null, title, kind, archived: false, created: false };
      fixtures.push(fixture);
      let created;
      try {
        created = await client.call("store_create_product_draft", productInput(kind, suffix));
      } catch (error) {
        // A lost HTTP response can happen after a committed create. Recover by
        // the unique title so the finally block can still archive the fixture.
        const matches = await findByTitle(client, title).catch(() => []);
        if (matches.length !== 1) throw error;
        created = { product_id: matches[0].id };
      }
      let id = created.product_id;
      if (typeof id !== "string") {
        const matches = await findByTitle(client, title);
        assert(matches.length === 1, `Could not identify exactly one created fixture for ${title}.`);
        id = matches[0].id;
      }
      fixture.id = id;
      fixture.created = true;

      const detail = await client.call("admin_get_product_detail", { product_id: id });
      assert(detail.product?.id === id && detail.product?.title === title, `Admin read-back did not identify ${title}.`);
      assert(detail.product?.product_kind === kind, `Admin read-back kind mismatch for ${title}.`);
      assert(detail.product?.is_active === false && detail.product?.status !== "published", `${title} was not kept hidden as a draft.`);
      await archiveAndVerify(client, fixture);
      console.log(`CHECKED: ${kind} [QA] draft created, read back, archived, and verified.`);
    }
  } catch (error) {
    failure = error instanceof Error ? error.message : "Store MCP runner failed; details are redacted.";
  } finally {
    for (const fixture of fixtures) {
      if (fixture.archived) continue;
      if (!fixture.id) {
        try {
          const matches = await findByTitle(client, fixture.title);
          if (matches.length === 0) {
            fixture.archived = true;
            continue;
          }
          if (matches.length !== 1) {
            failure ??= `Cleanup found multiple [QA] product rows titled ${fixture.title}; refusing to choose one.`;
            continue;
          }
          fixture.id = matches[0].id;
          fixture.created = true;
        } catch {
          failure ??= `Cleanup could not resolve [QA] product title ${fixture.title}; check for a created row before retrying.`;
          continue;
        }
      }
      try {
        await archiveAndVerify(client, fixture);
        console.log(`CLEANUP: archived [QA] ${fixture.kind} fixture ${fixture.id}.`);
      } catch {
        failure ??= `Cleanup could not verify [QA] product fixture ${fixture.id}; it may need store-admin review.`;
      }
    }
  }

  if (failure) throw new Error(failure);
  assert(fixtures.length === PRODUCT_KINDS.length && fixtures.every((fixture) => fixture.created && fixture.archived), "Not every [QA] product fixture was created, read back, and archived.");
  console.log(`PASS (remote MCP calls executed): ${fixtures.length} [QA] product drafts were read back and archived.`);
}

main().catch((error) => {
  console.error(`FAILED: ${error instanceof Error ? error.message : "Store MCP runner failed; details are redacted."}`);
  process.exitCode = 1;
});
