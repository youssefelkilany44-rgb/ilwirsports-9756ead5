import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { controlOmniWorkflow } from "@/lib/omni-workflow.functions";
import {
  actions,
  triggers,
  conditions,
  validateConfig,
  type WorkflowCommand,
  type WorkflowConfig,
  type WorkflowInventory,
  type WorkflowRow,
} from "@/lib/omni-workflow-policy";
const initial: WorkflowConfig = {
  name: "",
  trigger: "daily",
  condition: "always",
  actions: ["catalog_snapshot"],
};
export function OmniWorkflowPanel() {
  const call = useServerFn(controlOmniWorkflow);
  const [cursor, setCursor] = useState<WorkflowInventory["next_cursor"]>(null);
  const [failuresOnly, setFailuresOnly] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState<{
    daily_attempt_limit: number;
    max_per_tick: number;
  } | null>(null);
  const query = useQuery({
    queryKey: ["admin", "omni-workflows", cursor, failuresOnly],
    queryFn: async () =>
      (await call({
        data: {
          op: "list",
          body: { ...(cursor ?? {}), ...(failuresOnly ? { state: "dead_letter" as const } : {}) },
        },
      })) as unknown as WorkflowInventory,
  });
  const [config, setConfig] = useState<WorkflowConfig>(initial);
  const [edit, setEdit] = useState<WorkflowRow | null>(null);
  const [testProduct, setTestProduct] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  type Mutation = Exclude<WorkflowCommand, { op: "list" }>;
  type WithoutId<T> = T extends unknown ? Omit<T, "request_id"> : never;
  const [pending, setPending] = useState<Mutation | null>(null);
  const execute = async (command: WithoutId<Mutation> | Mutation) => {
    setBusy(true);
    setMessage("");
    const data = (
      "request_id" in command ? command : { ...command, request_id: crypto.randomUUID() }
    ) as Mutation;
    setPending(data);
    try {
      await call({ data });
      setPending(null);
      setMessage("Request recorded. Inspect run history for actual execution.");
      await query.refetch();
      if (data.op === "create" || data.op === "edit") {
        setEdit(null);
        setConfig(initial);
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Workflow request failed.");
    } finally {
      setBusy(false);
    }
  };
  const inputClass = "w-full rounded-md border border-border bg-background p-2";
  return (
    <section className="mt-8 space-y-4 border-t border-border pt-6">
      <h2 className="text-xl font-semibold">Store workflows</h2>
      <p className="text-sm text-muted-foreground">
        Scheduled or canonical commerce triggers; ordered, allow-listed internal actions. Commerce
        triggers require the canonical event runtime. Test runs never change article content or send
        messages. Activation requires the hosted scheduler to be enabled.
      </p>
      {query.isPending ? (
        <p>Loading workflows…</p>
      ) : query.isError ? (
        <p role="alert">
          Workflow service unavailable. Schema or connection may not be ready.{" "}
          <button onClick={() => query.refetch()}>Retry</button>
        </p>
      ) : (
        <>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void execute(
                edit
                  ? { op: "edit", body: { ...config, id: edit.id, version: edit.version } }
                  : { op: "create", body: config },
              );
            }}
          >
            <label className="block text-sm">
              Workflow name
              <input
                className={inputClass}
                required
                maxLength={100}
                value={config.name}
                onChange={(e) => setConfig((c) => ({ ...c, name: e.target.value }))}
              />
            </label>
            <label className="block text-sm">
              Trigger
              <select
                className={inputClass}
                value={config.trigger}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, trigger: e.target.value as WorkflowConfig["trigger"] }))
                }
              >
                {triggers.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              Condition
              <select
                className={inputClass}
                value={config.condition}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    condition: e.target.value as WorkflowConfig["condition"],
                  }))
                }
              >
                {conditions.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <div className="space-y-2">
              <p className="text-sm">Actions (execution order)</p>
              {config.actions.map((a, i) => (
                <div className="flex gap-2" key={i}>
                  <select
                    aria-label={"Action " + (i + 1)}
                    className={inputClass}
                    value={a}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        actions: c.actions.map((x, j) =>
                          j === i ? (e.target.value as WorkflowConfig["actions"][number]) : x,
                        ),
                      }))
                    }
                  >
                    {actions.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={config.actions.length === 1}
                    onClick={() =>
                      setConfig((c) => ({ ...c, actions: c.actions.filter((_, j) => i !== j) }))
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                disabled={config.actions.length >= 4}
                onClick={() =>
                  setConfig((c) => ({ ...c, actions: [...c.actions, "catalog_snapshot"] }))
                }
              >
                + Add action
              </button>
            </div>
            <button
              className="rounded-md border px-3 py-2"
              disabled={busy || !validateConfig(config) || !config.name.trim()}
            >
              {edit ? "Save changes" : "Create draft"}
            </button>
            {edit && (
              <button
                type="button"
                className="ml-2"
                onClick={() => {
                  setEdit(null);
                  setConfig(initial);
                }}
              >
                Cancel edit
              </button>
            )}
          </form>
          <label className="block text-sm">
            Optional test product UUID
            <input
              className={inputClass}
              value={testProduct}
              onChange={(e) => setTestProduct(e.target.value)}
            />
          </label>
          {(query.data?.workflows ?? []).map((w) => (
            <div key={w.id} className="space-y-2 rounded-lg border p-3">
              <p className="font-medium break-words">
                {w.name} · {w.state}
              </p>
              <p className="text-xs">
                {w.trigger_kind} / {w.condition_kind} / v{w.version}
              </p>
              <p className="text-xs break-words">{w.actions.join(" → ")}</p>
              <div className="flex flex-wrap gap-3 text-sm">
                <button
                  disabled={busy || w.state === "active"}
                  onClick={() => {
                    setEdit(w);
                    setConfig({
                      name: w.name,
                      trigger: w.trigger_kind,
                      condition: w.condition_kind,
                      actions: w.actions,
                    });
                  }}
                >
                  Edit
                </button>
                <button
                  disabled={
                    busy ||
                    ((w.condition_kind === "product_public" ||
                      w.actions.includes("article_research")) &&
                      !testProduct.trim())
                  }
                  onClick={() =>
                    execute({
                      op: "test",
                      body: {
                        id: w.id,
                        version: w.version,
                        ...(w.condition_kind === "product_public" ||
                        w.actions.includes("article_research")
                          ? { product_id: testProduct.trim() }
                          : {}),
                      },
                    })
                  }
                >
                  Queue dry-run test
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    execute(
                      w.state === "active"
                        ? { op: "pause", body: { id: w.id, version: w.version } }
                        : { op: "activate", body: { id: w.id, version: w.version } },
                    )
                  }
                >
                  {w.state === "active" ? "Pause" : "Activate"}
                </button>
              </div>
            </div>
          ))}
          <p className="text-sm">
            Hosted execution configuration:{" "}
            {query.data?.runtime_enabled
              ? "enabled (receipts still required)"
              : "disabled or dry-run"}
          </p>
          {query.data?.budget && (
            <section className="space-y-2 rounded-lg border p-3">
              <h3 className="font-semibold">Automation execution budget (MYT)</h3>
              <p className="text-xs">
                {query.data.attempts_today} / {query.data.budget.daily_attempt_limit} attempts used
                today. This is an execution-count budget, not an AI-credit or money limit.
              </p>
              <label className="block text-sm">
                Daily attempts{" "}
                <input
                  className={inputClass}
                  type="number"
                  min={1}
                  max={500}
                  value={budgetDraft?.daily_attempt_limit ?? query.data.budget.daily_attempt_limit}
                  onChange={(e) =>
                    setBudgetDraft({
                      ...query.data!.budget,
                      ...budgetDraft,
                      daily_attempt_limit: Number(e.target.value),
                    })
                  }
                />
              </label>
              <label className="block text-sm">
                Maximum per tick{" "}
                <input
                  className={inputClass}
                  type="number"
                  min={1}
                  max={20}
                  value={budgetDraft?.max_per_tick ?? query.data.budget.max_per_tick}
                  onChange={(e) =>
                    setBudgetDraft({
                      ...query.data!.budget,
                      ...budgetDraft,
                      max_per_tick: Number(e.target.value),
                    })
                  }
                />
              </label>
              <button
                disabled={
                  busy ||
                  !budgetDraft ||
                  !Number.isInteger(budgetDraft.daily_attempt_limit) ||
                  budgetDraft.daily_attempt_limit < 1 ||
                  budgetDraft.daily_attempt_limit > 500 ||
                  !Number.isInteger(budgetDraft.max_per_tick) ||
                  budgetDraft.max_per_tick < 1 ||
                  budgetDraft.max_per_tick > 20
                }
                onClick={() => {
                  if (budgetDraft && query.data) {
                    void execute({
                      op: "budget",
                      body: { ...budgetDraft, version: query.data.budget.version },
                    });
                  }
                }}
              >
                Save execution limits
              </button>
            </section>
          )}
          {!!query.data?.unacknowledged_failures && (
            <p role="alert" className="text-sm text-amber-500">
              {query.data.unacknowledged_failures} unacknowledged workflow failures. Inspect the run
              receipts before retrying.
            </p>
          )}
          <h3 className="font-semibold">
            Run history · {query.data?.dead_letters ?? 0} dead letters
          </h3>
          <div className="flex flex-wrap gap-3 text-sm">
            <button onClick={() => query.refetch()}>Refresh receipts</button>
            <button
              onClick={() => {
                setFailuresOnly((v) => !v);
                setCursor(null);
              }}
            >
              {failuresOnly ? "Show all runs" : "Show dead letters"}
            </button>
            <button disabled={!cursor} onClick={() => setCursor(null)}>
              Newest runs
            </button>
            <button
              disabled={!query.data?.next_cursor}
              onClick={() => setCursor(query.data?.next_cursor ?? null)}
            >
              Older runs
            </button>
          </div>
          {query.data?.runs_complete === false && (
            <p>Showing a bounded page; older runs are available.</p>
          )}
          {(query.data?.runs ?? []).map((r) => (
            <details key={r.id} className="rounded-lg border p-3">
              <summary className="break-words text-sm">
                {r.test_mode ? "Test · " : ""}
                {r.state} · {r.attempts} attempts · {new Date(r.created_at).toLocaleString()}
              </summary>
              <p className="break-all text-xs">Job {r.id}</p>
              {r.last_error && (
                <p role="alert" className="text-sm">
                  {r.last_error}
                  {r.failed_action ? " · " + r.failed_action : ""}
                </p>
              )}
              <pre className="overflow-auto text-xs">
                {JSON.stringify({ steps: r.steps, attempt_history: r.attempt_history }, null, 2)}
              </pre>
              {r.retry_of && <p className="text-xs break-all">Retry of {r.retry_of}</p>}
              {r.state === "dead_letter" && (
                <div className="flex flex-wrap gap-3 text-sm">
                  {!r.acknowledged_at && (
                    <button
                      disabled={busy}
                      onClick={() => execute({ op: "acknowledge", body: { id: r.id } })}
                    >
                      Acknowledge failure
                    </button>
                  )}
                  {!r.retry_of && (
                    <button
                      disabled={busy}
                      onClick={() => execute({ op: "retry", body: { id: r.id } })}
                    >
                      Retry once (same version)
                    </button>
                  )}
                </div>
              )}
              {["queued", "retry_wait"].includes(r.state) && (
                <button
                  disabled={busy}
                  onClick={() => execute({ op: "cancel", body: { id: r.id } })}
                >
                  Cancel run
                </button>
              )}
            </details>
          ))}
        </>
      )}
      {pending && !busy && (
        <div className="space-y-2 text-sm">
          <p>
            Unconfirmed request: {pending.request_id}. Retry the same command to avoid duplicate
            work.
          </p>
          <button onClick={() => void execute(pending)}>Retry same request</button>
        </div>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
