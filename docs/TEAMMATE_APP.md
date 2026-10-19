# Run the merged teammate app

`origin/sethu_roomie_V` was merged into `showkiip-dev`. The branches started as
independent projects, so the merge keeps both implementations:

| App | Mobile folder | API folder | API / Metro | Database |
| --- | --- | --- | --- | --- |
| Household app (chores, shopping, board) | `mobile/` | `backend/` | 3001 / 8081 on the original computer | `roomie` |
| Teammate app (Money and Smart Receipt) | `roomie-mobile/` | `roomie-api/` | 3002 / 8082 | `roomie_teammate` |

These apps currently have separate sessions, APIs and data. Merging their Git
histories does not connect their screens or copy apartments between databases.
The original household app setup remains in [SETUP.md](../SETUP.md).

## First setup

Use the Node, Docker and Android prerequisites from SETUP.md. From the project root:

```sh
docker compose up -d --wait
docker compose exec -T database createdb -U roomie roomie_teammate
cd roomie-api
cp .env.example .env
npm ci
npx prisma generate
npx prisma migrate deploy
npm start
```

Run `createdb` only once; if the database already exists, skip it. Copy each
`.env.example` only when the corresponding `.env` does not exist. Keep this
terminal open. The API should respond at <http://localhost:3002/>.

In another terminal, from the project root:

```sh
cd roomie-mobile
cp .env.example .env
npm ci
export ANDROID_HOME="$HOME/Library/Android/sdk"
export PATH="$ANDROID_HOME/platform-tools:$PATH"
adb reverse tcp:3002 tcp:3002
adb reverse tcp:8082 tcp:8082
npm run start -- --localhost --port 8082 --android
```

Start the emulator in Android Studio before running the second terminal.
Expo CLI opens the SDK 57 app in Expo Go and may download Expo Go on first run.
The existing household development app can stay installed beside Expo Go.

Create an apartment on Home, then choose **Open Money Dashboard**. The Money
screen supports shared expenses, equal/custom shares and contribution requests.
The Receipt tab allows taking or choosing a receipt image.

For browser preview, start with `npm run start -- --localhost --port 8082 --web`.
For a physical phone, change `EXPO_PUBLIC_API_URL` to your computer's LAN address
on port 3002, restart Metro, and use a reachable LAN Metro URL.

## Later runs and teammate updates

```sh
git pull --ff-only origin showkiip-dev
docker compose up -d --wait
cd roomie-api
npm ci
npx prisma generate
npx prisma migrate deploy
npm start
```

In the second terminal, run the mobile commands above, skipping the `.env` copy.
Run `npm ci` after dependency changes and repeat `adb reverse` after emulator
restarts. Stop each server with Ctrl+C; database data persists.

## AI receipts

Set `GEMINI_API_KEY` in ignored `roomie-api/.env` and restart the API to enable
receipt image extraction. Manual Money features work without a key. Do not put
this key in the mobile environment or Git. Live Gemini extraction has not been
verified on this computer; the teammate's provider/model configuration still
needs a real-key acceptance test.

The teammate's receipt screen currently previews extracted items. Its server
also defines receipt storage, claiming and finalization endpoints, but the
screen does not yet call those endpoints to save/finalize the preview.

## Checks

From `roomie-mobile`, run `npm run lint` and `npx tsc --noEmit`.
The teammate API has no automated test suite (`npm test` is still a placeholder).
