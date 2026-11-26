// @vitest-environment happy-dom
// Real editor, schemas and QueryClient. Auth/transport are mocked; the JSX wrappers only observe callbacks.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@testing-library/jest-dom/vitest";
const h = vi.hoisted(() => ({
  list: vi.fn(),
  manage: vi.fn(),
  lapsed: false,
  observeBack: false,
  backHandler: null as (() => void) | null,
  auth: { user: null as { id: string } | null, authConfirmed: true, actorRevision: 1 },
  live: null as {
    user: { id: string } | null;
    authConfirmed: boolean;
    actorRevision: number;
  } | null,
}));
// A browser may suppress an event on the newly disabled button before React renders
// the unknown outcome. Observe the real previous render callback (no DOM internals),
// so the race test also exercises the callback independently of the disabled attribute.
const observeBackCallback = vi.hoisted(() => (type: unknown, props: unknown) => {
  if (!h.observeBack || type !== "button" || !props || typeof props !== "object") return;
  if (
    "children" in props &&
    props.children === "Back to details" &&
    "onClick" in props &&
    typeof props.onClick === "function"
  ) {
    const callback = props.onClick;
    h.backHandler = () => callback();
  }
});
vi.mock("react/jsx-runtime", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react/jsx-runtime")>();
  return {
    ...actual,
    jsx: (...args: Parameters<typeof actual.jsx>) => {
      observeBackCallback(args[0], args[1]);
      return actual.jsx(...args);
    },
    jsxs: (...args: Parameters<typeof actual.jsxs>) => {
      observeBackCallback(args[0], args[1]);
      return actual.jsxs(...args);
    },
  };
});
vi.mock("react/jsx-dev-runtime", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react/jsx-dev-runtime")>();
  return {
    ...actual,
    jsxDEV: (...args: Parameters<typeof actual.jsxDEV>) => {
      observeBackCallback(args[0], args[1]);
      return actual.jsxDEV(...args);
    },
  };
});
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/store/stock-location.functions", () => ({
  listStockLocations: h.list,
  manageStockLocations: h.manage,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => h.auth }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { getState: () => h.live ?? h.auth } }));
vi.mock("@/lib/auth-lapse", () => ({ useIsAuthLapsed: () => h.lapsed }));
import { StockLocationsPanel } from "@/components/admin/StockLocationsPanel";
import { StockLocationsSection } from "@/components/admin/StockLocationsSection";
import type {
  StockLocation,
  StockLocationManageInput,
  StockLocationManageResult,
  StockLocationListResult,
} from "@/lib/store/stock-location-contract";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const LOCATION = "33333333-3333-4333-8333-333333333333";
const SECOND = "44444444-4444-4444-8444-444444444444";
const TOKEN = "exact-approved-location-token";
const CREATED = "2026-11-25T02:00:00.000Z";
const UPDATED = "2026-11-25T02:30:00.000Z";
type Preview = Extract<StockLocationManageResult, { mode: "preview" }>;
type Confirmed = Extract<StockLocationManageResult, { mode: "confirmed" }>;
function location(overrides: Partial<StockLocation> = {}): StockLocation {
  return {
    id: LOCATION,
    code: "kl-store",
    name: "Kuala Lumpur store",
    is_active: true,
    version: "1",
    created_at: CREATED,
    updated_at: CREATED,
    ...overrides,
  };
}
function page(
  items: StockLocation[] = [location()],
  overrides: Partial<StockLocationListResult> = {},
): StockLocationListResult {
  return {
    schema_version: 1,
    coverage: "location_directory_only",
    items,
    complete: true,
    next_cursor: null,
    ...overrides,
  };
}
function previewFor(input: Extract<StockLocationManageInput, { mode: "preview" }>): Preview {
  return {
    mode: "preview",
    request:
      input.request.operation === "create"
        ? { ...input.request, expected: null }
        : {
            ...input.request,
            expected: location({
              id: input.request.location_id,
              is_active: input.request.operation !== "reactivate",
            }),
          },
    confirmation_token: TOKEN,
  };
}
function recorded(
  input: Extract<StockLocationManageInput, { mode: "confirm" }>,
  replay = false,
): Confirmed {
  const request = input.request;
  const before = request.expected;
  const after =
    request.operation === "create"
      ? location({
          code: request.code,
          name: request.name,
          created_at: UPDATED,
          updated_at: UPDATED,
        })
      : location({
          ...request.expected,
          version: String(BigInt(request.expected.version) + 1n),
          updated_at: UPDATED,
          ...(request.operation === "edit"
            ? { name: request.name }
            : { is_active: request.operation === "reactivate" }),
        });
  return {
    mode: "confirmed",
    result: {
      schema_version: 1,
      changed: !replay,
      already_applied: replay,
      receipt: {
        receipt_id: "55555555-5555-4555-8555-555555555555",
        actor_id: USER,
        operation_key: "a".repeat(64),
        location_id: after.id,
        request,
        before,
        after,
        recorded_at: UPDATED,
      },
    },
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const clients: QueryClient[] = [];
function mount(active = true, section = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const tree = (enabled: boolean) => (
    <QueryClientProvider client={client}>
      {section ? <StockLocationsSection /> : <StockLocationsPanel active={enabled} />}
    </QueryClientProvider>
  );
  const view = render(tree(active));
  return { ...view, client, rerender: (enabled = active) => view.rerender(tree(enabled)) };
}
async function click(element: HTMLElement) {
  await act(async () => {
    fireEvent.click(element);
  });
}
async function change(label: string, value: string) {
  await act(async () => {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  });
}
async function prepareCreate() {
  await screen.findByLabelText("Location code");
  await change("Location code", "pj-stock");
  await change("Location name", "Petaling Jaya storage");
  await click(screen.getByRole("button", { name: "Review change" }));
  return screen.findByRole("button", { name: "Confirm location change" });
}
beforeEach(() => {
  h.auth = { user: { id: USER }, authConfirmed: true, actorRevision: 1 };
  h.live = null;
  h.lapsed = false;
  h.observeBack = false;
  h.backHandler = null;
  h.list.mockReset().mockResolvedValue(page());
  h.manage
    .mockReset()
    .mockImplementation(async ({ data }: { data: StockLocationManageInput }) =>
      data.mode === "preview" ? previewFor(data) : recorded(data),
    );
});
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
});

describe("stock location directory UI", () => {
  it.each(["guest", "pending", "lapsed"])(
    "does not read or display private locations for %s auth",
    async (state) => {
      if (state === "guest") h.auth.user = null;
      if (state === "pending") h.auth.authConfirmed = false;
      if (state === "lapsed") h.lapsed = true;
      mount();
      expect(
        screen.queryByRole("region", { name: "Stock location directory" }),
      ).not.toBeInTheDocument();
      expect(h.list).not.toHaveBeenCalled();
      expect(h.manage).not.toHaveBeenCalled();
    },
  );
  it("does not fetch the directory before the section is opened", async () => {
    mount(true, true);
    expect(h.list).not.toHaveBeenCalled();
    await click(screen.getByRole("button", { name: "Manage locations" }));
    await screen.findByText("Kuala Lumpur store");
    expect(h.list).toHaveBeenCalledTimes(1);
    expect(h.manage).not.toHaveBeenCalled();
  });
  it("keeps a disabled panel from fetching", () => {
    mount(false);
    expect(h.list).not.toHaveBeenCalled();
  });
  it("lists metadata through the own authenticated call without actor or stock inputs", async () => {
    mount();
    await screen.findByText("Kuala Lumpur store");
    expect(h.list).toHaveBeenCalledWith({
      data: { include_inactive: false, cursor: undefined, limit: 20 },
    });
    expect(h.manage).not.toHaveBeenCalled();
    expect(screen.queryByText(/units|available stock|incoming stock/i)).not.toBeInTheDocument();
  });
  it("separates verified empty pages from unavailable reads", async () => {
    h.list.mockResolvedValueOnce(page([]));
    const view = mount();
    await screen.findByText("No locations on this page.");
    h.list.mockRejectedValueOnce(new Error("private provider detail"));
    await click(screen.getByRole("button", { name: "Refresh locations" }));
    await screen.findByText(/Current locations are unavailable/);
    expect(screen.queryByText("No locations on this page.")).not.toBeInTheDocument();
    expect(screen.queryByText(/private provider detail/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Location code")).not.toBeInTheDocument();
    view.unmount();
  });
  it("keeps the code field name separate from its accessible instructions", async () => {
    mount();
    const code = await screen.findByRole("textbox", { name: "Location code" });
    expect(screen.getByLabelText("Location code")).toBe(code);
    expect(code).toHaveAccessibleName("Location code");
    expect(code).toHaveAccessibleDescription(
      "Lowercase letters, numbers, hyphens or underscores. The code stays with this location.",
    );
    expect(screen.getByLabelText("Location name")).toBeEnabled();
    expect(h.manage).not.toHaveBeenCalled();
  });
  it("previews only, then sends the exact approved request and token on a separate confirmation", async () => {
    mount();
    const confirm = await prepareCreate();
    expect(h.manage).toHaveBeenCalledTimes(1);
    const original = h.manage.mock.calls[0][0].data as Extract<
      StockLocationManageInput,
      { mode: "preview" }
    >;
    expect(original).toEqual({
      mode: "preview",
      request: { operation: "create", code: "pj-stock", name: "Petaling Jaya storage" },
    });
    await click(confirm);
    await screen.findByRole("heading", { name: "Location change recorded" });
    expect(h.manage).toHaveBeenCalledTimes(2);
    expect(h.manage.mock.calls[1][0]).toEqual({
      data: { mode: "confirm", request: previewFor(original).request, confirmation_token: TOKEN },
    });
  });
  it.each([
    ["UPPERCASE", "Warehouse"],
    ["has space", "Warehouse"],
    ["store", " Name with boundary space"],
    ["store", "a".repeat(121)],
  ])("rejects invalid code/name locally before requesting an approval (%s)", async (code, name) => {
    mount();
    await screen.findByLabelText("Location code");
    await change("Location code", code);
    await change("Location name", name);
    await click(screen.getByRole("button", { name: "Review change" }));
    expect(h.manage).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/Check the location code and name/);
  });
  it("accepts a name measured in Unicode code points instead of UTF-16 units", async () => {
    mount();
    await screen.findByLabelText("Location code");
    await change("Location code", "emoji-store");
    await change("Location name", "🏸".repeat(120));
    await click(screen.getByRole("button", { name: "Review change" }));
    await screen.findByRole("button", { name: "Confirm location change" });
    expect(h.manage).toHaveBeenCalledTimes(1);
  });
  it("invalidates an approval when its editable name changes", async () => {
    mount();
    await prepareCreate();
    await change("Location name", "Revised storage");
    expect(
      screen.queryByRole("button", { name: "Confirm location change" }),
    ).not.toBeInTheDocument();
    expect(h.manage).toHaveBeenCalledTimes(1);
    await click(screen.getByRole("button", { name: "Review change" }));
    await screen.findByRole("button", { name: "Confirm location change" });
    expect(h.manage.mock.calls[1][0].data.request.name).toBe("Revised storage");
  });
  it.each(["deactivate", "reactivate"] as const)(
    "reviews %s without writing until confirmation",
    async (operation) => {
      h.list.mockResolvedValue(page([location({ is_active: operation === "deactivate" })]));
      mount();
      await click(
        await screen.findByRole("button", {
          name: `${operation === "deactivate" ? "Deactivate" : "Reactivate"} Kuala Lumpur store`,
        }),
      );
      await click(screen.getByRole("button", { name: "Review change" }));
      await screen.findByRole("button", { name: "Confirm location change" });
      expect(h.manage).toHaveBeenCalledTimes(1);
      expect(h.manage.mock.calls[0][0].data).toEqual({
        mode: "preview",
        request: { operation, location_id: LOCATION },
      });
      await click(screen.getByRole("button", { name: "Confirm location change" }));
      const receipt = await screen.findByRole("region", { name: "Location change receipt" });
      expect(receipt).toHaveTextContent(operation === "deactivate" ? "Inactive" : "Active");
    },
  );
  it("keeps an uncertain confirmation exact and blocks a new decision until that result resolves", async () => {
    mount();
    await prepareCreate();
    h.manage.mockRejectedValueOnce(new Error("unknown commit outcome"));
    await click(screen.getByRole("button", { name: "Confirm location change" }));
    const retry = await screen.findByRole("button", { name: "Retry same confirmation" });
    const original = structuredClone(h.manage.mock.calls[1][0]);
    expect(screen.getByLabelText("Location name")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add a location" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Back to details" })).not.toBeInTheDocument();
    h.manage.mockImplementationOnce(
      async ({ data }: { data: Extract<StockLocationManageInput, { mode: "confirm" }> }) =>
        recorded(data, true),
    );
    await click(retry);
    await screen.findByRole("heading", { name: "Previously recorded change" });
    expect(h.manage.mock.calls[2][0]).toEqual(original);
  });
  it("does not turn an expired uncertain confirmation into a fresh preview", async () => {
    mount();
    await prepareCreate();
    h.manage.mockRejectedValueOnce(new Error("network result unavailable"));
    await click(screen.getByRole("button", { name: "Confirm location change" }));
    h.manage.mockRejectedValueOnce(new Error("confirmation expired"));
    await click(await screen.findByRole("button", { name: "Retry same confirmation" }));
    await screen.findByText(/administrator must review the operation/);
    expect(
      screen.queryByRole("heading", { name: "Location change recorded" }),
    ).not.toBeInTheDocument();
    expect(h.manage.mock.calls.slice(1).every(([call]) => call.data.mode === "confirm")).toBe(true);
    expect(screen.getByRole("button", { name: "Add a location" })).toBeDisabled();
  });
  it.each(["stale preview", "expired token"])(
    "permits a fresh review after a first trusted %s refusal",
    async (reason) => {
      mount();
      await prepareCreate();
      h.manage.mockResolvedValueOnce({
        mode: "refused",
        attempt_outcome: "not_applied",
        error: { code: "confirmation_stale", message: reason },
      });
      await click(screen.getByRole("button", { name: "Confirm location change" }));
      await screen.findByText(/This attempt was refused without applying a change/);
      const review = await screen.findByRole("button", { name: "Review change" });
      expect(screen.getByLabelText("Location name")).toBeEnabled();
      expect(
        screen.queryByRole("button", { name: "Retry same confirmation" }),
      ).not.toBeInTheDocument();
      expect(h.manage).toHaveBeenCalledTimes(2);
      await click(review);
      await screen.findByRole("button", { name: "Confirm location change" });
      expect(h.manage.mock.calls[2][0].data.mode).toBe("preview");
    },
  );
  it("keeps prior uncertainty sticky when a later attempt receives a trusted refusal", async () => {
    mount();
    await prepareCreate();
    h.manage.mockRejectedValueOnce(new Error("unknown earlier result"));
    await click(screen.getByRole("button", { name: "Confirm location change" }));
    const original = structuredClone(h.manage.mock.calls[1][0]);
    h.manage.mockResolvedValueOnce({
      mode: "refused",
      attempt_outcome: "not_applied",
      error: { code: "confirmation_stale", message: "Expired confirmation" },
    });
    await click(await screen.findByRole("button", { name: "Retry same confirmation" }));
    await screen.findByText(/an earlier attempt still has an unknown result/);
    expect(h.manage.mock.calls[2][0]).toEqual(original);
    expect(screen.getByLabelText("Location name")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add a location" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Review change" })).not.toBeInTheDocument();
  });
  it("does not trust refusal properties attached to a thrown transport error", async () => {
    mount();
    await prepareCreate();
    h.manage.mockRejectedValueOnce(
      Object.assign(new Error("untrusted transport error"), {
        code: "confirmation_stale",
        attempt_outcome: "not_applied",
      }),
    );
    await click(screen.getByRole("button", { name: "Confirm location change" }));
    await screen.findByRole("button", { name: "Retry same confirmation" });
    expect(screen.getByLabelText("Location name")).toBeDisabled();
    expect(
      screen.queryByText(/This attempt was refused without applying a change/),
    ).not.toBeInTheDocument();
  });
  it("retains the exact approval if a Back event arrives before the unknown result has rendered", async () => {
    h.observeBack = true;
    mount();
    const confirm = await prepareCreate();
    const back = screen.getByRole("button", { name: "Back to details" });
    const previousBackCallback = h.backHandler;
    h.observeBack = false;
    if (!previousBackCallback)
      throw new Error("Expected the actual Back callback from the preview");
    const transport = deferred<StockLocationManageResult>();
    h.manage.mockReturnValueOnce(transport.promise);
    await act(async () => {
      fireEvent.click(confirm);
      expect(h.manage).toHaveBeenCalledTimes(2);
      transport.reject(new Error("unknown commit outcome"));
      // The confirm handler subscribed first. Await its rejection/finally before
      // exercising a callback from the prior render, regardless of DOM disabling.
      await transport.promise.catch(() => undefined);
      await Promise.resolve();
      fireEvent.click(back);
      previousBackCallback();
    });
    const original = structuredClone(h.manage.mock.calls[1][0]);
    const retry = await screen.findByRole("button", { name: "Retry same confirmation" });
    await click(retry);
    await screen.findByRole("heading", { name: "Location change recorded" });
    expect(h.manage.mock.calls[2][0]).toEqual(original);
  });
  it("keeps a verified operation receipt when the independent current-list refresh fails", async () => {
    mount();
    await prepareCreate();
    h.list.mockRejectedValueOnce(new Error("read failed after commit"));
    await click(screen.getByRole("button", { name: "Confirm location change" }));
    await screen.findByText(
      /Your change is recorded, but the current locations could not be refreshed/,
    );
    expect(screen.getByRole("heading", { name: "Location change recorded" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Retry same confirmation" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add another location" })).toBeEnabled();
    expect(h.manage).toHaveBeenCalledTimes(2);
  });
  it("labels a replay as historical while separately rendering the later current name", async () => {
    mount();
    await prepareCreate();
    h.manage.mockImplementationOnce(
      async ({ data }: { data: Extract<StockLocationManageInput, { mode: "confirm" }> }) =>
        recorded(data, true),
    );
    h.list.mockResolvedValueOnce(
      page([location({ code: "pj-stock", name: "Later current name", version: "3" })]),
    );
    await click(screen.getByRole("button", { name: "Confirm location change" }));
    const receipt = await screen.findByRole("region", { name: "Location change receipt" });
    expect(receipt).toHaveTextContent("Previously recorded change");
    expect(receipt).toHaveTextContent("Petaling Jaya storage");
    await screen.findByText("Later current name");
  });
  it("prevents a double confirmation before React has rendered the pending state", async () => {
    mount();
    const confirm = await prepareCreate();
    const pending = deferred<StockLocationManageResult>();
    h.manage.mockReturnValueOnce(pending.promise);
    await act(async () => {
      fireEvent.click(confirm);
      fireEvent.click(confirm);
    });
    expect(h.manage).toHaveBeenCalledTimes(2);
    await act(async () => {
      pending.resolve(recorded(h.manage.mock.calls[1][0].data));
    });
    await screen.findByRole("heading", { name: "Location change recorded" });
  });
  it("keeps an in-flight reviewed change mounted when the section is collapsed", async () => {
    mount(true, true);
    await click(screen.getByRole("button", { name: "Manage locations" }));
    const confirm = await prepareCreate();
    const pending = deferred<StockLocationManageResult>();
    h.manage.mockReturnValueOnce(pending.promise);
    await click(confirm);
    await click(screen.getByRole("button", { name: "Hide locations" }));
    await act(async () => {
      pending.resolve(recorded(h.manage.mock.calls[1][0].data));
    });
    await click(screen.getByRole("button", { name: "Manage locations" }));
    await screen.findByRole("heading", { name: "Location change recorded" });
    expect(h.manage).toHaveBeenCalledTimes(2);
  });
  it("uses UUID keyset pagination and clears its page cursor when the active filter changes", async () => {
    h.list.mockResolvedValueOnce(page([location()], { complete: false, next_cursor: LOCATION }));
    mount();
    await screen.findByText("Kuala Lumpur store");
    h.list.mockResolvedValueOnce(
      page([location({ id: SECOND, code: "jb-store", name: "Johor store" })]),
    );
    await click(screen.getByRole("button", { name: "More locations" }));
    await screen.findByText("Johor store");
    expect(h.list.mock.calls[1][0].data.cursor).toBe(LOCATION);
    await click(screen.getByLabelText("Include inactive locations"));
    await waitFor(() => expect(h.list).toHaveBeenCalledTimes(3));
    expect(h.list.mock.calls[2][0].data).toEqual({
      include_inactive: true,
      cursor: undefined,
      limit: 20,
    });
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
  });
  it("refuses an old confirmation callback immediately when the canonical actor changes before rerender", async () => {
    mount();
    const confirm = await prepareCreate();
    h.live = { user: { id: OTHER }, authConfirmed: true, actorRevision: 2 };
    await click(confirm);
    expect(h.manage).toHaveBeenCalledTimes(1);
  });
  it("refuses an old refresh callback after an actor-revision change", async () => {
    mount();
    await screen.findByText("Kuala Lumpur store");
    const refresh = screen.getByRole("button", { name: "Refresh locations" });
    h.live = { user: { id: USER }, authConfirmed: true, actorRevision: 2 };
    await click(refresh);
    expect(h.list).toHaveBeenCalledTimes(1);
  });
  it.each(["resolve", "reject"] as const)(
    "discards a late preview %s across a same-account revision change",
    async (outcome) => {
      const pending = deferred<StockLocationManageResult>();
      h.manage.mockReturnValueOnce(pending.promise);
      const view = mount();
      await screen.findByLabelText("Location code");
      await change("Location code", "pj-stock");
      await change("Location name", "Old account preview");
      await click(screen.getByRole("button", { name: "Review change" }));
      h.auth = { ...h.auth, actorRevision: 2 };
      view.rerender();
      await screen.findByLabelText("Location code");
      await act(async () => {
        if (outcome === "resolve") pending.resolve(previewFor(h.manage.mock.calls[0][0].data));
        else pending.reject(new Error("old actor failure"));
      });
      expect(
        screen.queryByRole("region", { name: "Review location change" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/Could not prepare this change/)).not.toBeInTheDocument();
      expect(screen.getByLabelText("Location name")).toHaveValue("");
    },
  );
  it.each(["resolve", "reject"] as const)(
    "discards a late confirmation %s after switching accounts",
    async (outcome) => {
      const view = mount();
      const confirm = await prepareCreate();
      const pending = deferred<StockLocationManageResult>();
      h.manage.mockReturnValueOnce(pending.promise);
      await click(confirm);
      h.auth = { user: { id: OTHER }, authConfirmed: true, actorRevision: 2 };
      h.list.mockResolvedValue(page([]));
      view.rerender();
      await screen.findByText("No locations on this page.");
      const reads = h.list.mock.calls.length;
      await act(async () => {
        if (outcome === "resolve") pending.resolve(recorded(h.manage.mock.calls[1][0].data));
        else pending.reject(new Error("old actor failure"));
      });
      expect(
        screen.queryByRole("region", { name: "Location change receipt" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/The change could not be verified/)).not.toBeInTheDocument();
      expect(h.list).toHaveBeenCalledTimes(reads);
    },
  );
  it("discards late directory data from an earlier actor revision", async () => {
    const pending = deferred<StockLocationListResult>();
    h.list.mockReturnValueOnce(pending.promise);
    const view = mount();
    h.auth = { ...h.auth, actorRevision: 2 };
    h.list.mockResolvedValue(page([]));
    view.rerender();
    await screen.findByText("No locations on this page.");
    await act(async () => {
      pending.resolve(page([location({ name: "Old hidden location" })]));
    });
    expect(screen.queryByText("Old hidden location")).not.toBeInTheDocument();
  });
  it("does not refresh or expose a late confirmation result after unmount", async () => {
    const view = mount();
    const confirm = await prepareCreate();
    const pending = deferred<StockLocationManageResult>();
    h.manage.mockReturnValueOnce(pending.promise);
    await click(confirm);
    const reads = h.list.mock.calls.length;
    view.unmount();
    await act(async () => {
      pending.resolve(recorded(h.manage.mock.calls[1][0].data));
    });
    expect(h.list).toHaveBeenCalledTimes(reads);
    expect(
      screen.queryByRole("region", { name: "Location change receipt" }),
    ).not.toBeInTheDocument();
  });
});
