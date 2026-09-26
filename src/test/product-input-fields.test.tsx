import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { ProductInputFields } from "@/components/store/ProductInputFields";
import { OBSIDIAN_INPUT_PRESET } from "@/lib/product-personalization";

afterEach(cleanup);

function Preview() {
  const [values, setValues] = useState<Record<string, string>>({});
  return <>
    <ProductInputFields config={OBSIDIAN_INPUT_PRESET} values={values} onChange={setValues} />
    <output data-testid="values">{JSON.stringify(values)}</output>
  </>;
}

describe("product input renderer", () => {
  it("shows only the fields needed by the selected mode and clears inactive values", () => {
    render(<Preview />);
    expect(screen.queryByLabelText(/Player number/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Personalization/), { target: { value: "name_number" } });
    fireEvent.change(screen.getByLabelText(/Printed player name/), { target: { value: "yusuf" } });
    fireEvent.change(screen.getByLabelText(/Player number/), { target: { value: "07" } });
    expect(screen.getByTestId("values").textContent).toContain('"player_number":"07"');
    expect(screen.getByTestId("values").textContent).toContain('"printed_name":"YUSUF"');
    expect(screen.getByText("5/12")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Personalization/), { target: { value: "standard" } });
    expect(screen.queryByLabelText(/Printed player name/)).toBeNull();
    expect(screen.queryByLabelText(/Player number/)).toBeNull();
    expect(screen.getByTestId("values").textContent).toBe('{"personalization_mode":"standard"}');
  });
});
