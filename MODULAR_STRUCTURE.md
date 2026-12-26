# PAWS and Pixels: Code Structure (Feature-Sliced Design)

The website part of the project follows Feature-Sliced Design (FSD). Code is grouped first by **layer**
(how much of the site it knows about), then by **slice** (which part of the business it belongs to),
then by **segment** (what kind of code it is).

```
pawsandpixels/
├── home.php, pets.php, index.php ...   Routes: one small file per web address
├── src/
│   ├── pages/                Full screens
│   │   ├── home/  live-track/  geofences/  pets/  add-pet/  edit-pet/
│   │   ├── account/  admin/  api-docs/
│   │   └── login/  register/  forgot-password/  verify-email/  pet-info/  not-found/
│   ├── widgets/
│   │   └── navbar/           Top bar and phone tab bar
│   ├── features/
│   │   ├── pet-alerts/       Alert bell and alert pop-ups
│   │   ├── push-notifications/   Turning browser notifications on and off
│   │   └── upload-pet-photo/     Shrinking and uploading a pet photo
│   ├── entities/
│   │   ├── pet/              Icon for each pet type
│   │   └── geofence/         Safe-zone rules: is the pet inside, and the zone's color
│   └── shared/
│       ├── api/              API request helper
│       ├── auth/             Saved login (token, user, logout)
│       ├── config/           Site settings for the page (APP_CONFIG and brand colors)
│       ├── lib/              asset() links with cache versions
│       └── ui/               Page head, common styles, "Leave this page?" pop-up
├── api/, config/, database/  PHP backend and database setup
├── server.js                 Live tracker server (Node.js)
├── sw.js, manifest.php       Push notifications and installable app
└── assets/img/               Icons
```

## The import rule

A file may only use code from layers **below** its own:

`pages → widgets → features → entities → shared`

Slices in the same layer must not use each other. If two pages need the same code, move it down a layer.

## Segments

| Segment | Holds |
|---------|-------|
| `ui`    | What the user sees: HTML, CSS, visual components |
| `model` | Page behaviour and state |
| `api`   | Requests to the server |
| `lib`   | Small helper functions |

A page's `index.php` is its entry point: it holds the HTML and loads that page's CSS and JS.

## How a page loads

1. The browser asks for `/pawsandpixels/home.php`.
2. The route file `home.php` loads `src/pages/home/index.php`.
3. That page includes `src/shared/ui/head.php` and `src/widgets/navbar/ui/navbar.php`.
4. The browser then loads `src/pages/home/ui/home.css` and `src/pages/home/model/home.js`.

Route files stay at the top level so that printed QR codes, emailed links and push notifications keep working.

## Adapted for a site without a build step

- The JavaScript uses plain `<script>` tags, so modules share global names (`API`, `Auth`, `GeofenceNotify`)
  instead of `import`. The import rule is therefore a convention, and script order matters.
- The root route files and `.htaccess` do the job of FSD's `app` layer.
- The alert pop-up and alert bell refer to each other, so they are kept in one slice.
- FSD is a frontend method. The PHP API and `server.js` are not split into FSD layers.

## Settings

Values an admin may want to change are never typed into the code. Each one is defined once in `config/settings.json`
and edited in Admin Panel → Settings.

| Where | How to read it |
|-------|----------------|
| PHP | `setting('maxZonesPerUser')` from `api/settings-helper.php` |
| Page JavaScript | `APP_CONFIG.mapZoom`, printed by `src/shared/config/config.php` |
| CSS | `var(--brand-1)`, `var(--brand-2)` |
| `server.js` | `cfg.pollSeconds`, reloaded after every save |

## Adding a page

1. Create `src/pages/<name>/index.php`, `ui/<name>.css` and `model/<name>.js`.
2. Create `<name>.php` at the top level with `require __DIR__ . '/src/pages/<name>/index.php';`.
3. Link the files with `asset()`:

```php
<link rel="stylesheet" href="<?php echo asset('src/pages/<name>/ui/<name>.css'); ?>">
<script src="<?php echo asset('src/pages/<name>/model/<name>.js'); ?>"></script>
```
