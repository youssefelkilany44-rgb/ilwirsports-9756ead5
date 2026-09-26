import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { OrderItemsSummary } from "@/routes/checkout.success";

afterEach(cleanup);

it("renders exact frozen printing on the receipt without merging same-SKU lines", () => {
  const variant_id = "11111111-1111-1111-1111-111111111111";
  render(<OrderItemsSummary currency="MYR" items={[
    { id: "a", variant_id, product_title: "Obsidian", variant_label: "L", quantity: 1,
      unit_price_cents: 9900, customer_input_snapshot: {
        schema_version: 1, config_revision: "22222222-2222-2222-2222-222222222222",
        values: { personalization_mode: "name_number", printed_name: "YUSUF", player_number: "07" },
        display: [{ id: "printed_name", label: "Printed name", value: "YUSUF" },
          { id: "player_number", label: "Player number", value: "07" }],
        restock_policy: "blank_only_v1",
      } },
    { id: "b", variant_id, product_title: "Obsidian", variant_label: "L", quantity: 1,
      unit_price_cents: 9900, customer_input_snapshot: {
        schema_version: 1, config_revision: "22222222-2222-2222-2222-222222222222",
        values: { personalization_mode: "name_number", printed_name: "ALI", player_number: "10" },
        display: [{ id: "printed_name", label: "Printed name", value: "ALI" },
          { id: "player_number", label: "Player number", value: "10" }],
        restock_policy: "blank_only_v1",
      } },
  ]} />);
  expect(screen.getAllByText("Obsidian x 1")).toHaveLength(2);
  expect(screen.getByText("Printed name: YUSUF")).toBeTruthy();
  expect(screen.getByText("Player number: 07")).toBeTruthy();
  expect(screen.getByText("Printed name: ALI")).toBeTruthy();
  expect(screen.getByText("Player number: 10")).toBeTruthy();
});
