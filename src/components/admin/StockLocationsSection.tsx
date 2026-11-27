import { lazy, Suspense, useState } from "react";

const StockLocationsPanel = lazy(() =>
  import("./StockLocationsPanel").then((module) => ({ default: module.StockLocationsPanel })),
);

/** Load the editor only when requested; keep an in-flight review mounted while collapsed. */
export function StockLocationsSection() {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  return (
    <section className="mt-4 rounded-2xl border border-border bg-card/70 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-foreground">Stock locations</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Maintain storage names and codes. Product stock quantities are managed separately.
          </p>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="stock-locations-editor"
          className="min-h-11 rounded-xl border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          onClick={() => {
            setLoaded(true);
            setOpen((value) => !value);
          }}
        >
          {open ? "Hide locations" : "Manage locations"}
        </button>
      </div>
      {loaded && (
        <div id="stock-locations-editor" hidden={!open} className="mt-5">
          <Suspense fallback={<p role="status">Opening locations…</p>}>
            <StockLocationsPanel active={open} />
          </Suspense>
        </div>
      )}
    </section>
  );
}
