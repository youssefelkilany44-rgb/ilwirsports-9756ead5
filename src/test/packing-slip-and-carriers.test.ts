import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  addressLines,
  buildPackingSlip,
  isDigitalItem,
  orderReference,
  manufacturingExportRows,
  manufacturingWorkbookBytes,
  formatFrozenItemSummary,
} from "@/lib/packing-slip";
import { serializeCSV } from "@/lib/admin-export";
import { strFromU8, unzipSync } from "fflate";
import {
  CARRIERS,
  carrierByName,
  isSafeTrackingUrl,
  stampOrderShipment,
  summariseShipment,
} from "@/lib/shipping-carriers";

const jersey = { id: "1", product_title: "Signal Jersey", quantity: 2, product_kind: "physical" };
const boost = { id: "2", product_title: "XP Boost", quantity: 1, product_kind: "power_up" };
const ebook = { id: "3", product_title: "Playbook PDF", quantity: 1, product_kind: "digital" };

describe("packing slip contents", () => {
  it("keeps distinct printed lines and the leading-zero number in receipt and warehouse data", () => {
    const items = [
      { ...jersey, id: "yusuf", variant_label: "Obsidian / L", quantity: 2,
        manufacturing_tracked: true, printing_started_at: "2026-09-27T00:00:00Z",
        customer_input_snapshot: { values: { personalization_mode: "name_number", printed_name: "YUSUF", player_number: "07" },
          display: [{ id: "printed_name", label: "Name", value: "YUSUF" },
            { id: "player_number", label: "Number", value: "07" }] } },
      { ...jersey, id: "ali", variant_label: "Obsidian / L", quantity: 1,
        manufacturing_tracked: true, customer_input_snapshot: { values: {
          personalization_mode: "name_number", printed_name: "ALI", player_number: "10" },
          display: [{ id: "printed_name", label: "Name", value: "ALI" },
            { id: "player_number", label: "Number", value: "10" }] } },
      boost,
    ];
    const rows = manufacturingExportRows("order-1", items);
    expect(rows).toHaveLength(3);
    expect(rows[1]).toEqual(["order-1", "yusuf", "Signal Jersey", "Obsidian / L", 2,
      "name_number", "YUSUF", "07", "started", ""]);
    expect(rows[2]?.[6]).toBe("ALI");
    const files = unzipSync(manufacturingWorkbookBytes(rows));
    const worksheet = strFromU8(files["xl/worksheets/sheet1.xml"]!);
    expect(worksheet).toContain('<c r="H2" t="inlineStr"><is><t xml:space="preserve">07</t></is></c>');
    expect(worksheet).toContain('<c r="E2"><v>2</v></c>');
    expect(worksheet).not.toContain("<f>");
    expect(formatFrozenItemSummary(items)).toContain("Number: 07");
    expect(formatFrozenItemSummary(items)).toContain("Name: ALI");
  });

  it("escapes spreadsheet formula prefixes while preserving ordinary numeric text", () => {
    const csv = serializeCSV([["=1+1", " +SUM(A1)", "-2", "@cmd", "＝4", "07", "a,\"b", 2]]);
    expect(csv).toBe('"\t=1+1","\t +SUM(A1)","\t-2","\t@cmd","\t＝4","07","a,""b",2');
  });

  it("stores manufacturing personalization as safe text and escapes XML markup", () => {
    const bytes = manufacturingWorkbookBytes([[
      "Player number", "Printed name", "Formula-like input", "XML input",
    ], ["00", "YUSUF", "=HYPERLINK(\"https://example.test\")", "A&B <C>\u0001"]]);
    const worksheet = strFromU8(unzipSync(bytes)["xl/worksheets/sheet1.xml"]!);
    expect(worksheet).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">00</t></is></c>');
    expect(worksheet).toContain('<c r="C2" t="inlineStr"><is><t xml:space="preserve">=HYPERLINK(&quot;https://example.test&quot;)</t></is></c>');
    expect(worksheet).toContain("A&amp;B &lt;C&gt;");
    expect(worksheet).not.toContain("\u0001");
    expect(worksheet).not.toContain("<f>");
  });

  it("keeps digital lines out of the box", () => {
    const slip = buildPackingSlip([jersey, boost]);
    expect(slip.physical.map((i) => i.product_title)).toEqual(["Signal Jersey"]);
    expect(slip.unitsToPack).toBe(2);
  });

  it("still shows the digital lines, so a packer does not read the order as short", () => {
    // 1 item in the box against a 2-line order looks like a missing item unless
    // the slip says why.
    const slip = buildPackingSlip([jersey, boost]);
    expect(slip.digital.map((i) => i.product_title)).toEqual(["XP Boost"]);
    expect(slip.mixed).toBe(true);
  });

  it("says plainly when an order ships nothing at all", () => {
    const slip = buildPackingSlip([boost, ebook]);
    expect(slip.shipsNothing).toBe(true);
    expect(slip.unitsToPack).toBe(0);
    expect(slip.physical).toEqual([]);
  });

  it("is not 'ships nothing' for an empty order", () => {
    // An order with no lines is a data problem, not a digital order.
    expect(buildPackingSlip([]).shipsNothing).toBe(false);
    expect(buildPackingSlip(null).shipsNothing).toBe(false);
  });

  it("treats an unknown kind as physical", () => {
    // Shipping something that did not need shipping is recoverable; silently
    // not shipping a jersey is not.
    expect(isDigitalItem({ product_title: "Mystery" })).toBe(false);
    expect(isDigitalItem({ product_title: "Mystery", product_kind: null })).toBe(false);
    expect(isDigitalItem({ product_title: "Boost", product_kind: "POWER_UP" })).toBe(true);
  });

  it("never counts a negative or missing quantity into the pick total", () => {
    const slip = buildPackingSlip([
      { product_title: "A", quantity: -3, product_kind: "physical" },
      { product_title: "B", product_kind: "physical" },
      jersey,
    ]);
    expect(slip.unitsToPack).toBe(2);
  });
});

describe("order reference and address block", () => {
  it("shortens the UUID into something readable across a warehouse", () => {
    expect(orderReference("3f2a91c8-77bd-4c1e-9a10-8c2f0d5b1e44")).toBe("#3F2A91C8");
  });

  it("does not render a broken reference for a missing id", () => {
    expect(orderReference(null)).toBe("#—");
    expect(orderReference("")).toBe("#—");
  });

  it("drops blank lines instead of printing gaps in the address", () => {
    expect(
      addressLines({
        shipping_name: "  Player  ",
        shipping_address: "",
        shipping_city: "Subang Jaya",
        shipping_postcode: "47500",
        shipping_country: null,
        shipping_phone: "  ",
      }),
    ).toEqual(["Player", "47500 Subang Jaya"]);
  });

  it("returns nothing at all for a digital-only order with no address", () => {
    expect(addressLines({})).toEqual([]);
  });
});

describe("tracking links", () => {
  it("accepts only http(s) links", () => {
    expect(isSafeTrackingUrl("https://www.jtexpress.my/tracking")).toBe(true);
    expect(isSafeTrackingUrl("http://track.example.com/x")).toBe(true);
    // A pasted javascript: value would otherwise become a link in the
    // customer's order history and in an email.
    expect(isSafeTrackingUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeTrackingUrl("data:text/html,<script>")).toBe(false);
    expect(isSafeTrackingUrl("not a url")).toBe(false);
    expect(isSafeTrackingUrl("")).toBe(false);
    expect(isSafeTrackingUrl(null)).toBe(false);
    expect(isSafeTrackingUrl("https://x.com/" + "a".repeat(600))).toBe(false);
  });

  it("summarises a shipment into one line a customer can read", () => {
    expect(
      summariseShipment({
        carrier: "J&T Express",
        tracking_number: "630123456789",
        tracking_url: "https://www.jtexpress.my/tracking",
      }),
    ).toMatchObject({
      hasShipment: true,
      label: "J&T Express · 630123456789",
      trackingUrl: "https://www.jtexpress.my/tracking",
    });
  });

  it("drops an unsafe URL but keeps the rest of the shipment", () => {
    const s = summariseShipment({
      carrier: "Pos Laju",
      tracking_number: "PL1",
      tracking_url: "javascript:alert(1)",
    });
    expect(s.trackingUrl).toBeNull();
    expect(s.label).toBe("Pos Laju · PL1");
    expect(s.hasShipment).toBe(true);
  });

  it("reports no shipment when the order has not been dispatched", () => {
    expect(summariseShipment({}).hasShipment).toBe(false);
    expect(summariseShipment(null).label).toBeNull();
    expect(summariseShipment({ carrier: "   ", tracking_number: "" }).hasShipment).toBe(false);
  });

  it("resolves a carrier by name, case-insensitively", () => {
    expect(carrierByName("j&t express")?.id).toBe("jnt");
    expect(carrierByName("Nope")).toBeNull();
    expect(carrierByName(null)).toBeNull();
    expect(CARRIERS.length).toBeGreaterThan(5);
  });
});

describe("stampOrderShipment", () => {
  function client(error: { code?: string } | null) {
    const calls: Record<string, unknown>[] = [];
    return {
      calls,
      from: () => ({
        update: (values: Record<string, unknown>) => {
          calls.push(values);
          return { eq: async () => ({ error }) };
        },
      }),
    };
  }

  it("writes carrier and a safe URL", async () => {
    const c = client(null);
    const r = await stampOrderShipment(c, "o1", {
      carrier: "Ninja Van",
      tracking_url: "https://ninjavan.co/x",
    });
    expect(r.stamped).toBe(true);
    expect(c.calls[0]).toEqual({ carrier: "Ninja Van", tracking_url: "https://ninjavan.co/x" });
  });

  it("stores null rather than an unsafe URL", async () => {
    const c = client(null);
    await stampOrderShipment(c, "o1", { tracking_url: "javascript:alert(1)" });
    expect(c.calls[0]).toEqual({ tracking_url: null });
  });

  it("degrades quietly when the migration has not been applied", async () => {
    // 42703 = undefined_column. The status change already landed; losing the
    // courier name must not surface as an error to the admin.
    const r = await stampOrderShipment(client({ code: "42703" }), "o1", { carrier: "GDEX" });
    expect(r).toEqual({ stamped: false, reason: "column_missing" });
  });

  it("does not issue an update when there is nothing to write", async () => {
    const c = client(null);
    const r = await stampOrderShipment(c, "o1", {});
    expect(r.reason).toBe("nothing_to_write");
    expect(c.calls).toEqual([]);
  });
});

describe("the customer can actually see their parcel", () => {
  it("listMyOrders projects the tracking fields its UI reads", () => {
    // Mocked tests pass happily while a query projection is wrong, so this
    // asserts the projection itself: the orders page renders tracking, so the
    // query has to ask for it.
    const src = readFileSync("src/lib/orders.functions.ts", "utf8");
    const fn = src.slice(src.indexOf("export const getMyOrders"));
    const body = fn.slice(0, fn.indexOf("export const ", 10));
    expect(body).toContain("tracking_number");
    expect(body).toContain("carrier");
    expect(body).toContain("tracking_url");
  });

  it("reads the columns added by an unapplied migration in a separate query", () => {
    // Naming carrier/tracking_url in the main select would make Postgres reject
    // the WHOLE statement with 42703 until the migration lands, blanking the
    // customer's orders page.
    const src = readFileSync("src/lib/orders.functions.ts", "utf8");
    const fn = src.slice(src.indexOf("export const getMyOrders"));
    const body = fn.slice(0, fn.indexOf("export const ", 10));
    const mainSelect = body.slice(body.indexOf('"id, status'), body.indexOf('.eq("user_id"'));
    expect(mainSelect).not.toContain("carrier");
    expect(mainSelect).not.toContain("tracking_url");
  });
});

describe("R119 production workbook eligibility", () => {
  it("exports only verified manufacturing-tracked physical lines", () => {
    const rows = manufacturingExportRows("order-2", [
      jersey, boost, ebook,
      {...jersey, id:"tracked", manufacturing_tracked:true},
      {...ebook, id:"wrong-kind", manufacturing_tracked:true},
      {...jersey, id:"unknown", product_kind:null, manufacturing_tracked:true},
      {...jersey, id:"fallback", product_kind_verified:false, manufacturing_tracked:true},
    ]);
    expect(rows.slice(1).map(row=>row[1])).toEqual(["tracked"]);
  });
  it("does not export an ordinary ready-to-pack jersey", () => {
    expect(manufacturingExportRows("order-3",[jersey])).toHaveLength(1);
  });
});