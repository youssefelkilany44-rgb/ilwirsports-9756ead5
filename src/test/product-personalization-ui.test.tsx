import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { ProductPersonalization } from "@/components/store/ProductPersonalization";
import { OBSIDIAN_INPUT_PRESET, quoteCustomizationMatches } from "@/lib/product-personalization";

afterEach(cleanup);

const revision = "11111111-1111-1111-1111-111111111111";
const config = { ...OBSIDIAN_INPUT_PRESET, revision };

function Kit({ imageUrl = "/kit.jpg" }: { imageUrl?: string | null } = {}) {
  const [values, setValues] = useState<Record<string, string>>({});
  return (
    <>
      <ProductPersonalization
        config={config}
        values={values}
        onChange={setValues}
        imageUrl={imageUrl}
        packageLabel="Player"
        sizeLabel="L"
        quantity={2}
        priceLabel="MYR 198.00"
        ready={true}
        complete={true}
        obsidian={true}
      />
      <output data-testid="kit-values">{JSON.stringify(values)}</output>
    </>
  );
}

it("keeps modes distinct and previews the exact uppercase name and leading-zero number", () => {
  render(<Kit />);
  fireEvent.click(screen.getByRole("button", { name: "Name + number" }));
  fireEvent.change(screen.getByLabelText("Printed name"), { target: { value: "yusuf" } });
  fireEvent.change(screen.getByLabelText("Player number"), { target: { value: "07" } });
  expect(screen.getByTestId("kit-values").textContent).toContain('"printed_name":"YUSUF"');
  expect(screen.getByTestId("kit-values").textContent).toContain('"player_number":"07"');
  expect(screen.getByText("5/12")).toBeTruthy();
  expect(screen.getAllByText("07").length).toBeGreaterThan(0);
  expect(screen.getByRole("img", { name: "Reference product image" })).toBeTruthy();
  expect(screen.getByLabelText("Illustrative print placement")).toHaveTextContent("YUSUF");
  expect(screen.getByLabelText("Illustrative print placement")).toHaveTextContent("07");
  expect(screen.getByText("MYR 198.00")).toBeTruthy();
  expect(screen.getByText("Kit price")).toBeTruthy();
  expect(screen.getByText("Delivery is calculated at checkout.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Standard" }));
  expect(screen.queryByLabelText("Printed name")).toBeNull();
  expect(screen.queryByLabelText("Player number")).toBeNull();
  expect(screen.getByTestId("kit-values").textContent).toBe('{"personalization_mode":"standard"}');
  expect(screen.queryByLabelText("Illustrative print placement")).toBeNull();
});

it("keeps an explicitly illustrative print preview available without a product image", () => {
  render(<Kit imageUrl={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Number only" }));
  fireEvent.change(screen.getByLabelText("Player number"), { target: { value: "07" } });
  expect(screen.queryByRole("img", { name: "Reference product image" })).toBeNull();
  expect(screen.getByLabelText("Illustrative print placement")).toHaveTextContent("07");
  expect(screen.getByText("Illustrative print placement")).toBeTruthy();
});

it("does not silently turn unsupported print characters into English letters", () => {
  render(<Kit />);
  fireEvent.click(screen.getByRole("button", { name: "Name + number" }));
  fireEvent.change(screen.getByLabelText("Printed name"), { target: { value: "Stra\u00dfe" } });
  expect(screen.getByLabelText("Printed name")).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByTestId("kit-values").textContent).toContain('"printed_name":"STRA\u00dfE"');
});

it("matches the frozen quote by values, not JSON insertion order", () => {
  const values = { personalization_mode: "name_number", printed_name: "YUSUF", player_number: "07" };
  const differentlyOrdered = { player_number: "07", printed_name: "YUSUF", personalization_mode: "name_number" };
  expect(quoteCustomizationMatches({ config_revision: revision, values: differentlyOrdered }, revision, values)).toBe(true);
  expect(quoteCustomizationMatches({ config_revision: revision, values: { ...values, player_number: "08" } }, revision, values)).toBe(false);
  expect(quoteCustomizationMatches({ config_revision: "22222222-2222-2222-2222-222222222222", values }, revision, values)).toBe(false);
});
