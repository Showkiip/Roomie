# Roomie feature tour and status

Updated 12 November 2026. Use [SETUP.md](../SETUP.md) to run the database, backend
and app. Apply `npm run migrate` in backend after pulling changes. Existing data
is preserved. The integrated receipt gallery uses `expo-image-picker`; rebuild existing
Android development apps after pulling (see [Receipts](RECEIPTS.md)).

The main app focuses on recurring chores, shared shopping and AI receipts. The notes board and its API are removed. Household events, reports, personal expenses and funds remain in the codebase for existing data compatibility but have no entry points in the focused app.

## Requirement sources

The actual slide deck is not in this checkout or the visible conversation. The
saved [six-week plan](SIX_WEEK_PLAN.md) describes its planned core and additions.
The table below maps that available plan and the user's current requests to working
features. Exact acceptance against the original slides still requires their text/file.

| Requirement | Where to use it | Status |
| --- | --- | --- |
| Create/join an apartment; roommates and invitations | Welcome / Apartment | Implemented, including QR invitation and profile recovery |
| Chores as the primary household flow | Home / Chores | Filterable To do / Today / Overdue counters, compact task rows and one-tap completion |
| Home navigation cards | Home | Six icon cards with live counts/details and direct section buttons; shopping priorities, receipt drafts, next repeat, roommates and saved reminder settings |
| Chore calendar | Home calendar / Chores > Open calendar | Monthly assigned names, status colours, daily agenda with permitted one-tap completion, roommate filter, details and recurring previews |
| Chore reminders | Home > Set reminders / Calendar bell | Saved 8 am / 6 pm preferences, before/due/overdue scheduling, dated calendar links, native phone alerts and opt-in browser alerts while open |
| Notification inbox and delivery test | Home bell > Notifications | Own overdue/today/tomorrow chores, roommate nudges and pending receipt selections; opens the matching section; test alert, permission handling and duplicate suppression |
| Automatic fair assignment and rotation | Chores > Add chores | All roommates initially selected; automatic first assignments, rotation per repeat |
| Custom assignment/order and fixed ownership | Add chores > Assignment options; chore > Change schedule or roommates | Selected roster, order, rule, title and effort can be edited |
| Saved chore schedules | Chores > All chores | Grouped by frequency, current names/status/next date, direct creator-only Change; completed routines stay visible |
| Editable recurrence | All chores > Change | Daily, weekly, every two weeks or monthly; next date changes persist, update Calendar/reminders and preserve existing turns |
| Sick/away cover | Open an unfinished chore > Cover this turn | Implemented; only creator changes it, next scheduled cycle remains intact |
| Effort points and completion history | Custom chore settings / contribution scorecard | Implemented, 1–10 points and 30-day completion credit |
| Optional comments, completion notes, reminders | Chore details / Home bell | Implemented; native notifications are local and opt-in |
| Creator edit/delete/restore and identity recovery | Chore details / Recently deleted / Apartment | Implemented and checked on the server |
| Shared shopping | Shopping | High/normal/low item priorities, urgent items first, one-tap Bought confirmation with buyer/time, Buy again, shared lists, quantities, optional details/photos, filters and suggestions |
| Equal/custom expenses, balances and settlements | Apartment > Open shared expenses | Implemented; records payments made outside Roomie |
| Flexible contributions | Shared expenses > Shared funds | Implemented; contributions stay separate from expense debts |
| Events | Apartment > Household calendar & plans | Implemented with dates, optional time/place, creator editing/deletion and RSVP |
| AI purchases and automatic division | Receipts > Add smart receipt | Camera/gallery preview, Gemini or OpenAI reading, equal or item-wise claims; manual entry also works |
| AI chore suggestions | Home / Chores > AI plan | Structured editable drafts; explicit confirmation; requires a backend key |
| Monthly financial archive and export | Apartment > Spending reports & CSV | Household total, your exact share, corrections, expenses/payments/fund CSV |
| Personal spending | Apartment > My private expenses | Owner-only dated records, monthly total, edit/delete, photos and CSV |
| Item and expense pictures | Shopping item / saved expense > Photo | One authenticated reference photo per record, replace/remove, up to 750 KB |

## Fairness choices

Use **Rotate fairly** for jobs such as kitchen/bathroom so every selected roommate
does each job once per full cycle. **Keep same person** is available for an agreed
fixed responsibility. **Use my order** sets the starting order explicitly; automatic
mode chooses a starting owner from estimated existing effort. Points are editable
household estimates, not measured minutes or a weekly time guarantee. See
[Chore workflow](CHORE_WORKFLOW.md) for exact behavior.

Only creators can change the regular plan or arrange temporary cover. Completed
history stays; covers earn that turn's recorded points. Joining another roommate
does not silently rewrite existing plans: use **Edit regular plan > Include all
roommates** to include them in an existing rotation.

## Photos, privacy and exports

Reference photos are intentionally saved in PostgreSQL, independently of AI receipt
reading. Shared item/expense photos can be read only by that apartment. Expense
creators control expense photos; any roommate can maintain shared shopping photos.
Personal entries/photos are available only to the owning member, including after
recovering that same profile, and never enter shared reports/balances.

Android uses the existing camera module; browsers choose and resize image files.
Photos must be JPEG/PNG/WebP and under 750 KB after capture/resizing. New captures
are reviewed before saving. Physical camera behavior still needs device acceptance.
Deleting a shopping item or private expense deletes its attached photo. A shared
expense correction keeps its original entry and reference photo.

The browser downloads CSV files. Android opens its share sheet with CSV **text**;
native CSV file attachments and gallery import for reference photos are not implemented.
Receipt scanning supports native gallery selection in both receipt flows. Exports use
quotes/escaping and neutralize spreadsheet formulas in user text. Household monthly
boundaries use Europe/Prague, matching the app's current calendar policy. Private
entries use their chosen expense date. Reports do not transfer money.

## Remaining work

- Original slide-by-slide verification: actual slides are unavailable here.
- Server push/background sync and event alerts; current chore/receipt alerts are local.
- Date-range absences and roommate acceptance of cover requests.
- Native reference-photo gallery input and CSV file attachments; receipt gallery input is implemented.
- Budget limits/categories, recurring bills, currency conversion.
- Live AI quality evaluation after configuring the server API key.
- Physical-phone camera/notification acceptance, final standalone APK and course deliverables.

## Checks

Backend tests use isolated temporary PostgreSQL schemas and cover complete rotation
cycles, roster/order changes, cover, points, shared/private access, version conflicts,
creation retries, photo limits/removal, RSVP, monthly boundaries and CSV corrections.
Mobile tests cover chore table/history selection, later-turn editing, receipt rounding,
invitations, money parsing, recovery and reminders. Run mobile lint, TypeScript,
mobile tests and backend tests before merging.
