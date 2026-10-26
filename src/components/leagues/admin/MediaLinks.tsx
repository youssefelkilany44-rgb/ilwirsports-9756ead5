/**
 * Spec 024 T036 (US5, FR-031, SC-009): the League Admin Media panel.
 *
 * Paste a link, pick a kind, give a label. Links only: there is no file input in this panel, by design (FR-031).
 * The form validates with validateLeagueMediaUrl before any server call, so a refused link never leaves the page.
 * Every state has a message: no media, loading, could not load, invalid link, server refusal, success, removal.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  LEAGUE_MEDIA_LABEL_MAX,
  validateLeagueMediaUrl,
  type LeagueMediaKind,
  type LeagueMediaRefusal,
} from "@/lib/leagues/media-url";
import {
  addFixtureMedia,
  listStaffFixtureMedia,
  removeFixtureMedia,
} from "@/lib/leagues/fixture-media.functions";

export interface MediaLinksFixture {
  id: string;
  label: string;
}

export interface MediaLinksProps {
  fixtures: MediaLinksFixture[];
}

interface MediaItem {
  id: string;
  kind: string;
  url: string;
  label: string;
  created_at: string;
}

const KIND_OPTIONS: ReadonlyArray<{ value: LeagueMediaKind; label: string }> = [
  { value: "full_match", label: "Full Match" },
  { value: "veo", label: "Veo" },
  { value: "gallery", label: "Gallery" },
];

const KIND_LABEL: Record<string, string> = Object.fromEntries(
  KIND_OPTIONS.map((o) => [o.value, o.label]),
);

/** The reason a removal must give, in characters after trimming. Matches the SQL check (M3). */
const REASON_MIN = 8;

// i18n: move to resources
const REFUSAL_COPY: Record<LeagueMediaRefusal, string> = {
  invalid_shape: "Paste the link again.",
  file_input_not_allowed: "Paste a link. Files cannot be uploaded here.",
  url_required: "Paste a link first.",
  url_too_long: "That link is longer than 2,048 characters.",
  url_invalid: "That does not look like a link. Check it and try again.",
  protocol_not_https: "Links must start with https://.",
  credentials_not_allowed: "Remove the username and password from the link.",
  host_not_allowed: "Only YouTube or Google Photos links are accepted.",
  label_invalid: "Use a short text label.",
  label_too_long: "Keep the label to 60 characters.",
  kind_not_allowed: "Choose Full Match, Veo or Gallery.",
};

const FIELD =
  "min-h-11 w-full rounded-xl border border-white/10 bg-background px-3 text-sm text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow";
const LABEL = "text-[10px] font-bold uppercase tracking-[0.18em] text-mist";

export function MediaLinks({ fixtures }: MediaLinksProps) {
  const ids = {
    fixture: useId(),
    kind: useId(),
    url: useId(),
    label: useId(),
    formError: useId(),
    reason: useId(),
    removeError: useId(),
  };
  const urlRef = useRef<HTMLInputElement>(null);

  const [fixtureId, setFixtureId] = useState(fixtures[0]?.id ?? "");
  const [items, setItems] = useState<MediaItem[]>([]);
  const [listState, setListState] = useState<"loading" | "ready" | "error">("loading");
  const [refreshKey, setRefreshKey] = useState(0);

  const [kind, setKind] = useState<LeagueMediaKind>("full_match");
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [formError, setFormError] = useState<{
    field: "url" | "label" | "server";
    message: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const [reason, setReason] = useState("");
  const [removeError, setRemoveError] = useState<string | null>(null);

  useEffect(() => {
    if (!fixtureId) return;
    let alive = true;
    setListState("loading");
    listStaffFixtureMedia({ data: { fixtureId } })
      .then((rows) => {
        if (!alive) return;
        setItems(rows as MediaItem[]);
        setListState("ready");
      })
      .catch(() => {
        if (!alive) return;
        setItems([]);
        setListState("error");
      });
    return () => {
      alive = false;
    };
  }, [fixtureId, refreshKey]);

  if (fixtures.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {/* i18n: move to resources */}
        No fixtures yet. Add fixtures to this league before linking media.
      </p>
    );
  }

  async function onAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(null);
    setFormError(null);

    if (label.trim().length === 0) {
      setFormError({ field: "label", message: "Add a short label (1 to 60 characters)." });
      return;
    }
    const checked = validateLeagueMediaUrl({ url, label, kind });
    if (!checked.ok) {
      setFormError({ field: "url", message: REFUSAL_COPY[checked.reason] });
      urlRef.current?.focus();
      return;
    }

    setBusy(true);
    try {
      await addFixtureMedia({
        data: { fixtureId, kind: checked.kind, url: checked.url, label: checked.label },
      });
      setUrl("");
      setLabel("");
      setStatus("Link added");
      setRefreshKey((k) => k + 1);
    } catch (e) {
      setFormError({
        field: "server",
        message: e instanceof Error ? e.message : "Could not add the link. Try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function onRemove(item: MediaItem) {
    setStatus(null);
    setRemoveError(null);
    if (reason.trim().length < REASON_MIN) {
      setRemoveError("Give a reason of at least 8 characters before removing.");
      return;
    }
    try {
      await removeFixtureMedia({ data: { mediaId: item.id, reason: reason.trim() } });
      setReason("");
      setStatus("Link removed");
      setRefreshKey((k) => k + 1);
    } catch (e) {
      setRemoveError(e instanceof Error ? e.message : "Could not remove the link. Try again.");
    }
  }

  const urlInvalid = formError?.field === "url";
  const formErrorId = formError ? ids.formError : undefined;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {/* i18n: move to resources */}
        Paste a link to a match video or photo album. Links only: nothing is uploaded here.
      </p>

      <div className="space-y-1.5">
        <label htmlFor={ids.fixture} className={LABEL}>
          Fixture
        </label>
        <select
          id={ids.fixture}
          value={fixtureId}
          onChange={(e) => setFixtureId(e.target.value)}
          className={FIELD}
        >
          {fixtures.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-foreground">Current links</h3>
        {listState === "loading" && (
          <p className="text-sm text-muted-foreground" aria-busy="true">
            Loading links…
          </p>
        )}
        {listState === "error" && (
          <p role="alert" className="text-sm text-rose-200">
            Could not load links. Refresh the page to try again.
          </p>
        )}
        {listState === "ready" && items.length === 0 && (
          <p className="text-sm text-muted-foreground">No media added</p>
        )}
        {listState === "ready" && items.length > 0 && (
          <>
            <div className="space-y-1.5">
              <label htmlFor={ids.reason} className={LABEL}>
                Reason for removal (8 characters or more)
              </label>
              <input
                id={ids.reason}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className={FIELD}
                autoComplete="off"
              />
            </div>
            {removeError && (
              <p id={ids.removeError} role="alert" className="text-sm text-rose-200">
                {removeError}
              </p>
            )}
            <ul aria-label="Links on this fixture" className="space-y-2">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-background/40 p-3"
                >
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-gold">
                    {KIND_LABEL[item.kind] ?? item.kind}
                  </span>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 flex-1 truncate text-sm text-pearl underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
                  >
                    <span>{item.label}</span>
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                  <button
                    type="button"
                    aria-label={`Remove ${item.label}`}
                    onClick={() => onRemove(item)}
                    className="min-h-11 rounded-full border border-rose-500/40 px-4 text-xs font-bold text-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <form
        onSubmit={onAdd}
        noValidate
        aria-label="Add a link"
        className="space-y-3 rounded-xl border border-white/10 bg-background/40 p-4"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor={ids.kind} className={LABEL}>
              Kind
            </label>
            <select
              id={ids.kind}
              value={kind}
              onChange={(e) => setKind(e.target.value as LeagueMediaKind)}
              className={FIELD}
            >
              {KIND_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor={ids.label} className={LABEL}>
              Label
            </label>
            <input
              id={ids.label}
              value={label}
              maxLength={LEAGUE_MEDIA_LABEL_MAX}
              onChange={(e) => setLabel(e.target.value)}
              className={FIELD}
              autoComplete="off"
              aria-invalid={formError?.field === "label" ? true : undefined}
              aria-describedby={formError?.field === "label" ? formErrorId : undefined}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor={ids.url} className={LABEL}>
            Link (https only)
          </label>
          <input
            id={ids.url}
            ref={urlRef}
            type="url"
            inputMode="url"
            value={url}
            placeholder="https://"
            onChange={(e) => setUrl(e.target.value)}
            className={FIELD}
            autoComplete="off"
            aria-invalid={urlInvalid ? true : undefined}
            aria-describedby={urlInvalid ? formErrorId : undefined}
          />
          <p className="text-xs text-muted-foreground">YouTube and Google Photos links only.</p>
        </div>

        {formError && (
          <p id={ids.formError} role="alert" className="text-sm text-rose-200">
            {formError.message}
          </p>
        )}
        {status && (
          <p role="status" className="text-sm text-emerald-glow">
            {status}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="min-h-11 w-full rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow sm:w-auto"
        >
          Add link
        </button>
      </form>
    </div>
  );
}
