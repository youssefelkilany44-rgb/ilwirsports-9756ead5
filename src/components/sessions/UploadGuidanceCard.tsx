import { Camera, Crop, Eye } from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

/**
 * Pre-submit smart guidance — three quick, scannable tips that meaningfully
 * lift OCR accuracy on payment screenshots. Shown above the dropzone so
 * users see it BEFORE they pick a file, not after a failed upload.
 */
export function UploadGuidanceCard({ variant = "receipt" }: { variant?: "receipt" | "qr" }) {
  const tips =
    variant === "qr"
      ? [
          {
            icon: Camera,
            title: "Sharp & well-lit",
            body: "Avoid blur and glare so the QR matrix decodes cleanly.",
          },
          {
            icon: Crop,
            title: "QR fills the frame",
            body: "Don't crop out the corner squares — they anchor the scan.",
          },
          {
            icon: Eye,
            title: "Original screenshot",
            body: "Use the QR straight from your banking app. Don't re-photograph a screen.",
          },
        ]
      : [
          {
            icon: Camera,
            title: "Clear screenshot",
            body: "Avoid blur. Use the original screenshot, not a photo of a screen.",
          },
          {
            icon: Crop,
            title: "Don't crop details",
            body: "Keep the amount, receiver name, transaction ID, and timestamp visible.",
          },
          {
            icon: Eye,
            title: "Show the success state",
            body: "Capture the full bank confirmation page — not the transfer form.",
          },
        ];

  return (
    <div className="mb-3 rounded-2xl border border-emerald-core/30 bg-emerald-core/5 p-3">
      <p className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.24em] text-emerald-glow">
        <DiamondIcon className="h-3 w-3" />
        {variant === "qr"
          ? "Upload tips for fast QR verification"
          : "Upload tips for fast verification"}
      </p>
      <ul className="space-y-1.5">
        {tips.map((t) => {
          const Icon = t.icon;
          return (
            <li key={t.title} className="flex items-start gap-2 text-[11px] leading-snug">
              <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-glow" />
              <span className="text-mist">
                <span className="font-semibold text-pearl">{t.title}.</span> {t.body}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
