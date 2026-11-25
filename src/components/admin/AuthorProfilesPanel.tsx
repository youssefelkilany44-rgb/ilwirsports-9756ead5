import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { authBoot } from "@/lib/auth-boot";
import { createActorScopedFetch } from "@/lib/actor-scoped-fetch";
import { MediaLibrary } from "./MediaLibrary";
import {
  authorProfileMutationSchema,
  emptyAuthorProfileDraft,
  type AuthorProfileDraft,
  type AuthorProfileKind,
  type AuthorProfileEditorState,
  type AuthorProfileListItem,
  type AuthorProfileMutation,
  type AuthorProfilePreview,
  type AuthorProfileReceipt,
  type AuthorPortrait,
} from "@/lib/article-author-profile";
import {
  listAuthorProfilesFn,
  getAuthorProfileFn,
  saveAuthorProfileDraftFn,
  previewAuthorProfileMutationFn,
  confirmAuthorProfileMutationFn,
  getAuthorProfileOperationFn,
} from "@/lib/article-author-profile.functions";

const button =
  "min-h-11 rounded-lg border border-border px-3 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50";
const inputClass =
  "min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-sm";
type PendingOperation = { request: AuthorProfileMutation; token?: string };
const lines = (value: string) => value.split("\n");
function draftForSave(draft: AuthorProfileDraft): AuthorProfileDraft {
  const clean = (values: string[]) => values.map((value) => value.trim()).filter(Boolean);
  return {
    ...draft,
    aliases: clean(draft.aliases),
    expertise: clean(draft.expertise),
    sports: clean(draft.sports),
    education: clean(draft.education),
    languages: clean(draft.languages),
    projects: clean(draft.projects),
  };
}
function errorMessage(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  if (code === "Admin access required" || code === "author_profile_forbidden")
    return "Administrator access is required.";
  if (code === "author_profile_stale_version")
    return "This profile changed. Reload the saved profile before making another change.";
  if (code === "author_profile_alias_conflict")
    return "A byline already belongs to another profile. Its historical attribution must be preserved.";
  if (code === "author_profile_protected_identity")
    return "The canonical founder and editorial identities are protected.";
  if (code.startsWith("confirm_token_"))
    return "The approval preview expired or changed. Check the saved result, then preview the same operation again.";
  if (code === "author_profile_idempotency_conflict")
    return "This request belongs to a different saved change. Reload before continuing.";
  if (code.includes("portrait"))
    return "The selected portrait is unavailable or changed. Choose a verified public JPEG, PNG or WebP image.";
  return "Unable to complete this request. Reload saved data; if a change is pending, check its receipt before retrying.";
}
function definiteRefusal(error: unknown): boolean {
  const code = error instanceof Error ? error.message : "";
  return (
    code === "Admin access required" ||
    /^author_profile_(forbidden|stale_version|alias_conflict|protected_identity|invalid_request|invalid_document|invalid_portrait|invalid_approval|organization_person_fields|duplicate_value|name_alias_required)$/.test(
      code,
    )
  );
}

export function AuthorProfilesPanel() {
  const auth = useAuth();
  if (!auth.authConfirmed) return <p role="status">Confirming your sign-in…</p>;
  if (!auth.user || !auth.session || auth.session.user.id !== auth.user.id) {
    return <p role="status">Sign in with an administrator account to manage author profiles.</p>;
  }
  return (
    <ScopedAuthorProfilesPanel
      key={auth.user.id + ":" + auth.actorRevision}
      actorId={auth.user.id}
      actorRevision={auth.actorRevision}
    />
  );
}
function ScopedAuthorProfilesPanel({
  actorId,
  actorRevision,
}: {
  actorId: string;
  actorRevision: number;
}) {
  const prefix = useId();
  const list = useServerFn(listAuthorProfilesFn);
  const read = useServerFn(getAuthorProfileFn);
  const save = useServerFn(saveAuthorProfileDraftFn);
  const preview = useServerFn(previewAuthorProfileMutationFn);
  const confirm = useServerFn(confirmAuthorProfileMutationFn);
  const recover = useServerFn(getAuthorProfileOperationFn);
  const runtime = useRef({ active: false, lifetime: 0, operation: null as symbol | null });
  const [invalidated, setInvalidated] = useState(false);
  const [items, setItems] = useState<AuthorProfileListItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [editor, setEditor] = useState<AuthorProfileEditorState | null>(null);
  const [creating, setCreating] = useState(false);
  const [slug, setSlug] = useState("");
  const [kind, setKind] = useState<AuthorProfileKind>("person");
  const [draft, setDraft] = useState<AuthorProfileDraft>(emptyAuthorProfileDraft);
  const [library, setLibrary] = useState(false);
  const [selectedPortrait, setSelectedPortrait] = useState<string | null>(null);
  const [approvalNote, setApprovalNote] = useState("");
  const [approved, setApproved] = useState(false);
  const [archiveReason, setArchiveReason] = useState("");
  const [proposal, setProposal] = useState<AuthorProfilePreview | null>(null);
  const [pending, setPending] = useState<PendingOperation | null>(null);
  const pendingRef = useRef<PendingOperation | null>(null);
  const [receipt, setReceipt] = useState<AuthorProfileReceipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const actorMatches = useCallback(() => {
    const now = authBoot.getState();
    return (
      now.authConfirmed &&
      now.actorRevision === actorRevision &&
      now.user?.id === actorId &&
      now.session?.user.id === actorId
    );
  }, [actorId, actorRevision]);
  function current(lifetime = runtime.current.lifetime) {
    return runtime.current.active && runtime.current.lifetime === lifetime && actorMatches();
  }
  useLayoutEffect(() => {
    const scope = runtime.current;
    scope.active = true;
    scope.lifetime++;
    const unsubscribe = authBoot.subscribe(() => {
      if (!actorMatches()) {
        scope.active = false;
        scope.lifetime++;
        scope.operation = null;
        pendingRef.current = null;
        setInvalidated(true);
      }
    });
    return () => {
      scope.active = false;
      scope.lifetime++;
      scope.operation = null;
      pendingRef.current = null;
      unsubscribe();
    };
  }, [actorMatches]);

  const guardedFetch = (guard: () => void) =>
    createActorScopedFetch({
      assertCurrent: guard,
      accessToken: () => authBoot.getState().session?.access_token,
    });
  async function run(work: (guard: () => void) => Promise<void>) {
    if (!current() || runtime.current.operation) return;
    const lifetime = runtime.current.lifetime;
    const operation = Symbol("author-profile-operation");
    const guard = () => {
      if (!current(lifetime)) throw new Error("author_profile_actor_changed");
    };
    runtime.current.operation = operation;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await work(guard);
    } catch (failure) {
      if (current(lifetime)) {
        if (definiteRefusal(failure)) {
          pendingRef.current = null;
          setPending(null);
          setProposal(null);
        }
        setError(errorMessage(failure));
        if (failure instanceof Error && failure.message === "author_profile_storage_unavailable")
          setReady(false);
        if (
          failure instanceof Error &&
          (failure.message === "Admin access required" ||
            failure.message === "author_profile_forbidden")
        ) {
          setItems([]);
          setEditor(null);
          setReady(false);
          setCreating(false);
        }
      }
    } finally {
      if (current(lifetime) && runtime.current.operation === operation) {
        runtime.current.operation = null;
        setBusy(false);
      }
    }
  }
  async function loadList(guard: () => void, after?: string) {
    guard();
    const result = await list({
      data: { search: "", ...(after ? { cursor: after } : {}) },
      fetch: guardedFetch(guard),
    });
    guard();
    setItems((old) => (after ? [...old, ...result.items] : result.items));
    setCursor(result.nextCursor);
    setReady(true);
  }
  async function loadProfile(id: string, guard: () => void, selectedRevision?: number) {
    guard();
    const result = await read({
      data: { id, ...(selectedRevision ? { revision: selectedRevision } : {}) },
      fetch: guardedFetch(guard),
    });
    guard();
    setEditor(result);
    setCreating(false);
    setSlug(result.profile.slug);
    setKind(result.profile.kind);
    setDraft(result.revision.document);
    setSelectedPortrait(result.revision.portrait.url);
    setProposal(null);
    setApprovalNote("");
    setApproved(false);
    setArchiveReason("");
    setLibrary(false);
  }
  const initialLoad = useRef(() => run((guard) => loadList(guard)));
  useEffect(() => {
    void initialLoad.current();
  }, []);

  function change<K extends keyof AuthorProfileDraft>(key: K, value: AuthorProfileDraft[K]) {
    if (!current() || runtime.current.operation || busy || pendingRef.current) return;
    setDraft((old) => ({ ...old, [key]: value }));
    setProposal(null);
  }
  function newProfile() {
    if (!current() || runtime.current.operation || busy || pendingRef.current || !ready) return;
    setEditor(null);
    setCreating(true);
    setSlug("");
    setKind("person");
    setDraft(emptyAuthorProfileDraft());
    setSelectedPortrait(null);
    setProposal(null);
    setApprovalNote("");
    setApproved(false);
    setArchiveReason("");
    setLibrary(false);
    setReceipt(null);
    setError("");
    setMessage("");
  }
  async function accepted(result: AuthorProfileReceipt, guard: () => void) {
    guard();
    pendingRef.current = null;
    setPending(null);
    setProposal(null);
    setReceipt(result);
    setEditor(null);
    setCreating(false);
    setMessage(
      result.action === "publish"
        ? "Approved profile revision published."
        : result.action === "archive"
          ? "Profile archived. Historical article bylines are unchanged."
          : "Draft saved.",
    );
    // The durable receipt remains visible even if this separate read-back is unavailable.
    try {
      await loadProfile(result.id, guard);
      await loadList(guard);
    } catch {
      guard();
      setReady(false);
      setError(
        "The change was saved, but its separate read-back is unavailable. Reload the saved profile.",
      );
    }
  }
  async function send(attempt: PendingOperation, guard: () => void) {
    guard();
    if (
      pendingRef.current &&
      JSON.stringify(pendingRef.current.request) !== JSON.stringify(attempt.request)
    ) {
      throw new Error("author_profile_pending_operation");
    }
    setProposal(null);
    pendingRef.current = attempt;
    setPending(attempt);
    const result =
      attempt.request.action === "create" || attempt.request.action === "save"
        ? await save({ data: attempt.request, fetch: guardedFetch(guard) })
        : await confirm({
            data: { request: attempt.request, token: attempt.token ?? "" },
            fetch: guardedFetch(guard),
          });
    guard();
    await accepted(result, guard);
  }
  function saveDraft() {
    if (pendingRef.current) return;
    const parsed = authorProfileMutationSchema.safeParse(
      creating
        ? {
            action: "create",
            id: crypto.randomUUID(),
            requestId: crypto.randomUUID(),
            expectedVersion: 0,
            slug,
            kind,
            document: draftForSave(draft),
          }
        : editor
          ? {
              action: "save",
              id: editor.profile.id,
              requestId: crypto.randomUUID(),
              expectedVersion: editor.profile.version,
              document: draftForSave(draft),
            }
          : null,
    );
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the profile fields.");
      return;
    }
    void run((guard) => send({ request: parsed.data }, guard));
  }
  function previewLive(action: "publish" | "archive") {
    if (!editor || pendingRef.current) return;
    const parsed = authorProfileMutationSchema.safeParse(
      action === "publish"
        ? {
            action,
            id: editor.profile.id,
            requestId: crypto.randomUUID(),
            expectedVersion: editor.profile.version,
            targetRevision: editor.revision.revision,
            approved,
            approvalNote,
          }
        : {
            action,
            id: editor.profile.id,
            requestId: crypto.randomUUID(),
            expectedVersion: editor.profile.version,
            reason: archiveReason,
          },
    );
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Complete the approval fields.");
      return;
    }
    void run(async (guard) => {
      const result = await preview({ data: parsed.data, fetch: guardedFetch(guard) });
      guard();
      setProposal(result);
      setMessage("Approval preview is ready below.");
    });
  }
  async function recoverPending(guard: () => void) {
    const attempt = pendingRef.current;
    if (!attempt) return;
    const result = await recover({ data: attempt.request, fetch: guardedFetch(guard) });
    guard();
    if (result) await accepted(result, guard);
    else
      setMessage(
        "No committed receipt is available yet. Retry the same request; do not start a second change.",
      );
  }

  if (invalidated || !actorMatches()) return null;
  const locked = busy || pending !== null;
  const protectedIdentity = Boolean(editor?.profile.seededKey);
  const dirty = Boolean(
    editor && JSON.stringify(draft) !== JSON.stringify(editor.revision.document),
  );
  const listFields: {
    key: "aliases" | "expertise" | "sports" | "education" | "languages" | "projects";
    label: string;
    person?: boolean;
  }[] = [
    { key: "aliases", label: "Exact article bylines (one per line)" },
    { key: "expertise", label: "Approved areas of expertise (one per line)" },
    { key: "sports", label: "Sports covered (one per line)" },
    { key: "education", label: "Confirmed education (one per line)", person: true },
    { key: "languages", label: "Languages (one per line)", person: true },
    { key: "projects", label: "Selected projects (one per line)" },
  ];
  return (
    <section className="min-w-0 space-y-5" aria-labelledby={prefix + "-heading"}>
      <header className="space-y-2">
        <h2 id={prefix + "-heading"} className="font-display text-2xl font-semibold">
          Author profiles
        </h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Manage real author identities and approved biographies. Drafts stay private until an
          administrator publishes a saved revision. Article content and stored bylines are
          preserved.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={button}
            disabled={locked}
            onClick={() => void run((guard) => loadList(guard))}
          >
            Reload profiles
          </button>
          <button type="button" className={button} disabled={locked || !ready} onClick={newProfile}>
            New profile
          </button>
        </div>
      </header>
      {busy && <p role="status">Checking the saved profile…</p>}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm">
          {error}
        </p>
      )}
      {receipt && (
        <div className="rounded-lg border border-border p-3 text-sm">
          <p>
            Saved receipt: {receipt.action}, profile version {receipt.version}.
          </p>
          <p className="break-all text-xs text-muted-foreground">Request {receipt.requestId}</p>
          <button
            type="button"
            className={button + " mt-2"}
            disabled={locked}
            onClick={() => void run((guard) => loadProfile(receipt.id, guard))}
          >
            Read saved profile
          </button>
        </div>
      )}
      {pending && (
        <div
          className="space-y-3 rounded-lg border border-amber-500/40 p-3"
          aria-label="Pending profile operation"
        >
          <p className="text-sm">
            The result of this change is not confirmed. The same request is retained for recovery.
          </p>
          <p className="break-all text-xs text-muted-foreground">
            Request {pending.request.requestId}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() => void run(recoverPending)}
            >
              Check saved result
            </button>
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() => void run((guard) => send(pending, guard))}
            >
              Retry same request
            </button>
            {(pending.request.action === "publish" || pending.request.action === "archive") && (
              <button
                type="button"
                className={button}
                disabled={busy}
                onClick={() =>
                  void run(async (guard) => {
                    const result = await preview({
                      data: pending.request,
                      fetch: guardedFetch(guard),
                    });
                    guard();
                    setProposal(result);
                    setMessage("Approval preview is ready below.");
                  })
                }
              >
                Renew approval preview
              </button>
            )}
          </div>
        </div>
      )}
      {ready && (
        <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(12rem,1fr)_minmax(0,3fr)]">
          <aside className="min-w-0 space-y-3" aria-label="Saved author profiles">
            {items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No profiles found.</p>
            ) : (
              <ul className="space-y-2">
                {items.map(({ profile, name }) => (
                  <li key={profile.id}>
                    <button
                      type="button"
                      className={button + " w-full text-left"}
                      disabled={locked}
                      onClick={() => void run((guard) => loadProfile(profile.id, guard))}
                    >
                      <span className="block break-words">{name}</span>
                      <span className="block break-all text-xs text-muted-foreground">
                        {profile.slug}
                      </span>
                      <span className="text-xs">
                        {profile.archived
                          ? "Archived"
                          : profile.publishedRevision
                            ? "Published"
                            : "Unpublished draft"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {cursor && (
              <button
                type="button"
                className={button}
                disabled={locked}
                onClick={() => void run((guard) => loadList(guard, cursor))}
              >
                More profiles
              </button>
            )}
          </aside>
          {(creating || editor) && (
            <div className="min-w-0 space-y-4">
              {editor && (
                <div className="flex flex-wrap items-end gap-3">
                  <label className="min-w-0 text-sm" htmlFor={prefix + "-revision"}>
                    Saved revision
                    <select
                      id={prefix + "-revision"}
                      className={inputClass + " mt-1"}
                      disabled={locked}
                      value={editor.revision.revision}
                      onChange={(event) =>
                        void run((guard) =>
                          loadProfile(editor.profile.id, guard, Number(event.target.value)),
                        )
                      }
                    >
                      {editor.history.map((entry) => (
                        <option key={entry.revision} value={entry.revision}>
                          Revision {entry.revision}
                          {entry.revision === editor.profile.publishedRevision
                            ? " — approved public revision"
                            : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-xs text-muted-foreground">
                    Saving creates a new draft. Publishing applies only the selected saved revision.
                  </p>
                </div>
              )}
              <fieldset disabled={locked} className="min-w-0 space-y-4">
                <legend className="mb-3 text-lg font-medium">
                  {creating ? "New unpublished profile" : "Profile draft"}
                </legend>
                <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                  <label htmlFor={prefix + "-name"} className="text-sm">
                    Canonical name
                    <input
                      id={prefix + "-name"}
                      className={inputClass + " mt-1"}
                      value={draft.name}
                      readOnly={protectedIdentity}
                      maxLength={120}
                      onChange={(event) => change("name", event.target.value)}
                    />
                  </label>
                  <label htmlFor={prefix + "-slug"} className="text-sm">
                    Public profile slug
                    <input
                      id={prefix + "-slug"}
                      className={inputClass + " mt-1"}
                      value={slug}
                      readOnly={!creating}
                      maxLength={100}
                      onChange={(event) => {
                        setSlug(event.target.value);
                        setProposal(null);
                      }}
                    />
                  </label>
                </div>
                <label htmlFor={prefix + "-kind"} className="block text-sm">
                  Identity type
                  <select
                    id={prefix + "-kind"}
                    className={inputClass + " mt-1"}
                    value={kind}
                    disabled={!creating || locked}
                    onChange={(event) => {
                      const next = event.target.value as AuthorProfileKind;
                      setKind(next);
                      if (next === "organization")
                        setDraft((old) => ({ ...old, role: "", education: [], languages: [] }));
                      setProposal(null);
                    }}
                  >
                    <option value="person">Person</option>
                    <option value="organization">Organization</option>
                  </select>
                </label>
                {protectedIdentity && (
                  <p className="text-xs text-muted-foreground">
                    The canonical name, slug, verified bylines and existing portrait are protected.
                  </p>
                )}
                <label htmlFor={prefix + "-bio"} className="block text-sm">
                  Biography
                  <textarea
                    id={prefix + "-bio"}
                    className={inputClass + " mt-1 min-h-28"}
                    value={draft.bio}
                    maxLength={2500}
                    onChange={(event) => change("bio", event.target.value)}
                  />
                </label>
                {kind === "person" && (
                  <label htmlFor={prefix + "-role"} className="block text-sm">
                    Confirmed professional title
                    <input
                      id={prefix + "-role"}
                      className={inputClass + " mt-1"}
                      value={draft.role}
                      maxLength={120}
                      onChange={(event) => change("role", event.target.value)}
                    />
                  </label>
                )}
                <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                  {listFields
                    .filter((field) => !field.person || kind === "person")
                    .map((field) => (
                      <label
                        key={field.key}
                        htmlFor={prefix + "-" + field.key}
                        className="min-w-0 text-sm"
                      >
                        {field.label}
                        <textarea
                          id={prefix + "-" + field.key}
                          className={inputClass + " mt-1 min-h-24"}
                          value={draft[field.key].join("\n")}
                          readOnly={protectedIdentity && field.key === "aliases"}
                          onChange={(event) => change(field.key, lines(event.target.value))}
                        />
                      </label>
                    ))}
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium">
                    {kind === "person" ? "Approved portrait" : "Approved organization image"}
                  </p>
                  {selectedPortrait ? (
                    <img
                      src={selectedPortrait}
                      width={96}
                      height={96}
                      alt={
                        kind === "person"
                          ? "Selected author portrait"
                          : "Selected organization image"
                      }
                      className={
                        "h-24 w-24 border border-border object-cover " +
                        (kind === "person" ? "rounded-full" : "rounded-lg")
                      }
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No photograph selected. No substitute identity will be invented.
                    </p>
                  )}
                  {!protectedIdentity && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className={button}
                        onClick={() => {
                          setLibrary((open) => !open);
                          setProposal(null);
                        }}
                      >
                        Choose public image
                      </button>
                      <button
                        type="button"
                        className={button}
                        disabled={!draft.portraitAssetId}
                        onClick={() => {
                          change("portraitAssetId", null);
                          setSelectedPortrait(null);
                        }}
                      >
                        Remove draft image
                      </button>
                    </div>
                  )}
                </div>
                <button type="button" className={button} onClick={saveDraft}>
                  Save unpublished draft
                </button>
              </fieldset>
              {library && !locked && !protectedIdentity && (
                <MediaLibrary
                  imagesOnly
                  onSelect={(asset) => {
                    if (!current() || runtime.current.operation || pendingRef.current) return;
                    if (!["image/jpeg", "image/png", "image/webp"].includes(asset.mime)) {
                      setError(
                        "Choose a JPEG, PNG or WebP image for this profile. The draft has not changed.",
                      );
                      return;
                    }
                    setError("");
                    change("portraitAssetId", asset.id);
                    setSelectedPortrait(asset.publicUrl);
                    setLibrary(false);
                  }}
                />
              )}
              {editor && (
                <div className="space-y-3 rounded-xl border border-border p-4">
                  <h3 className="font-semibold">Approve a saved revision</h3>
                  <p className="text-sm text-muted-foreground">
                    Approval records the administrator's decision. It does not claim independent
                    credential verification or authorship of existing articles.
                  </p>
                  {dirty && (
                    <p role="status" className="text-sm">
                      Save your edits before previewing publication.
                    </p>
                  )}
                  <label htmlFor={prefix + "-approval-note"} className="block text-sm">
                    Approval note
                    <textarea
                      id={prefix + "-approval-note"}
                      className={inputClass + " mt-1"}
                      maxLength={1000}
                      value={approvalNote}
                      disabled={locked}
                      onChange={(event) => {
                        setApprovalNote(event.target.value);
                        setProposal(null);
                      }}
                    />
                  </label>
                  <label className="flex min-h-11 items-start gap-2 py-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={approved}
                      disabled={locked}
                      onChange={(event) => {
                        setApproved(event.target.checked);
                        setProposal(null);
                      }}
                    />
                    I approve the names, biography, credentials and image attribution on this saved
                    revision.
                  </label>
                  <button
                    type="button"
                    className={button}
                    disabled={locked || dirty || !approved || !approvalNote.trim()}
                    onClick={() => previewLive("publish")}
                  >
                    Preview publication
                  </button>
                  {!protectedIdentity && (
                    <details className="border-t border-border pt-3">
                      <summary className="cursor-pointer py-2 text-sm">
                        Archive this profile
                      </summary>
                      <p className="py-2 text-sm text-muted-foreground">
                        Archiving hides its public profile and future selection. Existing article
                        bylines and retained revisions are preserved.
                      </p>
                      <label htmlFor={prefix + "-archive-reason"} className="block text-sm">
                        Reason
                        <input
                          id={prefix + "-archive-reason"}
                          className={inputClass + " my-2"}
                          maxLength={500}
                          value={archiveReason}
                          disabled={locked}
                          onChange={(event) => {
                            setArchiveReason(event.target.value);
                            setProposal(null);
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        className={button}
                        disabled={locked || !archiveReason.trim()}
                        onClick={() => previewLive("archive")}
                      >
                        Preview archive
                      </button>
                    </details>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {proposal && (
        <section
          className="space-y-3 rounded-xl border border-primary/50 p-4"
          aria-label="Profile approval preview"
        >
          <h3 className="font-semibold">
            {proposal.request.action === "publish" ? "Review publication" : "Review archive"}:{" "}
            {proposal.profile.slug}
          </h3>
          <p className="text-sm">{proposal.approvalMeaning}</p>
          {proposal.revision && (
            <AuthorProfilePreviewContent
              kind={proposal.profile.kind}
              document={proposal.revision.document}
              portrait={proposal.revision.portrait}
            />
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={button}
              disabled={
                busy || Boolean(pending && pending.request.requestId !== proposal.request.requestId)
              }
              onClick={() =>
                void run((guard) =>
                  send({ request: proposal.request, token: proposal.token }, guard),
                )
              }
            >
              {proposal.request.action === "publish"
                ? "Publish approved revision"
                : "Confirm archive"}
            </button>
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() => setProposal(null)}
            >
              Close preview
            </button>
          </div>
        </section>
      )}
    </section>
  );
}
function AuthorProfilePreviewContent({
  kind,
  document,
  portrait,
}: {
  kind: AuthorProfileKind;
  document: AuthorProfileDraft;
  portrait: AuthorPortrait;
}) {
  const facts = [
    ...document.expertise,
    ...document.sports,
    ...document.education,
    ...document.languages,
    ...document.projects,
  ];
  return (
    <div className="space-y-2 rounded-lg bg-muted/30 p-3">
      {portrait.url && (
        <img
          src={portrait.url}
          width={80}
          height={80}
          alt={"Approved image for " + document.name}
          className={
            "h-20 w-20 object-cover " + (kind === "person" ? "rounded-full" : "rounded-lg")
          }
        />
      )}
      <h4 className="text-lg font-semibold">{document.name}</h4>
      {document.role && <p className="text-sm">{document.role}</p>}
      <p className="whitespace-pre-wrap break-words text-sm">{document.bio}</p>
      <p className="text-xs">Exact bylines: {document.aliases.join("; ")}</p>
      {facts.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {facts.map((fact, index) => (
            <li key={index}>{fact}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
