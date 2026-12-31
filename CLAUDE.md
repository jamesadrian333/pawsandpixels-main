# PAWS and Pixels: project notes

Pet GPS tracking site (capstone). PHP + MySQL on XAMPP, plus a Node.js server for live Tractive tracking.

## How it runs
- Site: `C:\xampp\htdocs\pawsandpixels`, served by XAMPP Apache at `http://localhost/pawsandpixels`
  (LAN: `http://192.168.1.2/pawsandpixels`; phone: `https://192.168.1.2/pawsandpixels`, self-signed cert).
- Database: MySQL `pawsandpixels_db` (root, no password), set in `config/database.php` and `.env` (`DB_NAME`).
  Renamed from `tractive_db` (Nov 2026); the old `tractive_db` is kept on this PC as a backup and is no longer used.
- Live tracker server: `npm run start` → `server.js` on port 3002 (Socket.IO + small HTTP API).
  Logs to `server_debug.log`. `.env` holds the secrets (Tractive login, VAPID keys, `SETTINGS_KEY`); limits and times are in Admin Panel → Settings.

## Settings (Admin Panel → Settings)
- **Never type a new limit, time, list or site name into the code.** Add it to `config/settings.json` (key, label, type, default,
  min/max, `public` if the browser needs it, `advanced` to fold it away); it then appears on the Settings screen by itself.
- Read it with `setting('key')` / `settingHtml('key')` in PHP (`api/settings-helper.php`), `APP_CONFIG.key` in page JS (public ones),
  `cfg.key` in server.js. In SQL text cast it: `(int)setting('key')`. Numbers named elsewhere in this file are the defaults.
- Table `app_settings` (auto-created) holds only changed values; Reset deletes the row. Without a database the defaults apply.
- `src/shared/config/config.php` prints `APP_CONFIG` and the brand colors (`var(--brand-1)`, `var(--brand-2)`, `rgba(var(--brand-1-rgb), .2)`).
  `head.php` includes it; pages without `head.php` include it themselves, before their own CSS and JS.
- API: `api/admin.php?action=settings` (GET/PATCH) and `?action=tractive-login` (PUT/DELETE, needs the admin's password again).
  After a save PHP calls server.js `POST /settings/reload` (local only), so no restart is needed. Changes are logged in Admin Activity.
- Tractive login: server.js `POST /tractive/test` tries it first; saved with AES-256-GCM using `SETTINGS_KEY` (.env, 32+ characters).
  If that key changes, the saved login can't be read and server.js uses the `.env` login.
- Owners' choices (Account page, `api/preferences.php`, table `user_preferences`): weak-signal alerts, vaccine reminders, days before.
  Alerts an owner turned off are still written to Alert Logs.
- Emoji: the database connection is `utf8` (3 bytes), so save them with plain `json_encode()` (as `\u` codes).

## Tractive (unofficial API)
- Login: `POST https://graph.tractive.com/4/auth/token`, client ID `625e533dc3c3b41c28a669f0`.
  The old ID `5728aa1f...` with `/3/` started returning 403 (fixed Oct 2026).
- Only real tracker on the account: `OIISRLCX`. A pet's `trackerId` must match it.
- Tractive rate-limits (HTTP 429). server.js polls position every ≥15 s and battery every 2 min,
  and pauses 60 s after a 429. No fake/fallback positions; it keeps the last real one.
- Polling runs all the time, with or without a page open, so zone alerts reach closed browsers. If the Tractive login fails at
  startup it is retried every minute. Alerts skip deleted pets (`isActive = 0`).
- Tractive login: Admin Panel → Settings (saved encrypted, see "Settings"), otherwise `.env`.
- Weak signal: server.js `checkSignal()` sends `signal-alert` ('weak' when a fix is worse than ±40 m,
  at most every 10 min; 'restored' when good again) + a push. Normal accuracy for OIISRLCX is ±4–22 m.
  No "signal lost" alert: a resting tracker can go 2+ h without a fix, so it would false-alarm.
- Last known good position: every fix at ±40 m or better is saved in table `last_known_positions`
  (one row per tracker, auto-created by server.js) and sent as `lastGood` with each position.
  Live Track shows it in "Last good fix" and pins it (green ✔) while the current fix is weak.
- Normal mode: the tracker records a point every ~2-3 min but uploads in batches (~10 min); Tractive's
  current-position only shows the newest. server.js `catchUpRoute()` reads the route history between
  fixes (gap > 90 s) and checks each point against the zones in time order, so alerts get the real
  time/place (`createdAt` = point time). Points fully between two samples (e.g. a small zone passed by car)
  can still be missed; only LIVE or bigger zones (50-100 m) catch those.
- Location history: server.js `saveLocationHistory()` saves every accepted fix and the catch-up route points in table `location_history`
  (auto-created; one row per pet + time). Rows older than `locationHistoryDays` (90) are deleted hourly. The history route reads Tractive
  first and uses this table only when that fails (`source`: 'tractive' or 'database').
- LIVE keep-alive: Go Live goes through server.js `setLive()`; `keepLiveAlive()` re-sends every 60 s while
  Tractive says "pending", renews before its 300 s timeout while active, and switches LIVE off after 10 min
  with no page open for that pet. State 'off'|'pending'|'active' is sent as `live-status`. Positions are
  read every `livePollSeconds` (5) only while LIVE is active; watch the log for 429s.
  Live Track shows "Waking tracker…" / "● LIVE", a red trail, a LIVE tag on the marker (tag, ring and paw circle: green inside a zone, red outside
  all, brand color without zones), and glides the marker.
- server.js HTTP routes: `/tracker/:id/light/on|off`, `/tracker/:id/sound/on|off`,
  `/tracker/:id/history?from=&to=`, `/tracker/:id/status` (connection, position, battery; no Tractive request). Browsers reach them through `api/tracker.php` (Apache → 127.0.0.1:3002).

## Login / users
- Login "Remember me": ticked = login lasts 30 days, not ticked = 1 day (`createSessionToken($db, $uid, $days)`).
  The token is always in localStorage (so every tab stays logged in); the box only changes how long it lasts.
- Login limit: 5 wrong passwords per email from one IP (30 for all emails from that IP) in 15 min, then 429. Table `user_login_attempts`
  (auto-created by `api/user-auth.php`; the email is stored as a hash). An admin password reset signs the user out everywhere.
- Sign-up email: format check + "Did you mean…?" for common misspelled domains (register.php), and the server requires
  the domain to have a mail server (`checkdnsrr($domain, 'MX')`, so `gmial.com` is refused). Needs internet for the DNS check.
- Sign-up needs every field, phone included. New accounts must verify their email before they can log in:
  `users.emailVerifiedAt` (NULL = not verified) + table `email_verifications` (24 h one-time links), both auto-created
  by `api/user-auth.php` `ensureVerification()`; accounts that existed before were marked verified. Link opens
  `verify-email.php`; login returns 403 `code: unverified` with a resend link (one email a minute per account).
  A password reset also counts as verifying.
- `account.php` (Manage Account, nav "Account"): edit first/last name and phone (same rules as sign-up), change password
  (needs the current one; signs out every other device). Email is read-only. API: `api/user-auth.php?action=profile`
  (GET/PUT) and `?action=change-password` (POST), both need login.
- Login token saved in table `session_tokens` (auto-created by `api/auth-helper.php`).
  Pages send `Authorization: Bearer <token>` via `src/shared/api/api.js`.
- `api/pets.php` requires login: pets are owned by and filtered to the logged-in user.
  The tracker ID of a pet you deleted can be used again by you only; for anyone else an admin must delete that pet permanently.
- `api/geofence.php` (new geofences) and `api/push.php` use the same login helper.

- Admin panel login (separate from users): email + password per admin, table `admins`; tokens (hashed, 8 h) in `admin_sessions`; 5 wrong tries per IP = 15 min wait
  (`admin_login_attempts`); every change goes to `admin_activity` via `logAdmin()` (Admin Activity page). Tables auto-created by `api/admin-helper.php`.
  Add an admin or reset a forgotten password: `php scripts/add-admin.php` (command line only). No default password; `admin_settings` is no longer used.
- `.htaccess` blocks web access to `scripts/`, `config/`, `database/`, `*.md`, `server.js` and other non-page files.

## Folder structure (Feature-Sliced Design)
- Root `*.php` files are routes only: each one `require`s its page in `src/pages/<page>/index.php`, so web addresses,
  QR links and emailed links stay the same. `index.php` → `live-track`, `geofence.php` → `geofences`, `404.php` → `not-found`.
- `src/` layers, top to bottom: `pages` → `widgets` → `features` → `entities` → `shared`. A file may only use layers below its own,
  never another slice in the same layer. Details and the slice list: `MODULAR_STRUCTURE.md`.
- A page slice holds `index.php` (HTML), `ui/<page>.css` and `model/<page>.js`. Values from PHP go in a small inline
  `<script>` of `const`s just before the page's JS file.
- Link CSS/JS with `asset('src/...')` (`src/shared/lib/asset.php`), which adds the `?v=` cache version.
- `.htaccess` blocks opening `src/**/*.php` directly. `api/`, `config/`, `server.js` and `sw.js` are the backend/runtime and stay outside `src/`.

## Pages and shared JS
- `index.php` (Live Track): map, Light/Sound/Safe zones/History buttons, history panel,
  "Set my location" pin (localStorage), connection status in the side panel.
- `geofence.php`, `pets.php`, `add-pet.php`, `edit-pet.php`, `home.php`, `admin.php`.
- `src/features/pet-alerts/ui/geofence-notify.js`: Windows-style geofence pop-up (+ system notification).
- `src/entities/geofence/lib/zone.js`: `zoneContains()` and `zoneColor()`; zones on Geofences and Home are green with the pet inside, red outside, the main brand color before the first position.
- Vaccinations: `api/vaccinations.php` (login + pet ownership; table `pet_vaccinations` auto-created).
  Shown in the My Pets pet pop-up, tab "Vaccination Records". Status: Overdue / Due Soon (≤30 days) / Up to Date.
  PATCH edits name, date given and next due (the page only edits next due). Vaccines due today or within 3 days show in the navbar bell and pop up once
  (Home, Live Track, Geofences) via `alert-bell.js` + `?dueSoon=1`. Read state is per device (localStorage).
  With the site closed: server.js `checkVaccineReminders()` (on start, then hourly) sends one push per record + due date; table
  `vaccine_reminders_sent` (auto-created) marks it only after a device received it. Needs server.js running and notifications turned on (Geofences page).
- `pet-info.php` (QR page, `/pet/<id>`): public, no login. Shows pet details, vaccinations and medical notes, so anyone with the link sees them; no tracker ID or location.
  "Found <pet>?" section: finder shares GPS (needs https) or taps the map, adds a message and optional name/phone, then
  `POST api/qr-scan.php` (public; max 5 per finder IP and 10 per pet per hour). That saves `qr_scans`, emails the owner, and
  calls server.js `POST /qr-scan/:id` (local only) for the push, the `qr-scan` socket pop-up and an `alert_logs` row (type `qr`).
  Owner sees scans in the navbar bell (`GET/PATCH api/qr-scan.php`); with a location it opens Live Track pinned there (`type=qr`).
  Call/Text owner buttons show only if the owner turned on `pets.showOwnerPhone` (My Pets pop-up) and has a phone number.
  `api/qr-helper.php` `ensureQrSchema()` creates `qr_scans` and the column.
- Admin → Alert Logs: table `alert_logs` (auto-created) is a permanent copy of every alert with the names as they were, kept when a zone, pet or user is deleted.
  server.js `saveAlertLog()` writes geofence alerts (`api/admin.php?action=alert-logs` also copies any it finds missing); `addAlertLog()` writes weak/restored signal
  and vaccine alerts (vaccine: once per record + due date, via `logKey`). Needs server.js running.
- PHP's timezone is XAMPP's default Europe/Berlin; for "today" use MySQL `CURDATE()` (follows this PC, UTC+8).
- `src/features/upload-pet-photo/api/pet-photo.js` + `api/upload-pet-image.php`: photo upload to `uploads/pets/` (needs login).
- `src/shared/ui/unsaved-guard.js`: "Leave this page?" warning on Add/Edit Pet.
- Navigation: under 992 px the page links are a bottom tab bar (`.bottom-nav`), with the bell and Sign Out in the top bar; no hamburger.
  Links come from `$navItems` in `src/widgets/navbar/ui/navbar.php`.
  On admin.php (`$currentPage === 'admin'`) the navbar shows only "Admin Panel" + "Administrator" + Sign Out (`adminLogout()`,
  admin login only); no user links, bell or bottom tab bar, so the admin side never opens the logged-in user's pages.
- Live Track and Geofences (map view) under 992 px: the page itself doesn't scroll; the map stays put and only the panel below it scrolls.
  Very short screens (landscape phones) fall back to normal page scrolling. On Live Track, History replaces the panel while open.
- Geofences on PC (992 px and up): the page fits the window and only Recent Alerts scrolls; the side column scrolls only if the form is open or the zone list is very long.
- Installable app: `manifest.json` (made by `manifest.php`; standalone, start `home.php`) + icons in `assets/img/` (`icon-192/512.png`,
  `apple-touch-icon.png`, `logo.png` used by push). Linked from `src/shared/ui/head.php` and `login.php`. iPhone push only
  works when the site is opened from its Home Screen icon (iOS 16.4+); geofence.php "Enable Alerts" explains this.
- Pages using `<base href="/pawsandpixels/">` must put it BEFORE `src/shared/ui/head.php`.
- Style: `src/shared/ui/theme.css` (every page links it after Bootstrap, before its own CSS) holds all colors, the typeface, buttons, forms and pop-ups.
  Dark on every page, so the map is the brightest thing. Use its variables (`--ground`, `--surface`, `--raised`, `--line`, `--text`, `--muted`, `--action`,
  `--accent`, `--ok/--bad/--warn`), never a typed color. Brand colors are used flat: `--action` (from brand-2) for buttons and the pet marker, `--accent` (from brand-1) for links.
  Pets are drawn as collar tags (`.map-tag`, `.tag-hang`). Icons are Bootstrap Icons or `<i class="paw">`; emoji only for pet types (Settings).
  Don't add: gradients, hover lifts, ALL-CAPS labels, shadows on panels (only on things that float). Font: Overpass, in `assets/fonts/` (SIL Open Font License).
  Principles followed: Anthropic's frontend-design guide and Vercel's Web Interface Guidelines.

## Live deployment (DigitalOcean)
- `https://pawsandpixelsph.duckdns.org` (DuckDNS → Droplet `167.71.204.118`, Singapore, Ubuntu 24.04, $6/mo). Let's Encrypt
  certificate via certbot (auto-renews); http redirects to https. SSH: `ssh root@167.71.204.118` (key login).
- Site in `/var/www/html/pawsandpixels`; MariaDB `pawsandpixels_db`, user `paws` (password only in the server's
  `config/database.php` and `.env`). `server.js` runs under pm2 (`pm2 logs pawsandpixels`, `pm2 restart pawsandpixels`).
- Apache: `/etc/apache2/conf-available/pawsandpixels.conf` (AllowOverride, `/` → `/pawsandpixels/`, socket.io proxy).
  Firewall (ufw): only 22, 80, 443; port 3002 is closed, the live map goes through the proxy.
- Email: msmtp (`/etc/msmtprc`) through Brevo `smtp-relay.brevo.com:2525` (DigitalOcean blocks 25/465/587).
  Gmail shows the sender as `…@brevosend.com`, so mail may land in Spam.
- Extracting an update does not delete old files: remove files that were deleted here by hand on the server.
- To update the site: re-pack (`tar ... --exclude="C*xampphtdocs*"`), upload, and extract over it, without overwriting the
  server's `config/database.php` and `.env`. The Droplet's database is the live one; XAMPP's is a separate copy.
- Only one `server.js` may run (Tractive rate limits): don't run it on this PC while the Droplet is up.

## Live map connection
- Pages on `http://` (any host: localhost, IP, PC name) connect straight to `http://<same host>:3002`.
  Only `https://` pages (phones) use Apache's `/pawsandpixels/socket.io` proxy below, so copying the
  folder to another laptop needs no Apache change for http, but needs the httpd.conf lines for https.

## Apache (outside the project)
- `C:\xampp\apache\conf\httpd.conf`: enabled mod_proxy_http + mod_proxy_wstunnel, and
  `ProxyPass /pawsandpixels/socket.io/ ws://127.0.0.1:3002/socket.io/` so the live map works on https/phones.
  Backup: `httpd.conf.bak-before-phone`.
- Email (Forgot password): `C:\xampp\php\php.ini` `sendmail_path` → `C:\xampp\sendmail\sendmail.exe -t`; `C:\xampp\sendmail\sendmail.ini`
  uses smtp.gmail.com:587 TLS as pawsandpixel.noreply@gmail.com (the site's own account) with a Gmail App Password (typed in by the user). Errors go to
  `C:\xampp\sendmail\error.log`. Backups: `*.bak-before-mail`. The reset link uses `APP_URL` in `.env`.

## Still to check / known gaps
- Login fix is new and untested on the real DB. After it: log in again, then move old pets
  off Test User: `UPDATE pets SET ownerId = 5 WHERE ownerId = 1; UPDATE geofences SET userId = 5 WHERE userId = 1;`
- Phone/HTTPS setup and Socket.IO proxy are untested.
- `api/geofence` (list, single, create, edit, delete) needs login and only touches the user's own zones
  (created by them or on one of their pets). Delete also removes that zone's `geofence_alerts`.
  Max 5 zones per user across all pets (setting `maxZonesPerUser`; create returns 409, the list reply sends `limit` to the page).
- Live socket: pages send the login token (`io(..., { auth: { token } })`); server.js checks it against
  `session_tokens` and only joins a socket to `tracker-<ID>` rooms for the user's active pets. Positions,
  geofence alerts and tracker errors go only to those rooms. `api/tracker.php` requires login + ownership;
  server.js `/tracker/*` HTTP routes only answer requests from this PC (the PHP proxy).

## Working preference
- After editing, list every changed file with its path (relative to the project folder) and what changed.

## Code Explanation & Capstone Documentation Rules
- **Document Changes:** Whenever you create a new file or modify an existing one, provide a brief summary of the changes at the end of your response.
- **Explain Logic:** For any complex functions, algorithms, or API calls, provide a 2–3 bullet point explanation covering:
  1. What the code does.
  2. Why this specific approach or data flow was used.
  3. Key inputs, outputs, or dependencies involved.
- **Tone:** Keep explanations plain, clear, and direct so they can be adapted into our capstone system architecture manuscript.

## Anti-Overengineering Guidelines
- **Surgical Edits:** Modify existing functions/files in place rather than refactoring surrounding code or creating unneeded wrapper components.
- **YAGNI:** Implement only what is explicitly requested. Do not add unasked-for abstractions or complex design patterns.
- **Dependencies:** Prefer standard native features over adding new npm packages. Ask before installing new libraries.
