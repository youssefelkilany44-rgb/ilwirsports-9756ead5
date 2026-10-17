# Contract — Admin user journey (FR-018, FR-019) · `src/lib/admin-user-journey.functions.ts`

```ts
listUserJourney: createServerFn({ method: "GET" })
  input  { userId: uuid, cursor?: string /* base64url JSON {t:string|null, s:Source, id:string} */, limit?: 1..50 (default 25) }
  output { events: JourneyEvent[], nextCursor: string | null, sources: Source[], partial: Source[] /* adapters that errored */ }
```

Algorithm
1. `assertAdmin(caller)` (canonical helper). On deny: write `admin_audit_log {action:"admin.user_journey.denied", actor_id:caller, resource_type:"user", resource_id:userId, metadata:{}}` (real columns: action, actor_id, actor_email, before, after, metadata, resource_type, resource_id — `types.ts` admin_audit_log) then throw.
2. For each adapter: select rows for `userId` strictly after cursor in order `(ts DESC NULLS LAST, id DESC)`, `limit+1`. Explicit column lists only.
3. Merge all, sort `(occurred_at DESC NULLS LAST, source ASC, id DESC)`, take `limit`; `nextCursor` = last event key if more remain.
4. Write one `admin_audit_log {action:"admin.user_journey.read", actor_id:caller, resource_type:"user", resource_id:userId, metadata:{limit, cursorPresent, partial}}`.

Adapters (source → table · timestamp · label · excluded columns)
| source | table | ts | excluded |
|---|---|---|---|
| profile | profiles | created_at | email, phone, address, dob (use `id, display_name, username, avatar_url, created_at` only) |
| onboarding | profiles / onboarding fields | onboarding completed timestamp if present else null (OD-7) | as above |
| session_participant | session_participants | joined_at / created_at, checked_in_at | qr_token |
| session_host | sessions (host_id = user) | created_at | qr_token, payment_qr_url, host_phone |
| participant_payment | participant_payments | created_at | proof image URLs, account numbers |
| order | orders | created_at | shipping address, phone, email |
| club_member / club_membership | club_members, club_memberships | created_at / joined_at | — |
| support_thread | support_threads | created_at | message bodies (label = subject/status only) |
| report | reports | created_at | reporter contact |
| suspension | user_suspensions | created_at | — |
| membership_event | membership_billing_events, membership_provider_subscriptions | created_at | provider payloads |
| analytics_page | analytics_events (name = page/view kinds only) | created_at | props beyond path; **any worship path dropped (FR-042)** |

Exact column names are confirmed in T033 against `src/integrations/supabase/types.ts` (grep; never read whole file). A missing timestamp ⇒ `occurred_at:null` ("time unknown"), never synthesized.
