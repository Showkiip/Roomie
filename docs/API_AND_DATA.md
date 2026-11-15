# Roomie API and data contract

All feature routes require `Authorization: Bearer <session token>`. The server derives apartment and
member identity from the token. Payers, assignees and selected participants must belong to that
apartment. Responses use `Cache-Control: no-store`. Unknown and other-apartment records both
return 404. Amounts are integer minor units (100 = 1 EUR or 1 CZK); each entry is positive and at
most 100,000,000 minor units. Errors: 400 validation, 401 session, 403 ownership, 404 unavailable,
409 finalized/conflicting retry, 429 rate limit, 500 internal, 502 scan provider, 503 scan unavailable.

## Migrations and persistence

The backend applies migrations automatically on start (`npm run migrate` does the same on demand). Locally it uses the built-in PGlite database in `backend/.data/` unless `DATABASE_URL` is set. Migrations:
`002_shopping.sql` adds shopping; `003_household.sql` adds chores, expenses and shares, settlements,
contribution goals/entries, receipts/items/claims and financial request results. `004_everyday.sql` adds repeating chore series, correction metadata
and private recovery hashes. `005_flexible_chores.sql` adds calendar-month recurrence, multiple
assignees, shared assignment mode and an audit history for switched turns. Existing single assignees
are backfilled into the new array. Upgrades are recorded
and transactional, preserving existing apartments, sessions and data.
The migration runner can also initialize an empty hosted database. Production startup runs it before
listening and serves the exported web app at `/` with these API endpoints prefixed by `/api`.
Local API development retains the unprefixed endpoint paths. See [Hostinger deployment](HOSTINGER_AND_APK.md).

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

- `GET /shopping` → `{ items, lists, suggestions }`, apartment-scoped. Items are
  pending first, then high/normal/low priority, then stored custom order. Lists put the default Household list first.
- `POST /shopping { name, listId?, quantity?, notes?, priority?, requestId? }` → 201 `{ item }`.
  Name 1–120, quantity up to 40, notes up to 500 characters. Missing list uses the
  default. Priority is `high`, `normal` (default), or `low`; other values are rejected.
  A request ID enables transactional replay protection (the mobile form uses it).
- `PATCH /shopping/:id { purchased, expectedVersion? }` → `{ item }`. Explicit
  state is repeatable; changed states increment the version. Confirming a purchase increments
  the purchase count and records the authenticated member and server time as `purchasedBy`
  and `purchasedAt`. Repeated confirmations preserve the original buyer/time. Returning an
  item to buy clears those fields, retaining priority. Stale versions return 409.
- `PATCH /shopping/:id/details { name, listId?, quantity?, notes?, priority?, expectedVersion }`
  → `{ item }`. Any apartment roommate can edit/move an item; stale edits return 409.
  Omitting priority preserves the existing value for older clients.
- `POST /shopping/:id/move { direction: 'up'|'down', expectedVersion }` → `{ saved }`.
  Moves within the same list/completion group, serializes order and rejects stale retries.
- `DELETE /shopping/:id { expectedVersion? }` → 204; any apartment member.
- `POST /shopping-lists { requestId, name, tag? }` → 201 `{ list }`, deduplicated.
  Name 1–80, tag up to 30; names are unique case-insensitively in an apartment.
- `PATCH /shopping-lists/:id { name, tag?, expectedVersion }` → `{ list }`, creator only.
- `DELETE /shopping-lists/:id { expectedVersion }` → 204, creator only. The default
  cannot be deleted; nonempty lists require moving/removing their items first (409).

Item fields: `id, apartmentId, name, purchased, priority, purchasedBy, purchasedAt, createdBy, createdAt, listId,
quantity, notes, version, sortOrder`. List fields: `id, name, tag, isDefault,
createdBy, version`. List references from another apartment return 404. Frequent
item suggestions use recorded purchase counts. Migration 010 backfills existing
items into the Household list. Default lists for new apartments initialize lazily.
No offline writes are automatically queued; uncertain creates are explicitly retried.
Migration 012 adds priority and confirmation fields without clearing items. Existing items
start at normal priority; historical purchases keep their state with no invented buyer/time.
The mobile screen groups pending items by priority, provides a one-tap Bought action,
and displays buyer/time in Bought. Search, priority filters and alternative sorting are optional.

## Chores

- `GET /chores/calendar?month=YYYY-MM` → `{ month, today, entries }`, authenticated
  and apartment-scoped. Each entry has `key, title, dueDate, assignedMemberIds,
  completed, projected, chore`. Stored occurrences contain the full chore for
  detail/completion actions; future schedule previews have `projected: true` and
  `chore: null`. Actual cover, completion and deletion override the regular schedule.
  Month browsing creates no future occurrences. Only active plans project new turns.


- `GET /chores` → `{ chores, activity, upcoming, rosterUpdate }`, active chores incomplete first, due date then creation order;
  `activity` contains the latest 12 updates. `upcoming` lists the next ungenerated turn for each active series as `{ seriesId, title, dueDate, assignedMemberIds }`, sorted by due date. It stays visible after completion and does not create future chores early. `GET /chores?deleted=true` returns only the caller's deleted chores.
  `rosterUpdate` is `{ version, plans }`. Plans are the caller's active recurring plans
  missing roommates who joined after the plan was created. Each preview includes
  `seriesId, title, assignmentMode, expectedVersion, addedMemberIds, memberIds,
  effectiveFrom, nextTurns`. Fixed/shared plans are offered for manual editing only.
- `POST /chores/rotation-roster { requestId, version }` → 201 `{ updatedPlans }`.
  Confirms the reviewed roster preview atomically for the caller's rotating plans.
  New members are appended after existing upcoming order. Changes begin after today
  and the last already-created occurrence; current, overdue and completed turns
  remain unchanged. A changed preview returns 409, with no writes. Request IDs make
  retries safe, including a repeated confirmation after its response was lost.
- `POST /chores { title, description?, assignedTo?, assignedMemberIds?, dueDate?, intervalDays?, intervalMonths?, assignmentMode?, rotationMemberIds?, requestId? }` → 201 `{ chore }`.
  Title 1–120 characters, assignee an apartment member or null, due date a valid YYYY-MM-DD or null.
- `POST /chores/distribution-preview { titles, memberIds }` → `{ assignments, loads, version }`.
  No writes. `assignments` contains `{ title, memberId, nextMemberId, memberOrder, points }`;
  `loads` contains `{ memberId, count, added, points }`. Optional inputs are
  `assignmentMode: fixed|rotate`, `balanceAssignments` (default true), and `chorePoints`
  (one integer 1–10 per title). Custom mode assigns by selected order; automatic mode
  picks the lowest estimated point load, then count, then selection order.
  Counts each active series once per participating member and each open one-off once.
  For estimated effort, a series' points are shared among its participants. Temporary
  cover and the number of materialized turns do not inflate regular loads.
- `POST /chores/batch { requestId, titles, description?, rotationMemberIds, assignmentMode?, autoAssign?, balanceAssignments?, chorePoints?, distributionVersion?, dueDate?, intervalDays?, intervalMonths? }`
  → 201 `{ chores }`. Creates 1–20 unique trimmed titles atomically. Requires at least one selected
  apartment member. Retrying the same request returns the original whole plan without duplicates.
  Modes: `fixed`, `rotate` (legacy default for API compatibility), `together`.
  `autoAssign: true` supports fixed or rotate and requires the reviewed preview version;
  changed workload/order/mode/points return 409. Without an explicit mode, automatic
  creation uses fixed for compatibility; other API creation defaults to rotate.
  New mobile plans explicitly use rotate, automatic balancing, and weekly recurrence.
  A fixed series stores exactly one regular member; its recurrence never rotates owners.
- `PATCH /chores/:id/assignment { assignedMemberIds, expectedAssignedMemberIds, reason? }` → `{ chore }`.
  Creator only. Select one or more unique apartment members to cover this unfinished occurrence. A stale expected
  assignment returns 409; an already-saved target is safe to retry. Completed chores must be reopened.
  The reason defaults to “Roommate unavailable”; otherwise require 1–160 trimmed characters.
  Records who switched the turn, when, the reason and the before/after assignments.
  Does not change `regularMemberIds` or the series. Future turns follow the original plan.
- `PATCH /chores/:id { completed: boolean, comment?, expectedVersion? }` → `{ chore }`.
  Assigned roommates or creator only (anyone for an unassigned legacy chore). Records completion
  author/time and optional note atomically; reopening retains the previous completion in activity.
- `PATCH /chores/:id/details { title, description?, assignedMemberIds, dueDate?, expectedVersion? }`
  → `{ chore }`, creator only. Edits one occurrence; repeating dates stay fixed.
- `PATCH /chore-series/:id/plan { title, description?, assignedMemberIds, expectedVersion }`
  → `{ saved: true }`, creator only, active plans only. Also accepts `assignmentMode`,
  `points` (1–10), `fromChoreId`. Fixed needs one regular member; rotate/together need
  an ordered participant list. The first selected roommate owns the effective turn,
  with an offset preserving the original calendar anchor. Updates the definition and
  unfinished nondeleted turns from that date onward; preserves completed history and
  temporary covers. Missing `fromChoreId` uses the series start. Conflicts return 409.
  For future-only changes, send `fromNextTurn: true, expectedNextDueDate: YYYY-MM-DD`
  instead of `fromChoreId`. The server checks the reviewed date and starts after
  today and the last already-created occurrence. The selected first roommate owns
  that next occurrence; current assignments and completed history remain unchanged.
  To change the schedule, also send `intervalDays` / `intervalMonths` and
  `nextDueDate`. Supported frequencies are daily `(1,0)`, weekly `(7,0)`, every two
  weeks `(14,0)` and monthly `(0,1)`. A changed frequency or next date reanchors
  future recurrence after today and every already-created turn, within one year.
  All due turns are generated first; existing dates, assignees, covers and completed
  history remain intact. The first selected member owns the new first occurrence.
  Calendar and reminder projections use the new schedule immediately. Regular
  assignment-only edits keep the current schedule. `repeat.nextDueDate` exposes the
  next unmaterialized date for the editor. Schedule changes do not use `fromNextTurn`.
- `DELETE /chores/:id { expectedVersion? }` → 204, creator only, soft deletion.
- `POST /chores/:id/restore { expectedVersion? }` → `{ chore }`, creator only, preserving history.
- `GET /chores/:id/activity` → `{ activity }`, last 100 events in chronological order.
- `POST /chores/:id/comments { requestId, message }` → 201 `{ saved: true }`. Any apartment member;
  trimmed message of 1–500 characters, transactionally deduplicated by request ID.
- `POST /chores/:id/remind { requestId, message? }` → 201 `{ saved: true }`. Unfinished chores assigned
  to another roommate; one nudge per chore per 24 hours across the apartment, returning 429 otherwise.
  Targets are recorded and rechecked against current assignments when reading the reminder feed.

Chore fields: `id, title, assignedTo, assignedMemberIds, regularMemberIds, points, nextTurn, dueDate, completed, createdBy, createdAt,
assignmentChangedBy, assignmentChangedAt, assignmentReason, description, completedBy, completedAt,
deletedAt, version, repeat`. `assignedTo` retains the first assignee for older clients; new clients
use the full array. Notes/descriptions have a 500-character limit. An outdated `expectedVersion`
returns 409. Creator permissions survive private profile recovery. Deleted tasks are excluded from
active lists and reminders. Date-only strings preserve the chosen calendar day.
Migration `006_chore_collaboration.sql` adds the new fields and `chore_activity` table.
Migration `008_fixed_chore_plans.sql` adds fixed mode, regular-member snapshots and series versions.
`repeat` includes `id, title, description, intervalDays, intervalMonths, assignmentMode,
rotationMemberIds, active, version, points`. `nextTurn` is null or
`{ dueDate, assignedMemberIds }`, following the next scheduled regular occurrence.
It does not promise that another already-materialized turn has no temporary cover. Its title/description are the current definition;
the turn's title/description preserve its own history. `regularMemberIds` describe
that turn's responsibility; different `assignedMemberIds` indicate temporary cover.
Migration 009 adds effort points and rotation offsets. `GET /chores/workload` returns
`{ members, from, to }`, with each member's `memberId, displayName, completedPoints,
completedTurns` over the last 30 days. Completed points are shared by actual assignees;
reopened/deleted turns and legacy completions without a timestamp are excluded.

## Financial writes and balance rules

`POST /chores/plan { requestId, tasks }` confirms 1–12 individually reviewed tasks
atomically. Each task includes `title, description?, assignedMemberIds, dueDate?,
intervalDays?, intervalMonths?, assignmentMode?`. Uses the same retry protection
as other chore plans. `GET /chores/ai/capabilities` returns `{ enabled }`;
`POST /chores/ai/plan { prompt }` returns `{ summary, tasks }` without writing chores.
The planner is authenticated, apartment-scoped and limited to five requests per
10 minutes per IP. Provider results are independently validated before response.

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

- `POST /receipts/quick-split { requestId, description, paidBy, memberIds, items,
  printedTotalMinor? }` → 201 `{ expenseId, receiptId, totalMinor, shares }`.
  After client review, saves a finalized receipt and equal-split expense in one
  transaction. Validates every member, item, price and optional printed total.
  Duplicate request IDs return the original result; changed input returns 409.
  `/money` expenses expose `receiptItems: [{ name, amountMinor }]` for saved item history.

- `GET /receipts/capabilities` → `{ scanningEnabled, provider }`. Provider is `gemini`, `openai` or null (injected readers report `custom`).
  `RECEIPT_PROVIDER=auto` prefers a configured `GEMINI_API_KEY`, then `OPENAI_API_KEY`.
  Explicit `gemini`/`openai` selections require their own key.
- `POST /receipts/scan { image }` → `{ items: [{ name, amountMinor }], totalMinor, currency, store? }`.
  Image is a JPEG/PNG/WebP base64 data URL under 4 MB. Photo reading uses Gemini Interactions or OpenAI Responses
  with structured output, with `store: false` and a 45-second provider timeout. Roomie
  does not persist this scan input or log keys. No roommate IDs or assignments are requested from AI.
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

## Removed notes feature

The notes board and all `/noticeboard` routes have been removed. These requests
return 404, including posts, edits, pins and replies. Historical migration tables
are retained to preserve existing data and migration compatibility.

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
Household events and announcements are implemented. Server push notifications and bank transfers are not implemented.

## Recurrence, reminders and corrections

Chore creation accepts `intervalDays` 0 (once), 1, 7 or 14, or `intervalMonths: 1` with `intervalDays: 0`.
Monthly occurrence dates stay anchored to the original calendar day: Jan 31 → Feb 28 → Mar 31
(Feb 29 in leap years). The UI offers daily, weekly, every two weeks, monthly and once. Repeating chores require a valid first due date
within one year and an ordered list of unique apartment-member IDs in `rotationMemberIds`.
With `assignmentMode: 'rotate'` (default), the first member takes the first occurrence; subsequent
dates rotate deterministically. Batch chores stagger their first assignees across the selected list.
With `'together'`, every selected roommate is assigned each occurrence. One-off batches can share
chores out or assign them together too. Switching changes only the chosen occurrence, leaving the
series and future turns untouched. Home, Mine and reminder feeds include each assigned member.
Chore fields include current series metadata in `repeat` as described above. Each occurrence has its own ID,
completion state and due date. GET /chores lazily materializes due occurrences under row locks,
with a unique series/date index and a generated-through cursor. Completion never advances rotation;
removing an occurrence does not recreate it. Due dates use the apartment’s current Prague calendar.
At most 400 overdue occurrences per series are materialized in one read to bound catch-up work.

- `POST /chore-series/:id/stop {}` → `{ saved: true }`, creator only. Stops generation and soft-deletes
  future incomplete occurrences, retaining current/overdue/completed history.
- `GET /reminders` → `{ chores: [{ key,title,dueDate }], receipts: [{ id,description,createdAt }], nudges }`.
  Returns only this member’s unfinished assigned chores and pending receipts with items not selected
  by them. Includes overdue assigned chores and projects active recurring turns for 30 days;
  series/date keys stay stable after materialization. `nudges` contains up to 20 reminders addressed
  to the caller in the past seven days, excluding completed/deleted/reassigned chores.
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

## Household plans / events

Migration 010 adds `household_events` and `event_responses`.

- `GET /events` → `{ events }`, apartment-scoped, upcoming first and recent past
  afterward, capped at 200. Fields: `id,title,description,date,time,location,
  createdBy,version,responses: [{ memberId,response }]`.
- `POST /events { requestId,title,date,time?,location?,description? }` → 201 `{ event }`.
  Valid YYYY-MM-DD, optional HH:mm; title 1–120, location 160, description 1000.
- `PATCH /events/:id { title,date,time?,location?,description?,expectedVersion }`
  → `{ event }`, creator only. Stale changes return 409.
- `PATCH /events/:id/response { response: going|maybe|declined }` → `{ saved }`.
  Only the session member's response changes; explicit repeats are safe.
- `DELETE /events/:id { expectedVersion }` → 204, creator only; removes RSVPs too.

Event dates/times are household calendar values, not remote notification schedules.

## Monthly reports and CSV

- `GET /money/report?month=YYYY-MM` → `{ month,totalMinor,yourShareMinor,expenseCount,
  entries }`. Active spending and exact personal shares exclude voided expenses.
  The latest 200 expense entries include corrections. Aggregates cover the full month.
- `GET /money/export?month=YYYY-MM` → `{ filename,csv }`. Up to 10,000 expense,
  recorded-payment and contribution records, with participants, corrections and
  active/voided status. The app downloads a CSV file on web and shares CSV text natively.

Reports derive apartment/member identity from the session. Month boundaries use
Europe/Prague. CSV quotes all cells, escapes quotes/newlines, and neutralizes text
that could start a spreadsheet formula. No personal-only records enter this export.

## Personal expenses and reference photos

Migration 011 adds `personal_expenses` and `household_photos`.

- `GET /personal-expenses?month=YYYY-MM` → `{ month,expenses,totalMinor }`, owner-only.
- `POST /personal-expenses { requestId,description,amountMinor,date,notes? }`
  → 201 `{ expense }`, deduplicated. Description 1–120, positive integer amount
  up to 100,000,000 minor units, valid expense date, notes up to 500.
- `PATCH /personal-expenses/:id { description,amountMinor,date,notes?,expectedVersion }`
  → `{ expense }`; `DELETE /personal-expenses/:id { expectedVersion }` → 204.
- `GET /personal-expenses/export?month=YYYY-MM` → `{ filename,csv }`, owner-only.
  Monthly private read/export is capped at 10,000 entries.

A personal record exposes `id,description,amountMinor,date,notes,version`. Access by
another roommate or apartment returns 404. Shared balances/funds/reports are unchanged.
Recovering the same member identity restores private access.

- `GET /attachments/:type/:id` → `{ image,version }`, image a data URL or null.
- `PATCH /attachments/:type/:id { image,expectedVersion }` → `{ saved }`. Image is
  a JPEG/PNG/WebP base64 data URL, at most 768,000 decoded bytes, validated by MIME,
  base64 form and file signature. The route accepts a bounded 1100 KB JSON payload.
  A null image removes the saved photo; a versioned tombstone rejects stale reuploads.
  A new record expects version 0. At most one photo per parent; replacing increments version.

Types: `shopping`, `expense`, `personal`. Shared shopping photos can be changed by
any apartment member; shared expense photos only by the expense creator. Personal
photos are owner-only. Parent checks enforce read access too. Photos are stored in
PostgreSQL and removed with a deleted parent; expense correction preserves the parent.
This opt-in saved attachment is separate from the non-persisted AI receipt scan input.
