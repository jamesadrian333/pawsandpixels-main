# PAWS and Pixels: project notes

Pet GPS tracking site (capstone). PHP + MySQL on XAMPP, plus a Node.js server for live Tractive tracking.

## How it runs
- Site: `C:\xampp\htdocs\pawsandpixels`, served by XAMPP Apache at `http://localhost/pawsandpixels`
  (LAN: `http://192.168.1.2/pawsandpixels`; phone: `https://192.168.1.2/pawsandpixels`, self-signed cert).
- Database: MySQL `pawsandpixels_db` (root, no password), set in `config/database.php` and `.env` (`DB_NAME`).
- Live tracker server: `npm run start` → `server.js` on port 3002 (Socket.IO + small HTTP API).
  Logs to `server_debug.log`. Settings in `.env` (Tractive email/password, VAPID keys).

## Settings
- Limits, times, lists and branding are in `config/settings.json` and Admin Panel → Settings, never typed into the code.
  Read them with `setting('key')` (PHP), `APP_CONFIG.key` (page JS) or `cfg.key` (server.js). Details: CLAUDE.md, "Settings".

## Tractive (unofficial API)
- Login: `POST https://graph.tractive.com/4/auth/token`, client ID `625e533dc3c3b41c28a669f0`.
  The old ID `5728aa1f...` with `/3/` started returning 403 (fixed Oct 2026).
- Only real tracker on the account: `OIISRLCX`. A pet's `trackerId` must match it.
- Tractive rate-limits (HTTP 429). server.js polls position every ≥15 s and battery every 2 min,
  and pauses 60 s after a 429. No fake/fallback positions; it keeps the last real one.
- server.js HTTP routes: `/tracker/:id/light/on|off`, `/tracker/:id/sound/on|off`,
  `/tracker/:id/history?from=&to=`. Browsers reach them through `api/tracker.php` (Apache → 127.0.0.1:3002).

## Login / users
- Login token saved in table `session_tokens` (auto-created by `api/auth-helper.php`).
  Pages send `Authorization: Bearer <token>` via `src/shared/api/api.js`.
- `api/pets.php` requires login: pets are owned by and filtered to the logged-in user.
- `api/geofence.php` (new geofences) and `api/push.php` use the same login helper.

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
- `src/features/upload-pet-photo/api/pet-photo.js` + `api/upload-pet-image.php`: photo upload to `uploads/pets/`.
- `src/shared/ui/unsaved-guard.js`: "Leave this page?" warning on Add/Edit Pet.
- Pages using `<base href="/pawsandpixels/">` must put it BEFORE `src/shared/ui/head.php`.
- Style: `src/shared/ui/theme.css` (every page links it after Bootstrap, before its own CSS) holds all colors, the typeface, buttons, forms and pop-ups.
  Dark on every page, so the map is the brightest thing. Use its variables (`--ground`, `--surface`, `--raised`, `--line`, `--text`, `--muted`, `--action`,
  `--accent`, `--ok/--bad/--warn`), never a typed color. Brand colors are used flat: `--action` (from brand-2) for buttons and the pet marker, `--accent` (from brand-1) for links.
  Pets are drawn as collar tags (`.map-tag`, `.tag-hang`). Icons are Bootstrap Icons or `<i class="paw">`; emoji only for pet types (Settings).
  Don't add: gradients, hover lifts, ALL-CAPS labels, shadows on panels (only on things that float). Font: Overpass, in `assets/fonts/` (SIL Open Font License).
  Principles followed: Anthropic's frontend-design guide and Vercel's Web Interface Guidelines.

## Apache (outside the project)
- `C:\xampp\apache\conf\httpd.conf`: enabled mod_proxy_http + mod_proxy_wstunnel, and
  `ProxyPass /pawsandpixels/socket.io/ ws://127.0.0.1:3002/socket.io/` so the live map works on https/phones.
  Backup: `httpd.conf.bak-before-phone`.

## Still to check / known gaps
- Login fix is new and untested on the real DB. After it: log in again, then move old pets
  off Test User: `UPDATE pets SET ownerId = 5 WHERE ownerId = 1; UPDATE geofences SET userId = 5 WHERE userId = 1;`
- Phone/HTTPS setup and Socket.IO proxy are untested.
- Geofence list (GET) and the live socket are not yet filtered per user. `api/tracker.php` has no login check.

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
