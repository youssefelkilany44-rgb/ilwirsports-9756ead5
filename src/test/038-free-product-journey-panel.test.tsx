import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FREE_PRODUCT_JOURNEY_STAGES } from "@/lib/free-product-journey-contract";

const ACTOR = "11111111-1111-4111-8111-111111111111";
const OTHER_ACTOR = "22222222-2222-4222-8222-222222222222";
const SOURCE = "33333333-3333-4333-8333-333333333333";
const REVISION = "44444444-4444-4444-8444-444444444444";
const NEXT_REVISION = "55555555-5555-4555-8555-555555555555";
const ACCOUNT = "66666666-6666-4666-8666-666666666666";
const JOURNEY = "77777777-7777-4777-8777-777777777777";
const CONTACT = "88888888-8888-4888-8888-888888888888";
const backend = vi.hoisted(() => ({
  auth: { loading: false, user: null as { id: string } | null },
  sources: vi.fn(),
  policy: vi.fn(),
  save: vi.fn(),
  receipt: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/auth", () => ({ useAuth: () => backend.auth }));
vi.mock("@/lib/free-product-journey-admin-read.functions", () => ({
  listFreeProductJourneySources: backend.sources,
  getFreeProductJourneyPolicy: backend.policy,
}));
vi.mock("@/lib/free-product-journey.functions", () => ({
  saveFreeProductJourneyPolicy: backend.save,
  getFreeProductJourney: backend.receipt,
  cancelFreeProductJourney: backend.cancel,
}));
import { FreeProductJourneyPanel } from "@/components/admin/FreeProductJourneyPanel";

const sourcePage = (title = "Training guide") => ({
  sources: [{ id: SOURCE, title }],
  page: 0,
  total: 1,
  has_more: false,
});
const policy = (revision = REVISION, enabled = false) => ({
  source_product_id: SOURCE,
  enabled,
  revision,
  channel: "email",
  locale: "en",
  stages: [{ day: 0, title: "Your guide", body: "Your resource is available in your library." }],
  configured_by: ACTOR,
  configured_at: "2026-11-25T01:00:00Z",
  activated_at: enabled ? "2026-11-25T01:30:00Z" : null,
});
const receipt = (state = "active", userId = ACCOUNT) => ({
  state,
  reason: null,
  journey_id: JOURNEY,
  user_id: userId,
  grant_id: CONTACT,
  source_claim_id: CONTACT,
  entitlement_id: CONTACT,
  access_at: "2026-11-25T01:00:00Z",
  ends_at: "2026-12-16T01:00:00Z",
  policy_revision: REVISION,
  channel: "email",
  stop_receipt: null,
  physical_fulfilment: "unsupported_without_authoritative_receipt",
  contacts: [
    {
      id: CONTACT,
      stage: 1,
      day: 0,
      channel: "email",
      state: "accepted",
      reason: null,
      due_at: "2026-11-25T01:00:00Z",
      next_attempt_at: "2026-11-25T01:00:00Z",
      provider_started_at: "2026-11-25T01:01:00Z",
      provider_accepted_at: "2026-11-25T01:01:01Z",
      push_campaign_id: null,
      inbox_or_device_delivered: null,
    },
  ],
});
const clients: QueryClient[] = [];
function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  clients.push(client);
  const view = () => (
    <QueryClientProvider client={client}>
      <FreeProductJourneyPanel />
    </QueryClientProvider>
  );
  const rendered = render(view());
  return {
    ...rendered,
    client,
    switchAuth: (id: string | null, loading = false) => {
      backend.auth = { user: id ? { id } : null, loading };
      rendered.rerender(view());
    },
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
async function selectSource() {
  const selector = await screen.findByLabelText("Free-product source");
  fireEvent.change(selector, { target: { value: SOURCE } });
}
async function reviewDraft() {
  fireEvent.click(await screen.findByRole("button", { name: "Review disabled draft" }));
}
async function loadAccount() {
  fireEvent.change(screen.getByLabelText("Account ID"), { target: { value: ACCOUNT } });
  fireEvent.click(screen.getByRole("button", { name: "Load account receipt" }));
  await screen.findByText("Journey active · Email");
}
beforeEach(() => {
  backend.auth = { user: { id: ACTOR }, loading: false };
  for (const method of [
    backend.sources,
    backend.policy,
    backend.save,
    backend.receipt,
    backend.cancel,
  ])
    method.mockReset();
  backend.sources.mockResolvedValue(sourcePage());
  backend.policy.mockResolvedValue({ state: "configured", policy: policy() });
  backend.save.mockResolvedValue({
    state: "saved_disabled",
    policy: policy(NEXT_REVISION),
    physical_fulfilment: "unsupported_without_authoritative_receipt",
  });
  backend.receipt.mockResolvedValue(receipt());
  backend.cancel.mockResolvedValue({ state: "cancelled", in_flight_outcome_pending: false });
});
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
});

describe("free-product journey admin panel with real auth hydration and query observers", () => {
  it("waits for auth hydration and removes private controls on sign-out", async () => {
    backend.auth.loading = true;
    const view = mount();
    expect(view.container.textContent).toBe("");
    expect(backend.sources).not.toHaveBeenCalled();
    view.switchAuth(ACTOR);
    await screen.findByLabelText("Free-product source");
    expect(backend.sources).toHaveBeenCalledTimes(1);
    view.switchAuth(null);
    expect(view.container.textContent).toBe("");
  });

  it("isolates pending reads across A → B → A without reusing the first A cache", async () => {
    const old = deferred<ReturnType<typeof sourcePage>>();
    backend.sources
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(sourcePage("B guide"))
      .mockResolvedValueOnce(sourcePage("Fresh A guide"));
    const view = mount();
    await screen.findByText("Loading free-product sources…");
    view.switchAuth(OTHER_ACTOR);
    await screen.findByRole("option", { name: "B guide" });
    view.switchAuth(ACTOR);
    await screen.findByRole("option", { name: "Fresh A guide" });
    await act(async () => {
      old.resolve(sourcePage("Stale A guide"));
      await old.promise;
    });
    expect(screen.queryByRole("option", { name: /B guide|Stale A guide/ })).toBeNull();
    expect(screen.getByRole("option", { name: "Fresh A guide" })).toBeTruthy();
    expect(backend.sources).toHaveBeenCalledTimes(3);
    expect(
      view.client
        .getQueryCache()
        .getAll()
        .every(
          (query) =>
            query.queryKey[0] === "admin" &&
            [ACTOR, OTHER_ACTOR].includes(String(query.queryKey[1])),
        ),
    ).toBe(true);
  });

  it("separates unavailable sources from an exact empty result and only retries on reload", async () => {
    backend.sources.mockRejectedValueOnce(new Error("unavailable"));
    mount();
    await screen.findByText("Free-product sources are unavailable.");
    expect(screen.queryByText("No free-product reward policy is available yet.")).toBeNull();
    expect(screen.queryByLabelText("Free-product source")).toBeNull();
    expect(backend.sources).toHaveBeenCalledTimes(1);
    backend.sources.mockResolvedValueOnce({ sources: [], total: 0, page: 0, has_more: false });
    fireEvent.click(screen.getByRole("button", { name: "Reload sources" }));
    await screen.findByText("No free-product reward policy is available yet.");
    expect(backend.policy).not.toHaveBeenCalled();
  });

  it("does not edit an unreadable current policy and requires a successful fresh read", async () => {
    backend.policy.mockRejectedValueOnce(new Error("malformed policy receipt"));
    mount();
    await selectSource();
    await screen.findByText("The current policy is unavailable. Reload it before editing.");
    expect(screen.queryByRole("button", { name: "Review disabled draft" })).toBeNull();
    expect(screen.queryByLabelText("Contact channel")).toBeNull();
    expect(backend.policy).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Reload current policy" }));
    await screen.findByRole("button", { name: "Review disabled draft" });
    expect(backend.save).not.toHaveBeenCalled();
  });

  it("hides a previously reviewed draft while its policy is being refreshed or has failed", async () => {
    const view = mount();
    await selectSource();
    await reviewDraft();
    const next = deferred<unknown>();
    backend.policy.mockReturnValueOnce(next.promise);
    act(() => {
      void view.client.refetchQueries({ queryKey: ["admin", ACTOR, "free-journey-policy"] });
    });
    await screen.findByText("Loading current policy…");
    expect(screen.queryByRole("button", { name: "Save disabled draft" })).toBeNull();
    await act(async () => {
      next.reject(new Error("read failed"));
      await next.promise.catch(() => undefined);
    });
    await screen.findByText("The current policy is unavailable. Reload it before editing.");
    expect(backend.save).not.toHaveBeenCalled();
  });

  it("previews the exact new draft before one disabled save with a null expected revision", async () => {
    backend.policy.mockResolvedValueOnce({ state: "not_configured", policy: null });
    mount();
    await selectSource();
    await screen.findByText("New policy draft");
    expect(backend.save).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Save disabled draft" })).toBeNull();
    await reviewDraft();
    const save = screen.getByRole("button", { name: "Save disabled draft" });
    fireEvent.click(save);
    fireEvent.click(save);
    await screen.findByText(/The disabled draft was saved/);
    expect(backend.save).toHaveBeenCalledExactlyOnceWith({
      data: {
        source_product_id: SOURCE,
        expected_revision: null,
        channel: "email",
        locale: "en",
        stages: DEFAULT_FREE_PRODUCT_JOURNEY_STAGES,
      },
    });
    expect(screen.getByText(/This save does not activate or send contacts/)).toBeTruthy();
    await waitFor(() => expect(backend.policy).toHaveBeenCalledTimes(2));
    expect(backend.cancel).not.toHaveBeenCalled();
  });

  it("clearly pauses an enabled policy and binds the reviewed content to its exact revision", async () => {
    backend.policy.mockResolvedValueOnce({ state: "configured", policy: policy(REVISION, true) });
    mount();
    await selectSource();
    await reviewDraft();
    expect(screen.getByText(/It pauses future contacts under the existing policy/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save and pause policy" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Updated guide" } });
    expect(screen.queryByRole("button", { name: "Save and pause policy" })).toBeNull();
    await reviewDraft();
    fireEvent.click(screen.getByRole("button", { name: "Save and pause policy" }));
    await screen.findByText(/The disabled draft was saved/);
    expect(backend.save).toHaveBeenCalledExactlyOnceWith({
      data: {
        source_product_id: SOURCE,
        expected_revision: REVISION,
        channel: "email",
        locale: "en",
        stages: [{ ...policy().stages[0], title: "Updated guide" }],
      },
    });
  });

  it("rejects duplicate contact days before offering a save", async () => {
    backend.policy.mockResolvedValueOnce({ state: "not_configured", policy: null });
    mount();
    await selectSource();
    await screen.findByText("New policy draft");
    fireEvent.change(screen.getAllByLabelText("Day after access")[1], { target: { value: "0" } });
    await reviewDraft();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save disabled draft" })).toBeNull();
    expect(backend.save).not.toHaveBeenCalled();
  });

  it("locks an uncertain save until a successful current-policy read and uses its new revision", async () => {
    backend.save.mockRejectedValueOnce(new Error("response lost"));
    mount();
    await selectSource();
    await reviewDraft();
    fireEvent.click(screen.getByRole("button", { name: "Save disabled draft" }));
    await screen.findByText(/The save outcome could not be confirmed/);
    expect(screen.getByRole("button", { name: "Review disabled draft" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Save disabled draft" }));
    expect(backend.save).toHaveBeenCalledTimes(1);
    expect(backend.policy).toHaveBeenCalledTimes(1);
    backend.policy.mockRejectedValueOnce(new Error("still unavailable"));
    fireEvent.click(screen.getByRole("button", { name: "Reload current policy" }));
    await screen.findByText("The current policy is unavailable. Reload it before editing.");
    expect(screen.queryByRole("button", { name: "Review disabled draft" })).toBeNull();
    backend.policy.mockResolvedValueOnce({ state: "configured", policy: policy(NEXT_REVISION) });
    fireEvent.click(screen.getByRole("button", { name: "Reload current policy" }));
    await reviewDraft();
    fireEvent.click(screen.getByRole("button", { name: "Save disabled draft" }));
    await screen.findByText(/The disabled draft was saved/);
    expect(backend.save).toHaveBeenCalledTimes(2);
    expect(backend.save.mock.calls[1][0].data.expected_revision).toBe(NEXT_REVISION);
  });

  it("does not apply a pending save completion after an A → B → A auth switch", async () => {
    const pending = deferred<unknown>();
    backend.save.mockReturnValueOnce(pending.promise);
    const view = mount();
    await selectSource();
    await reviewDraft();
    fireEvent.click(screen.getByRole("button", { name: "Save disabled draft" }));
    expect(screen.getByRole("button", { name: "Reload current policy" })).toBeDisabled();
    view.switchAuth(OTHER_ACTOR);
    await screen.findByLabelText("Free-product source");
    expect(screen.queryByLabelText("Contact channel")).toBeNull();
    view.switchAuth(ACTOR);
    await selectSource();
    await screen.findByRole("button", { name: "Review disabled draft" });
    const reads = backend.policy.mock.calls.length;
    await act(async () => {
      pending.resolve({ state: "saved_disabled", policy: policy(NEXT_REVISION) });
      await pending.promise;
    });
    expect(backend.policy).toHaveBeenCalledTimes(reads);
    expect(
      screen.queryByText(/The disabled draft was saved|The save outcome could not be confirmed/),
    ).toBeNull();
    expect(screen.getByRole("button", { name: "Review disabled draft" })).not.toBeDisabled();
  });

  it("validates the account ID and distinguishes no enrollment from an unavailable receipt", async () => {
    mount();
    fireEvent.change(screen.getByLabelText("Account ID"), {
      target: { value: "someone@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Load account receipt" }));
    await screen.findByText(/Enter a valid account ID/);
    expect(backend.receipt).not.toHaveBeenCalled();
    backend.receipt.mockRejectedValueOnce(new Error("read failed"));
    fireEvent.change(screen.getByLabelText("Account ID"), { target: { value: ACCOUNT } });
    fireEvent.click(screen.getByRole("button", { name: "Load account receipt" }));
    await screen.findByText("The account receipt is unavailable.");
    expect(screen.queryByText("No journey is enrolled for this account.")).toBeNull();
    backend.receipt.mockResolvedValueOnce({
      state: "not_enrolled",
      physical_fulfilment: "unsupported_without_authoritative_receipt",
    });
    fireEvent.click(screen.getByRole("button", { name: "Load account receipt" }));
    await screen.findByText("No journey is enrolled for this account.");
    expect(screen.queryByRole("button", { name: "Review cancellation" })).toBeNull();
    expect(backend.cancel).not.toHaveBeenCalled();
  });

  it("rejects a receipt for a different account before displaying or cancelling it", async () => {
    backend.receipt.mockResolvedValueOnce(receipt("active", OTHER_ACTOR));
    mount();
    fireEvent.change(screen.getByLabelText("Account ID"), { target: { value: ACCOUNT } });
    fireEvent.click(screen.getByRole("button", { name: "Load account receipt" }));
    await screen.findByText("The account receipt could not be matched to this account.");
    expect(screen.queryByText(/Provider accepted/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Review cancellation" })).toBeNull();
  });

  it("separates provider acceptance from delivery and reviews cancellation before one exact-journey write", async () => {
    mount();
    await loadAccount();
    expect(screen.getByText("Contact 1 · Day 0 · Provider accepted")).toBeTruthy();
    expect(screen.getByText(/Inbox or device delivery: not verified by this receipt/)).toBeTruthy();
    expect(screen.getByText(/Access .* MYT · Ends .* MYT/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review cancellation" }));
    expect(backend.cancel).not.toHaveBeenCalled();
    backend.cancel.mockResolvedValueOnce({ state: "cancelled", in_flight_outcome_pending: true });
    backend.receipt.mockResolvedValueOnce(receipt("cancelled"));
    const confirm = screen.getByRole("button", { name: "Confirm cancellation" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await screen.findByText("Journey cancelled · Email");
    expect(screen.getByText(/An already-started request may still complete/)).toBeTruthy();
    expect(backend.cancel).toHaveBeenCalledExactlyOnceWith({ data: { journey_id: JOURNEY } });
    expect(backend.receipt).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Review cancellation" })).toBeNull();
  });

  it("does not retry an uncertain cancellation and requires a fresh readable receipt before another attempt", async () => {
    backend.cancel.mockRejectedValueOnce(new Error("transport lost"));
    mount();
    await loadAccount();
    fireEvent.click(screen.getByRole("button", { name: "Review cancellation" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));
    await screen.findByText(/Cancellation is unconfirmed/);
    expect(screen.getByRole("button", { name: "Confirm cancellation" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));
    expect(backend.cancel).toHaveBeenCalledTimes(1);
    expect(backend.receipt).toHaveBeenCalledTimes(1);
    backend.receipt.mockRejectedValueOnce(new Error("receipt unavailable"));
    fireEvent.click(screen.getByRole("button", { name: "Load account receipt" }));
    await screen.findByText("The account receipt is unavailable.");
    expect(screen.queryByRole("button", { name: "Review cancellation" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Load account receipt" }));
    await screen.findByRole("button", { name: "Review cancellation" });
    expect(screen.getByRole("button", { name: "Review cancellation" })).not.toBeDisabled();
    expect(backend.cancel).toHaveBeenCalledTimes(1);
    expect(backend.receipt).toHaveBeenCalledTimes(3);
  });

  it("does not refetch or reveal an old cancellation result after an A → B → A switch", async () => {
    const pending = deferred<unknown>();
    backend.cancel.mockReturnValueOnce(pending.promise);
    const view = mount();
    await loadAccount();
    fireEvent.click(screen.getByRole("button", { name: "Review cancellation" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));
    view.switchAuth(OTHER_ACTOR);
    expect(screen.getByLabelText("Account ID")).toHaveValue("");
    view.switchAuth(ACTOR);
    await loadAccount();
    await act(async () => {
      pending.resolve({ state: "cancelled", in_flight_outcome_pending: false });
      await pending.promise;
    });
    expect(backend.receipt).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/Journey is cancelled|Cancellation is unconfirmed/)).toBeNull();
    expect(screen.getByRole("button", { name: "Review cancellation" })).not.toBeDisabled();
  });
});
