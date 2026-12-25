import pathlib, sys


def patch(path, old, new):
    p = pathlib.Path(path)
    s = p.read_text(encoding="utf-8")
    n = s.count(old)
    if n != 1:
        print("UNEXPECTED COUNT", n, path)
        sys.exit(1)
    p.write_text(s.replace(old, new), encoding="utf-8")
    print("patched", path)


ven = "src/components/sessions/VenueConfirmationCard.tsx"
old1 = '''      {showDirty && (
        <p className="mt-2 text-[11px] font-medium text-amber-200">
          Unsaved venue change — {persisted ? "Save venue" : "Confirm venue"} to persist.
        </p>
      )}'''
new1 = '''      {showDirty && (
        <p className="mt-2 text-[11px] font-medium text-amber-200">
          {persisted
            ? "Unsaved venue change — Save venue to persist."
            : "Selected venue — saved with the session when you create it."}
        </p>
      )}'''
patch(ven, old1, new1)

route = "src/routes/sessions.new.tsx"
old2 = '''  const start = form.start_at ? new Date(form.start_at) : null;

  // Live joined count'''
new2 = '''  const start = form.start_at ? new Date(form.start_at) : null;
  const end = form.end_at ? new Date(form.end_at) : null;

  // Live joined count'''
patch(route, old2, new2)

old3 = '''          <Stat k={t("sessions.create.review.when")} v={start ? start.toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—"} />'''
new3 = '''          <Stat k={t("sessions.create.review.when")} v={start ? `${start.toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}${end && !isNaN(end.getTime()) ? ` – ${end.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}` : ""}` : "—"} />'''
patch(route, old3, new3)
print("done")
