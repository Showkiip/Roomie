# Receipts in the household app

The teammate's Smart Receipt workflow is integrated into the existing `mobile/`
and `backend/` app. The main tabs are Home, Chores, Shopping, Receipts and Apartment.
Sessions and PostgreSQL data remain in place. There is one app to run using
[SETUP.md](../SETUP.md); the earlier separate `roomie-mobile` / `roomie-api` copies
are no longer the active project. Their original code remains in Git history.

## Use it

- **Receipts > Add smart receipt** (also linked from Home > AI receipt):
  enter a receipt name, select **only the roommates who joined**, and choose who
  paid. Nobody is selected by default. Tap **Continue**, then choose **Upload receipt image** for an image
  on your device, **Scan receipt with camera** for a paper receipt, or **Enter receipt
  manually**. Uploading an image does not request camera access. With AI enabled,
  taking or choosing a photo sends it for AI
  reading and automatically saves equal shares when the detected items match
  the printed total. No item claims or second confirmation are needed.
  A party with three participants in a five-person apartment is split three ways;
  the other two receive no share. The payer can be outside the selected group.
  Roomie records debts to the payer; it does not transfer actual money.
- If the printed total is unreadable or does not match, automatic saving pauses.
  Correct the items/total and use **Save split**. Manual
  entry remains available without AI. A success screen shows the exact recorded
  shares; the saved receipt and items appear under Receipts > Saved receipts.
- **Receipts > Split by individual items**: scan/upload or enter items, then share the
  receipt draft. Each roommate claims only their own items. The creator finalizes
  by claimed items or splits equally. The saved expense retains its item history.
- Both flows work with manual item entry when AI is unavailable. Currency
  mismatches and printed-total mismatches require review before saving.
  Camera/upload scanning controls are disabled when no provider is configured;
  manual entry is always available.

## Configure AI on the existing backend

In ignored `backend/.env`, choose a provider:

```dotenv
RECEIPT_PROVIDER=gemini
GEMINI_API_KEY=your-key-here
GEMINI_RECEIPT_MODEL=gemini-3.5-flash-lite
```

Restart the backend. `RECEIPT_PROVIDER=auto` (the default) uses Gemini when its
key is present, otherwise OpenAI when `OPENAI_API_KEY` is present. An explicit
provider requires its own key; it never silently sends the image to a different
provider. For the previous OpenAI reader, use `RECEIPT_PROVIDER=openai` and
`OPENAI_API_KEY`; `RECEIPT_MODEL` still controls that reader. AI chore planning
continues using the existing OpenAI configuration independently.

No key belongs in the mobile `.env` or Git. The receipt screen identifies the
provider before upload. In the smart flow, taking or choosing a photo sends it
immediately for reading and splitting with the previously selected roommates.
In the item-claim flow, only **Read receipt** sends the selected photo.
Scan photos are not saved to Roomie's
database. Providers are requested not to store the interaction (`store: false`).
The separately saved reference-photo feature remains independent of scanning.

JPEG, PNG and WebP images under 4 MB are accepted. The server authenticates the
apartment session, validates item prices/currency and rate-limits scans. Final
split amounts use integer arithmetic, not AI calculations; saving is
retry-safe and creates just one expense.

## Run after pulling

Follow SETUP.md for the original `backend/` and `mobile/` folders. The receipt
integration needs no new SQL migration. Fresh clones should still run all existing
migrations to set up the household tables.

The gallery picker is a new native dependency. From `mobile/`:

```sh
npm ci
npx expo prebuild --platform android
npm run android
```

Use SETUP.md's Android SDK/Java environment and port forwarding before building.
If Metro already runs on port 8081, use `npm run android -- --no-bundler`.
A matching Expo Go version can also preview the app. Normal API/Metro ports remain 3001/8081
on the original development computer, or 3000/8081 on a fresh default setup.
No separate Prisma API or teammate database is required.

## Verification and limits

Backend tests cover provider selection, Gemini REST response parsing, sanitized
failures, the existing OpenAI reader, scan validation, photo-read/no-save behavior,
item claiming, exact equal/item splits, retries and apartment isolation. Automatic
receipt tests cover a three-person party in a five-person household, unchanged
balances for nonparticipants, concurrent retries and missing/mismatched totals. Mobile
lint, TypeScript, unit tests and web export are part of the integration checks.
Live Gemini/OpenAI extraction still needs a configured real key and receipt
acceptance testing; mocked responses do not establish OCR accuracy. Physical-phone
camera/gallery acceptance remains a separate device check.

The teammate's future shopping-list matching/restocking text was not a working
receipt feature. It has not been added as if implemented; the existing shopping
workflow remains intact.

References: [Gemini image input](https://ai.google.dev/gemini-api/docs/image-understanding),
[Gemini structured outputs](https://ai.google.dev/gemini-api/docs/structured-output),
[Interactions REST response](https://ai.google.dev/api/interactions-api),
[Expo SDK 58 ImagePicker](https://docs.expo.dev/versions/v58.0.0/sdk/imagepicker/).
