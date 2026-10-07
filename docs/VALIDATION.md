# Validation — 7 October 2026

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
- Invalid invitation feedback, both roommate lists, focus refresh and all five routes passed.
- Sessions restore after browser reload. Failed requests show an error and retry recovers.
- A failed startup membership request preserves the saved token and offers reconnect.
- A separate apartment cannot see Alex or Sam. Signing out stays signed out after reload,
  revokes the session and retains the roommate entry as documented.
- Dashboard Check API passed. No JavaScript exceptions occurred during these checks.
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

## Remaining verification and features
- Complete native create/join automation and two-device onboarding still need verification.
  The saved native session did restore during the emulator performance restart.
- No physical-device onboarding test or standalone release APK/IPA generated.
- Shopping, Chores, Money, events and announcements remain to implement.
- Account recovery, duplicate-member cleanup and invite-code rotation remain prototype limitations.
