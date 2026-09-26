import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { ProductInputFields } from "@/components/store/ProductInputFields";
import {
  OBSIDIAN_INPUT_PRESET,
  assertObsidianProductInput,
  parseProductInputDraft,
  productInputDraftSchema,
  type ProductInputDraft,
} from "@/lib/product-personalization";
import {
  getStoreProductInputDraft,
  publishStoreProductInputDraft,
  saveStoreProductInputDraft,
} from "@/lib/admin.functions";
import { inputCls } from "./-constants";

type Field = ProductInputDraft["fields"][number];
const emptyConfig: ProductInputDraft = { version: 1, enabled: false, fields: [] };

function newField(type: Field["type"], order: number): Field {
  const common = {
    id: `field_${order + 1}`, label: { en: "New field" }, order, required: false,
  };
  if (type === "choice") return {
    ...common, type, options: [
      { id: "option_1", label: { en: "Option 1" } },
      { id: "option_2", label: { en: "Option 2" } },
    ],
  };
  if (type === "digit_text") return { ...common, type, maxLength: 2, minValue: 0, maxValue: 99 };
  return {
    ...common, type, minLength: 0, maxLength: 40,
    characterSet: "ascii_printable", normalize: "none",
  };
}

export function ProductInputEditor({
  productId,
  slug,
  published,
}: {
  productId?: string;
  slug: string;
  published: unknown;
}) {
  const getDraft = useServerFn(getStoreProductInputDraft);
  const save = useServerFn(saveStoreProductInputDraft);
  const publish = useServerFn(publishStoreProductInputDraft);
  const query = useQueryClient();
  const { data: draftRow, isPending: draftLoading, error: draftError } = useQuery({
    queryKey: ["store-product-input-draft", productId],
    queryFn: () => getDraft({ data: { product_id: productId! } }),
    enabled: !!productId,
  });
  const [config, setConfig] = useState<ProductInputDraft>(emptyConfig);
  const [revision, setRevision] = useState<string | null>(null);
  const [saved, setSaved] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [newType, setNewType] = useState<Field["type"]>("text");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [publishedOverride, setPublishedOverride] = useState<{ productId: string; schema: unknown } | null>(null);
  const obsidian = slug === "ilwir-obsidian-energy";

  useEffect(() => {
    if (productId && (draftLoading || draftError)) return;
    const fromDraft = draftRow?.draft;
    const effectivePublished = publishedOverride && publishedOverride.productId === productId
      ? publishedOverride.schema : published;
    const fromPublished = effectivePublished && typeof effectivePublished === "object"
      ? (({ revision: _revision, ...rest }) => rest)(effectivePublished as Record<string, unknown>)
      : null;
    const parsed = productInputDraftSchema.safeParse(fromDraft ?? fromPublished ?? emptyConfig);
    const next = parsed.success ? parsed.data : emptyConfig;
    setConfig(next);
    setSaved(JSON.stringify(next));
    setRevision(draftRow?.revision ?? null);
    setValues({});
    setError(parsed.success ? "" : "Saved configuration is invalid; review before editing.");
  }, [productId, draftRow?.revision, draftLoading, draftError, published, publishedOverride]);

  const patch = (index: number, change: Record<string, unknown>) => {
    setConfig((current) => ({
      ...current,
      fields: current.fields.map((field, i) => i === index ? { ...field, ...change } as Field : field),
    }));
  };
  const result = productInputDraftSchema.safeParse(config);
  const preview = result.success ? result.data : null;
  const dirty = JSON.stringify(config) !== saved;

  const saveDraft = async () => {
    if (!productId || draftLoading || draftError) return;
    setBusy(true);
    setError("");
    try {
      const valid = obsidian ? assertObsidianProductInput(config) : parseProductInputDraft(config);
      const response = await save({ data: {
        product_id: productId, expected_revision: revision, draft: valid,
      } });
      setRevision(response.revision);
      setSaved(JSON.stringify(valid));
      await query.invalidateQueries({ queryKey: ["store-product-input-draft", productId] });
      toast.success("Input draft saved");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save input draft");
    } finally {
      setBusy(false);
    }
  };
  const publishDraft = async () => {
    if (!productId || !revision || dirty || draftLoading || draftError) return;
    setBusy(true);
    setError("");
    try {
      const schema = await publish({ data: { product_id: productId, expected_revision: revision } });
      setPublishedOverride({ productId, schema });
      setRevision(null);
      await Promise.all([
        query.invalidateQueries({ queryKey: ["store-product-input-draft", productId] }),
        query.invalidateQueries({ queryKey: ["admin-products"] }),
      ]);
      toast.success("Input configuration published");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to publish input draft");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4 border-t border-border pt-5 sm:col-span-2" aria-label="Customer inputs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-foreground">Customer inputs</h3>
          <p className="text-xs text-muted-foreground">Configure what shoppers supply for this product.</p>
        </div>
        {revision && <span className="text-xs text-amber-300">Unpublished draft</span>}
      </div>
      {!productId ? (
        <p className="text-sm text-muted-foreground">Save the product first to configure customer inputs.</p>
      ) : draftError ? (
        <p role="alert" className="text-sm text-red-400">Cannot load the private input draft. Retry the product editor before changing inputs.</p>
      ) : draftLoading ? (
        <p role="status" className="text-sm text-muted-foreground">Loading customer inputs...</p>
      ) : (
        <>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={config.enabled}
              onChange={(event) => setConfig({ ...config, enabled: event.target.checked })} />
            Require configured customer inputs
          </label>
          {obsidian && (
            <button type="button" onClick={() => { setConfig(OBSIDIAN_INPUT_PRESET); setValues({}); }}
              className="rounded-md border border-amber-500/40 px-3 py-2 text-xs text-amber-200">
              Load Obsidian modes
            </button>
          )}
          <div className="space-y-3">
            {config.fields.map((field, index) => {
              const previousChoices = config.fields.slice(0, index).filter((entry) => entry.type === "choice");
              return (
                <div key={`${index}-${field.id}`} className="space-y-3 rounded-md border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-sm text-foreground">{field.label.en || field.id}</strong>
                    {!obsidian && <button type="button" aria-label={`Remove ${field.id}`} title={`Remove ${field.id}`}
                      onClick={() => setConfig((current) => ({
                        ...current, fields: current.fields.filter((_, i) => i !== index),
                      }))} className="rounded-md p-2 text-muted-foreground hover:text-red-300">
                      <Trash2 size={16} />
                    </button>}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {!obsidian && <label className="text-xs text-muted-foreground">Stable ID
                      <input value={field.id} onChange={(event) => patch(index, { id: event.target.value })}
                        className={inputCls} />
                    </label>}
                    {!obsidian && <label className="text-xs text-muted-foreground">Type
                      <input value={field.type} readOnly className={inputCls} />
                    </label>}
                    <label className="text-xs text-muted-foreground">Label (English)
                      <input value={field.label.en}
                        onChange={(event) => patch(index, { label: { ...field.label, en: event.target.value } })}
                        className={inputCls} />
                    </label>
                    <label className="text-xs text-muted-foreground">Label (Arabic, optional)
                      <input value={field.label.ar ?? ""}
                        onChange={(event) => patch(index, { label: { ...field.label, ar: event.target.value || undefined } })}
                        className={inputCls} />
                    </label>
                    <label className="text-xs text-muted-foreground">Help (English)
                      <input value={field.help?.en ?? ""}
                        onChange={(event) => patch(index, { help: event.target.value
                          ? { ...field.help, en: event.target.value } : undefined })}
                        className={inputCls} />
                    </label>
                    {!obsidian && <label className="text-xs text-muted-foreground">Display order
                      <input type="number" min={0} max={99} value={field.order}
                        onChange={(event) => patch(index, { order: Number(event.target.value) })}
                        className={inputCls} />
                    </label>}
                  </div>
                  {!obsidian && <label className="flex items-center gap-2 text-xs text-foreground">
                    <input type="checkbox" checked={field.required}
                      onChange={(event) => patch(index, { required: event.target.checked })} />
                    Required when shown
                  </label>}
                  {!obsidian && previousChoices.length > 0 && (
                    <div className="space-y-2">
                      <label className="block text-xs text-muted-foreground">Show when
                        <select value={field.when?.fieldId ?? ""} className={inputCls}
                          onChange={(event) => patch(index, { when: event.target.value
                            ? { fieldId: event.target.value, values: [] } : undefined })}>
                          <option value="">Always</option>
                          {previousChoices.map((choice) => (
                            <option key={choice.id} value={choice.id}>{choice.label.en}</option>
                          ))}
                        </select>
                      </label>
                      {field.when && previousChoices.filter((choice) => choice.id === field.when?.fieldId)
                        .flatMap((choice) => choice.type === "choice" ? choice.options : [])
                        .map((option) => (
                          <label key={option.id} className="mr-3 inline-flex items-center gap-1 text-xs text-foreground">
                            <input type="checkbox" checked={field.when?.values.includes(option.id) ?? false}
                              onChange={(event) => patch(index, { when: {
                                ...field.when,
                                values: event.target.checked
                                  ? [...(field.when?.values ?? []), option.id]
                                  : (field.when?.values ?? []).filter((value) => value !== option.id),
                              } })} />{option.label.en}
                          </label>
                        ))}
                    </div>
                  )}
                  {field.type === "choice" && (
                    <div className="space-y-2">
                      <span className="text-xs text-muted-foreground">Choices</span>
                      {field.options.map((option, optionIndex) => (
                        <div key={optionIndex} className="flex flex-wrap gap-2">
                          {!obsidian && <input aria-label={`Choice ${optionIndex + 1} ID`} value={option.id}
                            onChange={(event) => patch(index, { options: field.options.map((item, i) =>
                              i === optionIndex ? { ...item, id: event.target.value } : item) })}
                            className={`${inputCls} min-w-24 flex-1`} />}
                          <input aria-label={`Choice ${optionIndex + 1} label`} value={option.label.en}
                            onChange={(event) => patch(index, { options: field.options.map((item, i) =>
                              i === optionIndex ? { ...item, label: { ...item.label, en: event.target.value } } : item) })}
                            className={`${inputCls} min-w-24 flex-1`} />
                          {!obsidian && <button type="button" title="Remove choice" aria-label={`Remove choice ${optionIndex + 1}`}
                            onClick={() => patch(index, { options: field.options.filter((_, i) => i !== optionIndex) })}
                            className="rounded-md p-2 text-muted-foreground"><Trash2 size={16} /></button>}
                        </div>
                      ))}
                      {!obsidian && <button type="button" disabled={field.options.length >= 8}
                        onClick={() => patch(index, { options: [...field.options, {
                          id: `option_${field.options.length + 1}`, label: { en: "New option" },
                        }] })} className="inline-flex items-center gap-1 text-xs text-emerald-300">
                        <Plus size={14} /> Choice
                      </button>}
                    </div>
                  )}
                  {field.type === "text" && !obsidian && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-xs text-muted-foreground">Character set
                        <select value={field.characterSet} className={inputCls}
                          onChange={(event) => patch(index, { characterSet: event.target.value })}>
                          <option value="ascii_printable">Plain English text</option>
                          <option value="ascii_print_name">Printed name</option>
                        </select>
                      </label>
                      <label className="text-xs text-muted-foreground">Case
                        <select value={field.normalize} className={inputCls}
                          onChange={(event) => patch(index, { normalize: event.target.value })}>
                          <option value="none">As entered</option><option value="uppercase">Uppercase</option>
                        </select>
                      </label>
                      <label className="text-xs text-muted-foreground">Minimum characters
                        <input type="number" min={0} max={80} value={field.minLength}
                          onChange={(event) => patch(index, { minLength: Number(event.target.value) })}
                          className={inputCls} />
                      </label>
                      <label className="text-xs text-muted-foreground">Maximum characters
                        <input type="number" min={1} max={80} value={field.maxLength}
                          onChange={(event) => patch(index, { maxLength: Number(event.target.value) })}
                          className={inputCls} />
                      </label>
                    </div>
                  )}
                  {field.type === "digit_text" && !obsidian && (
                    <div className="grid gap-3 sm:grid-cols-3">
                      {(["maxLength", "minValue", "maxValue"] as const).map((key) => (
                        <label key={key} className="text-xs text-muted-foreground">{key}
                          <input type="number" min={0} value={field[key]}
                            onChange={(event) => patch(index, { [key]: Number(event.target.value) })}
                            className={inputCls} />
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {!obsidian && (
            <div className="flex items-center gap-2">
              <select aria-label="New input type" value={newType}
                onChange={(event) => setNewType(event.target.value as Field["type"])} className={inputCls}>
                <option value="text">Text</option><option value="digit_text">Digit text</option>
                <option value="choice">Choice</option>
              </select>
              <button type="button" disabled={config.fields.length >= 8}
                onClick={() => setConfig((current) => ({ ...current,
                  fields: [...current.fields, newField(newType, current.fields.length)],
                }))} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-md border border-emerald-500/40 px-3 text-sm text-emerald-300">
                <Plus size={16} /> Add field
              </button>
            </div>
          )}
          {!result.success && config.enabled && (
            <p role="alert" className="text-xs text-red-400">
              {result.error.issues[0]?.message ?? "Check the input configuration"}
            </p>
          )}
          {preview?.enabled && (
            <div className="space-y-3 border-t border-border pt-4">
              <h4 className="text-sm font-semibold text-foreground">Customer preview</h4>
              <ProductInputFields config={preview} values={values} onChange={setValues} />
            </div>
          )}
          {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={saveDraft} disabled={busy || !result.success || !dirty}
              className="min-h-11 rounded-md bg-emerald-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
              Save input draft
            </button>
            <button type="button" onClick={publishDraft} disabled={busy || !revision || dirty}
              className="min-h-11 rounded-md border border-amber-500/50 px-4 text-sm font-semibold text-amber-200 disabled:opacity-50">
              Publish inputs
            </button>
          </div>
        </>
      )}
    </section>
  );
}
