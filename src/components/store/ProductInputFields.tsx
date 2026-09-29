import { normalizePrintApostrophes, uppercaseAsciiLetters, type ProductInputDraft } from "@/lib/product-personalization";

export function ProductInputFields({
  config,
  values,
  onChange,
  errors = {},
  locale = "en",
}: {
  config: ProductInputDraft;
  values: Record<string, string>;
  onChange: (values: Record<string, string>) => void;
  errors?: Record<string, string>;
  locale?: "en" | "ar";
}) {
  if (!config.enabled) return null;
  const sorted = [...config.fields].sort((a, b) => a.order - b.order);
  const active = (field: ProductInputDraft["fields"][number], next: Record<string, string>) =>
    !field.when || field.when.values.includes(next[field.when.fieldId]);
  const update = (id: string, value: string) => {
    const next = { ...values, [id]: value };
    for (const field of sorted) {
      if (!active(field, next)) delete next[field.id];
    }
    onChange(next);
  };

  return (
    <div className="space-y-4">
      {sorted.filter((field) => active(field, values)).map((field) => {
        const label = field.label[locale] ?? field.label.en;
        const help = field.help?.[locale] ?? field.help?.en;
        const inputId = `product-input-${field.id}`;
        const helpId = `${inputId}-help`;
        const errorId = `${inputId}-error`;
        return (
          <div key={field.id} className="space-y-1.5">
            <label htmlFor={inputId} className="block text-sm font-medium text-foreground">
              {label}{field.required ? " *" : ""}
            </label>
            {field.type === "choice" ? (
              <select
                id={inputId}
                value={values[field.id] ?? ""}
                onChange={(event) => update(field.id, event.target.value)}
                aria-invalid={!!errors[field.id]}
                aria-describedby={[help && helpId, errors[field.id] && errorId].filter(Boolean).join(" ") || undefined}
                className="min-h-11 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
              >
                <option value="">Select {label.toLowerCase()}</option>
                {field.options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label[locale] ?? option.label.en}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={inputId}
                type="text"
                inputMode={field.type === "digit_text" ? "numeric" : "text"}
                autoComplete="off"
                {...(field.type === "digit_text" ? { pattern: "[0-9]*" } : {})}
                {...(field.type === "text" && field.characterSet === "ascii_print_name"
                  ? { autoCorrect: "off", autoCapitalize: "characters", spellCheck: false } : {})}
                value={values[field.id] ?? ""}
                onChange={(event) => {
                  const raw = field.type === "text" && field.characterSet === "ascii_print_name"
                    ? normalizePrintApostrophes(event.target.value) : event.target.value;
                  update(field.id, field.type === "text" && field.normalize === "uppercase"
                    ? uppercaseAsciiLetters(raw) : raw);
                }}
                aria-invalid={!!errors[field.id] || (values[field.id] ?? "").length > field.maxLength}
                aria-describedby={[help && helpId, errors[field.id] && errorId].filter(Boolean).join(" ") || undefined}
                className="min-h-11 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
              />
            )}
            <div className="flex items-start justify-between gap-3 text-xs text-muted-foreground">
              <span id={helpId}>{help}</span>
              {field.type === "text" && <span aria-live="polite"
                className={(values[field.id] ?? "").length > field.maxLength ? "text-red-400" : ""}>
                {(values[field.id] ?? "").length}/{field.maxLength}</span>}
            </div>
            {field.type !== "choice" && !errors[field.id] && (values[field.id] ?? "").length > field.maxLength && (
              <p role="alert" className="text-xs text-red-400">
                {field.type === "digit_text" ? `${field.maxLength} digits max.` : `${field.maxLength} characters max.`}
                {" "}Remove {(values[field.id] ?? "").length - field.maxLength}.
              </p>
            )}
            {errors[field.id] && <p id={errorId} role="alert" className="text-xs text-red-400">{errors[field.id]}</p>}
          </div>
        );
      })}
    </div>
  );
}
