import React from "react";
import { Ruler, Sparkles, HelpCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";

export interface SizeChartData {
  headers: string[];
  rows: string[][];
  title?: string;
  note?: string;
}

/**
 * Whitelisted size chart schema validator.
 * Accepts only:
 * {
 *   headers: string[] (non-empty strings),
 *   rows: (string | number)[][] (matching headers.length),
 *   title?: string,
 *   note?: string
 * }
 */
export function parseSizeChart(raw: unknown): SizeChartData | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  if (!Array.isArray(obj.headers) || obj.headers.length === 0) return null;
  if (!obj.headers.every((h) => typeof h === "string" && h.trim().length > 0)) return null;

  if (!Array.isArray(obj.rows) || obj.rows.length === 0) return null;
  const colCount = obj.headers.length;

  const parsedRows: string[][] = [];
  for (const row of obj.rows) {
    if (!Array.isArray(row) || row.length !== colCount) return null;
    const cleanRow: string[] = [];
    for (const cell of row) {
      if (typeof cell === "string") {
        cleanRow.push(cell.trim());
      } else if (typeof cell === "number" && !Number.isNaN(cell)) {
        cleanRow.push(String(cell));
      } else {
        return null;
      }
    }
    parsedRows.push(cleanRow);
  }

  const headers = obj.headers.map((h) => String(h).trim());
  const title =
    typeof obj.title === "string" && obj.title.trim().length > 0 ? obj.title.trim() : undefined;
  const note =
    typeof obj.note === "string" && obj.note.trim().length > 0 ? obj.note.trim() : undefined;

  return {
    headers,
    rows: parsedRows,
    ...(title ? { title } : {}),
    ...(note ? { note } : {}),
  };
}

export interface SizeGuideDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rawMetadata?: Record<string, unknown> | null;
  availableSizes?: string[];
  triggerRef?: React.RefObject<HTMLElement | null>;
}

export function SizeGuideDialog({
  open,
  onOpenChange,
  rawMetadata,
  availableSizes = [],
  triggerRef,
}: SizeGuideDialogProps) {
  const { t } = useI18n();
  const sizeChart = parseSizeChart(rawMetadata?.size_chart);
  const cleanSizes = availableSizes
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="size-guide-dialog"
        onCloseAutoFocus={(e) => {
          if (triggerRef?.current) {
            e.preventDefault();
            triggerRef.current.focus();
          }
        }}
        className="max-h-[85vh] overflow-y-auto border-border/80 bg-onyx/95 text-pearl shadow-2xl backdrop-blur-xl sm:max-w-lg"
      >
        <DialogHeader className="text-left">
          <div className="flex items-center gap-2">
            <div className="grid h-8 w-8 place-items-center rounded-full border border-gold/30 bg-gold/10 text-gold">
              <Ruler className="h-4 w-4" />
            </div>
            <div>
              <DialogTitle className="font-display text-lg font-bold text-pearl">
                {t("store.sizeGuide.title")}
              </DialogTitle>
              <DialogDescription className="text-xs text-mist">
                {t("store.sizeGuide.description")}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="mt-4 space-y-5">
          {sizeChart ? (
            /* Verbatim Size Chart Table from valid metadata */
            <div className="space-y-2">
              {sizeChart.title ? (
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold/90">
                  {sizeChart.title}
                </p>
              ) : (
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold/90">
                  {t("store.sizeGuide.chartTitle")}
                </p>
              )}
              <div className="overflow-x-auto rounded-xl border border-border/60 bg-black/40">
                <table
                  data-testid="size-chart-table"
                  className="w-full text-left font-mono text-xs text-pearl"
                >
                  <thead className="border-b border-border/60 bg-card/40 text-[11px] uppercase tracking-wider text-mist">
                    <tr>
                      {sizeChart.headers.map((h, i) => (
                        <th key={i} scope="col" className="px-3.5 py-2.5 font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {sizeChart.rows.map((row, rIndex) => (
                      <tr
                        key={rIndex}
                        className="transition hover:bg-white/[0.02]"
                      >
                        {row.map((cell, cIndex) => (
                          <td
                            key={cIndex}
                            className={`px-3.5 py-2.5 tabular-nums ${
                              cIndex === 0 ? "font-semibold text-amber-300" : "text-pearl/90"
                            }`}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {sizeChart.note && (
                <p className="text-[11px] text-mist/80 italic">{sizeChart.note}</p>
              )}
            </div>
          ) : (
            /* Absent / Malformed Fallback: How to measure + Fit advice */
            <div className="space-y-4 rounded-xl border border-border/60 bg-black/30 p-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-gold">
                  <HelpCircle className="h-3.5 w-3.5" />
                  {t("store.sizeGuide.howToMeasure")}
                </div>
                <ul className="mt-2 space-y-2 text-xs text-mist/90">
                  <li className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" />
                    <span>{t("store.sizeGuide.measureChest")}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" />
                    <span>{t("store.sizeGuide.measureLength")}</span>
                  </li>
                </ul>
              </div>

              <div className="border-t border-border/40 pt-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  {t("store.sizeGuide.fitTips")}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-mist/90">
                  {t("store.sizeGuide.fitTipsBody")}
                </p>
              </div>

              <div className="border-t border-border/40 pt-3">
                {cleanSizes.length > 0 ? (
                  <div className="text-xs text-pearl">
                    <span className="text-mist">
                      {t("store.sizeGuide.availableSizes", {
                        sizes: cleanSizes.join(", "),
                      })}
                    </span>
                  </div>
                ) : (
                  <p className="text-xs text-mist">
                    {t("store.sizeGuide.referSelector")}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function SizeGuideTrigger({
  onClick,
  buttonRef,
}: {
  onClick: () => void;
  buttonRef?: React.Ref<HTMLButtonElement>;
}) {
  const { t } = useI18n();
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      aria-label={t("store.sizeGuide.trigger")}
      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border/60 bg-card/40 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-mist transition hover:border-gold/50 hover:text-gold focus:outline-none focus:ring-1 focus:ring-gold"
    >
      <Ruler className="h-3 w-3 text-gold/80" />
      <span>{t("store.sizeGuide.trigger")}</span>
    </button>
  );
}
