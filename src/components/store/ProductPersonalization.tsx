import { normalizePrintedNameInput, type PublishedProductInput } from "@/lib/product-personalization";
import { Shirt } from "lucide-react";
import { translate, useI18n } from "@/lib/i18n";
import { ProductInputFields } from "./ProductInputFields";

const KIT_MODE_IDS = new Set(["standard", "number_only", "name_number"]);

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

type TranslateFn = (key: string, values?: Record<string, string | number>) => string;
const enT: TranslateFn = (key, values) => translate("en", key, values);

export function printedNameError(name: string, t: TranslateFn = enT): string | null {
  if (!name) return null;
  if (name.length > PRINTED_NAME_MAX) {
    return t("store.kit.name.err.tooLong", { max: PRINTED_NAME_MAX, remove: name.length - PRINTED_NAME_MAX });
  }
  if (!/^[A-Z '-]+$/.test(name) || !/[A-Z]/.test(name)) return t("store.kit.name.err.charset");
  return null;
}

export function playerNumberError(number: string, t: TranslateFn = enT): string | null {
  if (!number) return null;
  if (number.length > PLAYER_NUMBER_MAX_DIGITS) return t("store.kit.number.err.tooLong", { max: PLAYER_NUMBER_MAX_DIGITS });
  if (!/^[0-9]{1,2}$/.test(number)) return t("store.kit.number.err.digits");
  return null;
}

export function ProductPersonalization({ config, values, onChange, imageUrl,
  packageLabel, sizeLabel, quantity, priceLabel, ready, complete, obsidian,
  quoteError = null, onRetryQuote, onEditingChange }: Props) {
  const { t } = useI18n();
  if (!config.enabled) return null;
  const modeField = config.fields.find((field) => field.id === "personalization_mode");
  const mode = values.personalization_mode ?? "";
  const name = values.printed_name ?? "";
  const number = values.player_number ?? "";
  const needsName = mode === "name_number";
  const needsNumber = mode === "number_only" || needsName;
  const nameError = printedNameError(name, t);
  const numberError = playerNumberError(number, t);
  const modeLabel = mode && KIT_MODE_IDS.has(mode)
    ? t(`store.kit.mode.${mode}`)
    : modeField?.type === "choice"
      ? modeField.options.find((option) => option.id === mode)?.label.en : null;
  const personalized = obsidian ? !!mode && mode !== "standard"
    : Object.keys(values).length > 0;

  const selectMode = (id: string) => onChange({
    personalization_mode: id,
    ...(id !== "standard" && number ? { player_number: number } : {}),
    ...(id === "name_number" && name ? { printed_name: name } : {}),
  });

  const priceCell = ready ? priceLabel
    : obsidian && !mode ? <span className="font-normal text-mist">{t("store.kit.price.choosePrinting")}</span>
    : !complete ? <span className="font-normal text-mist">{t("store.kit.price.completeDetails")}</span>
    : quoteError ? (
      <span role="alert" className="inline-flex flex-wrap items-center justify-end gap-x-2 font-normal text-rose-300">
        <span>{quoteError}</span>
        {onRetryQuote && (
          <button type="button" onClick={onRetryQuote}
            className="min-h-11 cursor-pointer font-semibold text-gold underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">
            {t("store.kit.price.retry")}
          </button>
        )}
      </span>
    )
    : t("store.kit.price.checking");

  return (
    <section id="kit-personalization" aria-label={t("store.kit.aria.section")} className="mt-7 border-t border-gold/25 pt-6"
      onFocusCapture={(event) => { if (event.target instanceof HTMLInputElement) onEditingChange?.(true); }}
      onBlurCapture={(event) => { if (event.target instanceof HTMLInputElement) onEditingChange?.(false); }}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-lg font-semibold text-pearl">{t("store.kit.title")}</h2>
        <span className="text-[11px] font-semibold uppercase text-emerald-300">{t("store.kit.included")}</span>
      </div>
      {/* Reserve the tallest state (mode picker + name + number + placement preview)
          so choosing a printing option does not push the page down (CLS). */}
      <div
        data-testid="kit-dynamic-region"
        className={obsidian && modeField?.type === "choice" ? "min-h-[29rem] sm:min-h-[33rem]" : undefined}
      >
      {obsidian && modeField?.type === "choice" ? (
        <div>
          <div role="group" aria-label={t("store.kit.mode.aria")} className="grid grid-cols-3 gap-1 rounded-md border border-border bg-card p-1">
            {modeField.options.map((option) => (
              <button key={option.id} type="button" aria-pressed={mode === option.id}
                onClick={() => selectMode(option.id)}
                className={`min-h-12 rounded text-center text-[11px] font-semibold leading-snug transition-colors sm:text-xs ${mode === option.id
                  ? "bg-gold text-onyx" : "text-mist hover:bg-white/5 hover:text-pearl"}`}>
                {KIT_MODE_IDS.has(option.id) ? t(`store.kit.mode.${option.id}`) : option.label.en}
              </button>
            ))}
          </div>
          {needsName && (
            <div className="mt-4">
              <label htmlFor="kit-printed-name" className="mb-1.5 block text-xs font-semibold text-pearl">{t("store.kit.name.label")}</label>
              <input id="kit-printed-name" type="text" autoComplete="off"
                autoCorrect="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="done"
                value={name} aria-invalid={!!nameError} aria-describedby="kit-name-help"
                onChange={(event) =>
                  onChange({ ...values, printed_name: normalizePrintedNameInput(event.target.value) })}
                className={`min-h-12 w-full rounded-md border bg-card px-3 text-sm font-semibold uppercase text-pearl outline-none focus:border-gold ${nameError ? "border-rose-400/70" : "border-border"}`} />
              <div id="kit-name-help" className="mt-1 flex justify-between gap-3 text-[11px] text-mist">
                {nameError
                  ? <span role="alert" className="text-rose-300">{nameError}</span>
                  : <span>{t("store.kit.name.help")}</span>}
                <span className={`shrink-0 tabular-nums ${name.length > PRINTED_NAME_MAX ? "text-rose-300" : ""}`}>
                  {name.length}/{PRINTED_NAME_MAX}
                </span>
              </div>
            </div>
          )}
          {needsNumber && (
            <div className="mt-4">
              <label htmlFor="kit-player-number" className="mb-1.5 block text-xs font-semibold text-pearl">{t("store.kit.number.label")}</label>
              <input id="kit-player-number" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off"
                autoCorrect="off" enterKeyHint="done"
                value={number} aria-invalid={!!numberError} aria-describedby="kit-number-help"
                onChange={(event) => onChange({ ...values, player_number: event.target.value })}
                className={`min-h-12 w-full rounded-md border bg-card px-3 text-sm font-semibold text-pearl outline-none focus:border-gold ${numberError ? "border-rose-400/70" : "border-border"}`} />
              <p id="kit-number-help" className={`mt-1 text-[11px] ${numberError ? "text-rose-300" : "text-mist"}`}
                role={numberError ? "alert" : undefined}>
                {numberError ?? t("store.kit.number.help")}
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
                alt={t("store.kit.ref.alt")}
                className="h-full w-full object-contain p-2"
              />
              <figcaption className="absolute inset-x-0 bottom-0 bg-black/75 px-2 py-1.5 text-center text-[9px] font-semibold uppercase text-mist">
                {t("store.kit.ref.caption")}
              </figcaption>
            </figure>
          )}
          <div
            aria-label={t("store.kit.placement.label")}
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
              {t("store.kit.placement.label")}
            </span>
          </div>
        </div>
      )}
      {obsidian && !mode && (
        <p className="mt-5 rounded-md border border-dashed border-gold/25 px-3 py-6 text-center text-xs text-mist">
          {t("store.kit.summary.chooseMode")}
        </p>
      )}
      </div>

      <div className="mt-5 border-t border-border pt-4" aria-live="polite">
        <h3 className="text-[11px] font-bold uppercase text-gold">{obsidian ? t("store.kit.summary.kit") : t("store.kit.summary.selection")}</h3>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 text-xs">
          <dt className="text-mist">{t("store.kit.summary.package")}</dt><dd className="text-right text-pearl">{packageLabel}</dd>
          <dt className="text-mist">{t("store.kit.summary.size")}</dt><dd className="text-right text-pearl">{sizeLabel}</dd>
          {obsidian ? <>
            <dt className="text-mist">{t("store.kit.summary.printing")}</dt><dd className="text-right text-pearl">{modeLabel ?? t("store.kit.summary.chooseMode")}</dd>
            {needsName && <><dt className="text-mist">{t("store.kit.summary.name")}</dt><dd className="break-all text-right text-pearl">{name || t("store.kit.summary.notSet")}</dd></>}
            {needsNumber && <><dt className="text-mist">{t("store.kit.summary.number")}</dt><dd className="text-right font-mono text-pearl">{number || t("store.kit.summary.notSet")}</dd></>}
          </> : config.fields.filter((field) => values[field.id] !== undefined).map((field) => (
            <div key={field.id} className="col-span-2 grid grid-cols-subgrid">
              <dt className="text-mist">{field.label.en}</dt>
              <dd className="break-all text-right text-pearl">{values[field.id]}</dd>
            </div>
          ))}
          <dt className="text-mist">{t("store.kit.summary.quantity")}</dt><dd className="text-right tabular-nums text-pearl">{quantity}</dd>
          <dt className="text-mist">{t("store.kit.summary.price")}</dt>
          <dd className="text-right font-semibold text-pearl" data-testid="kit-price">{priceCell}</dd>
        </dl>
        {quantity > 1 && personalized && (
          <p role="note" data-testid="kit-same-print-notice" className="mt-2 text-[11px] leading-snug text-amber-200">
            {t("store.kit.samePrint")}
          </p>
        )}
        {obsidian && <p className="mt-2 text-[11px] text-mist">{t("store.kit.deliveryNote")}</p>}
        {!complete && <p className="mt-2 text-xs text-amber-200">{t("store.kit.chooseRequired")}</p>}
      </div>
    </section>
  );
}
