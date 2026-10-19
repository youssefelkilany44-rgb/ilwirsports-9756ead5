// 021 T030 / FR-016 — the shared admin pager follows the exact total from the server, never the page length.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AdminPager } from "@/components/admin/AdminPager";

afterEach(() => cleanup());

describe("021 T030 AdminPager", () => {
  it("labels the first page and enables Next only while rows remain beyond it", () => {
    const onPage = vi.fn();
    render(<AdminPager offset={0} limit={50} total={127} rowCount={50} onPage={onPage} />);
    expect(screen.getByRole("status").textContent).toBe("Showing 1–50 of 127");
    expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(true);
    const next = screen.getByRole("button", { name: "Next" }) as HTMLButtonElement;
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(onPage).toHaveBeenCalledWith(50);
  });

  it("labels a partial last page and stops at the exact total", () => {
    const onPage = vi.fn();
    render(<AdminPager offset={100} limit={50} total={127} rowCount={27} onPage={onPage} />);
    expect(screen.getByRole("status").textContent).toBe("Showing 101–127 of 127");
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPage).toHaveBeenCalledWith(50);
  });

  it("an empty list says so and offers no movement", () => {
    render(<AdminPager offset={0} limit={50} total={0} rowCount={0} onPage={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toBe("No results");
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a page past the end says so and still lets the reader step back", () => {
    const onPage = vi.fn();
    render(<AdminPager offset={500} limit={50} total={127} rowCount={0} onPage={onPage} />);
    expect(screen.getByRole("status").textContent).toBe("No rows on this page of 127");
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPage).toHaveBeenCalledWith(450);
  });
});
