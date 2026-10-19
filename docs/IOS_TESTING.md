# Roomie on iPhone with TestFlight

For free iPhone testing, follow [Expo Go setup](FREE_IPHONE_TESTING.md). The current
Apple account has no paid Developer Program team, so TestFlight cannot proceed
with that account. The rest of this document is optional setup for a future paid
membership.

Roomie uses the same hosted PostgreSQL backend for Android, iPhone and web. The
iPhone app needs its own signed iOS build; the Android APK cannot be installed on
an iPhone.

## One-time Apple signing setup

Expo is already signed in on the development Mac, and Roomie is linked at
[Expo project](https://expo.dev/accounts/showkatali/projects/roomie). The paid
Apple Developer membership is required before EAS can configure the distribution
certificate and provisioning profile. A normal free Apple ID does not provide it.

On the development Mac, double-click `scripts/start-ios-testflight.command` in
Finder. Alternatively, open a terminal in the project root and run:

```sh
./scripts/start-ios-testflight.command
```

The launcher runs this command inside `mobile/`:

```sh
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

Follow the prompts to sign in to Apple, complete two-factor authentication and
select your paid Apple Developer team. Allow EAS to create the signing credentials
for `cz.roomie.tam`. Keep passwords and verification codes in your local Terminal;
never paste them in chat or commit signing files. If this identifier already
belongs to an unrelated app in your Apple team, choose a different Roomie bundle
identifier in `mobile/app.json` before proceeding.

EAS builds in the cloud, so local Xcode is not required. The `production` profile
embeds `https://roomie.skarduadventures.com/api` and submits the signed build to
App Store Connect. It does not publish the app on the public App Store.

## Get the link to share

After the build and submission finish:

1. Open [App Store Connect](https://appstoreconnect.apple.com/), select Roomie and
   open **TestFlight**. Wait for the build to finish processing.
2. Create an external testing group. Supply the beta description, feedback email
   and review contact information requested by Apple, then add the build.
3. Complete Beta App Review for the initial external build.
4. Enable the group's public link and share that generated `testflight.apple.com`
   invitation with your teammates.

An Expo project/build dashboard URL is not a public TestFlight install link.
TestFlight internal testers must belong to your App Store Connect team and do not
use the external group's public invitation link.

Teammates install Apple's TestFlight app, open the invitation, and install Roomie.
They can join the same apartment using its invite code. No Expo Go, shared Wi-Fi,
computer or development server is needed while they use the signed app.

## Build configuration and current status

- Expo SDK 57 supports iOS 16.4 or newer.
- `mobile/eas.json` has a `production` store-distribution profile for TestFlight
  and a `preview` profile for internal/ad hoc distribution.
- Ad hoc distribution needs each tester's iPhone registered in the provisioning
  profile before building. It is a separate workflow from TestFlight.
- Build numbers increment on EAS for new iOS production builds.
- On 2026-10-19, Expo project linking and local lint/type checks passed. The
  build attempt stopped before queuing: Apple login succeeded, but the account
  had no paid developer team. No TestFlight build or install link exists yet.

References: [Expo TestFlight guide](https://docs.expo.dev/submit/testflight/),
[Apple TestFlight guide](https://developer.apple.com/testflight/),
[Expo SDK 57](https://docs.expo.dev/versions/v57.0.0/).
