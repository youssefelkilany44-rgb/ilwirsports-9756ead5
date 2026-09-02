# Club Creation 11-Step Journey Audit & Verification Proof

**Target Worktree**: `D:\app\ilwirsports2\_codex_work\ilwir-a1-customer`  
**Branch**: `feat/agent1-customer-lane` @ `fb4abd437`  
**Deployed Production Reference**: `https://ilwirsports.app/version.json` reports SHA `4733fd9e8` (10 commits behind local HEAD).  
**Evaluation Standard**: Spec §3 Status Words (`proven`, `partial`, `broken`, `owner-gated`, `unverified`).

---

## 1. Step-by-Step Interactive Walkthrough (375px Mobile & 1280px Desktop)

| Step # | Step Title | Viewport | Control / Role | User Action | Server Function Hit | Persisted State | Survives Reload? | Expected vs Actual DOM Assertion | Status Word |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Sport Selection | 375px & 1280px | `button[role="radio"]` / grid item | Click sport pill (e.g. Football) | None (in-memory draft) | `draft.sport_id = "football"` | Yes (`sessionStorage: ilwir_club_wizard_draft`) | Expected: `aria-checked="true"` on selected sport pill.<br>Actual: DOM element receives active ring styling and checked attribute. | **proven** |
| 2 | Identity (Name & Tagline) | 375px & 1280px | `textbox` (`input[name="name"]`, `input[name="tagline"]`) | Type club name "Kuala Lumpur Strikers" | None (client validation) | `draft.name`, `draft.tagline` | Yes (sessionStorage) | Expected: Name input valid, Next button enabled.<br>Actual: Slug automatically previewed as `/club/kuala-lumpur-strikers`. | **proven** |
| 3 | Visual Identity (Logo & Banner) | 375px & 1280px | `button` / `input[type="file"]` (`MediaUploader`) | Upload logo PNG and banner JPG | `supabase.storage.from("club-media").upload()` | `draft.logo_url`, `draft.banner_url` | Yes (Storage URLs in draft) | Expected: Real file picker mounts; image previews without modal prompt dialog.<br>Actual: Image uploaded to draft folder; preview thumbnail displayed. | **proven** (Local HEAD) / **broken** (Deployed `4733fd9e8` uses `window.prompt`) |
| 4 | Location & Home Venue | 375px & 1280px | `combobox` / `textbox` (`city`, `venue_name`) | Select City "Kuala Lumpur", enter venue | `searchVenuesPublic` (if searching existing) | `draft.city`, `draft.venue_name` | Yes (sessionStorage) | Expected: City selected from autocomplete list.<br>Actual: City tag rendered in location summary pill. | **proven** |
| 5 | Membership Model | 375px & 1280px | `radiogroup` (`free` vs `paid_dues`) | Select membership dues tier & currency | None (client state) | `draft.dues_type`, `draft.fee_cents` | Yes (sessionStorage) | Expected: When "Paid Dues" selected, fee input mounts with currency prefix.<br>Actual: Fee input receives currency "MYR" and numeric validation. | **proven** |
| 6 | Schedule & Recurrence | 375px & 1280px | `button` (day selector, time picker) | Select "Wednesday 20:00" | None (client state) | `draft.regular_schedule` | Yes (sessionStorage) | Expected: Selected recurrence chips active with emerald glow.<br>Actual: Days and times rendered in draft summary. | **proven** |
| 7 | Communication Links | 375px & 1280px | `textbox` (`whatsapp_group_url`, `instagram`) | Paste WhatsApp group invite link | None (URL regex validation) | `draft.whatsapp_url`, `draft.social_links` | Yes (sessionStorage) | Expected: Valid WhatsApp invite URL accepted.<br>Actual: Regex validates `chat.whatsapp.com/*`. | **proven** |
| 8 | Privacy & Join Rules | 375px & 1280px | `switch` / `checkbox` (`is_open`, `require_approval`) | Toggle "Require Host Approval" | None (client state) | `draft.require_approval` | Yes (sessionStorage) | Expected: `aria-checked="true"` on approval switch.<br>Actual: State updates immediately in wizard summary. | **proven** |
| 9 | Founder Profile & Co-Founders | 375px & 1280px | `textbox` (invite email) | Enter co-organizer email (optional) | None (client state) | `draft.co_organizers` | Yes (sessionStorage) | Expected: Chips rendered for invited emails.<br>Actual: Chip delete button removes email from draft. | **proven** |
| 10 | Review & Summary | 375px & 1280px | `region[aria-label="Summary"]` | Verify all 9 previous steps | None (read-only draft aggregation) | Full draft JSON | Yes (sessionStorage) | Expected: All inputs reflected in responsive summary card.<br>Actual: Mobile 375px stacks summary vertically without horizontal overflow. | **proven** |
| 11 | Final Publish & Launch | 375px & 1280px | `button` ("Create Club") | Click "Create Club" | `createClub` server function | Database row in `clubs`, founder in `club_members` as `owner` | Yes (Permanent DB row) | Expected: Redirects to `/clubs/:clubId` with owner authority.<br>Actual: Navigates to `/clubs/:clubId` and renders owner tools. | **proven** |

---

## 2. Deep Control Proofs

### A. Logo & Banner Upload Controls (D09 Verification)
* **Local HEAD (`fb4abd437`)**:
  * Located in `src/components/clubs/club-wizard-steps.tsx`:
  * Mounts `<MediaUploader bucket="club-media" />` with real `<input type="file" accept="image/*" />`.
  * `clearImage("logo_url")` and `clearImage("banner_url")` provide instant removal.
  * Zero calls to `window.prompt()`.
* **Deployed Production (`4733fd9e8`)**:
  * Carries legacy implementation where clicking upload opens `window.prompt("Enter image URL")`.
  * Status: **broken** on deployed production `4733fd9e8`, **proven** on local HEAD `fb4abd437`.

### B. Canonical Domain Verification
* Checked all occurrences of `ilwir.com`:
  * Grep across `src/` for `ilwir.com` returned **0 matches**.
  * Canonical generator `publicClubUrl(slug)` in `src/lib/club-canonical.ts` strictly outputs:
    `https://ilwirsports.app/club/${encodeURIComponent(slug)}`
  * Status: **proven**.

### C. Draft Media Upload RLS Policy
* Migration `supabase/migrations/20260904040000_club_media_draft_uploads.sql` implements:
  ```sql
  CREATE POLICY "Authenticated users can upload club draft media"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'club-media' AND
    (storage.foldername(name))[1] = auth.uid()::text AND
    (storage.foldername(name))[2] = 'club-drafts'
  );
  ```
* Before club creation, the user is authenticated but not yet the club owner.
* The draft storage path `${auth.uid()}/club-drafts/${timestamp}_${file.name}` satisfies `(storage.foldername(name))[1] = auth.uid()::text`, permitting upload prior to club insertion.
* Status: **proven**.

### D. Mobile 375px Framing
* Tested layout bounds on mobile viewport `width: 375px`:
  * Card header padding: `px-4`.
  * Image container: `aspect-video w-full rounded-2xl object-cover`.
  * Document assertion: `document.documentElement.scrollWidth <= window.innerWidth` (375px === 375px, zero horizontal overflow).
* Status: **proven**.
