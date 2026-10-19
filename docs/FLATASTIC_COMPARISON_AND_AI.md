# Roomie: household workflow, original design and AI

Reviewed 19 October 2026 against Flatastic's public product and Premium pages.
This compares documented features, not an exhaustive inspection of its installed app.

## Direction

Follow the useful household workflow: create a home, invite roommates, divide
recurring chores, share a shopping list, record shared purchases and communicate.
Roomie uses an original cobalt/navy visual system, compact task cards, a seven-day
personal chore strip, apartment progress ring and a shared noticeboard. Home stays
focused on chores; expense balances are in Apartment > Open shared expenses.

## What is available and what is missing

| Feature documented by Flatastic | Roomie status |
| --- | --- |
| Shared cleaning schedule and assigned chores | Available: table, automatic starting assignments, fair rotation, fixed/shared options, custom order and temporary cover |
| Chore reminders and reminding roommates | Available in-app; opt-in native local reminders; server push is not configured |
| Chore history and notes | Available: completion author/time, optional notes, comments and activity |
| Shared shopping list and suggestions | Available: multiple lists/tags, quantities, notes, search, completion and frequent-item suggestions |
| Expenses and simplified balances | Available: equal/custom splits, recorded payments and creator corrections |
| Household pinboard | Available: author-owned notes, pinning and apartment-scoped reply threads |
| Points-based workload accountability | Available: 1–10 effort points, weighted initial estimates and 30-day completion credit |
| Multiple shopping lists/tags | Available; existing items are migrated to the Household list |
| Shopping item notes, pictures, editing and custom sorting | Available; any roommate can help maintain items; list settings stay creator-owned |
| Financial CSV export | Available per month for expenses, payments and contributions; browser downloads a file, Android shares CSV text |
| Images attached to expense entries | Available as explicit saved reference photos; independent of AI scan input |
| Personal expense tracking and previous budget breakdowns | Available: private dated entries, personal totals/CSV, and archived monthly household reports with your share |

Flatastic's public pages reviewed here do **not document** AI receipt extraction
or natural-language chore planning. That is an opportunity for Roomie; it is not
proof that no Flatastic version has such a feature.

## AI receipt reading with automatic equal split

From Home, tap **Bought things for home?**, or use **Scan receipt & split equally**
in shared expenses.

1. Take a photo or choose one from the gallery, inspect its preview, then tap
   **Read receipt**. The screen identifies Gemini or OpenAI before upload. The
   server reads item names, line prices and the printed total without saving the
   scan image. Only reviewed line items are saved after confirmation. Reference
   photos remain an explicit, separate attachment.
2. Review/edit items, prices, receipt total and who paid. With AI unavailable,
   manually entered items use exactly the same automatic split.
3. All currently loaded roommates are selected by default. Deselect anyone not
   sharing this purchase. Every participant's share is visible before confirmation.
4. Confirm and save. The server stores the receipt items, finalized expense and
   shares in one transaction; retries with the same request identifier cannot
   record another expense.
5. Open shared expenses > View receipt items & split to inspect the saved items
   and recorded shares. The creator can undo a mistaken expense with a reason.

AI reads the receipt; **integer arithmetic calculates the split**. For example,
100 cents among three people becomes 34, 33 and 33 cents, using stable member-ID
ordering for the remainder. Shares always sum to the reviewed total. The payer
may be outside the selected sharing group. No payment is transferred by Roomie.
Mismatched totals, invalid amounts and participants from another apartment are
rejected before saving. Item-specific self-selection remains available through
the existing shared receipt-draft workflow.

## AI chore planner

Tap **Plan with AI** on Home or **Suggest a chore plan with AI** on Chores.
Write a request such as “Alex kitchen aur bathroom clean kare har Sunday, Sam
trash nikale.” The server requests structured task names, short checklists,
suggested assignees and dates. The prompt supports English and Roman Urdu input;
actual model interpretation still needs review.

The provider receives the request, roommate names and current open-chore counts.
It receives temporary roommate aliases rather than database IDs. No invitation
codes, recovery keys, session tokens or financial history are included by the app.
The API request uses `store: false`; this setting does not by itself promise
zero provider-side retention under every account policy.

AI proposals never write chores. Review every title, checklist, assignee, due date,
repeat and whether multiple roommates work together or rotate. Remove suggestions
you do not need, then **Confirm & add chores**. The whole reviewed plan saves
atomically with retry protection. Unknown roommates, invalid dates, invalid
provider output and a later invalid task cannot create a partial plan.

If no assignees were requested, AI may use current open-task counts to suggest
assignments. This is a suggestion, not a measured fairness score or a guarantee
of equal effort. AI checklists are editable descriptions, not independently
tracked checklist steps.

## Enable the real AI connection

The current development environment has no OpenAI API key configured. Both AI
adapters and their UI flows are implemented; provider behavior was tested with
mocked responses, not live paid inference. Manual receipts, exact splitting,
manual chores and Noticeboard work without an AI key.

In your local **backend/.env**, configure:

```dotenv
OPENAI_API_KEY=your_server_side_key
RECEIPT_MODEL=gpt-4.1-mini
CHORE_AI_MODEL=gpt-4.1-mini
```

Restart the backend. Keep the actual key out of Git, mobile environment variables
and chat. An API account with access to the configured model is required. Check
the receipt and planner capability screens after restart. Receipt scanning also supports
Gemini and gallery upload: see [Receipts](RECEIPTS.md) for setup and the native rebuild.

## Other gaps worth addressing next

1. **Server push and background sync:** updates still require opening Roomie. Local
   notifications for known chores/receipts are implemented, not remote push delivery.
2. **Availability and consent:** date-range absences and accept/decline requests for
   chore cover are not implemented. Creators can change participants or arrange cover.
3. **Workload measurement:** points are household estimates, not measured minutes or
   a frequency-normalized workload guarantee. Rotation shares each job per cycle.
4. **Mobile media/export convenience:** Android takes photos with the camera; the
   browser can choose files. Receipt gallery input is implemented. Reference-photo gallery import and CSV file
   attachments remain future work; current Android export uses the text share sheet.
5. **Expense automation:** recurring rent/bills, explicit budget limits/categories
   and exchange-rate conversion remain future work. Monthly reports and private
   spending do not transfer money or convert apartment currencies.
6. **Receipt convenience:** per-item participant editing inside quick-split is
   still missing. Camera/gallery scanning works in both receipt flows. The receipt-draft flow
   supports item-specific claiming.
7. **AI acceptance:** real mixed-language requests and receipts need live evaluation
   once a backend API key is configured. Provider tests currently use mocked responses.

The original slide file is not present in this checkout. The implementation also
covers events/announcements/contributions/roommates described in the saved delivery
plan; see [feature status](FEATURE_STATUS.md). This is not a claim that unseen slide
requirements have all been verified.

## Local upgrade and checks

With Docker/PostgreSQL running, run `npm run migrate` from `backend`. This applies
`007_noticeboard.sql` through `011_photos_and_personal_expenses.sql` after the chore-collaboration migration. Restart the backend
if it is not already in watch mode. Use the two-terminal instructions in
[SETUP.md](../SETUP.md) to run the app.

Automated checks cover receipt total conservation, financial rollback, changed
retries, apartment isolation, pinboard author controls, invalid AI output,
rate limits and explicit plan confirmation. Run backend and mobile tests, mobile
lint and TypeScript checks before merging. Physical receipt-camera acceptance and
live model quality are separate from mocked-provider and emulator checks.

## Sources

- [Flatastic product features](https://www.flatastic-app.com/en/)
- [Flatastic Premium comparison](https://www.flatastic-app.com/en/premium)
- [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses)
- [OpenAI Responses storage configuration](https://developers.openai.com/api/docs/guides/migrate-to-responses)
- [Expo SDK 57](https://docs.expo.dev/versions/v57.0.0/)
