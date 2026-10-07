# API and data contract

## Implemented: apartment onboarding
`POST /apartments`, `POST /apartments/join`, `GET /me`, `GET /members` and
`POST /sessions/logout` are implemented using the initialized PostgreSQL tables.
Create/join returns `{ apartment, member, token, expiresAt }`; `/me` returns `{ apartment, member }`,
and `/members` returns `{ members }`. Public objects use camelCase fields: `inviteCode`,
`apartmentId`, `displayName` and `createdAt`. Logout returns HTTP 204 and revokes only the bearer
session; the member stays in the apartment.

Sessions use random 32-byte base64url tokens, store only SHA-256 hashes and expire after 30 days.
Invite codes are cryptographically random 12-character uppercase hex strings; join trims codes
and accepts lowercase. Names are trimmed with limits of 80 characters for apartment names and
60 for display names. Creation and joining are transactional, with retries for invite-code collisions.
Create and join each allow 10 attempts per IP per 10 minutes. The limiter is held in memory and
resets on restart; deployed instances need a shared limiter before horizontal scaling.

Errors: 400 validation, 401 missing/expired session, 404 unknown invite code, 429 too many attempts
(with Retry-After), 500 database/internal failure. Authenticated reads determine the apartment from
the token, ignoring caller-supplied apartment IDs. Responses use `Cache-Control: no-store`.
Native sessions use Expo SecureStore; browser development uses localStorage per browser profile.
No database migration is required for these routes: the existing foundation provides all three tables.
Feature routes listed below are planned unless included in an implemented section.

## Implemented: shared Shopping
Apply `backend/sql/002_shopping.sql` with `npm run migrate` from `backend`.
The migration runner records completed upgrades in `schema_migrations` and runs transactionally;
it does not reset an existing database. Docker still initializes the foundation using `001_initial.sql`.

- `GET /shopping` returns `{ items }`, pending first and then newest first within each group.
- `POST /shopping { name }` returns HTTP 201 `{ item }`. Names are trimmed, 1–120 characters.
- `PATCH /shopping/:id { purchased: boolean }` returns `{ item }`; explicit states can be retried
  without unexpectedly toggling the item.
- `DELETE /shopping/:id` returns HTTP 204.

Items contain `id`, `apartmentId`, `name`, `purchased`, `createdBy` and `createdAt`.
The server derives apartment and creator from the session; body/query IDs cannot override them.
Both roommates can change or remove items. Invalid IDs/values return 400; unknown items and
items in another apartment return the same 404. Every operation requires a valid bearer session.

Mobile provides To buy/Purchased/All filters, search by name, common-item suggestions that
prefill the add input, progress counts, creator names, removal confirmation and saved-state errors.
It refetches on focus, pull-to-refresh, manual refresh and successful writes. Polling is not included.
Writes wait for confirmation before changing the displayed state; concurrent taps on the same
device are blocked. A stale list response cannot replace a newer confirmed write.
Adding an item is not idempotent: after an uncertain network result, refresh before trying again
to avoid an extra item. Offline writes and conflict history are not implemented.

## Membership without email/password
Implemented: anonymous server-issued session: random opaque bearer token, store only its SHA-256 hash
and expiry on the server; store the token with Expo SecureStore on each device.
Names are display labels, not credentials. An apartment code is an invitation, not a bearer token.
Generate unpredictable codes using cryptographic randomness, retry collisions, rate-limit join
attempts and validate every request against membership. Rotate/revoke codes if exposed.
Create apartment + first member + session in one transaction. Join member + session likewise.
If a device loses its token, joining again creates another member unless a recovery policy is built;
document this prototype limitation and provide a reviewed cleanup approach before final delivery.

## Route roadmap
POST /apartments {apartmentName, displayName} -> apartment, member, token
POST /apartments/join {inviteCode, displayName} -> apartment, member, token
GET /me -> current member and apartment
GET /dashboard -> aggregate overview
GET /members -> members of current apartment
POST /sessions/logout -> revoke the current device session (member entry retained)
GET,POST /shopping; PATCH,DELETE /shopping/:id
GET,POST /chores; PATCH /chores/:id
GET,POST /expenses; POST /settlements
GET,POST /contributions; POST /contributions/:id/entries
GET,POST /events; GET,POST /announcements
Every feature route uses Authorization: Bearer <session token>.
Server determines apartment_id from the session; never trust a body-supplied apartment/member ID.
Check that payer, assignee and split participants belong to that apartment.

## Tables beyond the initialized foundation
Implemented: shopping_items(id, apartment_id, name, purchased, created_by, created_at).
Remaining proposed tables:
chores(id, apartment_id, title, assigned_to, due_date, completed_at)
expenses(id, apartment_id, description, total_minor, paid_by, created_at)
expense_shares(expense_id, member_id, amount_minor)
settlements(id, apartment_id, from_member, to_member, amount_minor, created_at)
contributions(id, apartment_id, title, target_minor, created_by)
contribution_entries(id, contribution_id, member_id, amount_minor, created_at)
events(id, apartment_id, title, starts_at)
announcements(id, apartment_id, body, created_by, created_at)
Enforce foreign keys, indexes by apartment, positive integer money and valid split totals.

## Money rules
One currency per apartment, initially CZK; integer minor units (100 = 1 CZK).
Equal split: divide integer total; assign remaining units deterministically by member ID.
Custom split: require nonnegative shares whose sum equals expense total; at least one positive share.
Balance = amount paid - allocated shares + settlements sent - settlements received.
Positive balance: member is owed money. Negative: member owes money.
Example: A pays 100 CZK for A and B equally -> A +50, B -50.
B records a 50 CZK settlement to A -> both balances zero.
Flexible contributions are pledges/recorded contributions, not verified bank payments.
Do not count contributions as expense settlements; they use a separate ledger.
Remaining = max(target - contributed, 0); show surplus separately when above target.

## Synchronization
Start with REST, refetch on tab focus and pull-to-refresh. Add 10-second polling only while
app is active. Cancel listeners/intervals on blur. Show last-refresh and failed-request state.
Writes are online-only initially; do not claim offline-first. After reconnect, refetch from server.
Prevent duplicate financial writes with request IDs/idempotency keys and server uniqueness.

## Meaningful verification
Two phones, same apartment: create and complete an item, assign/complete a chore and inspect balances.
Different apartment: reads/writes for another apartment denied; unknown/expired token denied.
Money: 100/3 rounding, custom mismatch, invalid amounts, subset of roommates, settlement signs.
Restart backend: data survives. Stop network: visible error; no fake success or duplicate money entries.
