import { createFileRoute, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { getDuitnowQrUrl, getDuitnowQrUploadUrl } from "@/lib/admin.functions";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Upload } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/qr")({
  head: () => ({ meta: [{ title: "Admin · DuitNow QR — ILWIR" }] }),
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/admin/login" as any });
  },
  component: AdminQrPage,
});

function AdminQrPage() {
  const getUrl = useServerFn(getDuitnowQrUrl);
  const getUpload = useServerFn(getDuitnowQrUploadUrl);
  const [uploading, setUploading] = useState(false);

  const qr = useQuery({ queryKey: ["admin-qr"], queryFn: () => getUrl() });

  const upload = useMutation({
    mutationFn: async (file: File) => {
      setUploading(true);
      const { signedUrl } = await getUpload();
      const res = await fetch(signedUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "image/png" },
        body: file,
      });
      if (!res.ok) throw new Error(`Upload failed (${res.status})`);
    },
    onSuccess: () => {
      toast.success("QR replaced");
      qr.refetch();
    },
    onError: (e: any) => toast.error(e.message ?? "Upload failed"),
    onSettled: () => setUploading(false),
  });

  return (
    <div className="mx-auto max-w-xl p-5 pb-24">
      <h1 className="font-display text-3xl font-bold text-pearl">DuitNow QR</h1>
      <p className="mt-1 text-sm text-mist">
        Customers see this on the manual payment step. Replace it any time.
      </p>

      <div className="mt-6 rounded-2xl border border-border bg-card p-4">
        <p className="text-xs uppercase tracking-[0.2em] text-mist">Current QR</p>
        <div className="mt-3 grid place-items-center rounded-xl bg-white p-4">
          {qr.data?.url ? (
            <img src={qr.data.url} alt="DuitNow QR" className="max-w-[260px]" />
          ) : (
            <p className="py-12 text-sm text-onyx/60">No QR uploaded yet</p>
          )}
        </div>
      </div>

      <label className="mt-5 flex cursor-pointer items-center justify-between rounded-2xl border border-dashed border-border bg-card p-4">
        <div className="flex items-center gap-3">
          <Upload className="h-5 w-5 text-mist" />
          <span className="text-sm text-pearl">
            {uploading ? "Uploading…" : "Tap to replace QR (PNG/JPG, max 5 MB)"}
          </span>
        </div>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            if (f.size > 5 * 1024 * 1024) {
              toast.error("File must be under 5 MB");
              return;
            }
            upload.mutate(f);
          }}
        />
      </label>

      <Button
        variant="outline"
        className="mt-4 w-full"
        onClick={() => qr.refetch()}
        disabled={qr.isFetching}
      >
        Refresh preview
      </Button>
    </div>
  );
}
