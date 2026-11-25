import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { authBoot } from "@/lib/auth-boot";
import { validateAssignableTemplate } from "@/lib/store/visual-template";
import type { VisualDocument } from "@/lib/store/visual-page";
import {
  templateEntityKinds,
  templateEntitySchema,
  publicTemplatePages,
  type TemplateEntity,
} from "@/lib/store/visual-template-input";
import {
  buildVisualTemplatePreviewUrl,
  matchesVisualTemplatePreview,
  visualTemplatePreviewMessageSchema,
  type VisualTemplatePreviewMessage,
  type VisualTemplatePreviewRequest,
} from "@/lib/store/visual-template-preview";

type PreviewSession = {
  child: Window;
  origin: string;
  request: VisualTemplatePreviewRequest;
  entity: TemplateEntity;
  actorId: string;
  actorRevision: number;
  handshake: string | null;
  sequence: number;
};
function sameActor(session: PreviewSession) {
  const auth = authBoot.getState();
  return (
    auth.authConfirmed &&
    auth.user?.id === session.actorId &&
    auth.actorRevision === session.actorRevision
  );
}
function post(
  session: PreviewSession,
  payload:
    | { event: "draft"; document: VisualDocument }
    | { event: "pending" | "unavailable" | "ended" },
) {
  if (!session.handshake || session.child.closed) return;
  const message: VisualTemplatePreviewMessage = {
    type: "ilwir-template-preview-v1",
    ...session.request,
    entity: session.entity,
    actorId: session.actorId,
    session: session.handshake,
    sequence: ++session.sequence,
    ...payload,
  };
  try {
    session.child.postMessage(message, session.origin);
  } catch {
    /* The user may close the tab. */
  }
}
const labels: Record<TemplateEntity["kind"], string> = {
  product: "Physical product",
  digital_product: "Digital product",
  collection: "Collection",
  article: "Article",
  landing: "Landing or visual page",
  public_page: "Public policy page",
};
const input =
  "min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-sm";

export function VisualTemplatePreviewControls({
  templateId,
  revision,
  document,
  disabled = false,
}: {
  templateId: string;
  revision: number;
  document: VisualDocument;
  disabled?: boolean;
}) {
  const { user, authConfirmed, actorRevision } = useAuth();
  const [kind, setKind] = useState<TemplateEntity["kind"]>("product");
  const [slug, setSlug] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(false);
  const id = useId();
  const sessionRef = useRef<PreviewSession | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const docRef = useRef(document);
  docRef.current = document;
  const contextRef = useRef({ templateId, revision });
  contextRef.current = { templateId, revision };
  const stop = useCallback(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
    const session = sessionRef.current;
    sessionRef.current = null;
    if (session) post(session, { event: "ended" });
  }, []);
  const current = useCallback(
    (session: PreviewSession) =>
      sessionRef.current === session &&
      sameActor(session) &&
      !session.child.closed &&
      contextRef.current.templateId === session.request.templateId &&
      contextRef.current.revision === session.request.revision,
    [],
  );
  const queueDraft = useCallback(
    (session: PreviewSession) => {
      if (!current(session)) {
        stop();
        return;
      }
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      post(session, { event: "pending" });
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (!current(session)) {
          stop();
          return;
        }
        try {
          const draft = validateAssignableTemplate(docRef.current);
          post(session, { event: "draft", document: draft });
          setError(false);
          setNotice("The preview follows this unsaved draft while the editor stays open.");
        } catch {
          post(session, { event: "unavailable" });
          setError(true);
          setNotice(
            "Fix the template settings and keep one visible entity content section to refresh the preview.",
          );
        }
      }, 250);
    },
    [current, stop],
  );

  useEffect(() => {
    const listener = (event: MessageEvent<unknown>) => {
      const session = sessionRef.current;
      if (
        !session ||
        !current(session) ||
        event.source !== session.child ||
        event.origin !== session.origin
      )
        return;
      const parsed = visualTemplatePreviewMessageSchema.safeParse(event.data);
      if (
        !parsed.success ||
        parsed.data.event !== "ready" ||
        !matchesVisualTemplatePreview(parsed.data, session.request, session.entity, session.actorId)
      )
        return;
      session.handshake = parsed.data.session;
      queueDraft(session);
    };
    window.addEventListener("message", listener);
    const unsubscribe = authBoot.subscribe(() => {
      const session = sessionRef.current;
      if (session && !sameActor(session)) {
        stop();
        setError(true);
        setNotice("The preview ended after the signed-in account changed.");
      }
    });
    return () => {
      window.removeEventListener("message", listener);
      unsubscribe();
      stop();
    };
  }, [current, queueDraft, stop]);
  useEffect(() => () => stop(), [templateId, revision, stop]);
  useEffect(() => {
    const session = sessionRef.current;
    if (session?.handshake) queueDraft(session);
  }, [document, queueDraft]);

  const open = () => {
    setError(false);
    setNotice("");
    try {
      const auth = authBoot.getState();
      if (
        !authConfirmed ||
        !user ||
        !auth.authConfirmed ||
        auth.user?.id !== user.id ||
        auth.actorRevision !== actorRevision
      )
        throw new Error("access");
      const entity = templateEntitySchema.parse({ kind, slug: slug.trim() });
      validateAssignableTemplate(document);
      const request = { templateId, revision, channel: crypto.randomUUID() };
      const origin = window.location.origin;
      const url = buildVisualTemplatePreviewUrl(entity, request, origin);
      stop();
      // Keep only this explicitly opened same-origin window for the authenticated handshake.
      const child = window.open(url, "_blank");
      if (!child) {
        setError(true);
        setNotice("Allow this site's preview tab, then try again.");
        return;
      }
      sessionRef.current = {
        child,
        origin,
        request,
        entity,
        actorId: user.id,
        actorRevision,
        handshake: null,
        sequence: 0,
      };
      setNotice(
        "Preview opened. Staff access and current entity availability are checked in that tab.",
      );
    } catch {
      setError(true);
      setNotice(
        "Choose a valid public entity and a saved template with one visible entity content section.",
      );
    }
  };
  return (
    <fieldset className="min-w-0 space-y-3 rounded-xl border border-border p-3" disabled={disabled}>
      <legend className="px-1 text-sm font-semibold">Preview with existing content</legend>
      <p className="text-xs text-muted-foreground">
        Open a private, read-only preview of the real page in a new tab. Unsaved edits stay private.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label htmlFor={id + "-kind"} className="block text-xs">
          Entity type
          <select
            id={id + "-kind"}
            className={input}
            value={kind}
            onChange={(event) => {
              const next = event.target.value as TemplateEntity["kind"];
              setKind(next);
              if (next === "public_page") setSlug(publicTemplatePages[0]);
            }}
          >
            {templateEntityKinds.map((value) => (
              <option key={value} value={value}>
                {labels[value]}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor={id + "-slug"} className="block text-xs">
          Public page slug
          {kind === "public_page" ? (
            <select
              id={id + "-slug"}
              className={input}
              value={slug}
              onChange={(event) => setSlug(event.target.value)}
            >
              {publicTemplatePages.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          ) : (
            <input
              id={id + "-slug"}
              className={input}
              value={slug}
              placeholder="existing-public-slug"
              onChange={(event) => setSlug(event.target.value)}
            />
          )}
        </label>
      </div>
      <button
        type="button"
        disabled={disabled || !authConfirmed || !user || !slug.trim()}
        onClick={open}
        className="min-h-11 rounded-lg border border-border px-3 py-2 text-sm hover:border-emerald-500 disabled:opacity-40 focus-visible:outline"
      >
        Open page preview
      </button>
      {notice && (
        <p role={error ? "alert" : "status"} className="text-xs">
          {notice}
        </p>
      )}
    </fieldset>
  );
}
