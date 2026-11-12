# Run Roomie locally

No Docker, no PostgreSQL install, no Android Studio and no Expo account are needed.
The backend has a built-in PostgreSQL (PGlite) that `npm` installs, and the app runs
in your browser in a phone-sized preview.

## 1. Install once

- **Node.js 22.13+ or 24+** (with npm): <https://nodejs.org>
- **Git**

Check: `node --version` and `git --version`.

## 2. Get the code

```sh
git clone https://github.com/Showkiip/Roomie.git
cd Roomie
npm run setup
```

`npm run setup` installs the dependencies for `backend/` and `mobile/`.

## 3. Start

```sh
npm start
```

This starts both parts in one terminal:

| Part | Address |
| --- | --- |
| App (phone preview) | <http://localhost:8081/preview.html> |
| Backend API | <http://localhost:3000/health> |

The database is created automatically in `backend/.data/` and keeps your data
between runs. Press **Ctrl+C** to stop.

No `.env` files are required. Copy `backend/.env.example` to `backend/.env` only if
you want to change the port or turn on the smart AI receipt (below).

## 4. After pulling teammates' changes

```sh
git pull
npm run setup
npm start
```

Database upgrades run automatically when the backend starts and keep existing data.

## Smart AI receipt (optional)

Receipts can be split manually without any key. To let AI read a receipt photo:

1. Get an API key. **Gemini is free**: <https://aistudio.google.com/apikey>
   (OpenAI also works: <https://platform.openai.com/api-keys>).
2. Create `backend/.env` from the example and paste the key:

   ```sh
   cp backend/.env.example backend/.env      # Windows: copy backend\.env.example backend\.env
   ```

   ```dotenv
   GEMINI_API_KEY=your-key-here
   # or: OPENAI_API_KEY=your-key-here
   ```

3. Restart with `npm start`. **Receipts** now says *Smart AI receipt ready*, and
   **+ Add smart receipt** can take or upload a photo.

`RECEIPT_PROVIDER=auto` picks Gemini first, then OpenAI. Set it to `gemini` or `openai`
to force one. Keys stay on the server: never put them in `mobile/.env` and never
commit them (`.env` files are git-ignored). AI chore-plan drafts use `OPENAI_API_KEY`.

## Test two roommates on one computer

1. In the preview, choose **Add apartment**, enter your name and an apartment name.
2. Open **Apartment** and copy the invitation code.
3. Open the same URL in a private/incognito window, choose **Join apartment** and use the code.

Each teammate's local database is separate. To share one apartment across computers
or phones, everyone must use the same backend, such as the hosted one
(`npm run preview:phone` in `mobile/`, see [Free iPhone testing](docs/FREE_IPHONE_TESTING.md)).

## Physical phone or Android emulator

- Physical phone on the same Wi-Fi: create `mobile/.env` with
  `EXPO_PUBLIC_API_URL=http://YOUR_COMPUTER_LAN_IP:3000`, then run `npx expo start` in `mobile/`
  and scan the QR code with Expo Go. A phone's `localhost` is the phone itself.
- Android emulator: use `EXPO_PUBLIC_API_URL=http://10.0.2.2:3000`, or run
  `adb reverse tcp:3000 tcp:3000` and keep `localhost`. Then `npm run android` in `mobile/`.
- Standalone APK and hosting: see [Hostinger and APK](docs/HOSTINGER_AND_APK.md).

## Options

| Setting (in `backend/.env`) | Effect |
| --- | --- |
| `PORT=3001` | Use another API port. Also set `EXPO_PUBLIC_API_URL=http://localhost:3001` in `mobile/.env`. |
| `DATABASE_URL=postgresql://…` | Use an external PostgreSQL instead of the built-in one. |
| `ROOMIE_DATA_DIR=memory` | Throw-away in-memory database. |

To reset your local data, stop Roomie and delete `backend/.data/`.

## Common problems

| Problem | Fix |
| --- | --- |
| "Dependencies are missing" | Run `npm run setup` from the Roomie folder. |
| Port 8081 is busy | Run `APP_PORT=8082 npm start` (PowerShell: `$env:APP_PORT=8082; npm start`) and open port 8082. |
| Port 3000 is busy | Set `PORT` as in Options above. |
| App says Roomie cannot be reached | Open <http://localhost:3000/health/database>. If it fails, check the `[api]` lines in the terminal. |
| Unsupported Node version | Install Node 22.13+ or 24+, then run `npm run setup` again. |

## Checks

```sh
npm test                     # backend + mobile tests (no database setup needed)
cd mobile && npm run lint && npx tsc --noEmit
```

## Demo data (5 roommates)

With Roomie running, open a second terminal in the Roomie folder and run `npm run seed`
(add `-- http://localhost:3001` if your API uses another port). It creates "Demo Flat" with
Ali, Sara, Ahmed, Maria and John, five weekly rotating chores, shopping items and a split
receipt, then prints a recovery key per roommate. On the welcome screen choose
**Recover my existing profile** and paste a key to use the app as that person.
