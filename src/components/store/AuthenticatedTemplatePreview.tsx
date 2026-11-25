import { useEffect, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { authBoot } from "@/lib/auth-boot";
import { VisualPageRenderer } from "./VisualPageRenderer";
import {
  getVisualTemplateFn,
  previewEntityTemplateFn,
} from "@/lib/store/visual-template.functions";
import { validateAssignableTemplate } from "@/lib/store/visual-template";
import type { VisualDocument } from "@/lib/store/visual-page";
import type { TemplateEntity } from "@/lib/store/visual-template-input";
import {
  matchesVisualTemplatePreview,
  visualTemplateEntityPath,
  visualTemplatePreviewMessageSchema,
  type VisualTemplatePreviewRequest,
} from "@/lib/store/visual-template-preview";

type Projection = Awaited<ReturnType<typeof previewEntityTemplateFn>>;
type PreviewState = {
  scope: string;
  status: "loading" | "ready" | "error" | "ended";
  mode: "saved" | "draft";
  source?: Projection;
};

/** Client-only staff projection. SSR and the first hydration render retain the released layout. */
export function AuthenticatedTemplatePreview({
  entity,
  request,
  fallback,
  children,
}: {
  entity: TemplateEntity;
  request: VisualTemplatePreviewRequest | null;
  fallback: ReactNode;
  children: ReactNode;
}) {
  const { user, authConfirmed, actorRevision } = useAuth();
  const actorId = user?.id ?? null;
  const read = useServerFn(getVisualTemplateFn);
  const project = useServerFn(previewEntityTemplateFn);
  const [mounted, setMounted] = useState(false);
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<PreviewState | null>(null);
  const templateId = request?.templateId,
    revision = request?.revision,
    channel = request?.channel;
  const entityKind = entity.kind,
    entitySlug = entity.slug;
  const scope = JSON.stringify([
    templateId,
    revision,
    channel,
    entityKind,
    entitySlug,
    actorId,
    actorRevision,
    authConfirmed,
    retry,
  ]);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  useEffect(() => {
    setMounted(true);
  }, []);
  useEffect(() => {
    setState(null);
    if (!templateId || !revision || !channel || !actorId || !authConfirmed) return;
    const activeRequest = { templateId, revision, channel };
    const activeEntity = { kind: entityKind, slug: entitySlug };
    const origin = window.location.origin;
    const opener: Window | null = window.opener;
    const session = crypto.randomUUID();
    let disposed = false,
      operation = 0,
      lastMessage = 0;
    const current = () => {
      const auth = authBoot.getState();
      return (
        !disposed &&
        scopeRef.current === scope &&
        auth.authConfirmed &&
        auth.user?.id === actorId &&
        auth.actorRevision === actorRevision
      );
    };
    const projectDocument = async (
      document: VisualDocument,
      mode: "saved" | "draft",
      run: number,
    ) => {
      if (!current() || run !== operation) return;
      setState({ scope, status: "loading", mode });
      try {
        const source = await project({
          data: { entity: activeEntity, document: validateAssignableTemplate(document) },
        });
        if (current() && run === operation) setState({ scope, status: "ready", mode, source });
      } catch {
        if (current() && run === operation) setState({ scope, status: "error", mode });
      }
    };
    const readSaved = async () => {
      if (!current()) return;
      const run = ++operation;
      setState({ scope, status: "loading", mode: "saved" });
      try {
        const saved = await read({ data: { id: templateId, revision } });
        if (current() && run === operation) await projectDocument(saved.document, "saved", run);
      } catch {
        if (current() && run === operation) setState({ scope, status: "error", mode: "saved" });
      }
    };
    const onMessage = (event: MessageEvent<unknown>) => {
      if (!opener || event.source !== opener || event.origin !== origin || !current()) return;
      const parsed = visualTemplatePreviewMessageSchema.safeParse(event.data);
      if (!parsed.success) return;
      const message = parsed.data;
      if (
        message.event === "ready" ||
        message.session !== session ||
        !matchesVisualTemplatePreview(message, activeRequest, activeEntity, actorId) ||
        message.sequence <= lastMessage
      )
        return;
      lastMessage = message.sequence;
      const run = ++operation;
      if (message.event === "draft") void projectDocument(message.document, "draft", run);
      else
        setState({
          scope,
          status:
            message.event === "pending" ? "loading" : message.event === "ended" ? "ended" : "error",
          mode: "draft",
        });
    };
    window.addEventListener("message", onMessage);
    // Fence immediately at the auth source, including A→B→A before React renders.
    const unsubscribe = authBoot.subscribe(() => {
      if (!current()) {
        operation++;
        setState(null);
      }
    });
    void readSaved();
    if (opener && current()) {
      try {
        opener.postMessage(
          {
            type: "ilwir-template-preview-v1",
            event: "ready",
            ...activeRequest,
            entity: activeEntity,
            actorId,
            session,
          },
          origin,
        );
      } catch {
        /* Saved preview still works when the editor window is unavailable. */
      }
    }
    return () => {
      disposed = true;
      operation++;
      window.removeEventListener("message", onMessage);
      unsubscribe();
    };
  }, [
    actorId,
    actorRevision,
    authConfirmed,
    templateId,
    revision,
    channel,
    entityKind,
    entitySlug,
    scope,
    read,
    project,
  ]);

  if (!mounted || !request) return <>{fallback}</>;
  const active = state?.scope === scope ? state : null;
  const source = active?.status === "ready" ? active.source : null;
  const text = !authConfirmed
    ? "Checking staff access…"
    : !actorId
      ? "Sign in with staff access to preview this template."
      : active?.status === "error"
        ? "Private preview unavailable. Check staff access, the template and the current public entity."
        : active?.status === "ended"
          ? "The editor preview ended. Return to the public page or reload the saved preview."
          : source
            ? active?.mode === "draft"
              ? "Private unsaved template preview. Actions are disabled."
              : "Private saved template preview. Actions are disabled."
            : "Loading private template preview…";
  return (
    <section aria-label="Private template preview" className="min-w-0 space-y-3">
      <aside className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3">
        <p role={active?.status === "error" ? "alert" : "status"} className="text-sm">
          {text}
        </p>
        <div className="flex flex-wrap gap-2">
          {authConfirmed &&
            actorId &&
            (active?.status === "error" || active?.status === "ended") && (
              <button
                type="button"
                onClick={() => setRetry((value) => value + 1)}
                className="min-h-11 rounded-lg border border-border px-3 text-sm focus-visible:outline"
              >
                Reload saved preview
              </button>
            )}
          <a
            href={visualTemplateEntityPath(entity)}
            className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-sm focus-visible:outline"
          >
            Close preview
          </a>
        </div>
      </aside>
      <div inert data-template-preview-readonly>
        {source ? (
          <VisualPageRenderer
            document={source.document}
            products={source.products}
            articles={source.articles}
            collections={source.collections}
            entityContent={children}
            showTitle={false}
            preview
          />
        ) : (
          fallback
        )}
      </div>
    </section>
  );
}
