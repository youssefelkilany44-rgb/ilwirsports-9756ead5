import { useState } from "react";
import { MediaLibrary } from "./MediaLibrary";

type Props = { label: string; value: string | null; onChange: (url: string | null) => void; videoUrl?: string | null };

/** Select only a verified public asset through the shared staged media authority. */
export function MerchantArtworkPicker({ label, value, onChange, videoUrl }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <fieldset className="min-w-0 space-y-3 rounded-xl border border-border p-3">
      <legend className="px-1 text-sm font-semibold">{label}</legend>
      {value && <img src={value} alt={label + " preview"} className="h-28 max-w-full rounded-lg object-contain" />}
      <p className="break-all text-xs text-muted-foreground">{value || "No dedicated artwork selected."}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="min-h-11 rounded-lg border px-3 text-sm" onClick={() => setOpen(!open)}>{open ? "Close shared library" : "Choose verified artwork"}</button>
        <button type="button" className="min-h-11 rounded-lg border px-3 text-sm" disabled={!value} onClick={() => onChange(null)}>Clear reference</button>
      </div>
      {open && <MediaLibrary imagesOnly videoUrl={videoUrl} onSelect={(asset) => {
        if (asset.archived || !asset.mime.startsWith("image/")) return;
        onChange(asset.publicUrl); setOpen(false);
      }} />}
    </fieldset>
  );
}
