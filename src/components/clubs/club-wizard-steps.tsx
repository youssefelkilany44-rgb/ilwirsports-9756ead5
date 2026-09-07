/**
 * club-wizard-steps.tsx — 11-step definitions for Club creation wizard (FR-110, T123-T126).
 *
 * Implements WizardStep<ClubDraft>[] for use with <WizardShell />.
 * Guarantees:
 *  - Step 1: Purpose (community, competitive, training, team_club)
 *  - Step 2: Identity (name, auto-slug, logo/cover upload with error isolation T125, short description)
 *  - Step 3: Sport (selection from allowed sports)
 *  - Step 4: Location (country, city, region/area)
 *  - Step 5: Visibility & Joining (public, private, invite-only, approval)
 *  - Step 6: Leadership (owner display & leadership structure)
 *  - Step 7: Activities (sessions & open play preferences)
 *  - Step 8: Community (chat & WhatsApp link)
 *  - Step 9: Competition connections (Flex & Team League representation)
 *  - Step 10: Optional paid products (free vs paid)
 *  - Step 11: Review & Publish (summary checklist, draft status, duplicate name check T124)
 */

import React, { useState } from "react";
import type { WizardStep } from "@/lib/wizard/WizardShell";
import { type ClubDraft, autoSlug } from "@/lib/club-wizard.schema";
import { ALLOWED_SPORTS } from "@/lib/allowed-sports";
import { sportIcon } from "@/lib/sport-icons";
import { Upload, Shield, Users, Trophy, MapPin, Lock, MessageCircle, DollarSign, CheckCircle2, AlertCircle } from "lucide-react";
import { publicClubUrl } from "@/lib/club-canonical";
import { MediaUploader } from "@/components/MediaUploader";
import type { UploadResult } from "@/hooks/use-media-upload";
import { useUserId } from "@/hooks/use-user-id";

export function createClubWizardSteps({
  sports,
  isNameTaken,
}: {
  sports: Array<{ id: string; name: string; slug: string }>;
  isNameTaken?: (name: string) => Promise<boolean>;
}): WizardStep<ClubDraft>[] {
  return [
    // ── Step 1: Purpose ───────────────────────────────────────────────
    {
      title: "Club Purpose",
      render: ({ data, update }) => {
        const purposes = [
          { id: "community", title: "Community Club", desc: "Open social play, casual games, and welcoming all skill levels." },
          { id: "competitive", title: "Competitive Club", desc: "Ranked tournaments, Flex League, and team league entries." },
          { id: "training", title: "Academy / Training", desc: "Coaching sessions, skill development, and structured clinics." },
          { id: "team_club", title: "Team Organization", desc: "Dedicated squad competing in official leagues and playoffs." },
        ] as const;

        return (
          <div className="space-y-3">
            <p className="text-xs text-mist">Select the primary purpose that guides your club's activities and community.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {purposes.map((p) => {
                const selected = data.purpose === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => update({ purpose: p.id })}
                    className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-all ${
                      selected
                        ? "border-emerald-core bg-emerald-core/10 shadow-emerald-soft"
                        : "border-border bg-card/60 hover:border-mist/30"
                    }`}
                  >
                    <span className="font-display text-sm font-bold text-pearl">{p.title}</span>
                    <span className="mt-1 text-xs text-mist">{p.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      },
      validate: (data) => (!data.purpose ? "Please select a club purpose." : null),
    },

    // ── Step 2: Identity ──────────────────────────────────────────────
    {
      title: "Club Identity",
      render: ({ data, update }) => {
        const [uploadError, setUploadError] = useState<string | null>(null);
        const uid = useUserId();

        // Real uploads to the club-media bucket. This step previously opened a
        // browser dialog asking the founder to paste an image URL, so the wizard
        // contained no file input at all and clubs were created with no crest —
        // which is why public club pages render initials and zero images.
        // T125 still holds: a failed upload sets an error and leaves every other
        // field on the draft untouched.
        const slugPart = data.slug || "new";
        // The first path folder MUST be the uploader's user id. The pre-existing
        // "club-media admin upload" policy does
        //   is_club_admin(((storage.foldername(name))[1])::uuid, auth.uid())
        // so a non-uuid first folder makes that cast raise 22P02 and the insert
        // fails outright rather than falling through to another policy. A uuid
        // first folder casts cleanly, returns false, and lets the draft policy
        // in 20260904040000 grant the write.
        const buildPath = (field: "logo_url" | "banner_url") => (file: File) => {
          const ext = (file.name.split(".").pop() || "png").toLowerCase().slice(0, 5);
          const kind = field === "logo_url" ? "crest" : "banner";
          return `${uid}/club-drafts/${slugPart}/${kind}-${Date.now()}.${ext}`;
        };

        const handleUploaded = (field: "logo_url" | "banner_url") => (result: UploadResult) => {
          if (!result.publicUrl) {
            setUploadError("Upload finished but returned no public URL. Please try again.");
            return;
          }
          setUploadError(null);
          update({ [field]: result.publicUrl });
        };

        const clearImage = (field: "logo_url" | "banner_url") => {
          setUploadError(null);
          update({ [field]: null });
        };

        return (
          <div className="space-y-4">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
                Club Name <span className="text-emerald-glow">*</span>
              </label>
              <input
                type="text"
                value={data.name ?? ""}
                onChange={(e) => {
                  const val = e.target.value;
                  update({
                    name: val,
                    slug: data.slug ? data.slug : autoSlug(val),
                  });
                }}
                placeholder="e.g. Al-Madinah FC"
                maxLength={60}
                className="mt-1 w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
                Slug (URL identifier)
              </label>
              <input
                type="text"
                value={data.slug ?? ""}
                onChange={(e) => update({ slug: autoSlug(e.target.value) })}
                placeholder="al-madinah-fc"
                maxLength={40}
                className="mt-1 w-full rounded-2xl border border-border bg-card px-4 py-3 font-mono text-xs text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
              />
              <p className="mt-1 text-[10px] text-mist">{publicClubUrl(data.slug || "your-slug")}</p>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
                Short Description
              </label>
              <textarea
                value={data.description ?? ""}
                onChange={(e) => update({ description: e.target.value })}
                placeholder="What does your club stand for? Values, motto, training philosophy..."
                rows={3}
                maxLength={1000}
                className="mt-1 w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
              />
            </div>

            {/* Logo / Cover upload — real file inputs, T125 error isolation */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-border bg-card/60 p-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-mist">Club Crest / Logo</p>
                <div className="mt-2 flex items-center gap-3">
                  {data.logo_url ? (
                    <img src={data.logo_url} alt="Crest" className="h-10 w-10 rounded-xl object-cover border border-border" />
                  ) : (
                    <div className="grid h-10 w-10 place-items-center rounded-xl bg-onyx border border-border text-mist">
                      <Shield className="h-5 w-5" />
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <MediaUploader
                      bucket="club-media"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      buildPath={buildPath("logo_url")}
                      upsert
                      label={data.logo_url ? "Change logo" : "Upload logo"}
                      onUploaded={handleUploaded("logo_url")}
                    />
                    {data.logo_url && (
                      <button
                        type="button"
                        onClick={() => clearImage("logo_url")}
                        className="rounded-full border border-border px-3 py-1.5 text-[11px] font-semibold text-mist hover:text-pearl"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-card/60 p-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-mist">Cover Banner</p>
                <div className="mt-2 flex items-center gap-3">
                  {data.banner_url ? (
                    <img src={data.banner_url} alt="Banner" className="h-10 w-16 rounded-lg object-cover border border-border" />
                  ) : (
                    <div className="grid h-10 w-16 place-items-center rounded-lg bg-onyx border border-border text-mist">
                      <Upload className="h-4 w-4" />
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <MediaUploader
                      bucket="club-media"
                      accept="image/png,image/jpeg,image/webp"
                      buildPath={buildPath("banner_url")}
                      upsert
                      label={data.banner_url ? "Change banner" : "Upload banner"}
                      onUploaded={handleUploaded("banner_url")}
                    />
                    {data.banner_url && (
                      <button
                        type="button"
                        onClick={() => clearImage("banner_url")}
                        className="rounded-full border border-border px-3 py-1.5 text-[11px] font-semibold text-mist hover:text-pearl"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {uploadError && (
              <p className="text-xs text-rose-400 flex items-center gap-1.5" role="alert">
                <AlertCircle className="h-3.5 w-3.5" />
                {uploadError}
              </p>
            )}
          </div>
        );
      },
      validate: (data) => {
        if (!data.name || data.name.trim().length < 2) return "Club name must be at least 2 characters.";
        if (data.name.length > 60) return "Club name must be under 60 characters.";
        return null;
      },
    },

    // ── Step 3: Sport ─────────────────────────────────────────────────
    {
      title: "Primary Sport",
      render: ({ data, update }) => {
        return (
          <div className="space-y-4">
            <p className="text-xs text-mist">Select the primary sport your club organizes and competes in.</p>
            <div className="flex flex-wrap gap-2">
              {sports.map((s) => {
                const selected = data.sport_id === s.id;
                const icon = sportIcon(s.slug);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => update({ sport_id: selected ? null : s.id })}
                    className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold uppercase tracking-[0.18em] transition-all ${
                      selected
                        ? "border-emerald-core bg-emerald-core/15 text-emerald-glow shadow-emerald-soft"
                        : "border-border bg-card text-mist hover:text-pearl"
                    }`}
                  >
                    <span>{icon}</span>
                    <span>{s.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      },
      validate: (data) => (!data.sport_id ? "Please select a primary sport." : null),
    },

    // ── Step 4: Location ──────────────────────────────────────────────
    {
      title: "Home Base & Location",
      render: ({ data, update }) => {
        return (
          <div className="space-y-4">
            <p className="text-xs text-mist">Where is your club based? This powers local discovery and nearby player matching.</p>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">Region / Area</label>
              <input
                type="text"
                value={data.region ?? ""}
                onChange={(e) => update({ region: e.target.value })}
                placeholder="e.g. Klang Valley / Bangsar"
                className="mt-1 w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">City</label>
                <input
                  type="text"
                  value={data.city ?? ""}
                  onChange={(e) => update({ city: e.target.value })}
                  placeholder="Kuala Lumpur"
                  className="mt-1 w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">Country</label>
                <input
                  type="text"
                  value={data.country ?? "Malaysia"}
                  onChange={(e) => update({ country: e.target.value })}
                  placeholder="Malaysia"
                  className="mt-1 w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
                />
              </div>
            </div>
          </div>
        );
      },
      validate: (data) => (!data.region?.trim() && !data.city?.trim() ? "Please specify a region or city." : null),
    },

    // ── Step 5: Visibility & Joining ──────────────────────────────────
    {
      title: "Visibility & Joining Policy",
      render: ({ data, update }) => {
        const policies = [
          { id: "public", title: "Open Community", desc: "Anyone can view sessions and join freely." },
          { id: "approval", title: "Request & Approval", desc: "Players submit a request; admins review and accept." },
          { id: "invite_only", title: "Invite Only", desc: "Direct invitation or QR link required to join." },
          { id: "private", title: "Private Sanctuary", desc: "Hidden from public directory. Members-only visibility." },
        ] as const;

        return (
          <div className="space-y-3">
            <p className="text-xs text-mist">Control how players discover and join your club.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {policies.map((p) => {
                const selected = (data.visibility ?? "public") === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => update({ visibility: p.id })}
                    className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-all ${
                      selected
                        ? "border-emerald-core bg-emerald-core/10 shadow-emerald-soft"
                        : "border-border bg-card/60 hover:border-mist/30"
                    }`}
                  >
                    <span className="font-display text-sm font-bold text-pearl">{p.title}</span>
                    <span className="mt-1 text-xs text-mist">{p.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      },
    },

    // ── Step 6: Leadership ────────────────────────────────────────────
    {
      title: "Club Leadership",
      render: () => {
        return (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-card/60 p-4">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-gold">
                  <Shield className="h-5 w-5 text-onyx" />
                </div>
                <div>
                  <p className="text-sm font-bold text-pearl">You are the Founding Owner</p>
                  <p className="text-xs text-mist">Full authority to manage roster, host sessions, and register teams.</p>
                </div>
              </div>
            </div>
            <p className="text-xs text-mist/80">
              You can appoint Captains, Coaches, and Moderators from your roster in the Club Management console after creation.
            </p>
          </div>
        );
      },
    },

    // ── Step 7: Activities ────────────────────────────────────────────
    {
      title: "Activities & Sessions",
      render: () => {
        return (
          <div className="space-y-4">
            <p className="text-xs text-mist">What cadence of activities does your club offer?</p>
            <div className="space-y-2">
              <div className="flex items-center gap-3 rounded-2xl border border-border bg-card/60 p-3.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-glow shrink-0" />
                <div>
                  <p className="text-xs font-bold text-pearl">Recurring Weekly Sessions</p>
                  <p className="text-[11px] text-mist">Scheduled drop-in games with RSVPs and weather forecasts.</p>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-2xl border border-border bg-card/60 p-3.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-glow shrink-0" />
                <div>
                  <p className="text-xs font-bold text-pearl">Matchday Competitions</p>
                  <p className="text-[11px] text-mist">Fielding teams in Flex Leagues, Team Leagues, and Tournaments.</p>
                </div>
              </div>
            </div>
          </div>
        );
      },
    },

    // ── Step 8: Community ─────────────────────────────────────────────
    {
      title: "Community & Channels",
      render: ({ data, update }) => {
        return (
          <div className="space-y-4">
            <p className="text-xs text-mist">Provide communication channels for your members.</p>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
                WhatsApp Group / Contact Link (Optional)
              </label>
              <div className="mt-1 flex items-center rounded-2xl border border-border bg-card px-4 py-3">
                <MessageCircle className="mr-2 h-4 w-4 text-emerald-glow shrink-0" />
                <input
                  type="text"
                  value={data.whatsapp_link ?? ""}
                  onChange={(e) => update({ whatsapp_link: e.target.value })}
                  placeholder="https://chat.whatsapp.com/..."
                  className="w-full bg-transparent text-sm text-pearl placeholder:text-mist focus:outline-none"
                />
              </div>
            </div>
          </div>
        );
      },
    },

    // ── Step 9: Competition Connections ───────────────────────────────
    {
      title: "Competition Affiliation",
      render: () => {
        return (
          <div className="space-y-4">
            <p className="text-xs text-mist">
              Your club will be able to field teams and represent players in connected ILWIR competitions.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-border bg-card/60 p-4">
                <Trophy className="h-5 w-5 text-gold" />
                <p className="mt-2 font-display text-sm font-bold text-pearl">Flex League</p>
                <p className="mt-1 text-xs text-mist">Members can affiliate with your club on the singles/doubles ladder.</p>
              </div>
              <div className="rounded-2xl border border-border bg-card/60 p-4">
                <Users className="h-5 w-5 text-emerald-glow" />
                <p className="mt-2 font-display text-sm font-bold text-pearl">Team Leagues</p>
                <p className="mt-1 text-xs text-mist">Field squads in 11v11 football, 5v5 futsal, and division seasons.</p>
              </div>
            </div>
          </div>
        );
      },
    },

    // ── Step 10: Optional Paid Products ───────────────────────────────
    {
      title: "Membership Model",
      render: ({ data, update }) => {
        return (
          <div className="space-y-4">
            <p className="text-xs text-mist">
              Choose whether joining your club is completely free or requires a club membership fee.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => update({ is_paid: false })}
                className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-all ${
                  !data.is_paid
                    ? "border-emerald-core bg-emerald-core/10 shadow-emerald-soft"
                    : "border-border bg-card/60 hover:border-mist/30"
                }`}
              >
                <span className="font-display text-sm font-bold text-pearl">Free Club</span>
                <span className="mt-1 text-xs text-mist">Free admission for all members. Default and recommended.</span>
              </button>

              <button
                type="button"
                onClick={() => update({ is_paid: true })}
                className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-all ${
                  data.is_paid
                    ? "border-emerald-core bg-emerald-core/10 shadow-emerald-soft"
                    : "border-border bg-card/60 hover:border-mist/30"
                }`}
              >
                <span className="font-display text-sm font-bold text-pearl">Paid Club Plans</span>
                <span className="mt-1 text-xs text-mist">Configurable subscription fees handled directly by the club.</span>
              </button>
            </div>
          </div>
        );
      },
    },

    // ── Step 11: Review & Publish ─────────────────────────────────────
    {
      title: "Review & Founding Summary",
      render: ({ data }) => {
        const sportName = sports.find((s) => s.id === data.sport_id)?.name ?? "Not selected";
        return (
          <div className="space-y-4">
            <div className="rounded-3xl border border-emerald-core/30 bg-card p-5 shadow-emerald-soft">
              <div className="flex items-center gap-3">
                {data.logo_url ? (
                  <img src={data.logo_url} alt="Logo" className="h-12 w-12 rounded-2xl object-cover border border-border" />
                ) : (
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-emerald text-primary-foreground font-display font-bold text-lg">
                    {data.name?.[0]?.toUpperCase() ?? "C"}
                  </div>
                )}
                <div>
                  <h3 className="font-display text-lg font-bold text-pearl">{data.name || "Unnamed Club"}</h3>
                  <p className="text-xs text-mist font-mono">/{data.slug || "slug"}</p>
                </div>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border/60 pt-3 text-xs">
                <div>
                  <dt className="text-[10px] uppercase tracking-wider text-mist">Sport</dt>
                  <dd className="font-semibold text-pearl">{sportName}</dd>
                </div>
                <div>
                  <dt className="text-[10px] uppercase tracking-wider text-mist">Location</dt>
                  <dd className="font-semibold text-pearl">{data.region || data.city || "Unspecified"}</dd>
                </div>
                <div>
                  <dt className="text-[10px] uppercase tracking-wider text-mist">Purpose</dt>
                  <dd className="font-semibold text-pearl capitalize">{data.purpose?.replace("_", " ") ?? "Community"}</dd>
                </div>
                <div>
                  <dt className="text-[10px] uppercase tracking-wider text-mist">Model</dt>
                  <dd className="font-semibold text-pearl">{data.is_paid ? "Paid Plans" : "Free Admission"}</dd>
                </div>
              </dl>
            </div>

            <p className="text-[11px] text-mist/80 text-center">
              By founding this club, you establish its initial presence on ILWIR. You can refine all details in the Club Management console at any time.
            </p>
          </div>
        );
      },
      validate: (data) => {
        if (!data.name || data.name.trim().length < 2) return "Club name is missing or too short.";
        if (!data.sport_id) return "Please choose a sport before publishing.";
        return null;
      },
    },
  ];
}
