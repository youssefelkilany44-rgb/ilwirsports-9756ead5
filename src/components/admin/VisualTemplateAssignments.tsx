import { useState, useRef, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import type { VisualDocument } from "@/lib/store/visual-page";
import {
  templateAssignmentSchema,
  templateEntityKinds,
  type TemplateAssignment,
} from "@/lib/store/visual-template-input";
import { assignEntityTemplate } from "@/lib/store/visual-template";
import {
  listVisualTemplatesFn,
  getVisualTemplateFn,
  previewEntityTemplateFn,
  resolveTemplateEntityFn,
} from "@/lib/store/visual-template.functions";
import { VisualPageRenderer } from "@/components/store/VisualPageRenderer";
const input =
  "min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-sm";
const button =
  "inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-3 py-2 text-sm hover:border-emerald-500 disabled:opacity-40 focus-visible:outline";
export function VisualTemplateAssignments({
  document,
  onChange,
  disabled = false,
}: {
  document: VisualDocument;
  onChange: (document: VisualDocument) => void;
  disabled?: boolean;
}) {
  const list = useServerFn(listVisualTemplatesFn),
    read = useServerFn(getVisualTemplateFn),
    preview = useServerFn(previewEntityTemplateFn),
    resolveEntity = useServerFn(resolveTemplateEntityFn);
  const [search, setSearch] = useState(""),
    [offset, setOffset] = useState(0);
  const [kind, setKind] = useState<TemplateAssignment["kind"]>("product"),
    [slug, setSlug] = useState("");
  const [templateId, setTemplateId] = useState(""),
    [revision, setRevision] = useState(1);
  const [selected, setSelected] = useState<TemplateAssignment | null>(null);
  const [saving, setSaving] = useState(false);
  const operation = useRef(0),
    latest = useRef(document);
  latest.current = document;
  useEffect(
    () => () => {
      operation.current++;
    },
    [],
  );
  const library = useQuery({
    queryKey: ["visual-template-library", search, offset],
    queryFn: () => list({ data: { offset, search } }),
    staleTime: 0,
  });
  const layout = useQuery({
    queryKey: ["visual-assigned-template-preview", selected],
    queryFn: async () => {
      const pin = selected!;
      const source = await read({ data: { id: pin.templateId, revision: pin.templateRevision } });
      return preview({
        data: {
          entity: { kind: pin.kind, slug: pin.slug },
          entityId: pin.entityId,
          document: source.document,
        },
      });
    },
    enabled: selected !== null,
    retry: false,
    staleTime: 0,
  });
  async function assign() {
    const epoch = ++operation.current,
      snapshot = document;
    try {
      setSaving(true);
      const entity = await resolveEntity({ data: { kind, slug } });
      const pin = templateAssignmentSchema.parse({
        ...entity,
        templateId,
        templateRevision: revision,
      });
      await read({ data: { id: pin.templateId, revision: pin.templateRevision } });
      if (operation.current !== epoch) return;
      if (latest.current !== snapshot)
        throw new Error(
          "The draft changed while checking the template. Review the current draft and try again.",
        );
      onChange(assignEntityTemplate(snapshot, pin));
      setSelected(pin);
      toast.success(
        "Assignment added to this draft. Save and publish the assignment revision to make it live.",
      );
    } catch (error) {
      if (operation.current === epoch)
        toast.error(error instanceof Error ? error.message : "Template is unavailable.");
    } finally {
      if (operation.current === epoch) setSaving(false);
    }
  }
  const rows = document.templateAssignments ?? [];
  return (
    <section className="min-w-0 space-y-4">
      <header className="space-y-1">
        <h3 className="font-semibold">Reusable template assignments</h3>
        <p className="text-sm text-muted-foreground">
          Each assignment pins an exact entity identity and saved template revision. Editing a
          template does not change its live assignments. Existing entity content and controls remain
          in the entity content section.
        </p>
        <p className="text-xs text-muted-foreground">
          Save this assignment draft, then publish or schedule it using the controls above.
          Unpublish and historical rollback restore the previous released mapping. Homepage and app
          chrome are excluded.
        </p>
      </header>
      <fieldset
        disabled={disabled || saving}
        className="grid min-w-0 gap-3 rounded-xl border border-border p-3 sm:grid-cols-2"
      >
        <legend className="px-1 font-medium">Add or replace an assignment</legend>
        <label className="block text-xs">
          Entity type
          <select
            className={input}
            value={kind}
            onChange={(event) => setKind(event.target.value as TemplateAssignment["kind"])}
          >
            {templateEntityKinds.map((value) => (
              <option key={value} value={value}>
                {value.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs">
          Entity slug
          <input
            className={input}
            value={slug}
            maxLength={100}
            onChange={(event) => setSlug(event.target.value.toLowerCase())}
          />
        </label>
        <label className="block text-xs">
          Find template by slug
          <input
            className={input}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
              setOffset(0);
            }}
          />
        </label>
        <label className="block text-xs">
          Saved template
          <select
            className={input}
            value={templateId}
            onChange={(event) => {
              const id = event.target.value;
              setTemplateId(id);
              setRevision(library.data?.items.find((row) => row.id === id)?.draft_revision ?? 1);
            }}
          >
            <option value="">Choose a template</option>
            {library.data?.items.map((row) => (
              <option key={row.id} value={row.id}>
                {row.slug} · latest saved r{row.draft_revision}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs">
          Exact saved revision
          <input
            type="number"
            min={1}
            max={2147483647}
            className={input}
            value={revision}
            onChange={(event) => setRevision(Number(event.target.value))}
          />
        </label>
        <div className="flex flex-wrap items-end gap-2">
          <button
            type="button"
            className={button}
            disabled={
              !templateId ||
              !slug ||
              (rows.length >= 100 && !rows.some((row) => row.kind === kind && row.slug === slug))
            }
            onClick={() => void assign()}
          >
            Use this revision
          </button>
          <button
            type="button"
            className={button}
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - 50))}
          >
            Previous templates
          </button>
          <button
            type="button"
            className={button}
            disabled={library.data?.nextOffset == null}
            onClick={() => setOffset(library.data!.nextOffset!)}
          >
            Next templates
          </button>
        </div>
        {kind === "public_page" && (
          <p className="text-xs sm:col-span-2">
            Supported public pages: privacy, terms, shipping-returns and guidelines.
          </p>
        )}
        {library.isLoading && (
          <p role="status" className="text-sm">
            Loading saved templates…
          </p>
        )}
        {library.isError && (
          <p role="alert" className="text-sm text-rose-300">
            Templates could not be loaded. Check your access and retry.
          </p>
        )}
        {library.data?.items.length === 0 && (
          <p className="text-sm">
            No saved templates match. Create a template in the page library first.
          </p>
        )}
      </fieldset>
      <div className="space-y-2" aria-label="Draft template assignments">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No assignments. Entities use their existing layouts.
          </p>
        ) : (
          rows.map((row) => (
            <div
              key={row.kind + ":" + row.slug}
              className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-border pb-2"
            >
              <p className="min-w-0 break-all text-sm">
                {row.kind.replaceAll("_", " ")} / {row.slug}
                <span className="block text-xs text-muted-foreground">
                  Template {row.templateId} · revision {row.templateRevision}
                </span>
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={button} onClick={() => setSelected(row)}>
                  Preview layout
                </button>
                <button
                  type="button"
                  className={button}
                  disabled={disabled || saving}
                  onClick={() => {
                    onChange({
                      ...document,
                      templateAssignments: rows.filter((item) => item !== row),
                    });
                    if (selected?.kind === row.kind && selected.slug === row.slug)
                      setSelected(null);
                  }}
                >
                  Remove from draft
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      {selected && (
        <section className="min-w-0 space-y-2 rounded-xl border border-border p-3">
          <h4 className="font-semibold">Layout preview for {selected.slug}</h4>
          <p className="text-xs text-muted-foreground">
            Uses the pinned revision and public dynamic sources. Entity controls are represented by
            their reserved section; complete entity workflows need the published page.
          </p>
          {layout.isFetching ? (
            <p role="status" className="text-sm">
              Checking the entity and loading its template…
            </p>
          ) : layout.isError ? (
            <p role="alert" className="text-sm text-rose-300">
              Preview unavailable. The entity must be public and the saved template revision must
              remain available.
            </p>
          ) : layout.data ? (
            <VisualPageRenderer {...layout.data} preview showTitle={false} />
          ) : null}
        </section>
      )}
    </section>
  );
}
