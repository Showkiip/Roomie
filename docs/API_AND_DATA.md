# Roomie API and data contract

All feature routes require `Authorization: Bearer <session token>`. The server derives apartment and
member identity from the token. Payers, assignees and selected participants must belong to that
apartment. Responses use `Cache-Control: no-store`. Unknown and other-apartment records both
return 404. Amounts are integer minor units (100 = 1 EUR or 1 CZK); each entry is positive and at
most 100,000,000 minor units. Errors: 400 validation, 401 session, 403 ownership, 404 unavailable,
409 finalized/conflicting retry, 429 rate limit, 500 internal, 502 scan provider, 503 scan unavailable.

## Migrations and persistence

Docker initializes `001_initial.sql` on a new volume. Run `npm run migrate` after pulling changes:
`002_shopping.sql` adds shopping; `003_household.sql` adds chores, expenses and shares, settlements,
contribution goals/entries, receipts/items/claims and financial request results. `004_everyday.sql` adds repeating chore series, correction metadata
and private recovery hashes. `005_flexible_chores.sql` adds calendar-month recurrence, multiple
assignees, shared assignment mode and an audit history for switched turns. Existing single assignees
are backfilled into the new array. Upgrades are recorded
and transactional, preserving existing apartments, sessions and data. Never delete a volume to upgrade.
Docker defaults to host port 5433; `ROOMIE_DATABASE_PORT` overrides it. Match `DATABASE_URL`.
The migration runner can also initialize an empty hosted database. Production startup runs it before
listening and serves the exported web app at `/` with these API endpoints prefixed by `/api`.
Local API development retains the unprefixed endpoint paths. See [deployment](DEPLOYMENT.md).

## Apartment and session

- `POST /apartments { apartmentName, displayName, currency? }` → 201 `{ apartment, member, token, expiresAt }`.
  Currency is EUR or CZK, with API default CZK; the app initially selects EUR. Codes are six random
  characters from a 32-character alphabet, with collision retries. Codes are invitations, not bearer tokens.
- `POST /apartments/join { inviteCode, displayName }` → the same shape. Case and whitespace normalize.
  Accepts new six-character alphanumeric codes and existing 12-character hexadecimal codes.
- `GET /me` → `{ apartment, member }`; `GET /members` → `{ members }`.
- `POST /sessions/logout` → 204, revoking only this session and retaining the member and their balance.
- `GET /health`, `GET /health/database` are public health checks.

Apartment fields: `id, name, inviteCode, currency, createdAt`. Member fields:
`id, apartmentId, displayName, createdAt`. Sessions are random 32-byte base64url bearer tokens,
stored only as SHA-256 hashes with a 30-day expiry. Native storage uses SecureStore; web uses
localStorage. Joining with an apartment invitation creates a new member. Private recovery restores the existing member.
Create/join are transactional and allow 10 requests/IP/10 minutes; the prototype limiter is in memory.

## Shopping

- `GET /shopping` → `{ items }`, pending first, newest first within each group.
- `POST /shopping { name }` → 201 `{ item }` (1–120 trimmed characters).
- `PATCH /shopping/:id { purchased: boolean }` → `{ item }`.
- `DELETE /shopping/:id` → 204.

Item fields: `id, apartmentId, name, purchased, createdBy, createdAt`. Either roommate can edit or
remove. Explicit completion states are retryable without toggling unexpectedly. Adds are not
idempotent: refresh after an uncertain result before adding again. Offline writes are not queued.

## Chores

- `GET /chores` → `{ chores }`, incomplete first, due date then creation order.
- `POST /chores { title, assignedTo?, assignedMemberIds?, dueDate?, intervalDays?, intervalMonths?, assignmentMode?, rotationMemberIds?, requestId? }` → 201 `{ chore }`.
  Title 1–120 characters, assignee an apartment member or null, due date a valid YYYY-MM-DD or null.
- `POST /chores/batch { requestId, titles, rotationMemberIds, assignmentMode?, dueDate?, intervalDays?, intervalMonths? }`
  → 201 `{ chores }`. Creates 1–20 unique trimmed titles atomically. Requires at least one selected
  apartment member. Retrying the same request returns the original whole plan without duplicates.
- `PATCH /chores/:id/assignment { assignedMemberIds, expectedAssignedMemberIds, reason? }` → `{ chore }`.
  Select one or more unique apartment members to cover this unfinished occurrence. A stale expected
  assignment returns 409; an already-saved target is safe to retry. Completed chores must be reopened.
  The reason defaults to “Roommate unavailable”; otherwise require 1–160 trimmed characters.
  Records who switched the turn, when, the reason and the before/after assignments.
- `PATCH /chores/:id { completed: boolean }` → `{ chore }`.
- `DELETE /chores/:id` → 204.

Chore fields: `id, title, assignedTo, assignedMemberIds, dueDate, completed, createdBy, createdAt,
assignmentChangedBy, assignmentChangedAt, assignmentReason`. `assignedTo` retains the first assignee
for older clients; new clients use the full array. Anyone in the same
apartment can complete, reopen or remove a chore. Date-only strings preserve the chosen calendar day.

## Financial writes and balance rules

Every POST below, except scanning, requires a UUID `requestId` in its JSON body. The result is stored
in `financial_requests` in the same transaction as the entry. Concurrent writes lock the apartment.
An identical retry returns the same status and result; changing its path/body with the same key returns
409. The mobile form retains its key and submitted input after a timeout or server error and offers a
safe retry. The exact pending request is also persisted locally and can be confirmed from Money after
a reload. Unsubmitted chore, expense, fund, contribution and receipt forms are saved per member.
Chore creation accepts an optional requestId and uses the same transactional retry result store.

Balance = paid expenses − expense shares + payments sent − payments received.
Positive means owed, negative means owing. Matching creditors/debtors deterministically simplifies
balances across the household. Contribution entries are a separate ledger and do not affect balances.
Equal splits sort member IDs and allocate remaining cents to the first IDs. Custom shares must be
nonnegative integers summing exactly to the total. At least one participant is required, without duplicates.

- `GET /money` → `{ balances, transfers, expenses, settlements, contributions }`, from a consistent DB snapshot.
  Balances: `{ memberId, displayName, balanceMinor }`; transfers:
  `{ fromMember, toMember, amountMinor }`. Expenses/payments return the latest 100 entries.
- `POST /expenses { requestId, description, totalMinor, paidBy, mode, memberIds? , shares? }`
  → 201 `{ expenseId }`. Mode `equal` requires memberIds; `custom` requires
  `shares: [{ memberId, amountMinor }]`. Payer and participants are checked against apartment membership.
- `POST /settlements { requestId, toMember, amountMinor }` → 201 `{ settlementId }`.
  The sender is always the session member. The amount must not exceed their current simplified
  debt to that recipient. A settlement records a payment already made; Roomie transfers no money.
- `POST /contributions { requestId, title, targetMinor }` → 201 `{ contributionId }`.
- `POST /contributions/:id/entries { requestId, amountMinor }` → 201 `{ entryId }`.
  Contributor is always the session member. Goals can be exceeded: remaining = max(goal − sum, 0),
  surplus = max(sum − goal, 0). Entries are recorded contributions, not verified bank payments.

Expense fields: `id, description, totalMinor, paidBy, shares, createdAt`.
Fund fields: `id, title, targetMinor, contributedMinor, createdBy, entries` with
entries `{ id, memberId, amountMinor }`. Payment fields add `id, createdAt` to the transfer fields.

## Receipts

- `GET /receipts/capabilities` → `{ scanningEnabled }`. Enabled by a server-side `OPENAI_API_KEY`.
- `POST /receipts/scan { image }` → `{ items: [{ name, amountMinor }], totalMinor, currency }`.
  Image is a JPEG/PNG/WebP base64 data URL under 4 MB. Photo reading uses the OpenAI Responses
  API and strict structured output, with `store: false` and a 45-second provider timeout. Roomie
  does not persist images or log keys. No roommate IDs or assignments are requested from AI.
  A scan is limited to 10/IP/10 minutes, requires authentication, rejects differing currency,
  invalid/empty items and invalid prices. Client timeout is 55 seconds. No provider key means 503;
  manual receipt entry continues working. Printed totals and prices are reviewed before sharing.
- `GET /receipts` → `{ receipts }`, listing pending drafts for the apartment.
- `POST /receipts { requestId, description, paidBy, items: [{ name, amountMinor }] }`
  → 201 `{ receiptId }`. 1–100 positive-price items, bounded total, no image stored.
- `PATCH /receipts/:id/items/:itemId { claimed: boolean }` → `{ saved: true }`.
  Only the session member’s dot changes, regardless of supplied member IDs. Explicit states are
  idempotent. Claims lock the receipt to serialize with finalization.
- `POST /receipts/:id/finalize { requestId, mode, memberIds? }` → 201 `{ expenseId }`.
  Only the creator can finalize. Mode `items` requires every item to have at least one claimant;
  each line is divided among its claimants with exact deterministic rounding. Mode `equal` splits
  the full total among selected apartment members. Finalization creates one expense and locks
  the draft against further claims or finalizations. Financial request retries return the existing result.
- `DELETE /receipts/:id` → 204, creator only, draft only.

Receipt fields: `id, description, paidBy, createdBy, expenseId, createdAt, items`, where items are
`{ id, name, amountMinor, memberIds }`. Finalized receipts disappear from drafts and appear as expenses.

## Synchronization and acceptance

Each active tab fetches on focus/pull-to-refresh and polls at 10-second intervals while the app is
foregrounded. Polls stop on tab blur and don't write while backgrounded. Shopping prevents stale
responses replacing a confirmed write; resources sequence reads to retain the latest response.
Writes wait for server confirmation. Failed requests show an error; no demo data or fake success is used.

`backend/test/household.test.js` verifies short/legacy invites, currency, chores, validation,
apartment isolation, rounding, personalized balances, partial/full settlement, concurrent financial
retries, fund totals/surplus, receipt extraction validation, self-only claims, ownership, finalization
and restart persistence in a temporary PostgreSQL schema. Existing onboarding/shopping tests remain.
Native camera permissions, capture and QR scanning still require physical-phone acceptance.
Events, announcements, server push notifications and bank transfers are not implemented.

## Recurrence, reminders and corrections

Chore creation accepts `intervalDays` 0 (once), 1, 7 or 14, or `intervalMonths: 1` with `intervalDays: 0`.
Monthly occurrence dates stay anchored to the original calendar day: Jan 31 → Feb 28 → Mar 31
(Feb 29 in leap years). The new UI offers weekly, every two weeks, monthly and once; existing daily
repeats remain supported. Repeating chores require a valid first due date
within one year and an ordered list of unique apartment-member IDs in `rotationMemberIds`.
With `assignmentMode: 'rotate'` (default), the first member takes the first occurrence; subsequent
dates rotate deterministically. Batch chores stagger their first assignees across the selected list.
With `'together'`, every selected roommate is assigned each occurrence. One-off batches can share
chores out or assign them together too. Switching changes only the chosen occurrence, leaving the
series and future turns untouched. Home, Mine and reminder feeds include each assigned member.
Chore fields add `repeat: null | { id, intervalDays, intervalMonths, assignmentMode, rotationMemberIds, active }`. Each occurrence has its own ID,
completion state and due date. GET /chores lazily materializes due occurrences under row locks,
with a unique series/date index and a generated-through cursor. Completion never advances rotation;
removing an occurrence does not recreate it. Due dates use the apartment’s current Prague calendar.
At most 400 overdue occurrences per series are materialized in one read to bound catch-up work.

- `POST /chore-series/:id/stop {}` → `{ saved: true }`, creator only. Stops generation and removes
  future incomplete occurrences, retaining current/overdue/completed history.
- `GET /reminders` → `{ chores: [{ key,title,dueDate }], receipts: [{ id,description,createdAt }] }`.
  Returns only this member’s unfinished assigned chores and pending receipts with items not selected
  by them. Projects active recurring turns for 30 days; series/date keys stay stable after materialization.
- `POST /expenses/:id/void { requestId,reason }`, `/settlements/:id/void`, and
  `/contribution-entries/:id/void` → 200 `{ correctedId }`. Creator/sender/contributor only.
  A reason is required (1–160 trimmed characters). Corrections set `voided_at,voided_by,correction_reason`
  and preserve the original rows. Voided entries are excluded from balances and contribution sums.
  An already-voided entry is not applied twice and retains its first reason. /money includes correction
  metadata; expenses also expose createdBy. Receipt corrections do not reopen the finalized draft.

Mobile reminder preferences and schedule history are stored per member/device. The native adapter
requests permission only on explicit enablement, schedules at most 40 future notifications and reconciles
cancellations/changed times. Persisted schedule timestamps prevent a delivered reminder being scheduled
again. Logout cancels Roomie notifications. These are local schedules; newly shared data syncs while
foregrounded, on confirmed writes and at one-minute intervals. Browser uses a truthful unavailable
adapter and still shows upcoming chores. Physical delivery and notification taps require device testing.

## Identity recovery

- `POST /identity/recovery {}` authenticated → 201 `{ recoveryKey }`, a private `ROOMIE-` prefixed
  random 32-byte base64url key. Only its SHA-256 hash is stored. Generation replaces the prior key.
- `DELETE /identity/recovery` authenticated → 204, revoking the key without signing out the device.
- `POST /identity/recover { recoveryKey,requestId }` public → `{ apartment,member,token,expiresAt }`.
  Rate limited to 10/IP/10 minutes. Uses the existing member, revokes their previous sessions and consumes
  the key under a row lock. A different request ID cannot reuse a consumed key. Identical retries derive
  the same session token via HMAC keyed by the private recovery secret, so a lost response is recoverable
  without storing plaintext tokens or creating duplicate members. Expired/revoked recovery sessions cannot
  be reissued by replaying the old request. Other roommates’ sessions are unchanged.

Native recovery attempts use SecureStore; browser attempts use sessionStorage. Recovery secrets are
submitted in JSON rather than URLs. The UI explains that the key grants profile access and is shown only
when created. Recovery QR codes encode the private key itself and are distinct from apartment invitations.
