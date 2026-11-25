import { useEffect, useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { useUserId } from "@/hooks/use-user-id";
import {
  listFreeProductJourneySources,
  getFreeProductJourneyPolicy,
  type FreeJourneyAdminPolicy,
} from "@/lib/free-product-journey-admin-read.functions";
import {
  saveFreeProductJourneyPolicy,
  getFreeProductJourney,
  cancelFreeProductJourney,
} from "@/lib/free-product-journey.functions";
import {
  DEFAULT_FREE_PRODUCT_JOURNEY_STAGES,
  freeProductJourneyPolicySchema,
  type FreeProductJourneyPolicyInput,
} from "@/lib/free-product-journey-contract";

const field =
  "min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm disabled:opacity-60";
const button =
  "min-h-11 rounded-lg border border-border px-4 py-2 text-sm font-semibold transition hover:bg-muted disabled:opacity-50";
const time = (value: string) =>
  new Intl.DateTimeFormat("en-MY", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date(value)) + " MYT";

export function FreeProductJourneyPanel() {
  const actorId = useUserId();
  const currentSession = useRef({ actorId, active: true });
  if (currentSession.current.actorId !== actorId)
    currentSession.current = { actorId, active: true };
  const session = currentSession.current;
  useEffect(() => {
    session.active = true;
    return () => {
      session.active = false;
    };
  }, [session]);
  if (!actorId) return null;
  // A changed or unresolved auth identity unmounts all private selection,
  // cached-query consumers, pending notices and mutation controls.
  return (
    <JourneyPanelForActor
      key={actorId}
      actorId={actorId}
      isCurrentActor={() => currentSession.current === session && session.active}
    />
  );
}

function JourneyPanelForActor({
  actorId,
  isCurrentActor,
}: {
  actorId: string;
  isCurrentActor: () => boolean;
}) {
  // A new mounted actor session gets a fresh cache scope, including A → B → A.
  // An earlier request may finish, but it cannot populate the reopened panel.
  const queryScope = useId();
  const listSources = useServerFn(listFreeProductJourneySources);
  const [page, setPage] = useState(0);
  const [source, setSource] = useState<{ id: string; title: string } | null>(null);
  const sources = useQuery({
    queryKey: ["admin", actorId, "free-journey-sources", queryScope, page],
    queryFn: () => listSources({ data: { page } }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  return (
    <section
      className="mt-8 space-y-6 rounded-2xl border border-border bg-card p-4 sm:p-6"
      aria-labelledby="free-journey-heading"
    >
      <header className="space-y-2">
        <h2 id="free-journey-heading" className="text-lg font-bold text-foreground">
          Free-product follow-up
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Prepare up to three helpful contacts after verified digital access. Each account keeps its
          original journey and reward window, up to 21 days. Repeat downloads do not restart it.
        </p>
        <p className="text-sm text-muted-foreground">
          Contacts require current consent and eligibility. Physical-product follow-up is
          unavailable until a verified fulfilment receipt exists.
        </p>
      </header>

      <div className="space-y-3">
        <h3 className="font-semibold">Prepare a policy draft</h3>
        {sources.isError ? (
          <div role="alert" className="space-y-2 text-sm">
            <p>Free-product sources are unavailable.</p>
            <button className={button} onClick={() => void sources.refetch()}>
              Reload sources
            </button>
          </div>
        ) : sources.isPending || sources.isFetching ? (
          <p role="status" className="text-sm text-muted-foreground">
            Loading free-product sources…
          </p>
        ) : (
          <>
            <label className="block space-y-1 text-sm">
              Free-product source
              <select
                className={field}
                value={source?.id ?? ""}
                onChange={(event) => {
                  const id = event.currentTarget.value;
                  setSource(sources.data.sources.find((item) => item.id === id) ?? null);
                }}
              >
                <option value="">Choose a product with an existing reward policy</option>
                {sources.data.sources.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>
                {sources.data.sources.length} shown · {sources.data.total} sources
              </span>
              <button
                className={button}
                disabled={page === 0}
                onClick={() => {
                  setSource(null);
                  setPage((value) => value - 1);
                }}
              >
                Previous sources
              </button>
              <button
                className={button}
                disabled={!sources.data.has_more}
                onClick={() => {
                  setSource(null);
                  setPage((value) => value + 1);
                }}
              >
                Next sources
              </button>
            </div>
            {sources.data.total === 0 && (
              <p className="text-sm text-muted-foreground">
                No free-product reward policy is available yet.
              </p>
            )}
          </>
        )}
        {source &&
          sources.isSuccess &&
          !sources.isFetching &&
          sources.data.sources.some((item) => item.id === source.id) && (
            <JourneyPolicyEditor
              key={source.id}
              actorId={actorId}
              queryScope={queryScope}
              isCurrentActor={isCurrentActor}
              source={source}
            />
          )}
      </div>
      <JourneyReceiptViewer
        actorId={actorId}
        queryScope={queryScope}
        isCurrentActor={isCurrentActor}
      />
    </section>
  );
}

function JourneyPolicyEditor({
  actorId,
  queryScope,
  source,
  isCurrentActor,
}: {
  actorId: string;
  queryScope: string;
  source: { id: string; title: string };
  isCurrentActor: () => boolean;
}) {
  const read = useServerFn(getFreeProductJourneyPolicy);
  const [readGeneration, setReadGeneration] = useState(0);
  const [mutationBusy, setMutationBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const query = useQuery({
    queryKey: ["admin", actorId, "free-journey-policy", queryScope, source.id],
    queryFn: () => read({ data: { source_product_id: source.id } }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  async function reload() {
    if (!isCurrentActor()) return;
    const result = await query.refetch();
    if (isCurrentActor() && result.isSuccess) setReadGeneration((value) => value + 1);
  }
  return (
    <div className="space-y-3 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">{source.title}</h4>
        <button
          className={button}
          disabled={query.isFetching || mutationBusy}
          onClick={() => void reload()}
        >
          Reload current policy
        </button>
      </div>
      {query.isError ? (
        <p role="alert" className="text-sm">
          The current policy is unavailable. Reload it before editing.
        </p>
      ) : query.isPending || query.isFetching ? (
        <p role="status" className="text-sm">
          Loading current policy…
        </p>
      ) : (
        <LoadedJourneyPolicy
          key={`${query.data.policy?.revision ?? "new"}:${readGeneration}`}
          sourceId={source.id}
          policy={query.data.policy}
          reload={reload}
          notice={setNotice}
          isCurrentActor={isCurrentActor}
          mutationBusy={setMutationBusy}
        />
      )}
      {notice && (
        <p role="status" className="text-sm leading-relaxed">
          {notice}
        </p>
      )}
    </div>
  );
}

function LoadedJourneyPolicy({
  sourceId,
  policy,
  reload,
  notice,
  isCurrentActor,
  mutationBusy,
}: {
  sourceId: string;
  policy: FreeJourneyAdminPolicy | null;
  reload: () => Promise<void>;
  notice: (message: string) => void;
  isCurrentActor: () => boolean;
  mutationBusy: (value: boolean) => void;
}) {
  const save = useServerFn(saveFreeProductJourneyPolicy);
  const saving = useRef(false);
  const [channel, setChannel] = useState<"email" | "push">(policy?.channel ?? "email");
  const [stages, setStages] = useState(() =>
    (policy?.stages ?? DEFAULT_FREE_PRODUCT_JOURNEY_STAGES).map((stage) => ({
      ...stage,
      day: String(stage.day),
    })),
  );
  const [preview, setPreview] = useState<FreeProductJourneyPolicyInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [unknownSave, setUnknownSave] = useState(false);
  const [error, setError] = useState("");
  function clearDraftStatus() {
    setPreview(null);
    setError("");
    notice("");
  }
  function edit(index: number, key: "day" | "title" | "body", value: string) {
    setStages((current) =>
      current.map((stage, at) => (at === index ? { ...stage, [key]: value } : stage)),
    );
    clearDraftStatus();
  }
  function review() {
    notice("");
    const candidate = freeProductJourneyPolicySchema.safeParse({
      source_product_id: sourceId,
      expected_revision: policy?.revision ?? null,
      channel,
      locale: "en",
      stages: stages.map((stage) => ({
        ...stage,
        day: stage.day.trim() === "" ? -1 : Number(stage.day),
      })),
    });
    if (!candidate.success) {
      setError(candidate.error.issues[0]?.message ?? "Check the stage details.");
      return;
    }
    setError("");
    setPreview(candidate.data);
  }
  async function saveDraft() {
    if (!preview || saving.current || busy || unknownSave || !isCurrentActor()) return;
    saving.current = true;
    setBusy(true);
    mutationBusy(true);
    notice("");
    try {
      await save({ data: preview });
      if (!isCurrentActor()) return;
      setPreview(null);
      notice(
        "The disabled draft was saved. This save does not activate or send contacts. Activation requires a separate review.",
      );
      await reload();
    } catch {
      if (!isCurrentActor()) return;
      setUnknownSave(true);
      notice(
        "The save outcome could not be confirmed. Reload the current policy before making another change.",
      );
    } finally {
      saving.current = false;
      if (isCurrentActor()) {
        setBusy(false);
        mutationBusy(false);
      }
    }
  }
  return (
    <div className="space-y-4">
      <p className="text-sm font-medium">
        {policy?.enabled ? "Enabled policy" : policy ? "Disabled policy draft" : "New policy draft"}
      </p>
      {policy && (
        <p className="text-xs text-muted-foreground">Last saved {time(policy.configured_at)}</p>
      )}
      <p className="text-sm text-muted-foreground">
        Saving creates a disabled revision.{" "}
        {policy?.enabled
          ? "It pauses future contacts under the existing policy. Requests already started may still complete."
          : "Activation is reviewed separately."}{" "}
        Initial message copy is English. Account reward terms are taken from the current verified
        grant.
      </p>
      <label className="block space-y-1 text-sm">
        Contact channel
        <select
          className={field}
          value={channel}
          disabled={busy || unknownSave}
          onChange={(event) => {
            setChannel(event.currentTarget.value as "email" | "push");
            clearDraftStatus();
          }}
        >
          <option value="email">Email</option>
          <option value="push">Push notification</option>
        </select>
      </label>
      {stages.map((stage, index) => (
        <fieldset
          key={index}
          disabled={busy || unknownSave}
          className="space-y-3 rounded-lg border border-border p-3"
        >
          <legend className="px-1 text-sm font-semibold">Contact {index + 1}</legend>
          <label className="block space-y-1 text-sm">
            Day after access
            <input
              className={field}
              type="number"
              min={0}
              max={20}
              value={stage.day}
              onChange={(event) => edit(index, "day", event.currentTarget.value)}
            />
          </label>
          <label className="block space-y-1 text-sm">
            Title
            <input
              className={field}
              maxLength={80}
              value={stage.title}
              onChange={(event) => edit(index, "title", event.currentTarget.value)}
            />
          </label>
          <label className="block space-y-1 text-sm">
            Message
            <textarea
              className={`${field} min-h-24`}
              maxLength={120}
              value={stage.body}
              onChange={(event) => edit(index, "body", event.currentTarget.value)}
            />
          </label>
          {stages.length > 1 && (
            <button
              className={button}
              onClick={() => {
                setStages((current) => current.filter((_, at) => at !== index));
                clearDraftStatus();
              }}
            >
              Remove contact {index + 1}
            </button>
          )}
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2">
        <button
          className={button}
          disabled={busy || unknownSave || stages.length >= 3}
          onClick={() => {
            setStages((current) => [
              ...current,
              {
                day: String(Math.min(20, Number(current.at(-1)?.day ?? 0) + 3)),
                title: "",
                body: "",
              },
            ]);
            clearDraftStatus();
          }}
        >
          Add contact
        </button>
        <button className={button} disabled={busy || unknownSave} onClick={review}>
          Review disabled draft
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
      {preview && (
        <div className="space-y-3 rounded-lg border border-emerald-400/30 bg-emerald-500/5 p-4 text-sm">
          <h5 className="font-semibold">
            Review exact draft · {preview.channel === "email" ? "Email" : "Push"}
          </h5>
          {preview.stages.map((stage) => (
            <div key={stage.day} className="space-y-1 break-words">
              <p className="font-medium">
                Day {stage.day} · {stage.title}
              </p>
              <p>{stage.body}</p>
            </div>
          ))}
          <button
            className={`${button} bg-primary text-primary-foreground`}
            disabled={busy || unknownSave}
            onClick={() => void saveDraft()}
          >
            {busy ? "Saving…" : policy?.enabled ? "Save and pause policy" : "Save disabled draft"}
          </button>
        </div>
      )}
    </div>
  );
}

function JourneyReceiptViewer({
  actorId,
  queryScope,
  isCurrentActor,
}: {
  actorId: string;
  queryScope: string;
  isCurrentActor: () => boolean;
}) {
  const read = useServerFn(getFreeProductJourney);
  const cancel = useServerFn(cancelFreeProductJourney);
  const cancelling = useRef(false);
  const [account, setAccount] = useState("");
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unknownCancel, setUnknownCancel] = useState(false);
  const query = useQuery({
    queryKey: ["admin", actorId, "free-journey-receipt", queryScope, selected],
    queryFn: () => read({ data: { user_id: selected } }),
    enabled: selected !== "",
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const receipt =
    query.data && query.data.state !== "not_enrolled" && query.data.user_id === selected
      ? query.data
      : null;
  async function load() {
    if (!isCurrentActor() || cancelling.current) return;
    const parsed = z.string().uuid().safeParse(account.trim().toLowerCase());
    if (!parsed.success) {
      setError("Enter a valid account ID from the admin user directory.");
      return;
    }
    setError("");
    setNotice("");
    setConfirm(false);
    if (parsed.data === selected) {
      const result = await query.refetch();
      if (isCurrentActor() && result.isSuccess) setUnknownCancel(false);
    } else {
      setUnknownCancel(false);
      setSelected(parsed.data);
    }
  }
  async function stop() {
    if (
      !receipt ||
      !confirm ||
      busy ||
      cancelling.current ||
      unknownCancel ||
      query.isFetching ||
      query.isError ||
      !isCurrentActor()
    )
      return;
    cancelling.current = true;
    setBusy(true);
    setNotice("");
    try {
      const result = await cancel({ data: { journey_id: receipt.journey_id } });
      if (!isCurrentActor()) return;
      setConfirm(false);
      if (result.state === "not_found") noticeMissing();
      else
        setNotice(
          `Journey is ${result.state}. ${result.in_flight_outcome_pending ? "An already-started request may still complete." : "Future contacts are stopped."}`,
        );
      await query.refetch();
    } catch {
      if (!isCurrentActor()) return;
      setUnknownCancel(true);
      setNotice("Cancellation is unconfirmed. Reload the account receipt before retrying.");
    } finally {
      cancelling.current = false;
      if (isCurrentActor()) setBusy(false);
    }
  }
  function noticeMissing() {
    setNotice("The journey no longer has a readable receipt. Reload before taking another action.");
  }
  return (
    <div className="space-y-3 border-t border-border pt-5">
      <h3 className="font-semibold">Account journey receipts</h3>
      <p className="text-sm text-muted-foreground">
        Use the exact account ID from the admin user directory. Provider acceptance and device
        delivery are separate evidence.
      </p>
      <label className="block space-y-1 text-sm">
        Account ID
        <input
          className={`${field} font-mono`}
          value={account}
          disabled={busy}
          onChange={(event) => {
            setAccount(event.currentTarget.value);
            setSelected("");
            setError("");
            setNotice("");
            setConfirm(false);
          }}
        />
      </label>
      <button className={button} disabled={busy || query.isFetching} onClick={() => void load()}>
        {query.isFetching ? "Loading…" : "Load account receipt"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
      {selected &&
        (query.isError ? (
          <p role="alert" className="text-sm">
            The account receipt is unavailable.
          </p>
        ) : query.isPending || query.isFetching ? (
          <p role="status" className="text-sm">
            Loading journey receipt…
          </p>
        ) : query.data?.state === "not_enrolled" ? (
          <p className="text-sm text-muted-foreground">No journey is enrolled for this account.</p>
        ) : !receipt ? (
          <p role="alert" className="text-sm">
            The account receipt could not be matched to this account.
          </p>
        ) : (
          <div className="space-y-3 rounded-xl border border-border p-4 text-sm">
            <p className="font-semibold">
              Journey {receipt.state} · {receipt.channel === "email" ? "Email" : "Push"}
            </p>
            <p className="text-muted-foreground">
              Access {time(receipt.access_at)} · Ends {time(receipt.ends_at)}
            </p>
            {receipt.reason && <p>Reason: {receipt.reason.replaceAll("_", " ")}</p>}
            <ul className="divide-y divide-border">
              {receipt.contacts.map((contact) => (
                <li key={`${contact.id}:${contact.stage}`} className="space-y-1 py-3">
                  <p className="font-medium">
                    Contact {contact.stage} · Day {contact.day} ·{" "}
                    {contact.state === "accepted"
                      ? "Provider accepted"
                      : contact.state.replaceAll("_", " ")}
                  </p>
                  <p>Due {time(contact.due_at)}</p>
                  <p className="text-muted-foreground">
                    Provider acceptance:{" "}
                    {contact.provider_accepted_at
                      ? time(contact.provider_accepted_at)
                      : "Not recorded"}
                    . Inbox or device delivery: not verified by this receipt.
                  </p>
                  {contact.reason && <p>{contact.reason.replaceAll("_", " ")}</p>}
                </li>
              ))}
            </ul>
            {receipt.state === "active" && (
              <>
                {!confirm ? (
                  <button
                    className={button}
                    disabled={busy || unknownCancel}
                    onClick={() => setConfirm(true)}
                  >
                    Review cancellation
                  </button>
                ) : (
                  <div className="space-y-2">
                    <p>
                      Stop future contacts for this account? Requests already started cannot be
                      recalled.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        className={button}
                        disabled={busy || unknownCancel}
                        onClick={() => void stop()}
                      >
                        Confirm cancellation
                      </button>
                      <button className={button} disabled={busy} onClick={() => setConfirm(false)}>
                        Keep journey
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
    </div>
  );
}
