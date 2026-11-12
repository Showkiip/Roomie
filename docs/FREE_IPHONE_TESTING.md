# Free Roomie testing on iPhone

This runs Roomie's native screens inside the free Expo Go app. It does not need
Apple Developer membership, signing certificates or TestFlight. Your iPhone uses
the same live backend and apartment data as the Android APK.

## Teammate steps

1. Install **Expo Go** from the iPhone App Store and create a free account at
   [expo.dev/signup](https://expo.dev/signup) if you do not have one.
2. Get this project's latest `main` code on your laptop. Install Node.js 22.13+
   (a current Node 22 or newer LTS release is suitable).
3. In a terminal inside the project's `mobile` folder, run:

   ```sh
   npm ci
   npm run preview:phone
   ```

   On a Mac, you can also double-click `scripts/start-free-phone-preview.command`
   in Finder. It installs dependencies if missing and starts the same preview.
4. If prompted, sign in to your own free Expo account. Sign in to **the same
   account in Expo Go on the iPhone**. This is an Expo account, separate from your
   Apple ID. You do not need another person's Expo password.
5. Scan the QR code shown in the terminal with the iPhone Camera, then open it in
   Expo Go. Use Roomie on the phone, create an apartment or join with its invite
   code, and test the chores and other features.

The laptop serves the app's screens while the phone runs them. Keep the terminal
open, the laptop awake and both devices online. The tunnel allows different
Wi-Fi networks or mobile data. Stop with Ctrl+C when finished. Start the launcher
again for a new preview; tunnel links can change between sessions.

## Important sign-in requirement

Expo Go on a physical iPhone checks that its Expo account matches the computer
running the development server. A preview link from someone else's signed-in
computer will show an account mismatch if you use a different account on your
iPhone. Each teammate should start the preview on their own laptop and use their
own Expo account on both devices. If the wrong account is signed in on the laptop,
run `npx expo login --browser`, then restart the preview.

## What the launcher configures

- Uses `https://roomie.skarduadventures.com/api`; no local backend or database setup
  is necessary, and the local `.env` file is not overwritten.
- Checks the hosted database is healthy before starting.
- Checks Expo sign-in and opens browser login when needed.
- Explicitly starts Expo Go through a public tunnel, with a fresh bundle cache.
- Uses port 8083 to allow a separate local development session. If that port is
  busy, follow Expo's prompt or set `ROOMIE_PREVIEW_PORT` to an available port.
- Explicitly uses `expo start --tunnel ngrok` with the `@expo/ngrok` dependency,
  including on SDK 58, so the Safari launch link can hand off to Expo Go.

Use Expo Go 58.x with this project's Expo SDK 58; this project targets
iOS 16.4+. An actual iPhone session is still needed to verify device behavior.
AI receipt scanning on the hosted backend still needs its provider API key;
manual receipt entry is available.

On 2026-10-19, the launcher was checked on the development Mac: the public tunnel
served the iOS Expo Go manifest and successfully bundled the iPhone app using the
hosted API URL. Lint and TypeScript checks passed. A physical iPhone has not yet
opened this preview, so confirm the account sign-in and device behavior there.

If Expo Go reports an account mismatch, check `npx expo whoami` on the laptop and
the account shown in Expo Go, make them match, then restart the preview. If it
reports incompatible SDK versions, update Expo Go in the App Store. Tunnel
services can have outages; restarting creates a fresh tunnel.

If Expo Go closes while opening Roomie, first compare its installed version
(iPhone Settings > General > iPhone Storage > Expo Go) with the major version
of `expo` in `mobile/package.json`. They must match. SDK 57 previews do not run
in Expo Go 58. After pulling the SDK 58 upgrade, run `npm ci` in `mobile` and
restart the preview so the phone receives the new bundle. Existing Android
native builds also need to be regenerated and rebuilt after an SDK upgrade.

References: [Expo setup](https://docs.expo.dev/get-started/start-developing/),
[Expo Go sign-in](https://docs.expo.dev/troubleshooting/expo-go-sign-in-required/),
[Expo tunneling](https://docs.expo.dev/more/expo-cli/#tunneling).

## Home preview checked on 30 October 2026

The updated Home screen was served by the SDK 58 Expo Go preview for
`showkatali/roomie`, using the live hosted API. The public iOS manifest, compiled
iOS bundle (including the new Home UI), and Safari-to-Expo-Go redirect were
verified. This is a running development preview, not an EAS Update publication
or a signed iOS installation. Keep the Mac and preview process running; restart
`npm run preview:phone` if the preview expires. Physical iPhone rendering still
needs to be checked on the device.
