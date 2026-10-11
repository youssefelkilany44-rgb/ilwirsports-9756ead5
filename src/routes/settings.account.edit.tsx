import * as React from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { requireAuthClient } from "@/lib/require-auth-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  Camera,
  Image as ImageIcon,
  Loader2,
  Check,
  User,
  Mail,
  Phone,
  ShieldCheck,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getClientUserId } from "@/lib/require-auth-client";
import type { TablesUpdate } from "@/integrations/supabase/types";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { AvatarCropModal } from "@/components/onboarding/AvatarCropModal";
import { requestCameraAccess } from "@/lib/camera-permission";
import { notifyProfileUpdated } from "@/lib/profile-cache.functions";
import { cn } from "@/lib/utils";
import { BackButton } from "@/components/navigation/BackButton";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { useMembership } from "@/hooks/use-membership";
import { PHONE_E164_RE, normalizePhoneInput } from "@/lib/phone-input";
import { StickyActionBar } from "@/components/layout/StickyActionBar";
import { SafeScrollPadding } from "@/components/layout/SafeBottomContainer";

export const Route = createFileRoute("/settings/account/edit")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Edit profile · Settings — ILWIR" }] }),
  component: EditProfilePage,
});

interface ProfileRow {
  id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  bio: string | null;
  gender: "male" | "female" | null;
  phone: string | null;
}

type ProfilePatch = Pick<TablesUpdate<"profiles">, "display_name" | "username" | "bio" | "gender" | "phone">;

/**
 * The profile patch Save sends. Private fields (gender, phone) are included
 * only when the player changed them, so a blank or stale form can never wipe
 * stored values.
 */
export function buildProfileUpdate(
  form: { displayName: string; username: string; bio: string; gender: "male" | "female" | ""; phone: string },
  loaded: { gender: "male" | "female" | null; phone: string | null },
): ProfilePatch {
  const patch: ProfilePatch = {
    display_name: form.displayName.trim(),
    username: form.username,
    bio: form.bio.trim() || null,
  };
  const gender = form.gender === "" ? null : form.gender;
  if (gender !== (loaded.gender ?? null)) patch.gender = gender;
  const phone = form.phone.trim() === "" ? null : form.phone.trim();
  if (phone !== (loaded.phone ?? null)) patch.phone = phone;
  return patch;
}

const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

export async function fetchMyProfile(): Promise<ProfileRow | null> {
  const __uid = getClientUserId();
  if (!__uid) return null;
  const [{ data, error: profileError }, { data: privateRows, error: privateError }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, display_name, username, avatar_url, bio, is_verified")
      .eq("id", __uid)
      .maybeSingle(),
    (supabase.rpc as any)("get_my_profile_sensitive_fields"),
  ]);
  // A failed read is an error, never "blank": Save used to write the blank
  // gender/phone back over the real values (live 2026-10-12).
  if (profileError || privateError) throw new Error("We couldn't load your profile. Please try again.");
  const privateRow: any = Array.isArray(privateRows) ? privateRows[0] : privateRows;
  return data
    ? ({
        ...data,
        gender: privateRow?.gender ?? null,
        phone: privateRow?.phone ?? null,
      } as ProfileRow)
    : {
        id: __uid,
        display_name: null,
        username: null,
        avatar_url: null,
        bio: null,
        gender: null,
        phone: null,
      };
}

function EditProfilePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const membership = useMembership();
  const { data: profile, isLoading, isError, refetch } = useQuery({
    queryKey: ["settings", "account", "edit-profile"],
    queryFn: fetchMyProfile,
    staleTime: 30_000,
  });

  const [displayName, setDisplayName] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [bio, setBio] = React.useState("");
  const [gender, setGender] = React.useState<"male" | "female" | "">("");
  const [phone, setPhone] = React.useState("");
  const [avatarUrl, setAvatarUrl] = React.useState<string | null>(null);
  const [pendingFile, setPendingFile] = React.useState<File | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [usernameError, setUsernameError] = React.useState<string | null>(null);
  const [contact, setContact] = React.useState<{
    email: string | null;
    emailConfirmed: boolean;
    phone: string | null;
    phoneConfirmed: boolean;
  }>({
    email: null,
    emailConfirmed: false,
    phone: null,
    phoneConfirmed: false,
  });
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const cameraInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    let cancelled = false;
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (cancelled || !data?.user) return;
        const u = data.user;
        setContact({
          email: u.email ?? null,
          emailConfirmed: !!u.email_confirmed_at,
          phone: u.phone ?? null,
          phoneConfirmed: !!u.phone_confirmed_at,
        });
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.display_name ?? "");
    setUsername(profile.username ?? "");
    setBio(profile.bio ?? "");
    setGender((profile.gender ?? "") as "male" | "female" | "");
    setAvatarUrl(profile.avatar_url ?? null);
    setPhone(profile.phone ?? "");
  }, [profile]);

  const dirty =
    !!profile &&
    (displayName !== (profile.display_name ?? "") ||
      username !== (profile.username ?? "") ||
      bio !== (profile.bio ?? "") ||
      gender !== ((profile.gender ?? "") as "male" | "female" | "") ||
      phone !== (profile.phone ?? ""));

  const usernameValid = username === "" || USERNAME_RE.test(username);
  const displayValid = displayName.trim().length >= 1 && displayName.trim().length <= 60;
  const bioValid = bio.length <= 160;
  const phoneValid = phone === "" || PHONE_E164_RE.test(phone);
  const canSave =
    dirty && !!username && usernameValid && displayValid && bioValid && phoneValid && !saving;

  const invalidateEverywhere = React.useCallback(async () => {
    await Promise.all([
      qc.invalidateQueries({
        queryKey: ["settings", "account", "edit-profile"],
      }),
      qc.invalidateQueries({
        queryKey: ["settings", "account", "profile-header"],
      }),
      qc.invalidateQueries({ queryKey: ["identity"] }),
      qc.invalidateQueries({
        predicate: (q) =>
          Array.isArray(q.queryKey) &&
          q.queryKey.some(
            (k) =>
              typeof k === "string" &&
              /profile|identity|me|chat|club|session|comment|message/i.test(k),
          ),
      }),
    ]);
    try {
      await notifyProfileUpdated({ data: {} });
    } catch {
      /* best-effort */
    }
  }, [qc]);

  const onPickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      toast.error("Please choose an image file");
      return;
    }
    if (f.size > MAX_AVATAR_BYTES) {
      toast.error("Image too large", { description: "Maximum 5 MB." });
      return;
    }
    setPendingFile(f);
  };

  const openCamera = async () => {
    const ok = await requestCameraAccess();
    if (!ok) return;
    cameraInputRef.current?.click();
  };

  const onCropConfirm = async (blob: Blob) => {
    setPendingFile(null);
    setUploadingAvatar(true);
    const previous = avatarUrl;
    try {
      const __uid = getClientUserId();
      if (!__uid) throw new Error("Session expired");
      const uid = __uid;
      const ext = blob.type === "image/webp" ? "webp" : "jpg";
      const contentType = blob.type === "image/webp" ? "image/webp" : "image/jpeg";
      const path = `${uid}/avatar-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("avatars")
        .upload(path, blob, { contentType, upsert: false });
      if (upErr) throw upErr;
      const { data: pub } = supabase.storage.from("avatars").getPublicUrl(path);
      // Cache-bust so stale CDN / auth-metadata copies refresh instantly across surfaces.
      const newUrl = `${pub.publicUrl}?v=${Date.now()}`;

      const { error: dbErr } = await supabase
        .from("profiles")
        .update({ avatar_url: newUrl })
        .eq("id", uid);
      if (dbErr) throw dbErr;

      await supabase.auth.updateUser({ data: { avatar_url: newUrl } }).catch(() => null);

      // best-effort delete previous avatar
      if (previous && previous.includes("/avatars/")) {
        const oldPath = previous.split("/avatars/")[1]?.split("?")[0];
        if (oldPath && oldPath.startsWith(uid + "/")) {
          supabase.storage
            .from("avatars")
            .remove([oldPath])
            .catch(() => null);
        }
      }

      setAvatarUrl(newUrl);
      await invalidateEverywhere();
      toast.success("Avatar updated");
    } catch (err: any) {
      setAvatarUrl(previous);
      const { logAvatarError } = await import("@/lib/avatar-errors");
      logAvatarError("upload", err, { size: blob.size, mime: blob.type });
      toast.error("Avatar upload failed", {
        description: err?.message ?? "Try again in a moment.",
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const onSave = async () => {
    setUsernameError(null);
    if (!canSave) return;
    setSaving(true);
    try {
      const __uid = getClientUserId();
      if (!__uid) {
        toast.error("Session expired");
        // An expired session mid-edit is an interruption, not a sign-out.
        // Come back to the form they were filling in.
        navigate({
          to: "/login",
          search: { redirect: "/settings/account/edit" } as never,
        });
        return;
      }
      const uid = __uid;

      if (username !== (profile?.username ?? "")) {
        const { data: clash } = await supabase
          .from("profiles")
          .select("id")
          .eq("username", username)
          .neq("id", uid)
          .maybeSingle();
        if (clash) {
          setUsernameError("Username already taken");
          toast.error("Username already taken");
          setSaving(false);
          return;
        }
      }

      const { error } = await supabase
        .from("profiles")
        .update(
          buildProfileUpdate(
            { displayName, username, bio, gender, phone },
            { gender: profile?.gender ?? null, phone: profile?.phone ?? null },
          ),
        )
        .eq("id", uid);
      if (error) {
        if (/duplicate|unique/i.test(error.message)) {
          setUsernameError("Username already taken");
          toast.error("Username already taken");
        } else {
          toast.error("Couldn't save changes", { description: error.message });
        }
        return;
      }

      await supabase.auth
        .updateUser({ data: { display_name: displayName.trim(), username } })
        .catch(() => null);

      await invalidateEverywhere();
      toast.success("Profile updated");
    } catch (err: any) {
      toast.error("Couldn't save changes", {
        description: err?.message ?? "Try again.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="relative min-h-dvh bg-background">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[42vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.32), transparent 70%)",
        }}
      />

      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <BackButton fallbackTo="/profile" />
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            Account
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">Edit profile</h1>
        </div>
      </header>

      <SafeScrollPadding role="main" withActionBar className="relative z-10 px-5">
        {isError && !profile ? (
          <div role="alert" data-testid="edit-profile-failed" className="mt-8 text-center">
            <p className="text-sm text-pearl">We couldn&apos;t load your profile, so editing is paused to protect your details.</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-4 rounded-full border border-border/60 px-4 py-2 text-xs font-semibold text-pearl"
            >
              Try again
            </button>
          </div>
        ) : isLoading || !profile ? (
          <div className="mt-5 space-y-4">
            <Skeleton className="h-32 w-full rounded-3xl" />
            <Skeleton className="h-48 w-full rounded-3xl" />
          </div>
        ) : (
          <>
            {/* Avatar card */}
            <motion.section
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="mt-5 rounded-3xl border border-border bg-card/50 p-5 backdrop-blur-md"
              style={{
                boxShadow:
                  "0 1px 0 0 oklch(1 0 0 / 0.05) inset, 0 30px 60px -40px oklch(0.42 0.12 160 / 0.45)",
              }}
            >
              <div className="flex flex-col items-center gap-4">
                <div className="relative">
                  {membership.isResolved && membership.tier ? (
                    <AvatarTier
                      userId={profile.id}
                      avatarUrl={avatarUrl}
                      displayName={displayName || username}
                      size={112}
                      tier={asDisplayTier(membership.tier)}
                      noOpen
                    />
                  ) : (
                    <PlayerAvatar
                      userId={profile.id}
                      avatarUrl={avatarUrl}
                      displayName={displayName || username}
                      size={112}
                      tier={null}
                      noOpen
                    />
                  )}
                  {uploadingAvatar && (
                    <div className="absolute inset-0 grid place-items-center rounded-full bg-obsidian/70 backdrop-blur-sm">
                      <Loader2 className="h-6 w-6 animate-spin text-emerald-glow" />
                    </div>
                  )}
                </div>

                <div className="flex w-full gap-2">
                  <button
                    type="button"
                    onClick={openCamera}
                    disabled={uploadingAvatar}
                    className="flex flex-1 items-center justify-center gap-2 rounded-full border border-border bg-card/60 px-4 py-2.5 text-[12px] font-semibold uppercase tracking-[0.18em] text-mist transition hover:border-emerald-core/40 hover:text-pearl disabled:opacity-60"
                  >
                    <Camera className="h-4 w-4" /> Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingAvatar}
                    className="flex flex-1 items-center justify-center gap-2 rounded-full border border-border bg-card/60 px-4 py-2.5 text-[12px] font-semibold uppercase tracking-[0.18em] text-mist transition hover:border-emerald-core/40 hover:text-pearl disabled:opacity-60"
                  >
                    <ImageIcon className="h-4 w-4" /> Gallery
                  </button>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={onPickFile}
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="user"
                  className="hidden"
                  onChange={onPickFile}
                />
              </div>
            </motion.section>

            {/* Fields */}
            <motion.section
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.05 }}
              className="mt-5 rounded-3xl border border-border bg-card/50 p-5 backdrop-blur-md"
              style={{
                boxShadow:
                  "0 1px 0 0 oklch(1 0 0 / 0.05) inset, 0 30px 60px -40px oklch(0.42 0.12 160 / 0.45)",
              }}
            >
              <header className="mb-4 flex items-center gap-2">
                <User className="h-3.5 w-3.5 text-gold" />
                <h2 className="font-display text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
                  Personal info
                </h2>
              </header>

              <Field
                label="Display name"
                hint={`${displayName.trim().length}/60`}
                error={!displayValid ? "Required (1–60 chars)" : null}
              >
                <input
                  type="text"
                  value={displayName}
                  maxLength={60}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full rounded-xl border border-border bg-background/60 px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-glow/50 focus:outline-none"
                />
              </Field>

              <Field
                label="Username"
                hint={`${username.length}/20`}
                error={
                  usernameError ?? (username && !usernameValid ? "3–20 chars: a-z, 0-9, _" : null)
                }
              >
                <div className="relative">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-mist">
                    @
                  </span>
                  <input
                    type="text"
                    value={username}
                    maxLength={20}
                    onChange={(e) => {
                      setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""));
                      setUsernameError(null);
                    }}
                    placeholder="yourhandle"
                    className="w-full rounded-xl border border-border bg-background/60 pl-8 pr-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-glow/50 focus:outline-none"
                  />
                </div>
              </Field>

              <Field
                label="Bio"
                hint={`${bio.length}/160`}
                error={!bioValid ? "Max 160 chars" : null}
              >
                <Textarea
                  value={bio}
                  maxLength={160}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Tell others a bit about you (optional)"
                  rows={3}
                  className="resize-none rounded-xl border-border bg-background/60 text-pearl placeholder:text-mist focus-visible:ring-emerald-glow/40"
                />
              </Field>

              <Field label="Category" hint="For men's / women's sessions">
                <div className="grid grid-cols-2 gap-2">
                  {(["male", "female"] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGender(g)}
                      aria-pressed={gender === g}
                      className={cn(
                        "rounded-xl border px-3 py-3 text-sm font-medium transition",
                        gender === g
                          ? "border-emerald-glow/60 bg-emerald-500/10 text-pearl"
                          : "border-border bg-background/60 text-mist hover:text-pearl",
                      )}
                    >
                      {g === "male" ? "Male" : "Female"}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] text-mist">
                  We use this to match you to men's and women's sessions. Editable anytime.
                </p>
              </Field>
            </motion.section>

            {/* Contact — email (verified via auth) + editable phone */}
            <section className="mt-5 grid gap-3 sm:grid-cols-2">
              <ContactStatusCard
                icon={<Mail className="h-4 w-4" />}
                label="Email"
                value={contact.email ?? "Not set"}
                verified={contact.emailConfirmed}
              />
              <div className="rounded-2xl border border-white/10 bg-card/40 p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-mist">
                    <Phone className="h-4 w-4" />
                    <span>Phone</span>
                  </div>
                  {phone !== "" &&
                    (phoneValid ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                        <Check className="h-3.5 w-3.5" /> Valid format
                      </span>
                    ) : (
                      <span className="text-[11px] font-medium text-amber-400">Check format</span>
                    ))}
                </div>
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="+60123456789"
                  value={phone}
                  onChange={(e) => setPhone(normalizePhoneInput(e.target.value))}
                  className={cn(
                    "w-full rounded-xl border bg-obsidian/40 px-3 py-2 text-sm text-foreground outline-none transition",
                    "focus:ring-2 focus:ring-emerald-glow/40",
                    phone === "" || phoneValid
                      ? "border-white/10 focus:border-emerald-glow/50"
                      : "border-amber-500/50",
                  )}
                  aria-invalid={phone !== "" && !phoneValid}
                />
                <p className="mt-1.5 text-[11px] text-mist">
                  Include country code (e.g. +60 for Malaysia, +44 UK, +1 US). Leave blank to
                  remove.
                </p>
              </div>
            </section>
          </>
        )}
      </SafeScrollPadding>

      {/* Shared keyboard-, safe-area-, and bottom-nav-aware save bar. */}
      {!isLoading && profile && (
        <StickyActionBar
          className="bg-background/92 px-5 backdrop-blur-md"
          innerClassName="flex-col gap-0"
        >
          <p
            className="mb-2 text-center text-[10px] font-semibold uppercase tracking-[0.22em] text-mist"
            aria-live="polite"
          >
            {saving
              ? "Saving your profile…"
              : canSave
                ? "Tap save to publish your changes"
                : dirty
                  ? "Fix highlighted fields to enable save"
                  : "Edit any field above to enable save"}
          </p>
          <motion.button
            type="button"
            onClick={onSave}
            disabled={!canSave}
            whileTap={{ scale: 0.985 }}
            className={cn(
              "flex w-full items-center justify-center gap-2 rounded-full bg-gradient-emerald px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-emerald-soft transition",
              !canSave && "opacity-50",
            )}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {saving ? "Saving" : "Save changes"}
          </motion.button>
        </StickyActionBar>
      )}

      <AvatarCropModal
        file={pendingFile}
        ringFrom="oklch(0.78 0.18 160)"
        ringTo="oklch(0.42 0.12 160)"
        onCancel={() => setPendingFile(null)}
        onConfirm={(blob) => onCropConfirm(blob)}
      />
    </div>
  );
}

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-4 last:mb-0">
      <div className="mb-1.5 flex items-center justify-between">
        <label className="text-[11px] font-semibold uppercase tracking-[0.18em] text-mist">
          {label}
        </label>
        {hint && <span className="text-[10px] text-mist">{hint}</span>}
      </div>
      {children}
      {error && <p className="mt-1.5 text-[11px] text-rose-400">{error}</p>}
    </div>
  );
}

function ContactStatusCard({
  icon,
  label,
  value,
  verified,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  verified: boolean;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card/50 px-4 py-3">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-background/60 text-mist">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-mist">{label}</p>
        <p className="truncate text-sm text-pearl">{value}</p>
      </div>
      <span
        className={cn(
          "flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em]",
          verified
            ? "border-emerald-glow/40 bg-emerald-500/10 text-emerald-glow"
            : "border-amber-400/40 bg-amber-500/10 text-amber-300",
        )}
      >
        {verified ? <ShieldCheck className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
        {verified ? "Verified" : "Unverified"}
      </span>
    </div>
  );
}
