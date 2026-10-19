# Receipts in the household app

The teammate's Smart Receipt workflow is integrated into the existing `mobile/`
and `backend/` app. The original Home, chores, shopping, board, apartment design,
sessions and PostgreSQL data remain in place. There is one app to run using
[SETUP.md](../SETUP.md); the earlier separate `roomie-mobile` / `roomie-api` copies
are no longer the active project. Their original code remains in Git history.

## Use it

- **Home > Bought things for home?** or **Shared expenses > Scan receipt & split equally**:
  choose **Scan or upload receipt**, take a photo or choose from the gallery,
  inspect the photo, then explicitly tap **Read receipt**. Review/edit the items,
  detected store name, payer and printed total. Select the roommates and confirm
  the exact equal split. Reading a photo does not save an expense.
- **Shared expenses > Receipt +**: scan/upload or enter items, then share the
  receipt draft. Each roommate claims only their own items. The creator finalizes
  by claimed items or splits equally. The saved expense retains its item history.
- Both flows work with manual item entry when AI is unavailable. Currency
  mismatches and printed-total mismatches require review before saving.

## Configure AI on the existing backend

In ignored `backend/.env`, choose a provider:

```dotenv
RECEIPT_PROVIDER=gemini
GEMINI_API_KEY=your-key-here
GEMINI_RECEIPT_MODEL=gemini-3.8-flash
```

Restart the backend. `RECEIPT_PROVIDER=auto` (the default) uses Gemini when its
key is present, otherwise OpenAI when `OPENAI_API_KEY` is present. An explicit
provider requires its own key; it never silently sends the image to a different
provider. For the previous OpenAI reader, use `RECEIPT_PROVIDER=openai` and
`OPENAI_API_KEY`; `RECEIPT_MODEL` still controls that reader. AI chore planning
continues using the existing OpenAI configuration independently.

No key belongs in the mobile `.env` or Git. The receipt screen identifies the
provider before upload. Only **Read receipt** sends the selected photo; camera
capture and gallery selection stay local. Scan photos are not saved to Roomie's
database. Providers are requested not to store the interaction (`store: false`).
The separately saved reference-photo feature remains independent of scanning.

JPEG, PNG and WebP images under 4 MB are accepted. The server authenticates the
apartment session, validates item prices/currency and rate-limits scans. Final
split amounts use integer arithmetic, not AI calculations; confirmation is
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
SDK 57 Expo Go can also preview the app. Normal API/Metro ports remain 3001/8081
on the original development computer, or 3000/8081 on a fresh default setup.
No separate Prisma API or teammate database is required.

## Verification and limits

Backend tests cover provider selection, Gemini REST response parsing, sanitized
failures, the existing OpenAI reader, scan validation, photo-read/no-save behavior,
item claiming, exact equal/item splits, retries and apartment isolation. Mobile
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
[Expo SDK 57 ImagePicker](https://docs.expo.dev/versions/v57.0.0/sdk/imagepicker/).
