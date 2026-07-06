import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import {
  getStoreWhatsappNumber,
  setStoreWhatsappNumber,
} from "@/lib/store-settings.functions";
import {
  BADGE_TYPES,
  BADGE_FLAG_KEY,
  useBadgeSettings,
} from "@/lib/store-badge-settings";
import { BADGE_LABEL } from "@/lib/store-badges";

export const Route = createFileRoute("/admin/store/settings")({
  component: StoreSettingsPage,
});

function StoreSettingsPage() {
  const getFn = useServerFn(getStoreWhatsappNumber);
  const setFn = useServerFn(setStoreWhatsappNumber);
  const qc = useQueryClient();

  const { data } = useQuery({
    queryKey: ["store-whatsapp"],
    queryFn: () => getFn(),
  });

  const [value, setValue] = useState("");
  useEffect(() => {
    if (data?.whatsapp_number != null) setValue(data.whatsapp_number);
  }, [data?.whatsapp_number]);

  const save = useMutation({
    mutationFn: () =>
      setFn({ data: { whatsapp_number: value.trim() === "" ? null : value.trim() } }),
    onSuccess: () => {
      toast.success("Saved");
      qc.invalidateQueries({ queryKey: ["store-whatsapp"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not save"),
  });

  return (
    <div className="mx-auto max-w-2xl p-6">
      <h1 className="font-display text-2xl font-bold text-emerald-50">Store settings</h1>
      <p className="mt-1 text-sm text-emerald-100/60">
        Public contact details surfaced on checkout & orders.
      </p>

      <div className="mt-6 rounded-2xl border border-emerald-900/30 bg-black/30 p-5">
        <Label htmlFor="wa">WhatsApp order number</Label>
        <Input
          id="wa"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="+60179242617"
          inputMode="tel"
          className="mt-2"
        />
        <p className="mt-2 text-xs text-emerald-100/50">
          E.164 format only (e.g. <code>+60179242617</code>). Leave blank to hide the
          WhatsApp button.
        </p>
        <Button
          className="mt-4"
          onClick={() => save.mutate()}
          disabled={save.isPending}
        >
          {save.isPending ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}
