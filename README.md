# Emberglen

A small online 2D fantasy role-playing game for Android and the web, made for playing with a few friends (about 4 to 10 people). It is inspired by the general style of old top-down online RPGs, but every name, line of text, piece of art and the whole world are new.

- **Client:** HTML5 canvas + vanilla JavaScript, wrapped as an Android app with Capacitor.
- **Server:** Node.js with WebSockets (`ws`) and SQLite (`node:sqlite`).
- **Art:** hand-drawn style character portraits and title art (made for this project) plus code-drawn sprites, maps and effects.

## Play now

- Web: https://emberglen.onrender.com
- Android APK: https://github.com/raffsauce/emberglen/releases/download/v0.1.0/emberglen-0.1.0.apk (the app already points at the hosted server)
- Hosted server: Render free web service `emberglen` (sleeps after about 15 minutes with no players; the first player then waits about 30 to 60 seconds). Saves are backed up to GitHub every 10 seconds and restored when the server wakes up, so characters survive sleep and restarts (see "Save backups on GitHub" below).
- Or host on your own Windows PC with `HOSTING-WINDOWS.md` (ngrok tunnel).

## What is in version 0.1

- Accounts (username + password) and one character per account, saved on the server automatically.
- Four classes: Warrior, Mage, Thief, Priest. Three skills each, unlocked at levels 1, 5 and 10.
- Shared world: Emberglen Town (safe, 6 NPCs), Glowmoss Wilds (slimes, imps, moss wolves) and the Hollow Deep dungeon (cinder bats, bone wardens, the Hollow King boss).
- 7 quests: one main story chain that leads to the dungeon, plus side quests (talk, defeat, collect, visit).
- Loot, gold, potions, equipment, shops, storage, level ups, a bag, quest log and a help screen.
- Tap another player to see their character sheet (stats, health, gear). Trade items and gold with them; both sides press Ready. Shopkeepers buy spare gear at 40% of the price.
- Party (up to 8), shared experience for nearby party members, party health bars, world chat and party chat.
- Touch controls: virtual stick, attack, skills and potion buttons. Keyboard also works on desktop (WASD, 1-3, Space, E, C/Enter, B, Q, H, Esc).

## Run locally

```bash
npm install
npm start          # serves http://localhost:3000 and the WebSocket at /ws
npm test           # server unit tests (node --test)
```

Open `http://localhost:3000` in a browser (use a phone-sized window or your phone on the same network).

Environment variables:

| Name | Default | Use |
| --- | --- | --- |
| `PORT` | `3000` | HTTP + WebSocket port |
| `DATABASE_PATH` | `data/emberglen.db` | SQLite file |
| `SAVE_BACKUP_REPO` | _(off)_ | GitHub repo for save backups, for example `raffsauce/emberglen-saves` (private) |
| `SAVE_BACKUP_TOKEN` | _(off)_ | GitHub token with read/write access to that repo |
| `SAVE_BACKUP_KEY` | _(off)_ | Passphrase that encrypts the backup file; keep it safe |
| `SAVE_BACKUP_INTERVAL_MS` | `15000` | How often a changed save is pushed (Render uses `10000`) |

## Save backups on GitHub

The live database is always SQLite. When the three `SAVE_BACKUP_*` variables are set, the server also does this:

- **On boot:** downloads the encrypted snapshot from the backup repo and writes it to the database path before the game starts. On a fresh machine (or after Render sleep) this brings all accounts and characters back.
- **While running:** about every 10 seconds, if anything was saved, it uploads a new encrypted snapshot (`save.enc`, AES-256-GCM with `SAVE_BACKUP_KEY`) and updates `characters.md`, a short table of character names with class, level and map. The character table only gets a new commit when it changes.
- **On shutdown:** pushes one last snapshot before the process exits.

The backup repo is private: `https://github.com/raffsauce/emberglen-saves`. The token and key live only in Render environment variables. If GitHub is unreachable, the game keeps saving to the local disk file and retries the backup on the next tick.

The Render service `emberglen` has these variables set, plus `SAVE_BACKUP_INTERVAL_MS=10000`.

## Deploy

A push to `main` starts a GitHub Actions workflow (`.github/workflows/deploy.yml`) that asks Render to deploy the `emberglen` service. It uses the repository secret `RENDER_API_KEY` (a Render API key) and the service id in the workflow file. You can also run the workflow by hand from the Actions tab.

## Tests
| `DATA_DIR` | - | Folder for `emberglen.db` |

On a host with no permanent disk (for example Render without a disk), the database is lost when the service restarts. Attach a Render disk mounted at `/var/data` and set `DATA_DIR=/var/data` to keep accounts and characters.

## Build the Android app (APK)

Needs JDK 21 and the Android SDK (platform 35, build-tools 35.0.0).

```bash
npm install
npx cap sync android
cd android && ./gradlew assembleDebug
# app-debug.apk is in android/app/build/outputs/apk/debug/
```

The app asks for the game server address on first launch. Enter your server, for example `wss://your-service.onrender.com/ws`, and tap Save. For the web version, the server address is filled in automatically.

## Put the server on Render

1. Push this repo to GitHub.
2. In Render: **New → Web Service** and pick the repo. Settings: region, plan, build command `npm install`, start command `npm start`.
3. For a database that survives restarts, add a Render Disk with mount path `/var/data` and set the env var `DATA_DIR=/var/data`.
4. Render sets `PORT` and gives HTTPS. Players enter `wss://<your-service>.onrender.com/ws` as the server address in the app. On the web version the address is filled in for you.

## Install on a phone

The APK is attached to the GitHub release. Open the release link on the phone, download the APK, allow the browser to install apps from this source, and install. Android 7 or newer is needed.

## Project layout

```
public/            web client (index.html, style.css, js/, shared/data.js, assets/)
server/            server.js (HTTP + WebSocket), world.js (game logic), db.js (SQLite)
server/test/       unit tests for the world logic
android/           Capacitor Android project (icons, splash, package com.raffsauce.emberglen)
capacitor.config.json
```

## Design notes

- The server is the authority for movement speed, walls, combat, loot, quests and saves. Snapshots go to every player on the same map 10 times a second.
- The client predicts its own walking and corrects when it drifts more than 75 pixels from the server.
- Accounts use salted scrypt password hashes. All game text is plain data in `public/shared/data.js`, shared by client and server so both sides agree on maps, items, skills and monsters.
