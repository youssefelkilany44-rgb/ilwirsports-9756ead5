import { afterEach, expect, it, vi } from "vitest";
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

it("STORE-03: rejects an over-length name and number visibly instead of truncating", () => {
  render(<Kit />);
  fireEvent.click(screen.getByRole("button", { name: "Name + number" }));
  const nameInput = screen.getByLabelText("Printed name");
  const numberInput = screen.getByLabelText("Player number");
  expect(nameInput).not.toHaveAttribute("maxLength");
  expect(numberInput).not.toHaveAttribute("maxLength");
  fireEvent.change(nameInput, { target: { value: "muhammadyusuf" } });
  expect(screen.getByTestId("kit-values").textContent).toContain('"printed_name":"MUHAMMADYUSUF"');
  expect(nameInput).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByText("12 characters max. Remove 1.")).toBeTruthy();
  expect(screen.getByText("13/12")).toBeTruthy();
  fireEvent.change(numberInput, { target: { value: "107" } });
  expect(numberInput).toHaveValue("107");
  expect(numberInput).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByText("2 digits max. Use 0 to 99.")).toBeTruthy();
});

it("STORE-04: mobile keyboard hints and curly apostrophe normalization", () => {
  render(<Kit />);
  fireEvent.click(screen.getByRole("button", { name: "Name + number" }));
  const nameInput = screen.getByLabelText("Printed name");
  expect(nameInput).toHaveAttribute("autocorrect", "off");
  expect(nameInput).toHaveAttribute("autocapitalize", "characters");
  expect(nameInput).toHaveAttribute("spellcheck", "false");
  const numberInput = screen.getByLabelText("Player number");
  expect(numberInput).toHaveAttribute("inputmode", "numeric");
  expect(numberInput).toHaveAttribute("pattern", "[0-9]*");
  fireEvent.change(nameInput, { target: { value: "o\u2019neil" } });
  expect(screen.getByTestId("kit-values").textContent).toContain(`"printed_name":"O'NEIL"`);
  expect(nameInput).toHaveAttribute("aria-invalid", "false");
});

it("STORE-08: switching printing option keeps the typed number", () => {
  render(<Kit />);
  fireEvent.click(screen.getByRole("button", { name: "Name + number" }));
  fireEvent.change(screen.getByLabelText("Printed name"), { target: { value: "yusuf" } });
  fireEvent.change(screen.getByLabelText("Player number"), { target: { value: "07" } });
  fireEvent.click(screen.getByRole("button", { name: "Number only" }));
  expect(screen.getByTestId("kit-values").textContent).toBe('{"personalization_mode":"number_only","player_number":"07"}');
  fireEvent.click(screen.getByRole("button", { name: "Name + number" }));
  expect(screen.getByLabelText("Player number")).toHaveValue("07");
});

it("STORE-05: qty > 1 personalized kit shows the same-print notice; standard does not", () => {
  render(<Kit />);
  fireEvent.click(screen.getByRole("button", { name: "Standard" }));
  expect(screen.queryByTestId("kit-same-print-notice")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Number only" }));
  expect(screen.getByTestId("kit-same-print-notice")).toHaveTextContent(
    "Quantity 2+ prints the same name and number on every shirt. For different names, add each kit separately.");
});

it("STORE-01: neutral prompt before selection; inline error + Retry on quote failure", () => {
  const retry = vi.fn();
  const base = { config, onChange: () => {}, imageUrl: null, packageLabel: "Player", sizeLabel: "L",
    quantity: 1, priceLabel: "MYR 99.00", ready: false, obsidian: true };
  const view = render(<ProductPersonalization {...base} values={{}} complete={false} />);
  expect(screen.getByTestId("kit-price")).toHaveTextContent("Choose a printing option");
  view.rerender(<ProductPersonalization {...base} values={{ personalization_mode: "standard" }} complete={true}
    quoteError="Only 2 left in stock." onRetryQuote={retry} />);
  expect(screen.getByTestId("kit-price")).toHaveTextContent("Only 2 left in stock.");
  expect(screen.getByTestId("kit-price")).not.toHaveTextContent("Checking price");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(retry).toHaveBeenCalledTimes(1);
  view.rerender(<ProductPersonalization {...base} values={{ personalization_mode: "standard" }} complete={true} />);
  expect(screen.getByTestId("kit-price")).toHaveTextContent("Checking price");
});
