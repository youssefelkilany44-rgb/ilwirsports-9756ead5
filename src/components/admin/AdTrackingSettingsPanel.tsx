/**
 * R166 — Admin Ads & Conversion Tracking Settings Panel (mounted in /admin/store/settings).
 *
 * Manages public browser Pixel IDs (store_settings) + private CAPI tokens stored
 * write-only in Supabase Vault (never echoed back; shows masked last4 only), plus
 * a safe "Send Test Event" diagnostic button with optional test_event_code.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  getAdminAdTrackingSettings,
  saveAdminAdTrackingSettings,
  sendTestAdConversionEvent,
} from "@/lib/ad-tracking-settings.functions";

export function AdTrackingSettingsPanel() {
  const getFn = useServerFn(getAdminAdTrackingSettings);
  const saveFn = useServerFn(saveAdminAdTrackingSettings);
  const testFn = useServerFn(sendTestAdConversionEvent);
  const qc = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-ad-tracking-settings"],
    queryFn: () => getFn(),
  });

  const [metaPixelId, setMetaPixelId] = useState("");
  const [tiktokPixelId, setTikTokPixelId] = useState("");
  const [metaCapiToken, setMetaCapiToken] = useState("");
  const [tiktokCapiToken, setTikTokCapiToken] = useState("");
  const [testEventCode, setTestEventCode] = useState("");
  const [seeded, setSeeded] = useState(false);

  useEffect(() => {
    if (seeded || !data) return;
    setMetaPixelId(data.meta_pixel_id ?? "");
    setTikTokPixelId(data.tiktok_pixel_id ?? "");
    setSeeded(true);
  }, [data, seeded]);

  const save = useMutation({
    mutationFn: () =>
      saveFn({
        data: {
          meta_pixel_id: metaPixelId.trim() ? metaPixelId.trim() : null,
          tiktok_pixel_id: tiktokPixelId.trim() ? tiktokPixelId.trim() : null,
          ...(metaCapiToken.trim() ? { meta_capi_access_token: metaCapiToken.trim() } : {}),
          ...(tiktokCapiToken.trim() ? { tiktok_events_api_token: tiktokCapiToken.trim() } : {}),
        },
      }),
    onSuccess: () => {
      toast.success("Ad tracking settings saved");
      setMetaCapiToken("");
      setTikTokCapiToken("");
      qc.invalidateQueries({ queryKey: ["admin-ad-tracking-settings"] });
    },
    onError: (e: unknown) => {
      toast.error(e instanceof Error ? e.message : "Failed to save ad tracking settings");
    },
  });

  const runTest = useMutation({
    mutationFn: () =>
      testFn({
        data: { test_event_code: testEventCode.trim() || null },
      }),
    onSuccess: (res) => {
      toast.success(`Test event dispatched — Meta: ${res.meta}, TikTok: ${res.tiktok}`);
    },
    onError: (e: unknown) => {
      toast.error(e instanceof Error ? e.message : "Test event failed");
    },
  });

  return (
    <div className="mt-6 rounded-2xl border border-border bg-card p-5" data-testid="ad-tracking-settings-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-foreground">Meta & TikTok Ads Tracking</h2>
          <p className="mt-1 text-xs text-foreground/60">
            Public Pixel IDs load on commerce routes only (never on /deen or worship pages). Private
            Conversion API tokens are stored write-only in Supabase Vault — zero redeploy needed.
          </p>
        </div>
      </div>

      {isLoading ? (
        <p className="mt-4 text-sm text-muted-foreground">Loading ad tracking settings…</p>
      ) : error ? (
        <div role="alert" className="mt-4">
          <p className="text-sm text-rose-200">Couldn&apos;t load ad tracking settings</p>
          <Button className="mt-2" variant="outline" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="meta-pixel-id">Meta Pixel ID (numeric)</Label>
              <Input
                id="meta-pixel-id"
                value={metaPixelId}
                onChange={(e) => setMetaPixelId(e.target.value)}
                placeholder={data?.env_meta_pixel_id ? `Env fallback: ${data.env_meta_pixel_id}` : "e.g. 123456789012345"}
                className="mt-2 font-mono"
              />
            </div>
            <div>
              <Label htmlFor="tiktok-pixel-id">TikTok Pixel ID</Label>
              <Input
                id="tiktok-pixel-id"
                value={tiktokPixelId}
                onChange={(e) => setTikTokPixelId(e.target.value)}
                placeholder={data?.env_tiktok_pixel_id ? `Env fallback: ${data.env_tiktok_pixel_id}` : "e.g. C1234567890ABCDEF"}
                className="mt-2 font-mono"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="meta-capi-token">Meta CAPI Access Token (Vault)</Label>
                <span className="font-mono text-[11px] text-emerald-300">
                  {data?.meta_capi_configured
                    ? data.meta_capi_last4
                      ? `Configured ••••${data.meta_capi_last4}`
                      : `Configured (${data.meta_capi_source})`
                    : "Not set"}
                </span>
              </div>
              <Input
                id="meta-capi-token"
                type="password"
                autoComplete="new-password"
                value={metaCapiToken}
                onChange={(e) => setMetaCapiToken(e.target.value)}
                placeholder="Paste new token to rotate (leave blank to keep)"
                className="mt-2 font-mono"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="tiktok-capi-token">TikTok Events API Token (Vault)</Label>
                <span className="font-mono text-[11px] text-emerald-300">
                  {data?.tiktok_capi_configured
                    ? data.tiktok_capi_last4
                      ? `Configured ••••${data.tiktok_capi_last4}`
                      : `Configured (${data.tiktok_capi_source})`
                    : "Not set"}
                </span>
              </div>
              <Input
                id="tiktok-capi-token"
                type="password"
                autoComplete="new-password"
                value={tiktokCapiToken}
                onChange={(e) => setTikTokCapiToken(e.target.value)}
                placeholder="Paste new token to rotate (leave blank to keep)"
                className="mt-2 font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border pt-4">
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save Ad Tracking"}
            </Button>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <Label htmlFor="capi-test-code" className="text-[11px] text-muted-foreground">
                  Optional Test Event Code
                </Label>
                <Input
                  id="capi-test-code"
                  value={testEventCode}
                  onChange={(e) => setTestEventCode(e.target.value)}
                  placeholder="TEST12345"
                  className="mt-1 h-9 w-40 font-mono text-xs"
                />
              </div>
              <Button
                variant="outline"
                onClick={() => runTest.mutate()}
                disabled={runTest.isPending}
              >
                {runTest.isPending ? "Sending…" : "Send Test Event"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
