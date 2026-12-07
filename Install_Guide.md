# LangMatch Install Guide

This guide explains how to install and run LangMatch 6.0.0 on your own computer. For features and known issues, see the [README](README.md).

**You do not need to install anything to use LangMatch.** Open https://languagematchmaker.modlangs.gatech.edu in a browser. To update that site, go to [section 8](#8-update-the-live-site).

## Contents

1. [Prerequisites](#1-prerequisites)
2. [Download](#2-download)
3. [Install dependent libraries](#3-install-dependent-libraries)
4. [Set up the database](#4-set-up-the-database)
5. [Run the application](#5-run-the-application)
6. [Turn on AI and video calls (optional)](#6-turn-on-ai-and-video-calls-optional)
7. [Build for production](#7-build-for-production)
8. [Update the live site](#8-update-the-live-site)
9. [Troubleshooting](#9-troubleshooting)

## 1. Prerequisites

**Hardware:** a Windows, macOS, or Linux computer with about 4 GB of free memory and 2 GB of free disk space. Docker needs additional space. Voice and video calls need a microphone, and video calls also need a camera.

**Software:**

| Software | Version | Download |
|---|---|---|
| Git | Any recent version | https://git-scm.com/downloads |
| Node.js (includes npm) | 22 | https://nodejs.org/en/download |
| MySQL **or** Docker Desktop | MySQL 8 | https://dev.mysql.com/downloads/ or https://www.docker.com/products/docker-desktop/ |
| Google Chrome | Any recent version | https://www.google.com/chrome/ |

We recommend Docker because it sets up MySQL for you. Chrome is the only browser in which we tested voice.

Check your installation:

```bash
git --version
node --version     # should start with v22
docker --version   # only if you use Docker
```

**Optional accounts:** the app runs without these, but the features listed will not work.

| Account | Needed for | Get a key |
|---|---|---|
| Google AI Studio (free tier) | AI Tutor, Writing Journal checks, AI Assistant, translator | https://aistudio.google.com/apikey |
| Agora | Video calls | https://console.agora.io/ |

## 2. Download

```bash
git clone https://github.com/ryanthw/Korean-English-Language-Exchange-DCA6301.git
cd Korean-English-Language-Exchange-DCA6301
```

If GitHub says the repository is not found, it is private. Ask the repository owner to give your GitHub account access.

This folder is called the **project folder** below. Each section starts from it.

## 3. Install dependent libraries

npm downloads every third-party library the app needs.

**Backend:**

```bash
cd GG/Backend
npm ci
```

**Frontend**, from the project folder:

```bash
cd GG/Frontend
npm ci --legacy-peer-deps
```

Warnings are normal. Do not run `npm audit fix --force`, because it can install incompatible versions.

## 4. Set up the database

> **Warning:** the import in step 2 deletes and recreates LangMatch tables. Never run it on the live database or on one whose data you need.

### Step 1: Create the settings file

From the project folder:

```bash
cd GG/Backend
cp .env.example .env
```

In the Windows Command Prompt, use `copy .env.example .env`.

The default settings work with Docker. If you use your own MySQL, open `GG/Backend/.env` and set `DB_USER` and `DB_PASSWORD` to your MySQL login.

Never commit `.env` to Git. It holds your passwords and keys.

### Step 2: Create and fill the database

Choose **one** option and run it from the project folder.

**Option A: Docker**

```bash
docker compose up -d --wait db
docker compose cp database-import-all-in-one.sql db:/tmp/import.sql
docker compose exec db sh -c "mysql -uroot --default-character-set=utf8mb4 languageexchangematchmaker < /tmp/import.sql"
```

**Option B: your own MySQL**

```bash
mysql -u root -p -e "CREATE DATABASE languageexchangematchmaker CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mysql -u root -p --default-character-set=utf8mb4 languageexchangematchmaker -e "source database-import-all-in-one.sql"
```

### Step 3: Update the database to version 6.0.0

From the project folder:

```bash
cd GG/Backend
npm run migrate
```

Always do this **after** the import. Migrations fail on an empty database.

### Step 4: Check the connection

In the same folder:

```bash
npm run diagnose
```

You should see `Node OK` and `DB OK`.

## 5. Run the application

Local use needs no build step. Open **two terminals** in the project folder and leave both running.

**Terminal 1: backend**

```bash
cd GG/Backend
npm start
```

Wait for `Example app listening on port 8080`.

**Terminal 2: frontend**

```bash
cd GG/Frontend
npm run dev
```

Open **http://localhost:5173**, choose the sign-up option, and create an account and profile. You should arrive at the Home Dashboard.

To check the backend separately, open http://localhost:8080/api/health and http://localhost:8080/api/db-health.

**To stop:** press `Ctrl+C` in each terminal. If you use Docker, also run `docker compose down` from the project folder. Your data is kept.

**To start again later:** run `docker compose up -d --wait db` if you use Docker, then repeat this section. Do not import the database again.

**To test with two users:** use a normal window for one and a private window for the other. Tabs in the same window share a login.

## 6. Turn on AI and video calls (optional)

Open `GG/Backend/.env`, add the keys you need, save, and restart the backend.

| Setting | Value |
|---|---|
| `GEMINI_API_KEY` | Your Google AI Studio key |
| `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | Keep the values from `.env.example` |
| `AGORA_APP_ID` | The App ID of your Agora project |
| `AGORA_APP_CERTIFICATE` | The App Certificate, if your Agora project requires tokens |

For local use, create your own Google key. The free quota is shared by every key in a Google project, so using the live site's key would use up its quota.

Voice needs no key, but the AI Tutor does. Allow microphone access when the browser asks.

## 7. Build for production

Skip this section unless you are hosting LangMatch.

1. From the project folder, build the frontend:

   ```bash
   cd GG/Frontend
   npm run build
   ```

   The result is in `GG/Frontend/build/`.

2. Copy the **contents** of `GG/Frontend/build/` into `GG/Backend/src/public/`. Create that folder if it does not exist. The backend then serves both the website and the API.

3. Set these environment variables on the server, along with the `DB_*` settings and any keys from section 6:

   | Variable | Value |
   |---|---|
   | `NODE_ENV` | `production` |
   | `SESSION_SECRET` | A random string of at least 32 characters |
   | `DB_SYNC_MODE` | `off` |

   To generate a secret:

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

4. From the project folder, start the server:

   ```bash
   cd GG/Backend
   npm run serve
   ```

Production needs HTTPS. Without it, login does not work and browsers block the microphone and camera.

To try the built version on your own computer, do steps 1, 2, and 4 without setting `NODE_ENV`, then open http://localhost:8080.

## 8. Update the live site

The live site runs on Georgia Tech Plesk. You need Plesk access and the Georgia Tech VPN.

Follow **[Build and deploy (Plesk)](docs/development.md#build-and-deploy-plesk)**, which has the server settings and full steps. In short:

1. Build the frontend.
2. Back up the database, uploaded files, and settings.
3. Disable the app in Plesk.
4. Pull and deploy the code, then upload the frontend build.
5. Install libraries and run the migrations.
6. Enable and restart the app, then check that it works.

**Never import `database-import-all-in-one.sql` on the live site.** It would delete user data.

## 9. Troubleshooting

### Installation

| Problem | Solution |
|---|---|
| `npm ci` reports a peer dependency error in `GG/Frontend` | Use `npm ci --legacy-peer-deps`. |
| npm reports an unsupported engine, or the backend fails with a syntax error | Run `node --version`. Install Node.js 22 if yours is older. |
| `docker compose` cannot connect to Docker | Start Docker Desktop and wait until it is running. |
| Docker says port 3306 is already in use | Another MySQL is running. Stop it, or use it with Option B in section 4. |

### Database

| Problem | Solution |
|---|---|
| `Access denied for user` | Correct `DB_USER` and `DB_PASSWORD` in `GG/Backend/.env`. |
| `No database user/password in environment` | Create `GG/Backend/.env` (section 4, step 1). |
| `Unknown database` | Create the database (section 4, step 2). |
| `ECONNREFUSED` on port 3306 | MySQL is not running. Start it, or run `docker compose up -d --wait db`. |
| `npm run migrate` says a table does not exist | The database was empty. Import the SQL file, then migrate again. |
| `npm run migrate` says a table already exists | The backend was started before migrating. On a **new local install only**, stop the backend, delete and recreate the database, then repeat section 4 from step 2. With Docker, `docker compose down -v` deletes the local database and all its data. |

Do not run `db:migrate:undo` without naming a migration. It can erase every user's XP and level. See [Rolling back a migration](docs/development.md#rolling-back-a-migration-always-name-it).

### Running the app

| Problem | Solution |
|---|---|
| Port 8080 is already in use | Close the other program. On macOS or Linux, `lsof -i :8080` shows which one it is. |
| The page opens, but login or sign-up cannot reach the server | Check that the backend is running and that http://localhost:8080/api/db-health works. |
| `Refusing to start: SESSION_SECRET…` | `NODE_ENV` is `production`. Set a random `SESSION_SECRET` of at least 32 characters, or remove `NODE_ENV` for local use. |
| Login does not last when running locally | Remove `NODE_ENV=production`. Production logins need HTTPS. |
| The built site shows a blank or old page | Build again and copy the new contents of `build/` into `GG/Backend/src/public/`. |

### AI, voice, and video

| Problem | Solution |
|---|---|
| AI features are unavailable | Check `GEMINI_API_KEY`, then restart the backend. |
| AI says a limit was reached | Wait for the daily limit to reset. The limit may be yours or the whole site's. |
| The Gemini model is not found | Use the model names from `.env.example`. New Google projects cannot use `gemini-2.5-flash-lite`. |
| The microphone button is disabled | Use Chrome, and allow the microphone in the browser's site settings. |
| A video call does not connect | Check `AGORA_APP_ID` and `AGORA_APP_CERTIFICATE`, restart the backend, and allow the camera and microphone. |

If your problem is not listed, open an issue in this repository. Include the command you ran, the full error message, your operating system, and your Node.js version. Remove any passwords or keys first.
