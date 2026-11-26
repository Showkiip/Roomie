# Validation

## Integrated receipt workflow — 19 October 2026

The teammate receipt workflow now runs in the existing household app, using the
original authentication, database, design and exact receipt splitting. Separate
teammate app/API source copies were removed; their history remains in Git.

- 115 backend tests pass, including Gemini REST parsing/provider selection,
  OpenAI compatibility, scan validation and review-before-write, item claims,
  exact splits, retries and the existing household regression suite.
- 16 mobile tests pass; Expo lint and TypeScript pass.
- Web production export passes with the receipt gallery module.
- Gemini/OpenAI calls are mocked in automated tests. No live key is configured
  locally, so OCR quality is not claimed as verified.
- See [Receipts](RECEIPTS.md) for run instructions and native rebuild requirements.


## Render deployment preparation — 14 October 2026

- Added a production Docker image containing the exported web app and API, same-origin `/api`
  routing, database initialization and transactional startup migrations, static asset caching,
  SPA deep-link reload support, proxy-aware invitation limits and database readiness.
- Local secrets, Git metadata and native build caches are excluded from the image. The runtime runs
  as the unprivileged `node` user and does not require Metro. Development API behavior is retained.
- The free-demo `render.yaml` defines a Frankfurt web service and PostgreSQL 17 database over the
  private network. It passes Render's current official JSON Schema. Free database expiry and account
  connection requirements are documented in `docs/DEPLOYMENT.md`.
- Docker build passed. All 58 backend tests pass, including simultaneous empty-database migrations,
  data preservation on rerun, API authentication, separate client limits behind the proxy, deep-link
  HTML handling, cached bundles, missing-file 404s and hidden-file protection. Mobile lint/types pass.
- Real-API production-container checks passed at 390/360 pixels: create/join with two browser sessions,
  invitation deep link, monthly multi-chore plans, roommate switch, reload and container restart.
  Sessions and chore data persisted, every API request used the same origin, and no browser runtime
  errors occurred. Acceptance used a separate disposable database; local household data was retained.
- No public deployment was performed during preparation: the Render plugin was discovered and
  suggested but its connection was not yet confirmed. A Git push alone does not provision hosting.

## Flexible cleaning plans — 14 October 2026

- Added weekly, every-two-weeks, calendar-month and one-off planning, multi-select chore suggestions
  and roommates, staggered rotation or working together, and switching an unavailable roommate's turn.
- Monthly schedules preserve the original day across short months and leap years. Switching affects
  only the chosen unfinished occurrence, records an audit trail and updates reminder ownership.
- Applied `005_flexible_chores.sql` without resetting existing household data. Existing daily repeats
  and single-assignee tasks remain supported; upgraded drafts merge new fields with their defaults.
- All 53 backend tests and 8 mobile tests pass. Lint and TypeScript pass. New tests cover monthly
  anchors, shared fortnightly work, atomic validation, concurrent plan retries, switch retries/conflicts,
  apartment isolation, completed-task restrictions and unchanged future rotation.
- Real-API Chrome checks pass in independent 390- and 360-pixel sessions: multiple chores/roommates,
  monthly draft restoration after reload, staggered first turns, switch propagation, Mine filtering,
  shared fortnightly chores, weekly single-roommate plans, and safe recovery of an interrupted batch
  save after reload. No runtime exceptions or horizontal overflow. Only generated test data removed.
- Added visible ticks and explicit accessible checked state to roommate selections after browser testing.
- Android/iOS/web production bundle exports pass. No new native dependencies were added; physical
  device acceptance and public deployment remain unverified. Local preview requires the API,
  PostgreSQL container and Metro to stay running.

## Everyday improvements — 13 October 2026

- Added calendar-based recurring chores with daily/weekly/fortnightly schedules, ordered roommate
  rotation, independent completion per occurrence and creator-controlled stop-repeat behavior.
- Money corrections preserve original expenses, payments and contributions with a required reason;
  voided entries no longer affect balances or fund totals. Only the original recorder can undo an entry.
- Added native/browser calendar fields, chore suggestions, member-scoped saved form drafts,
  persisted pending financial requests and safe confirmation after reload.
- Added private profile recovery keys and QR codes, replacement/revocation, same-member recovery,
  old-device revocation and repeatable recovery after a lost response. No duplicate member is created.
- Added opt-in local device reminders, per-device category/time preferences, upcoming turn projection,
  cancellation on changes/logout, deduplication after delivery and notification navigation.
  Browser accurately marks device notification support unavailable.
- Mobile lint/types and all 8 mobile tests pass. All 44 backend tests pass. Integration tests use temporary schemas
  and cover recurrence dates, concurrency, stop/delete behavior, correction ownership/signs and recovery.
- Real-API browser checks passed at 390 and 360 pixels: expense/payment/contribution correction,
  saved chore/date/repeat restoration, financial confirmation after response loss plus reload,
  and profile recovery after response loss plus reload on another browser session.
- Existing shopping/receipt/settlement flows remained operational. No browser runtime errors occurred.
- Android/iOS/web production bundle exports passed; native Android project regenerated for new modules.
- Android debug APK build passed (`:app:assembleDebug`). The APK is in
  `mobile/android/app/build/outputs/apk/debug/app-debug.apk`; it requires Metro and is not a release build.
- A lost repeating-chore response followed by reload and saved-entry confirmation created one series
  and cleared the draft. Concurrent API retry/changed-input tests passed too.
- Physical-phone camera/notification delivery remains unverified; no connected device was available.
  Server push, a publicly deployed backend and store distribution are outside this update.

## App redesign and household features — 12 October 2026

- Redesigned welcome, onboarding, Home, Shopping, Chores, Money and Apartment with a shared
  cream/forest/lime palette, vector illustration/icons, clear actions, roommate avatars and bottom sheets.
- Applied `003_household.sql` to the existing local PostgreSQL volume without clearing data.
- Changed Docker's default host port to 5433 to match this machine's existing backend configuration
  and avoid its separate PostgreSQL installation on 5432.
- Mobile ESLint and TypeScript pass; all four mobile test groups and 33 backend tests pass.
- Backend tests run in temporary schemas, covering apartment isolation, valid dates and assignments,
  exact equal/custom splits, balances, settlement signs/limits, concurrent financial retries, contributions
  and surplus, receipt claims/finalization, provider response validation and restart persistence.
- Real-API Chrome tests used two independent sessions at 390 × 844 and 360 × 800. David created
  an EUR apartment and Alex joined with the generated six-character code. Shopping purchase and
  chore assignment/completion were shared. Both saw opposite sides of a €15 debt.
- The party fund reached €65 of €100 and showed €35 remaining, without changing the balance.
- Shared receipt drafts allowed only self-selection. Milk at €1.50 and Rice at €2.21 were split with
  exact cents, the creator finalized once, and the expense appeared in the household ledger.
- Simulated a lost HTTP response after the server had already saved an expense. The form kept its
  retry key, disabled edits, retried successfully, and the server still contained only one expense.
- Recording an external payment cleared the balance. Reload restored the session and saved data.
  QR invitation rendering passed and the browser runs reported no runtime JavaScript errors.
- Removed only the browser-test apartments by their exact IDs after checking them; existing data retained.
- Photo scanning is implemented but not enabled locally because `OPENAI_API_KEY` is not configured.
  The provider adapter was tested with mocked responses; no live AI request was made.
- Native camera capture, permissions and the updated native screens still need physical-device acceptance.
  This session did not build or install a new APK/IPA. Receipt item entry/splitting work without AI.

## Earlier checks — 7 October 2026

## Apartment onboarding
- PostgreSQL 17 is running in Docker; database health returns HTTP 200.
- Ten backend integration tests pass with an isolated temporary PostgreSQL schema.
- Tests cover name/code validation, apartment creation, joining, hashed expiring sessions,
  missing/unknown/expired tokens, apartment-scoped membership, transaction rollback for
  create and join, API restart persistence, sign-out revocation and invite-attempt rate limits.
- The temporary schema is removed after testing; application data is not cleared.

## Browser phone preview
- Chrome tested at an iPhone-sized 390 × 844 viewport inside the preview frame.
- First launch shows Add apartment and Join apartment before any form or Dashboard.
  Both choices open separate in-app forms; Back returns to the choice screen.
- Independent browser contexts created an apartment as Alex and joined it as Sam.
- Invalid invitation feedback, both roommate lists, focus refresh and the original five routes passed.
- Sessions restore after browser reload. Failed requests show an error and retry recovers.
- A failed startup membership request preserves the saved token and offers reconnect.
- A separate apartment cannot see Alex or Sam. Signing out stays signed out after reload,
  revokes the session and retains the roommate entry as documented.
- The original Dashboard API check passed before that testing control was removed.
  No JavaScript exceptions occurred during these checks.
- Browser-created test apartments were removed by their specific IDs afterwards.

## Build and code checks
- Mobile ESLint and TypeScript checks passed.
- Backend JavaScript syntax checks passed.
- Production JavaScript bundle exports succeeded for Android, iOS and web.
- Exports were written to ignored `.expo/build-check/`, with bytecode disabled for this check.
- These exports are compilation checks, not installable APK/IPA packages or native device tests.

## Android emulator
- Generated the native Android project from the existing React Native app and opened it in Android Studio.
- Built and installed `mobile/android/app/build/outputs/apk/debug/app-debug.apk` successfully.
- Launched Roomie on the ARM64 `Medium_Phone_API_37.0` emulator with the local Metro server.
- Forwarded emulator ports 8081 (Metro) and 3001 (API) to the computer using `adb reverse`.
- Observed the native welcome screen with Add apartment and Join apartment.
- During the session, the user created an apartment; its invitation code and roommate entry
  appeared in the native Apartment screen. The user's apartment and session were retained.
- The first startup took about 30 seconds to render after launch; it then displayed the app.
- Resolved a stale Gradle daemon that could not find Node by restarting it from the terminal.
- Java 25 required `JAVA_TOOL_OPTIONS=--enable-native-access=ALL-UNNAMED` for Prefab configuration.
  The verified terminal setup is documented in README.md.
- The debug APK requires Metro. It is not a standalone release/assessment build.

## Emulator performance tuning
- Found software graphics (`lavapipe`/SwiftShader) and one virtual CPU in the running device.
- The 16 GB Mac also had substantial swap usage and idle Gradle/Kotlin build processes.
- Stopped the idle build processes, restarted the existing emulator with host graphics and
  four CPU cores, and saved those two settings in its local AVD configuration.
- Verified the graphics renderer changed to Apple M2 Pro and the running device uses four cores.
- Reconnected API/Metro ports. Roomie's saved apartment session restored after the device restart.
- Shopping and Dashboard navigation passed. A fresh short navigation sample recorded 136 frames,
  9 janky frames (6.62%), and a 17 ms median. This is a smoke check, not a controlled benchmark.
- The API 37 image raised the requested 2 GB RAM to 4 GB; host memory pressure remains a factor.
- Mobile lint and TypeScript checks passed after tuning.

## Apartment invitation QR codes
- Apartment shows a black-and-white QR with a quiet zone alongside the existing invite code.
- The payload is the Roomie Join link, containing only the apartment invitation code.
- Join supports the camera scanner, manual code entry, and invite-link prefilling.
- Scanning only fills the code; a name and an explicit Join apartment action are still required.
- Camera access is requested on demand; permission denial, camera startup errors and scanner
  cancellation offer manual entry. The camera unmounts on close and while the app is backgrounded.
- Two mobile test groups pass: normalized link round trips and rejection of malformed/unrelated
  QR contents, including duplicate parameters, other schemes/routes and oversized values.
- Browser integration used an actual screenshot of the rendered QR as a synthetic camera feed.
  It passed camera denial/cancellation, preservation of the name, rejection of an unrelated QR,
  successful QR decoding, code prefilling, camera-track cleanup, one explicit join into the
  correct apartment, saved-session restoration and valid/invalid invite-link routing.
- The isolated test apartments, members and sessions were removed afterwards by their exact IDs.
- No JavaScript exceptions occurred in the QR integration run. Mobile lint and TypeScript passed.
- Rebuilt and installed the Android debug APK with expo-camera and react-native-svg.
- The merged Android manifest includes CAMERA and does not include RECORD_AUDIO.
- Verified the QR renders in the user's existing native Apartment screen; its membership was retained.
- Physical Android/iPhone camera scanning and iOS native compilation remain to verify.

## App cleanup
- Removed the Dashboard connection-check card and its unused request/state code.
- Removed the empty Money, Shopping and Chores routes, their tab entries, the shared
  placeholder component and future-feature copy from Dashboard.
- Mobile lint, TypeScript and both invitation test groups passed.
- Browser verification with isolated preview responses passed welcome choices, the two-tab
  Dashboard, navigation to Apartment, QR/invite display, roommates and return navigation.
  It observed no health request or JavaScript exceptions and changed no application data.
- Reloaded the Android app and verified Dashboard and Apartment are the only tabs,
  the connection check is gone and the user's existing apartment session was retained.

## Shared Shopping
- Applied the recorded Shopping migration to the existing local database without resetting it.
- Seventeen backend integration tests passed: ten onboarding checks and seven Shopping checks.
  Shopping covers session enforcement, name/boolean/ID validation, shared reads and writes,
  caller-supplied ID rejection, apartment isolation, repeated migrations, restart persistence
  and confirmed removal. Each test suite removes its own temporary database schema.
- Mobile lint, TypeScript, both invite test groups and backend syntax checks passed.
- Browser integration used the real API against a separate temporary PostgreSQL schema.
  Two roommates shared an added item, purchase/undo and confirmed removal. Another apartment
  remained empty. Focus refresh and reload persistence passed.
- Failed writes showed an error and retained confirmed state. Cancel preserved the item;
  a delayed stale read did not overwrite a newly saved item. No JavaScript errors occurred.
- The browser test schema was removed afterwards; the user's apartment was not modified.
- Reloaded the native Android app, retained its saved session and opened Shopping.
  Verified the new tab, item-entry form, empty database list and refresh control are displayed.
  Left the emulator on Shopping for the user's next manual test.

## Shopping design and usability
- Replaced the tall form and stacked per-item controls with a compact input/add bar and
  rows containing checkbox, name, creator label and a trash action with confirmation.
- Added common-item suggestions, case-insensitive search, To buy/Purchased/All filters,
  progress counts, action feedback and context-specific empty states.
- Suggestions only prefill the input; they do not silently create an item.
- Added consistent vector navigation icons using the existing SVG dependency.
- Lint, TypeScript and the two invitation test groups passed.
- The isolated real-API browser check passed shared add/purchase/undo/remove, cancellation,
  failure feedback, reload/focus refresh, creator labels, search, filters and suggestions.
  A 320-pixel-wide preview had no horizontal page overflow; no JavaScript exceptions occurred.
- The temporary schema was removed. Native Shopping was verified with the user's existing
  items and saved apartment, with no changes to those items during the redesign.
- An intermittent native startup warning was traced to Expo Router's ContextNavigator,
  matching https://github.com/expo/expo/issues/49378 and https://github.com/expo/expo/issues/47659.
  Dismissed its development overlay to continue testing; no dependency patch or blanket
  warning suppression was added. The warning remains a framework limitation on slow launches.

## Remaining verification and features
- Complete native create/join automation and two-device onboarding still need verification.
  The saved native session did restore during the emulator performance restart.
- No physical-device onboarding test or standalone release APK/IPA generated.
- Chores, Money, shared funds and receipt drafts are now implemented; events and announcements remain future work.
- Physical-device Shopping interaction and sharing between two native devices remain to verify.
- Private-key recovery is implemented. Recovery without a saved key, duplicate-member cleanup and invite-code rotation remain prototype limitations.

## Live deployment of the new design (26 November 2026)
- Backend tests failed before deployment: the `smart_receipt_updated` commit returned
  `discounts` from `/receipts/scan` without updating the scan test, and replaced the
  provider error with one that logged the raw provider body and threw
  `Gemini receipt scanning failed: HTTP <status>`. The thrown message reached the
  client, so provider status detail leaked through the API.
- Restored the non-leaking `Receipt service unavailable` error and kept a status-only
  server log. Updated the scan test to assert the new `discounts` field, that a
  discount's name is trimmed, and that a zero-amount discount is rejected.
- 160 backend tests, 52 mobile tests, mobile lint and TypeScript all passed afterwards.
- Migrations 013-017 are additive (new nullable columns, one new table, one NOT NULL
  column with a default) and run in a single transaction under an advisory lock, so
  they upgraded the live database without touching existing rows.
- Deployed `roomie_20261126_live.zip` through the Hostinger API (TUS upload, then a
  Node.js archive build). Build, publish and restart completed in 17 seconds and the
  served bundle hash matches the local export.
- 37 live checks passed against the public API and real database, covering onboarding,
  roommates added by name, the chore list's day and frequency, assigning and clearing
  the chart, the month calendar, shopping units, receipt discounts, money balances,
  web deep links and the APK download. Details in
  `build/hostinger/live-verification-20261126.json`.
- The direct production-database connection used by earlier sessions was blocked in
  this environment, so test data was removed through the API instead. The API has no
  apartment-delete route, so apartment "ZZ deploy check 2026-11-26T09:23" (invite code
  `MCAH4B`) remains with five test members and one 9.00 EUR test expense. Its chores,
  chore list and shopping items were deleted and its sessions revoked.
- Smart AI receipt scanning is still off live: the Hostinger environment has
  `DATABASE_URL`, `NODE_ENV`, `TRUST_PROXY_HOPS` and `RECEIPT_PROVIDER` but no
  `GEMINI_API_KEY` or `OPENAI_API_KEY`, so the updated discount-aware scanner cannot
  run on the server. Manual receipt entry and splitting, including discounts, do work.
- No browser rendering test was run: this session had no browser tool. The web app is
  served and its API verified, but the new screens were not visually checked live.

## Add a chore yourself (26 November 2026)
- New manual chore flow: pick the roommates, pick the day from a month calendar, and choose
  Just once or hand over to the next roommate. A hand-over turn is created only when the
  current one is ticked done, which is the opposite of the date-driven repeats in
  `chore_series`; both now exist side by side.
- Migration 018 adds `handover_member_ids`, `handover_days` and `handover_from` to
  `chores`, with a unique index on `handover_from` so completing a turn twice cannot
  create two follow-ups. The columns are additive and nullable.
- A chore may only sit on a day it is free. The picker crosses out days that chore already
  occupies, using the chart's own calendar feed so a repeating turn still to come also counts.
  The server enforces the rule inside the locked transaction and answers 409.
- 166 backend tests (6 new: manual creation and validation, a full round through three
  roommates and back, reopen/re-complete, permission to tick, one-chore-one-day, and a
  hand-over skipping to the first free day), 52 mobile tests, lint and TypeScript all passed.
- The first two APK builds packaged no JavaScript bundle at all, after a Gradle run was
  interrupted mid-configure and left `:app:packageRelease` reporting UP-TO-DATE. The build
  script now clears the release outputs first and fails when the APK has no embedded bundle.
  The broken APKs were never published; the live download stayed on the working 25 November
  build until the clean rebuild was verified.
- 21 live checks passed against the deployed API and real database. Test turns were deleted
  and the session revoked; the throwaway apartment `MCAH4B` still holds the test members.
- No browser or device check: this session had no browser tool, so the new screen is verified
  by tests, types, lint and its presence in the web bundle and APK, but has not been clicked.
