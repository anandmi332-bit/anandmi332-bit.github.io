# Tracker

**Live app:** https://anandmi332-bit.github.io/

A to-do list and calendar for your PC and Android phone. You sign in with Google, and your
tasks are saved in your own Google Drive, so every device sees the same list. There is no
server or database to run: the app is plain files you can host for free on GitHub Pages.

## Features
- Today, Upcoming, Inbox, Calendar (month view), Completed and Search
- Projects with colours, labels, priorities P1–P4, notes
- Repeating tasks: every day, every weekday, every week/month/year, every N days
- Quick add that understands plain text: `Gym tomorrow 6pm p1`, `Pay rent every month #Home`,
  `Call Ravi friday @phone`, `Exam 15 jan`, `15/1`, `in 3 days`, `next week`
- Works offline; changes go to Google Drive when you are back online (newest change wins)
- Reminders for tasks with a time, while the app is open
- Light and dark theme; installs as an app on PC (Chrome/Edge) and Android (Chrome)
- Download a backup of all your tasks from Settings

## Where your data lives
Tasks are kept in one file, `tracker-data.json`, in your Google Drive's hidden **app data**
folder. Only Tracker can read it; it does not appear in your normal Drive files. Google
Drive → Settings → Manage apps shows it and can delete it. Each device also keeps a copy so
the app works offline.

## Setup (one time, about 15 minutes)

### 1. Put the app online with GitHub Pages
1. Create a GitHub repository and upload this folder to it.
2. Repository **Settings → Pages → Build and deployment**: Source **Deploy from a branch**,
   branch **main**, folder **/ (root)**. Save.
3. After a minute your app is at `https://<your-username>.github.io/<repo-name>/`.

### 2. Make a Google sign-in key (Client ID)
1. Open console.cloud.google.com and create a project named **Tracker**.
2. **APIs & Services → Library**: search **Google Drive API** and click **Enable**.
3. **Google Auth Platform** (or **OAuth consent screen**): choose **External**, app name
   *Tracker*, your email as support and contact email.
   Under **Audience**, keep it in **Testing** and add your Gmail address as a **test user**
   (add anyone else who will use it; up to 100 people).
4. **Clients** (or **Credentials → Create credentials → OAuth client ID**): type
   **Web application**. Under **Authorized JavaScript origins** add
   `https://<your-username>.github.io` (and `http://localhost:3000` to try it on your computer).
5. Copy the **Client ID** (ends in `.apps.googleusercontent.com`) into `config.js`:
   ```js
   window.TRACKER_CONFIG = { googleClientId: 'PASTE-IT-HERE.apps.googleusercontent.com' };
   ```
   Commit the change. The Client ID is not a secret.

### 3. Use it
- Open your GitHub Pages address and tap **Continue with Google**. Google says the app is
  unverified because it is your own test app: choose **Continue**, and tick the box that lets
  Tracker see its own data in Google Drive.
- **PC:** in Chrome or Edge click the install icon in the address bar.
- **Android:** in Chrome, menu ⋮ → **Install app** / **Add to Home screen**.
- **Android APK (optional):** enter your GitHub Pages address at pwabuilder.com →
  **Package for stores → Android**.

Google's sign-in lasts about an hour. After that Tracker shows **Reconnect**; tap it once and
it syncs again. Your changes stay on the device in the meantime.

## Try it on your computer
```bash
node serve.js      # http://localhost:3000 (needs Node.js 18+)
```

## Reminders when Tracker is closed
Settings → Reminders → **Remind me with Google Calendar** puts every task that has a date and
time into your Google Calendar (with a pop-up at that time), so Google Calendar reminds you on
your phone and PC even when Tracker is closed. It needs the **Google Calendar API** turned on in
the same Google Cloud project as the Drive API.

## Android app (APK)
`android/` builds a Trusted Web Activity that opens the live app full screen in Chrome:
```bash
cd android
gradle assembleRelease -PstorePassword=... -PtrackerUrl=https://anandmi332-bit.github.io/
```
It needs the Android SDK and the signing key `android/app/tracker.keystore`, which is kept out
of this repository. Updates to an installed app must be signed with the same key.

## Files
- `index.html`, `app.js`, `app.css`: the app (no build step)
- `config.js`: your Google Client ID
- `sw.js`, `manifest.webmanifest`, `icons/`, `.well-known/assetlinks.json`: offline, install, icons, Android app link
- `serve.js`: small local web server for testing
