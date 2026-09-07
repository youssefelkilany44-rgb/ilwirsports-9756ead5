import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const api = vi.hoisted(() => ({ preview: vi.fn(), save: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: any) => ({ options }),
  Link: ({ children, to }: any) => <a href={to}>{children}</a>,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: any) => fn }));
vi.mock("@/lib/admin-guard", () => ({ requireAdminSession: vi.fn() }));
vi.mock("@/lib/product-import.functions", () => ({ importProductFromUrl: api.preview, saveImportDraft: api.save }));
vi.mock("@/components/admin/StoreAdminSurfaceState", () => ({
  StoreAdminSurfaceState: ({ children }: any) => <>{children}</>,
}));
import { Route } from "@/routes/admin.store.import";
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("keeps the original source, preview and request identity through a failed save", async () => {
  let resolvePreview!: (value: unknown) => void;
  api.preview.mockImplementation(() => new Promise(resolve => { resolvePreview = resolve; }));
  api.save.mockRejectedValueOnce(new Error("response lost"))
    .mockResolvedValueOnce({ id: "draft-1", slug: "jersey", title: "Match Jersey" });
  const Component = (Route as any).options.component;
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><Component /></QueryClientProvider>);
  const url = screen.getByLabelText("Supplier product URL");
  fireEvent.change(url, { target: { value: "https://supplier.example/original" } });
  fireEvent.click(screen.getByRole("button", { name: "Preview import" }));
  await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(1));
  fireEvent.change(url, { target: { value: "https://supplier.example/changed" } });
  resolvePreview({ title: "Match Jersey", description: "Match day jersey", images: [], currency: "MYR" });
  fireEvent.click(await screen.findByRole("button", { name: "Save as admin draft" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("response lost");
  expect(screen.getByText("Match Jersey")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Save as admin draft" }));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
  const first = api.save.mock.calls[0][0].data;
  const second = api.save.mock.calls[1][0].data;
  expect(first.url).toBe("https://supplier.example/original");
  expect(first.requestId).toMatch(/^[0-9a-f-]{36}$/);
  expect(second).toEqual(first);
  expect(await screen.findByRole("status")).toHaveTextContent("Draft saved");
  client.clear();
});
