import { normalizePrintedNameInput, type PublishedProductInput } from "@/lib/product-personalization";
import { Shirt } from "lucide-react";
import { ProductInputFields } from "./ProductInputFields";
import { SAME_PRINT_NOTICE } from "./kit-summary";

export const PRINTED_NAME_MAX = 12;
export const PLAYER_NUMBER_MAX_DIGITS = 2;

type Props = {
  config: PublishedProductInput;
  values: Record<string, string>;
  onChange: (values: Record<string, string>) => void;
  imageUrl: string | null;
  packageLabel: string;
  sizeLabel: string;
  quantity: number;
  priceLabel: string;
  ready: boolean;
  complete: boolean;
  obsidian: boolean;
  quoteError?: string | null;
  onRetryQuote?: () => void;
  onEditingChange?: (editing: boolean) => void;
};

export function printedNameError(name: string): string | null {
  if (!name) return null;
  if (name.length > PRINTED_NAME_MAX) {
    return `${PRINTED_NAME_MAX} characters max. Remove ${name.length - PRINTED_NAME_MAX}.`;
  }
  if (!/^[A-Z '-]+$/.test(name) || !/[A-Z]/.test(name)) return "A-Z, spaces, hyphens and apostrophes only";
  return null;
}

export function playerNumberError(number: string): string | null {
  if (!number) return null;
  if (number.length > PLAYER_NUMBER_MAX_DIGITS) return `${PLAYER_NUMBER_MAX_DIGITS} digits max. Use 0 to 99.`;
  if (!/^[0-9]{1,2}$/.test(number)) return "Use English digits from 0 to 99";
  return null;
}

export function ProductPersonalization({ config, values, onChange, imageUrl,
  packageLabel, sizeLabel, quantity, priceLabel, ready, complete, obsidian,
  quoteError = null, onRetryQuote, onEditingChange }: Props) {
  if (!config.enabled) return null;
  const modeField = config.fields.find((field) => field.id === "personalization_mode");
  const mode = values.personalization_mode ?? "";
  const name = values.printed_name ?? "";
  const number = values.player_number ?? "";
  const needsName = mode === "name_number";
  const needsNumber = mode === "number_only" || needsName;
  const nameError = printedNameError(name);
  const numberError = playerNumberError(number);
  const modeLabel = modeField?.type === "choice"
    ? modeField.options.find((option) => option.id === mode)?.label.en : null;
  const personalized = obsidian ? !!mode && mode !== "standard"
    : Object.keys(values).length > 0;

  const selectMode = (id: string) => onChange({
    personalization_mode: id,
    ...(id !== "standard" && number ? { player_number: number } : {}),
    ...(id === "name_number" && name ? { printed_name: name } : {}),
  });

  const priceCell = ready ? priceLabel
    : obsidian && !mode ? <span className="font-normal text-mist">Choose a printing option</span>
    : !complete ? <span className="font-normal text-mist">Complete your kit details</span>
    : quoteError ? (
      <span role="alert" className="inline-flex flex-wrap items-center justify-end gap-x-2 font-normal text-rose-300">
        <span>{quoteError}</span>
        {onRetryQuote && (
          <button type="button" onClick={onRetryQuote}
            className="min-h-11 cursor-pointer font-semibold text-gold underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">
            Retry
          </button>
        )}
      </span>
    )
    : "Checking price";

  return (
    <section id="kit-personalization" aria-label="Kit personalization" className="mt-7 border-t border-gold/25 pt-6"
      onFocusCapture={(event) => { if (event.target instanceof HTMLInputElement) onEditingChange?.(true); }}
      onBlurCapture={(event) => { if (event.target instanceof HTMLInputElement) onEditingChange?.(false); }}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-lg font-semibold text-pearl">Make it yours</h2>
        <span className="text-[11px] font-semibold uppercase text-emerald-300">Included</span>
      </div>
      {obsidian && modeField?.type === "choice" ? (
        <div>
          <div role="group" aria-label="Personalization mode" className="grid grid-cols-3 gap-1 rounded-md border border-border bg-card p-1">
            {modeField.options.map((option) => (
              <button key={option.id} type="button" aria-pressed={mode === option.id}
                onClick={() => selectMode(option.id)}
                className={`min-h-12 rounded text-center text-[11px] font-semibold leading-snug transition-colors sm:text-xs ${mode === option.id
                  ? "bg-gold text-onyx" : "text-mist hover:bg-white/5 hover:text-pearl"}`}>
                {option.label.en}
              </button>
            ))}
          </div>
          {needsName && (
            <div className="mt-4">
              <label htmlFor="kit-printed-name" className="mb-1.5 block text-xs font-semibold text-pearl">Printed name</label>
              <input id="kit-printed-name" type="text" autoComplete="off"
                autoCorrect="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="done"
                value={name} aria-invalid={!!nameError} aria-describedby="kit-name-help"
                onChange={(event) =>
                  onChange({ ...values, printed_name: normalizePrintedNameInput(event.target.value) })}
                className={`min-h-12 w-full rounded-md border bg-card px-3 text-sm font-semibold uppercase text-pearl outline-none focus:border-gold ${nameError ? "border-rose-400/70" : "border-border"}`} />
              <div id="kit-name-help" className="mt-1 flex justify-between gap-3 text-[11px] text-mist">
                {nameError
                  ? <span role="alert" className="text-rose-300">{nameError}</span>
                  : <span>Printed in uppercase</span>}
                <span className={`shrink-0 tabular-nums ${name.length > PRINTED_NAME_MAX ? "text-rose-300" : ""}`}>
                  {name.length}/{PRINTED_NAME_MAX}
                </span>
              </div>
            </div>
          )}
          {needsNumber && (
            <div className="mt-4">
              <label htmlFor="kit-player-number" className="mb-1.5 block text-xs font-semibold text-pearl">Player number</label>
              <input id="kit-player-number" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off"
                autoCorrect="off" enterKeyHint="done"
                value={number} aria-invalid={!!numberError} aria-describedby="kit-number-help"
                onChange={(event) => onChange({ ...values, player_number: event.target.value })}
                className={`min-h-12 w-full rounded-md border bg-card px-3 text-sm font-semibold text-pearl outline-none focus:border-gold ${numberError ? "border-rose-400/70" : "border-border"}`} />
              <p id="kit-number-help" className={`mt-1 text-[11px] ${numberError ? "text-rose-300" : "text-mist"}`}
                role={numberError ? "alert" : undefined}>
                {numberError ?? "07 stays 07"}
              </p>
            </div>
          )}
        </div>
      ) : (
        <ProductInputFields config={config} values={values} onChange={onChange} />
      )}

      {obsidian && mode && mode !== "standard" && (
        <div className="mt-5 grid grid-cols-2 gap-3">
          {imageUrl && (
            <figure className="relative aspect-[4/3] min-w-0 overflow-hidden rounded-md border border-border bg-onyx">
              <img
                src={imageUrl}
                alt="Reference product image"
                className="h-full w-full object-contain p-2"
              />
              <figcaption className="absolute inset-x-0 bottom-0 bg-black/75 px-2 py-1.5 text-center text-[9px] font-semibold uppercase text-mist">
                Product reference
              </figcaption>
            </figure>
          )}
          <div
            aria-label="Illustrative print placement"
            className={`relative grid aspect-[4/3] min-w-0 place-items-center overflow-hidden rounded-md border border-gold/25 bg-onyx ${!imageUrl ? "col-span-2" : ""}`}
          >
            <Shirt
              aria-hidden="true"
              className="absolute h-[88%] w-[88%] text-emerald-300/45"
              strokeWidth={1.15}
            />
            <div
              className="relative z-10 mt-1 flex max-w-[85%] flex-col items-center text-center"
              aria-live="polite"
            >
              {needsName && (
                <span className="max-w-full break-words font-display text-xs font-bold uppercase text-gold sm:text-sm">
                  {name || "NAME"}
                </span>
              )}
              <span className="font-display text-3xl font-bold tabular-nums text-pearl sm:text-4xl">
                {number || "00"}
              </span>
            </div>
            <span className="absolute inset-x-1 bottom-2 text-center text-[8px] font-semibold uppercase leading-tight text-mist sm:text-[9px]">
              Illustrative print placement
            </span>
          </div>
        </div>
      )}

      <div className="mt-5 border-t border-border pt-4" aria-live="polite">
        <h3 className="text-[11px] font-bold uppercase text-gold">{obsidian ? "Your kit" : "Your selection"}</h3>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 text-xs">
          <dt className="text-mist">Package</dt><dd className="text-right text-pearl">{packageLabel}</dd>
          <dt className="text-mist">Size</dt><dd className="text-right text-pearl">{sizeLabel}</dd>
          {obsidian ? <>
            <dt className="text-mist">Printing</dt><dd className="text-right text-pearl">{modeLabel ?? "Choose a mode"}</dd>
            {needsName && <><dt className="text-mist">Name</dt><dd className="break-all text-right text-pearl">{name || "Not set"}</dd></>}
            {needsNumber && <><dt className="text-mist">Number</dt><dd className="text-right font-mono text-pearl">{number || "Not set"}</dd></>}
          </> : config.fields.filter((field) => values[field.id] !== undefined).map((field) => (
            <div key={field.id} className="col-span-2 grid grid-cols-subgrid">
              <dt className="text-mist">{field.label.en}</dt>
              <dd className="break-all text-right text-pearl">{values[field.id]}</dd>
            </div>
          ))}
          <dt className="text-mist">Quantity</dt><dd className="text-right tabular-nums text-pearl">{quantity}</dd>
          <dt className="text-mist">Kit price</dt>
          <dd className="text-right font-semibold text-pearl" data-testid="kit-price">{priceCell}</dd>
        </dl>
        {quantity > 1 && personalized && (
          <p role="note" data-testid="kit-same-print-notice" className="mt-2 text-[11px] leading-snug text-amber-200">
            {SAME_PRINT_NOTICE}
          </p>
        )}
        {obsidian && <p className="mt-2 text-[11px] text-mist">Delivery is calculated at checkout.</p>}
        {!complete && <p className="mt-2 text-xs text-amber-200">Choose the required details to continue.</p>}
      </div>
    </section>
  );
}
