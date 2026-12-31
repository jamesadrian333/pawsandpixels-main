/**
 * PAWS and Pixels - Real-time Tracker Server
 * Socket.IO server that connects to the Tractive API and streams GPS data
 * Also checks geofences on every location update and sends Web Push alerts.
 * Runs on port 3002
 */

const http    = require('http');
const { Server } = require('socket.io');
const https   = require('https');
const fs      = require('fs');
const path    = require('path');
const crypto  = require('crypto');
const webpush = require('web-push');
const mysql   = require('mysql2/promise');
require('dotenv').config();

const DEBUG_LOG = 'server_debug.log';
function logToFile(msg) {
    const timestamp = new Date().toISOString();
    fs.appendFileSync(DEBUG_LOG, `[${timestamp}] ${msg}\n`);
    console.log(msg);
}

const PORT             = process.env.PORT || 3002;
const MINUTE_MS = 60 * 1000;

// ── Site settings (Admin Panel → Settings) ─────────────────────────────────
// `cfg` holds the current value of every setting, e.g. cfg.maxHoldMinutes. It starts with the defaults from
// config/settings.json; loadSettings() adds the admin's changes from table app_settings (written by PHP).
const SETTING_DEFS = JSON.parse(fs.readFileSync(path.join(__dirname, 'config/settings.json'), 'utf8'))
    .groups.flatMap(g => g.settings);
let cfg = Object.fromEntries(SETTING_DEFS.map(d => [d.key, d.default]));
let settingsLoaded    = false;   // false = the database could not be read yet, pollTick tries again
let lastSettingsTryAt = 0;
let savedTractive     = null;    // { email, password } from the Settings page, or null = use .env

async function loadSettings() {
    lastSettingsTryAt = Date.now();
    let rows = [];
    try {
        const pool = await getDB();
        [rows] = await pool.query('SELECT settingKey, value FROM app_settings');
    } catch (err) {
        if (err.code !== 'ER_NO_SUCH_TABLE') {   // no table yet = nothing was changed
            logToFile(`[Settings] Could not read the settings, using the current ones: ${err.message}`);
            return;
        }
    }
    const saved = Object.fromEntries(rows.map(r => [r.settingKey, JSON.parse(r.value)]));
    cfg = Object.fromEntries(SETTING_DEFS.map(d => {
        const value = saved[d.key];
        // PHP checks values before saving; a number edited in the database by hand is checked again here
        const usable = value !== undefined && (d.min === undefined || (value >= d.min && value <= d.max));
        return [d.key, usable ? value : d.default];
    }));
    savedTractive = null;
    if (saved.tractiveLogin) {
        try {
            savedTractive = { email: saved.tractiveLogin.email, password: decryptSecret(saved.tractiveLogin.password) };
        } catch (err) {
            logToFile('[Settings] The saved Tractive login can\'t be decrypted (was SETTINGS_KEY changed?). Using the login in .env.');
        }
    }
    settingsLoaded = true;
}

// Reverse of encryptSecret() in api/settings-helper.php: base64 of nonce (12 bytes) + tag (16) + encrypted text
function decryptSecret(text) {
    const data = Buffer.from(text, 'base64');
    const key  = crypto.createHash('sha256').update(process.env.SETTINGS_KEY || '').digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
}

function tractiveAccount() {
    return savedTractive || { email: process.env.TRACTIVE_EMAIL, password: process.env.TRACTIVE_PASSWORD };
}

// Reads the settings again. If the Tractive login changed, the tracker is switched to it right away.
async function reloadSettings() {
    const before = JSON.stringify(tractiveAccount());
    await loadSettings();
    logToFile('[Settings] Reloaded');
    if (JSON.stringify(tractiveAccount()) === before) return;
    authToken = null;
    trackers  = [];
    liveWanted.clear();
    lastLoginTryAt = Date.now();
    await ensureAuth().catch(err => logToFile(`[Auth] Login with the new Tractive account failed: ${err.message}`));
}

// ── VAPID setup ────────────────────────────────────────────────────────────
webpush.setVapidDetails(
    process.env.VAPID_SUBJECT  || 'mailto:admin@example.com',
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
);

// Tractive API config
const TRACTIVE_CLIENT_ID = '625e533dc3c3b41c28a669f0';
const TRACTIVE_BASE      = 'graph.tractive.com';

// ── MySQL connection pool ──────────────────────────────────────────────────
let db = null;
async function getDB() {
    if (db) return db;
    db = await mysql.createPool({
        host:     process.env.DB_HOST     || 'localhost',
        database: process.env.DB_NAME     || 'pawsandpixels_db',
        user:     process.env.DB_USER     || 'root',
        password: process.env.DB_PASSWORD || '',
        waitForConnections: true,
        connectionLimit: 5
    });
    logToFile('[DB] MySQL pool created');
    return db;
}

// ── Geofence alert cooldown (avoid spam: one push per zone per cfg.zoneAlertWaitMinutes) ──────
const alertCooldown = new Map(); // key: `${trackerId}-${geofenceId}`, value: timestamp

// `nowMs` is the time of the point being checked (route points from a batch upload are older than "now")
function isCooledDown(key, nowMs = Date.now()) {
    const last = alertCooldown.get(key);
    if (!last) return true;
    return (nowMs - last) >= cfg.zoneAlertWaitMinutes * MINUTE_MS;
}
function setCooldown(key, nowMs = Date.now()) { alertCooldown.set(key, nowMs); }

// ── Geometry helpers ───────────────────────────────────────────────────────
function haversineDistance(lat1, lng1, lat2, lng2) {
    const R = 6371000; // metres
    const φ1 = lat1 * Math.PI / 180, φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(Δφ/2)**2 + Math.cos(φ1)*Math.cos(φ2)*Math.sin(Δλ/2)**2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

function pointInPolygon(lat, lng, coords) {
    // Ray-casting algorithm
    let inside = false;
    for (let i = 0, j = coords.length - 1; i < coords.length; j = i++) {
        const xi = coords[i].lng, yi = coords[i].lat;
        const xj = coords[j].lng, yj = coords[j].lat;
        if (((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi)) {
            inside = !inside;
        }
    }
    return inside;
}

function isInsideGeofence(lat, lng, gf) {
    if (gf.shape === 'circle') {
        const d = haversineDistance(lat, lng, parseFloat(gf.centerLat), parseFloat(gf.centerLng));
        return d <= parseFloat(gf.radius);
    } else if (gf.shape === 'polygon' && gf.coordinates) {
        const coords = typeof gf.coordinates === 'string'
            ? JSON.parse(gf.coordinates)
            : gf.coordinates;
        return pointInPolygon(lat, lng, coords);
    }
    return false;
}

// ── Send push to all subscriptions for a user ──────────────────────────────
async function sendPushToUser(userId, payload) {
    const pool = await getDB();
    const [subs] = await pool.query(
        'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE userId = ?', [userId]
    );
    if (!subs.length) return 0;

    const notification = JSON.stringify(payload);
    const failed = [];
    let delivered = 0;

    for (const sub of subs) {
        try {
            await webpush.sendNotification(
                { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
                notification
            );
            delivered++;
            logToFile(`[Push] Sent to user ${userId}`);
        } catch (err) {
            logToFile(`[Push] Failed for user ${userId}: ${err.statusCode} ${err.message}`);
            // 410 Gone = subscription expired, remove it
            if (err.statusCode === 410 || err.statusCode === 404) {
                failed.push(sub.endpoint);
            }
        }
    }

    // Clean up stale subscriptions
    for (const ep of failed) {
        await pool.query('DELETE FROM push_subscriptions WHERE endpoint = ?', [ep]);
    }
    return delivered;
}

// ── Vaccination reminder push ──────────────────────────────────────────────
// Reaches owners with the site closed: vaccines due soon get one push per due date.
// How many days before, and whether at all, is the owner's choice (Account page).
// Saved as sent only once a device received it, so an owner who turns on notifications later
// (or a failed send) is picked up by the next hourly check.
const VAX_CHECK_MS = 60 * 60 * 1000;

async function checkVaccineReminders() {
    try {
        const pool = await getDB();
        await pool.query(`CREATE TABLE IF NOT EXISTS vaccine_reminders_sent (
            vaccinationId INT NOT NULL,
            nextDue       DATE NOT NULL,
            sentAt        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (vaccinationId, nextDue)
        )`);
        // Same table as ensurePreferencesTable() in api/settings-helper.php
        await pool.query(`CREATE TABLE IF NOT EXISTS user_preferences (
            userId              INT PRIMARY KEY,
            weakSignalAlerts    TINYINT NOT NULL DEFAULT 1,
            vaccineReminders    TINYINT NOT NULL DEFAULT 1,
            vaccineReminderDays INT NULL
        )`);
        const [due] = await pool.query(
            `SELECT v.id, v.name, v.petId, p.name AS petName, p.ownerId, s.vaccinationId AS alreadySent,
                    DATE_FORMAT(v.nextDue, '%Y-%m-%d') AS nextDue, DATEDIFF(v.nextDue, CURDATE()) AS daysLeft,
                    COALESCE(up.vaccineReminders, 1) AS wanted
             FROM pet_vaccinations v
             JOIN pets p ON p.id = v.petId
             LEFT JOIN vaccine_reminders_sent s ON s.vaccinationId = v.id AND s.nextDue = v.nextDue
             LEFT JOIN user_preferences up ON up.userId = p.ownerId
             WHERE p.isActive = 1
               AND v.nextDue BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL COALESCE(up.vaccineReminderDays, ?) DAY)`,
            [cfg.vaccineReminderDays]
        );
        for (const v of due) {
            // Logged once per record + due date, even if no device has notifications turned on
            await addAlertLog({
                type: 'vaccine', petName: v.petName, ownerId: v.ownerId,
                detail: `${v.name} due ${v.nextDue}`, logKey: `vaccine-${v.id}-${v.nextDue}`
            });
            if (v.alreadySent || !Number(v.wanted)) continue;

            const when = v.daysLeft === 0 ? 'today' : v.daysLeft === 1 ? 'tomorrow' : `in ${v.daysLeft} days`;
            const delivered = await sendPushToUser(v.ownerId, {
                title: `💉 ${v.petName}'s vaccine is due ${when}`,
                body:  `${v.name} is due ${when}. Tap to see the Vaccination Records.`,
                tag:   `vaccine-${v.id}`,
                url:   `/pawsandpixels/pets.php?vax=${v.petId}`,
                actions: [{ action: 'view', title: 'View records' }, { action: 'dismiss', title: 'Dismiss' }]
            });
            if (delivered > 0) {
                await pool.query('INSERT IGNORE INTO vaccine_reminders_sent (vaccinationId, nextDue) VALUES (?, ?)', [v.id, v.nextDue]);
                logToFile(`[Vaccine] Reminder sent for ${v.petName}: ${v.name} due ${v.nextDue}`);
            }
        }
    } catch (err) {
        // pet_vaccinations is created by the PHP API on first use; nothing to check before that
        if (err.code !== 'ER_NO_SUCH_TABLE') logToFile(`[Vaccine] Reminder check failed: ${err.message}`);
    }
}

// ── Permanent alert log (Admin → Alert Logs) ───────────────────────────────
// geofence_alerts rows go away when a zone, pet or user is deleted. This copy keeps the names as
// they were, so the log survives that. api/admin.php also copies in any rows it finds missing.
let alertLogReady = false;
async function ensureAlertLogTable(pool) {
    if (alertLogReady) return;
    await pool.query(`CREATE TABLE IF NOT EXISTS alert_logs (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        alertId      INT NULL UNIQUE,
        logKey       VARCHAR(80) NULL UNIQUE,
        alertType    VARCHAR(20) NOT NULL,
        petName      VARCHAR(255) NULL,
        geofenceName VARCHAR(255) NULL,
        detail       VARCHAR(255) NULL,
        ownerName    VARCHAR(255) NULL,
        latitude     DECIMAL(10,8) NULL,
        longitude    DECIMAL(11,8) NULL,
        createdAt    DATETIME(6) NOT NULL,
        INDEX (createdAt)
    )`);
    // Tables made before weak-signal and vaccine alerts were logged
    await pool.query(`ALTER TABLE alert_logs
        ADD COLUMN IF NOT EXISTS logKey VARCHAR(80) NULL UNIQUE,
        ADD COLUMN IF NOT EXISTS detail VARCHAR(255) NULL,
        MODIFY alertId INT NULL,
        MODIFY latitude DECIMAL(10,8) NULL,
        MODIFY longitude DECIMAL(11,8) NULL`);
    alertLogReady = true;
}

// Weak-signal and vaccine alerts, which have no geofence_alerts row. `logKey` stops repeats.
async function addAlertLog({ type, petName, ownerId, detail, lat = null, lng = null, at = null, logKey = null }) {
    try {
        const pool = await getDB();
        await ensureAlertLogTable(pool);
        await pool.query(
            `INSERT IGNORE INTO alert_logs (logKey, alertType, petName, detail, ownerName, latitude, longitude, createdAt)
             VALUES (?, ?, ?, ?, (SELECT TRIM(CONCAT(firstName, ' ', lastName)) FROM users WHERE id = ?), ?, ?, ${at ? 'FROM_UNIXTIME(?)' : 'NOW(6)'})`,
            [logKey, type, petName, detail, ownerId, lat, lng, ...(at ? [at] : [])]
        );
    } catch (err) {
        logToFile(`[AlertLog] save failed: ${err.message}`);   // the alert itself must still go out
    }
}

async function saveAlertLog(pool, alertId) {
    try {
        await ensureAlertLogTable(pool);
        await pool.query(
            `INSERT IGNORE INTO alert_logs (alertId, alertType, petName, geofenceName, ownerName, latitude, longitude, createdAt)
             SELECT a.id, a.alertType, p.name, g.name, TRIM(CONCAT(u.firstName, ' ', u.lastName)), a.latitude, a.longitude, a.createdAt
             FROM geofence_alerts a
             LEFT JOIN pets p ON p.id = a.petId
             LEFT JOIN geofences g ON g.id = a.geofenceId
             LEFT JOIN users u ON u.id = a.userId
             WHERE a.id = ?`, [alertId]
        );
    } catch (err) {
        logToFile(`[AlertLog] save failed: ${err.message}`);   // the alert itself must still go out
    }
}

// ── Check geofences for a given tracker position ───────────────────────────
// `at` = unix seconds of the GPS point. Given for real fixes and for route points caught up from
// history, so the alert is saved with the time and place it actually happened. Left out (null) for
// the every-poll re-check of an old fix, where "now" is the right time (e.g. a zone was just moved).
async function checkGeofences(trackerId, lat, lng, at = null) {
    const nowMs   = at ? at * 1000 : Date.now();
    const timeSql = at ? 'FROM_UNIXTIME(?)' : 'NOW()';
    const timeArg = at ? [at] : [];
    try {
        const pool = await getDB();

        // Find pet by trackerId, get its geofences + owner userId
        const [pets] = await pool.query(
            'SELECT p.id as petId, p.name as petName, p.ownerId as userId FROM pets p WHERE p.trackerId = ? AND p.isActive = 1 LIMIT 1',
            [trackerId]
        );
        if (!pets.length) return;

        const { petId, petName, userId } = pets[0];

        const [geofences] = await pool.query(
            'SELECT * FROM geofences WHERE petId = ? AND isActive = 1', [petId]
        );
        if (!geofences.length) return;

        for (const gf of geofences) {
            const inside     = isInsideGeofence(lat, lng, gf);
            const coolKey    = `${trackerId}-${gf.id}`;
            const prevInside = alertCooldown.has(coolKey + '-state')
                ? alertCooldown.get(coolKey + '-state')
                : null;

            // Detect transition: null (first check) → treat as just entered
            const justExited  = prevInside === true  && !inside;
            const justEntered = prevInside === false  &&  inside;

            // Update state
            alertCooldown.set(coolKey + '-state', inside);

            // Exit alert
            if (justExited && gf.alertOnExit && isCooledDown(coolKey + '-exit', nowMs)) {
                setCooldown(coolKey + '-exit', nowMs);
                logToFile(`[Geofence] ${petName} EXITED "${gf.name}" at ${new Date(nowMs).toLocaleTimeString()} (${lat.toFixed(5)}, ${lng.toFixed(5)})`);

                // Save alert to DB
                const [savedExit] = await pool.query(
                    `INSERT INTO geofence_alerts (geofenceId, petId, userId, alertType, latitude, longitude, message, createdAt)
                     VALUES (?, ?, ?, 'exit', ?, ?, ?, ${timeSql})`,
                    [gf.id, petId, userId, lat, lng, `${petName} exited ${gf.name}`, ...timeArg]
                );
                await saveAlertLog(pool, savedExit.insertId);

                await sendPushToUser(userId, {
                    title: `🚨 Geofence Alert — ${gf.name}`,
                    body:  `${petName} has LEFT the safe zone "${gf.name}"!`,
                    icon:  '/pawsandpixels/assets/img/logo.png',
                    badge: '/pawsandpixels/assets/img/logo.png',
                    tag:   `geofence-exit-${gf.id}`,
                    url:   `/pawsandpixels/geofence.php?pet=${petId}`
                });

                // Also notify connected Socket.IO clients
                io.to(trackerRoom(trackerId)).emit('geofence-alert', {   // only the pet owner's pages
                    type: 'exit', petId, petName, geofenceName: gf.name, time: Math.floor(nowMs / 1000),
                    message: `${petName} has LEFT "${gf.name}"!`
                });
            }

            // Entry alert
            if (justEntered && gf.alertOnEntry && isCooledDown(coolKey + '-entry', nowMs)) {
                setCooldown(coolKey + '-entry', nowMs);
                logToFile(`[Geofence] ${petName} ENTERED "${gf.name}" at ${new Date(nowMs).toLocaleTimeString()} (${lat.toFixed(5)}, ${lng.toFixed(5)})`);

                const [savedEntry] = await pool.query(
                    `INSERT INTO geofence_alerts (geofenceId, petId, userId, alertType, latitude, longitude, message, createdAt)
                     VALUES (?, ?, ?, 'entry', ?, ?, ?, ${timeSql})`,
                    [gf.id, petId, userId, lat, lng, `${petName} entered ${gf.name}`, ...timeArg]
                );
                await saveAlertLog(pool, savedEntry.insertId);

                await sendPushToUser(userId, {
                    title: `✅ Geofence Alert — ${gf.name}`,
                    body:  `${petName} has ENTERED the zone "${gf.name}".`,
                    icon:  '/pawsandpixels/assets/img/logo.png',
                    badge: '/pawsandpixels/assets/img/logo.png',
                    tag:   `geofence-entry-${gf.id}`,
                    url:   `/pawsandpixels/geofence.php?pet=${petId}`
                });

                io.to(trackerRoom(trackerId)).emit('geofence-alert', {   // only the pet owner's pages
                    type: 'entry', petId, petName, geofenceName: gf.name, time: Math.floor(nowMs / 1000),
                    message: `${petName} has ENTERED "${gf.name}".`
                });
            }
        }
    } catch (err) {
        logToFile(`[Geofence] Check error: ${err.code || ""} ${err.message || ""} ${err.errors ? err.errors.map(e => e.message).join("; ") : ""}`);
    }
}

// ─────────────────────────────────────────────
// HTTP Server + Socket.IO setup
// ─────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
    const sendJson = (status, obj) => {
        res.writeHead(status, {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type'
        });
        res.end(JSON.stringify(obj));
    };
    if (req.method === 'OPTIONS') return sendJson(204, {});

    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

    // Tracker commands/history only for the PHP proxy on this PC (api/tracker.php checks login + ownership).
    // Port 3002 is open on the network for the live map, so other devices must not reach these routes directly.
    const fromThisPc = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
    if (/^\/(tracker|qr-scan|settings|tractive)\//.test(url.pathname) && !fromThisPc) {
        return sendJson(403, { ok: false, error: 'Use the website (api/tracker.php) for tracker commands.' });
    }

    // /settings/reload: api/admin.php saved new settings
    if (url.pathname === '/settings/reload' && req.method === 'POST') {
        await reloadSettings();
        return sendJson(200, { ok: true });
    }

    // /tractive/test { email, password }: does Tractive accept this login? Changes nothing.
    if (url.pathname === '/tractive/test' && req.method === 'POST') {
        try {
            let body = '';
            for await (const chunk of req) body += chunk;
            const { email, password } = JSON.parse(body);
            const auth  = await authenticateTraactive(email, password);
            const found = await getUserTrackers(auth.userId, auth.accessToken);
            if (!found.length) return sendJson(200, { ok: false, message: 'This Tractive account has no tracker.' });
            return sendJson(200, { ok: true });
        } catch (err) {
            logToFile('[Settings] Tractive did not accept the new login');   // no details: they could contain the login
            return sendJson(200, { ok: false, message: 'Tractive did not accept this login. Check the email and password, then try again in a minute.' });
        }
    }

    // /qr-scan/:id: api/qr-scan.php saved a finder's message; tell the owner (push, open pages, Admin log)
    let qm = url.pathname.match(/^\/qr-scan\/(\d+)\/?$/);
    if (qm && req.method === 'POST') {
        try {
            const pool = await getDB();
            const [rows] = await pool.query(
                `SELECT q.id, q.petId, q.ownerId, q.latitude, q.longitude, q.accuracy, q.message, q.finderName,
                        UNIX_TIMESTAMP(q.createdAt) AS at, p.name AS petName, p.trackerId
                 FROM qr_scans q JOIN pets p ON p.id = q.petId WHERE q.id = ? LIMIT 1`, [qm[1]]);
            if (!rows.length) return sendJson(404, { ok: false, error: 'Scan not found' });
            const s = rows[0];
            const hasLoc = s.latitude !== null;
            const message = `Someone scanned ${s.petName}'s QR tag` + (hasLoc ? ' and shared their location.' : '.')
                          + (s.message ? ` "${s.message}"` : '');
            // Same link as the navbar bell: Live Track at the scan time, with a pin where the finder was
            const link = hasLoc
                ? `/pawsandpixels/index.php?` + new URLSearchParams({ pet: s.petId, alert: `qr-${s.id}`, type: 'qr', at: s.at, lat: s.latitude, lng: s.longitude })
                : `/pawsandpixels/index.php?pet=${s.petId}`;

            logToFile(`[QR] ${s.petName} scanned (scan ${s.id})${hasLoc ? ` at ${s.latitude}, ${s.longitude}` : ''}`);
            await sendPushToUser(s.ownerId, {
                title: `📍 Someone found ${s.petName}`,
                body:  message,
                icon:  '/pawsandpixels/assets/img/logo.png',
                badge: '/pawsandpixels/assets/img/logo.png',
                tag:   `qr-${s.id}`,
                url:   link,
                actions: [{ action: 'view', title: hasLoc ? 'View location' : 'Open' }, { action: 'dismiss', title: 'Dismiss' }]
            });
            if (s.trackerId) {
                io.to(trackerRoom(s.trackerId)).emit('qr-scan', { type: 'qr', petId: s.petId, petName: s.petName, message, link });
            }
            await addAlertLog({
                type: 'qr', petName: s.petName, ownerId: s.ownerId,
                detail: (s.message || 'No message') + (s.finderName ? ` (${s.finderName})` : ''),
                lat: s.latitude, lng: s.longitude, at: s.at, logKey: `qr-${s.id}`
            });
            return sendJson(200, { ok: true });
        } catch (err) {
            logToFile(`[QR] notify failed: ${err.message}`);
            return sendJson(500, { ok: false, error: err.message });
        }
    }

    // /tracker/:id/light/on|off   /tracker/:id/sound/on|off   /tracker/:id/live/on|off
    let m = url.pathname.match(/^\/tracker\/([A-Za-z0-9]+)\/(light|sound|live)\/(on|off)\/?$/);
    if (m) {
        const [, trackerId, feature, state] = m;
        try {
            const result = feature === 'live'
                ? await setLive(trackerId, state === 'on')            // remembered and kept alive by the server
                : await sendTrackerCommand(trackerId, feature, state === 'on');
            if (feature !== 'live') logToFile(`[Cmd] ${feature} ${state} for ${trackerId}: ${JSON.stringify(result)}`);
            const live = liveWanted.get(liveKey(trackerId));
            return sendJson(200, { ok: true, trackerId, feature, state, result, liveState: live ? live.state : 'off' });
        } catch (err) {
            logToFile(`[Cmd] ${feature} ${state} for ${trackerId} failed: ${err.message}`);
            return sendJson(err.statusCode || 500, { ok: false, error: err.message });
        }
    }

    // /tracker/:id/history?from=<unix>&to=<unix>
    m = url.pathname.match(/^\/tracker\/([A-Za-z0-9]+)\/history\/?$/);
    if (m) {
        const trackerId = m[1];
        const now  = Math.floor(Date.now() / 1000);
        const to   = parseInt(url.searchParams.get('to'))   || now;
        const from = parseInt(url.searchParams.get('from')) || (to - 24 * 3600);
        try {
            const points = await getTrackerHistory(trackerId, from, to);
            return sendJson(200, { ok: true, trackerId, from, to, source: 'tractive', points });
        } catch (err) {
            logToFile(`[History] ${trackerId} failed: ${err.message}`);
            // Tractive can't be read: use our own saved copy if it has this time range
            const saved = await getSavedHistory(trackerId, from, to).catch(() => []);
            if (saved.length) return sendJson(200, { ok: true, trackerId, from, to, source: 'database', points: saved });
            return sendJson(err.statusCode || 500, { ok: false, error: err.message });
        }
    }

    // /tracker/:id/status: GPS connection, newest position and battery. Only what this server already knows, no Tractive request.
    m = url.pathname.match(/^\/tracker\/([A-Za-z0-9]+)\/status\/?$/);
    if (m) {
        const id      = liveKey(m[1]);
        const payload = [...lastPayload.values()].find(p => liveKey(p.trackerId) === id);
        const battery = payload?.hardware.battery_level;
        return sendJson(200, {
            ok: true,
            trackerId: id,
            tractiveConnected: !!authToken,                              // logged in to Tractive
            trackerFound: trackers.some(t => liveKey(t._id) === id),     // on that Tractive account
            rateLimited: Date.now() < rateLimitedUntil,                  // paused after a 429
            lastCheckedAt: lastPollAt ? Math.floor(lastPollAt / 1000) : null,
            liveState: liveWanted.get(id)?.state || 'off',
            battery: typeof battery === 'number' ? battery : null,
            location: payload ? payload.location : null,                 // null until the first position after a restart
            lastGood: await getLastGood(id)
        });
    }

    res.writeHead(200, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
    res.end('PAWS and Pixels Tracker Server is running.\n');
});

const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] }
});

// ─────────────────────────────────────────────
// Tractive API helpers
// ─────────────────────────────────────────────
function apiRequest(options, body = null) {
    return new Promise((resolve, reject) => {
        const opts = { port: 443, ...options };
        const req  = https.request(opts, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try { resolve({ statusCode: res.statusCode, data: JSON.parse(data) }); }
                catch (e) {
                    console.error(`[API] Non-JSON (HTTP ${res.statusCode}):`, data.substring(0, 200));
                    reject(new Error(`HTTP ${res.statusCode} - Non-JSON`));
                }
            });
        });
        req.on('error', reject);
        if (body) req.write(body);
        req.end();
    });
}

async function authenticateTraactive(email, password) {
    const body = JSON.stringify({
        platform_email: email,
        platform_token: password,
        grant_type: 'tractive'
    });
    const response = await apiRequest({
        hostname: TRACTIVE_BASE,
        path: '/4/auth/token',
        method: 'POST',
        headers: {
            'Content-Type': 'application/json;charset=UTF-8',
            'Accept': 'application/json, text/plain, */*',
            'Content-Length': Buffer.byteLength(body),
            'X-Tractive-Client': TRACTIVE_CLIENT_ID
        }
    }, body);
    if (response.statusCode !== 200 || !response.data.access_token)
        throw new Error(`Tractive auth failed (${response.statusCode}): ${JSON.stringify(response.data)}`);
    console.log('[Auth] Token received, expires:', new Date(response.data.expires_at * 1000).toLocaleString());
    return {
        accessToken: response.data.access_token,
        userId:      response.data.user_id ?? response.data.userid,
        expiresAt:   response.data.expires_at
    };
}

async function getUserTrackers(userId, token) {
    logToFile(`[API] Fetching trackers for ${userId}...`);
    const response = await apiRequest({
        hostname: TRACTIVE_BASE,
        path: `/4/user/${userId}/trackers`,
        method: 'GET',
        headers: { 'Authorization': `Bearer ${token}`, 'X-Tractive-Client': TRACTIVE_CLIENT_ID }
    });
    logToFile(`[API] Fetch trackers status: ${response.statusCode}`);
    if (response.statusCode !== 200) throw new Error(`Failed to fetch trackers (${response.statusCode})`);
    return response.data;
}

// Both return { status, data } so the poller can see rate limits (429) and other errors.
async function getTrackerHwReport(trackerId) {
    const r = await tractiveGet(`/4/device_hw_report/${trackerId}`);
    return { status: r.statusCode, data: r.statusCode === 200 ? r.data : null, raw: r.data };
}

async function getTrackerPosition(trackerId) {
    const r = await tractiveGet(`/4/device_pos_report/${trackerId}`);
    let data = null;
    if (r.statusCode === 200 && r.data) data = Array.isArray(r.data) ? (r.data[0] || null) : r.data;
    return { status: r.statusCode, data, raw: r.data };
}

// ── Light / sound / history (unofficial Tractive endpoints) ───────────────
function httpError(statusCode, message) {
    const e = new Error(message); e.statusCode = statusCode; return e;
}

// Calls Tractive with the current token; on 401 re-authenticates once and retries.
async function tractiveGet(path) {
    if (!authToken) await ensureAuth();
    const doReq = () => apiRequest({
        hostname: TRACTIVE_BASE,
        path,
        method: 'GET',
        headers: { 'Authorization': `Bearer ${authToken}`, 'X-Tractive-Client': TRACTIVE_CLIENT_ID, 'Accept': 'application/json' }
    });
    let response = await doReq();
    if (response.statusCode === 401) {
        logToFile('[Auth] Token rejected (401), re-authenticating...');
        await ensureAuth();
        response = await doReq();
    }
    if (response.statusCode === 429) handleRateLimit(path, response.data);
    return response;
}

// Returns the tracker ID exactly as Tractive spells it (case-insensitive match).
function assertKnownTracker(trackerId) {
    const t = trackers.find(t => t._id.toUpperCase() === String(trackerId).trim().toUpperCase());
    // Never list the real IDs here: any user with a wrong ID sees this message
    if (!t) throw httpError(404, `No tracker found with ID "${trackerId}". Check the Tracker ID in Edit Pet.`);
    return t._id;
}

async function sendTrackerCommand(trackerId, feature, on) {
    trackerId = assertKnownTracker(trackerId);
    const command = { light: 'led_control', sound: 'buzzer_control', live: 'live_tracking' }[feature];
    const response = await tractiveGet(`/4/tracker/${trackerId}/command/${command}/${on ? 'on' : 'off'}`);
    if (response.statusCode === 429)
        throw httpError(429, 'Tractive is limiting requests right now. Wait about a minute and try again.');
    if (response.statusCode !== 200)
        throw httpError(502, `Tractive rejected ${feature} command (${response.statusCode}): ${JSON.stringify(response.data)}`);
    return response.data;
}

async function getTrackerHistory(trackerId, from, to) {
    trackerId = assertKnownTracker(trackerId);
    const response = await tractiveGet(
        `/4/tracker/${trackerId}/positions?time_from=${from}&time_to=${to}&format=json_segments`
    );
    if (response.statusCode === 429)
        throw httpError(429, 'Tractive is limiting requests right now. Wait about a minute and try again.');
    if (response.statusCode !== 200)
        throw httpError(502, `Tractive history failed (${response.statusCode}): ${JSON.stringify(response.data)}`);
    // json_segments = array of segments, each an array of points. Flatten to one list.
    const flat = [];
    const walk = (x) => Array.isArray(x) ? x.forEach(walk) : (x && x.latlong && flat.push(x));
    walk(response.data);
    return flat
        .map(p => ({ time: p.time, lat: p.latlong[0], lng: p.latlong[1], speed: p.speed ?? null, accuracy: p.pos_uncertainty ?? null, sensor: p.sensor_used ?? null }))
        .sort((a, b) => a.time - b.time);
}

// ─────────────────────────────────────────────
// State
// ─────────────────────────────────────────────
let authToken          = null;
let tractiveUserId     = null;
let trackers           = [];
const lastPayload   = new Map(); // trackerId -> last REAL location payload sent to browsers
const lastHw        = new Map(); // trackerId -> { data, at }
const lastPosStatus = new Map(); // trackerId -> last non-OK reason we logged (avoids log spam)
let rateLimitedUntil = 0;        // while Date.now() < this, don't call Tractive
let pollInProgress   = false;

// ── Bad-reading filter ──
// Indoors, GPS can report a point hundreds of metres away for a single fix.
// A fix that jumps far from the last good one is held back until the next fix
// confirms it (lands near it). If the next fix is back near the old spot, the
// jump was a glitch and is dropped. Very inaccurate fixes are dropped outright.
// Limits (Admin Panel → Settings → GPS signal): jumpMeters = jumps bigger than this need a 2nd fix to confirm,
// jumpConfirmMeters = how close that 2nd fix must be, maxUncertaintyMeters = less accurate fixes are ignored,
// maxHoldMinutes = never keep rejecting for longer, trustedAccuracyMeters + maxSpeedMps = a fix this accurate
// that moved at a believable speed is trusted at once.
const pendingJump    = new Map();  // trackerId -> { lat, lng } first fix of an unconfirmed jump
const rejectingSince = new Map();  // trackerId -> time of the first fix in the current run of rejected fixes
const lastSeenFix    = new Map();  // trackerId -> time of the last fix we judged (so each fix is judged once)

// ── Weak-signal notice ──
// This tracker's normal GPS accuracy is ±4–22 m (worst seen in a week: 31 m). A fix worse than
// cfg.weakSignalMeters (40 m) means it is indoors/covered or guessing from cell towers. Notify once when
// the signal turns weak (at most every cfg.weakSignalWaitMinutes) and once when it is good again.
const signalState = new Map();   // trackerId -> { weak, notifiedAt }

// The owner's choice on the Account page; on until they turn it off
async function wantsSignalAlerts(pool, userId) {
    try {
        const [rows] = await pool.query('SELECT weakSignalAlerts FROM user_preferences WHERE userId = ?', [userId]);
        return !rows.length || !!Number(rows[0].weakSignalAlerts);
    } catch (err) {
        return true;   // table not created yet
    }
}

async function checkSignal(trackerId, position) {
    const accuracy = Math.round(position.pos_uncertainty || 0);
    const weak = accuracy > cfg.weakSignalMeters;
    const st = signalState.get(trackerId) || { weak: false, notifiedAt: -Infinity };   // never notified yet
    if (weak === st.weak) return;
    if (weak && Date.now() - st.notifiedAt < cfg.weakSignalWaitMinutes * MINUTE_MS) return;   // flapping: stay quiet for now
    signalState.set(trackerId, { weak, notifiedAt: weak ? Date.now() : st.notifiedAt });

    try {
        const pool = await getDB();
        const [pets] = await pool.query(
            'SELECT id, name, ownerId FROM pets WHERE UPPER(TRIM(trackerId)) = ? AND isActive = 1 LIMIT 1',
            [String(trackerId).toUpperCase()]
        );
        if (!pets.length) return;
        const { id: petId, name: petName, ownerId } = pets[0];
        const message = weak
            ? `${petName}'s tracker has a weak GPS signal (±${accuracy} m). The location may be off.`
            : `${petName}'s tracker has a good GPS signal again (±${accuracy} m).`;
        logToFile(`[Signal] ${petName} (${trackerId}) ${weak ? 'WEAK' : 'restored'}: ±${accuracy} m`);
        const [lat, lng] = position.latlong || [null, null];
        await addAlertLog({ type: weak ? 'weak' : 'restored', petName, ownerId, detail: `Accuracy ±${accuracy} m`, lat, lng, at: position.time });
        if (!(await wantsSignalAlerts(pool, ownerId))) return;   // still in the admin's Alert Logs

        io.to(trackerRoom(trackerId)).emit('signal-alert', {
            type: weak ? 'weak' : 'restored', petId, petName, accuracy, message,
            lastGood: weak ? await getLastGood(trackerId) : null   // where the pet last was with a good fix
        });
        if (weak) {
            await sendPushToUser(ownerId, {
                title: `📶 Weak GPS signal: ${petName}`,
                body:  message,
                icon:  '/pawsandpixels/assets/img/logo.png',
                badge: '/pawsandpixels/assets/img/logo.png',
                tag:   `signal-${trackerId}`,
                url:   `/pawsandpixels/index.php?pet=${petId}`
            });
        }
    } catch (err) {
        logToFile(`[Signal] check failed: ${err.message}`);
    }
}

// ── Last known good position ──
// The newest fix with good accuracy (±cfg.weakSignalMeters or better), so pages can still show where the
// pet reliably was while the signal is weak. Saved in MySQL so it survives a server restart.
const lastGood = new Map();          // trackerId -> { lat, lng, accuracy, time }
const lastGoodLoaded = new Set();    // trackers already read from the database

async function ensureLastGoodTable(pool) {
    await pool.query(`CREATE TABLE IF NOT EXISTS last_known_positions (
        trackerId VARCHAR(32) PRIMARY KEY,
        latitude  DECIMAL(10,8) NOT NULL,
        longitude DECIMAL(11,8) NOT NULL,
        accuracy  INT NOT NULL,
        fixTime   INT NOT NULL,                 -- unix seconds of the GPS fix
        updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )`);
}

async function getLastGood(trackerId) {
    const id = String(trackerId).toUpperCase();
    if (!lastGoodLoaded.has(id)) {
        lastGoodLoaded.add(id);
        try {
            const pool = await getDB();
            await ensureLastGoodTable(pool);
            const [rows] = await pool.query(
                'SELECT latitude, longitude, accuracy, fixTime FROM last_known_positions WHERE trackerId = ?', [id]);
            if (rows.length && !lastGood.has(id)) {
                const r = rows[0];
                lastGood.set(id, { lat: +r.latitude, lng: +r.longitude, accuracy: r.accuracy, time: r.fixTime });
            }
        } catch (err) { logToFile(`[LastGood] load failed: ${err.message}`); }
    }
    return lastGood.get(id) || null;
}

async function saveLastGood(trackerId, lat, lng, accuracy, time) {
    const id = String(trackerId).toUpperCase();
    lastGood.set(id, { lat, lng, accuracy, time });
    try {
        const pool = await getDB();
        await ensureLastGoodTable(pool);
        await pool.query(
            `INSERT INTO last_known_positions (trackerId, latitude, longitude, accuracy, fixTime) VALUES (?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE latitude = VALUES(latitude), longitude = VALUES(longitude),
                                     accuracy = VALUES(accuracy), fixTime = VALUES(fixTime)`,
            [id, lat, lng, accuracy, time]);
    } catch (err) { logToFile(`[LastGood] save failed: ${err.message}`); }
}

// ── Location history ──
// Our own copy of the positions in table location_history, so past routes can still be shown when Tractive
// can't be reached. Rows older than cfg.locationHistoryDays are deleted (cleanLocationHistory).
let historyTableReady = false;
async function ensureHistoryTable(pool) {
    if (historyTableReady) return;
    await pool.query(`CREATE TABLE IF NOT EXISTS location_history (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        petId        INT NOT NULL,
        latitude     DECIMAL(10,8) NOT NULL,
        longitude    DECIMAL(11,8) NOT NULL,
        altitude     DECIMAL(8,2) NULL,
        accuracy     DECIMAL(6,2) NULL,
        batteryLevel INT NULL,
        timestamp    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_petId (petId),
        INDEX idx_timestamp (timestamp)
    )`);
    historyTableReady = true;
}

// points: [{ lat, lng, time, altitude?, accuracy?, battery? }], time in unix seconds.
// Saved for the active pet with this tracker; a time already saved is skipped (e.g. after a restart).
async function saveLocationHistory(trackerId, points) {
    try {
        const pool = await getDB();
        await ensureHistoryTable(pool);
        for (const p of points) {
            await pool.query(
                `INSERT INTO location_history (petId, latitude, longitude, altitude, accuracy, batteryLevel, timestamp)
                 SELECT p.id, ?, ?, ?, ?, ?, FROM_UNIXTIME(?) FROM pets p
                 WHERE UPPER(TRIM(p.trackerId)) = ? AND p.isActive = 1
                   AND NOT EXISTS (SELECT 1 FROM location_history h WHERE h.petId = p.id AND h.timestamp = FROM_UNIXTIME(?))
                 LIMIT 1`,
                [p.lat, p.lng, p.altitude ?? null, p.accuracy ?? null, p.battery ?? null, p.time, liveKey(trackerId), p.time]);
        }
    } catch (err) { logToFile(`[History] save failed: ${err.message}`); }   // must not stop tracking or alerts
}

// Same point format as getTrackerHistory()
async function getSavedHistory(trackerId, from, to) {
    const pool = await getDB();
    await ensureHistoryTable(pool);
    const [rows] = await pool.query(
        `SELECT UNIX_TIMESTAMP(h.timestamp) AS time, h.latitude, h.longitude, h.accuracy
         FROM location_history h JOIN pets p ON p.id = h.petId
         WHERE UPPER(TRIM(p.trackerId)) = ? AND p.isActive = 1
           AND h.timestamp BETWEEN FROM_UNIXTIME(?) AND FROM_UNIXTIME(?)
         ORDER BY h.timestamp`, [liveKey(trackerId), from, to]);
    return rows.map(r => ({ time: Number(r.time), lat: +r.latitude, lng: +r.longitude, speed: null,
                            accuracy: r.accuracy === null ? null : +r.accuracy, sensor: null }));
}

async function cleanLocationHistory() {
    if (!settingsLoaded) return;   // the admin may keep positions longer than the default
    try {
        const pool = await getDB();
        await ensureHistoryTable(pool);
        const [r] = await pool.query('DELETE FROM location_history WHERE timestamp < NOW() - INTERVAL ? DAY', [cfg.locationHistoryDays]);
        if (r.affectedRows) logToFile(`[History] Deleted ${r.affectedRows} position(s) older than ${cfg.locationHistoryDays} days`);
    } catch (err) { logToFile(`[History] cleanup failed: ${err.message}`); }
}

// ── Route catch-up for zone alerts ──
// In normal mode the tracker records a point every ~2-3 min but uploads them in batches (~every
// 10 min), and Tractive's "current position" only shows the newest one. So when a new fix arrives
// long after the previous one, read the recorded route in between and check each point against the
// zones in time order. Alerts then get the real time and place the pet crossed the line.
const lastChecked = new Map();             // trackerId -> unix time of the last point checked against zones

async function catchUpRoute(trackerId, fixTime) {
    const from = lastChecked.get(trackerId);
    lastChecked.set(trackerId, fixTime);
    // First fix after a (re)start: nothing to catch up, and old crossings must not be replayed as new alerts.
    // Small gaps (e.g. LIVE mode, a fix every few seconds) have no skipped points.
    if (!from || fixTime - from <= cfg.routeGapSeconds) return;
    try {
        const points = await getTrackerHistory(trackerId, from + 1, fixTime - 1);
        const usable = points.filter(p => p.time > from && p.time < fixTime &&
                                          (p.accuracy == null || p.accuracy <= cfg.weakSignalMeters));
        if (usable.length) {
            logToFile(`[Route] ${trackerId}: checking ${usable.length} recorded point(s) from ` +
                      `${new Date(from * 1000).toLocaleTimeString()} to ${new Date(fixTime * 1000).toLocaleTimeString()}`);
        }
        for (const p of usable) await checkGeofences(trackerId, p.lat, p.lng, p.time);
        await saveLocationHistory(trackerId, usable);
    } catch (err) {
        if (err.statusCode === 429) handleRateLimit('history', err.message);
        logToFile(`[Route] catch-up failed for ${trackerId}: ${err.message}`);
    }
}

// ── LIVE mode that stays on until switched off ──
// Tractive's LIVE answers "pending" until the tracker next checks in (up to ~10 min in normal mode)
// and ends by itself after `timeout` (300 s). While the owner wants LIVE, the server re-sends the
// request every minute until the tracker wakes, then renews it before Tractive's timer runs out.
// Safety stop for the battery: nobody has the pet's page open for cfg.liveIdleMinutes -> LIVE off.
const LIVE_RESEND_PENDING_MS = 60 * 1000;
const LIVE_RENEW_BEFORE_S    = 60;
const liveWanted = new Map();   // TRACKERID -> { state: 'pending'|'active', sentAt, remaining, idleSince }
let liveBusy = false;

const liveKey = id => String(id).trim().toUpperCase();

function emitLiveState(trackerId) {
    const w = liveWanted.get(liveKey(trackerId));
    io.to(trackerRoom(trackerId)).emit('live-status', { trackerId: liveKey(trackerId), state: w ? w.state : 'off' });
}

async function setLive(trackerId, on) {
    const id = liveKey(trackerId);
    const result = await sendTrackerCommand(trackerId, 'live', on);
    logToFile(`[Live] ${on ? 'on' : 'off'} for ${id}: ${JSON.stringify(result)}`);
    if (on) {
        const before = liveWanted.get(id);
        liveWanted.set(id, {
            // stays 'active' once fixes have started arriving seconds apart (see noteLiveFix)
            state: result.active || before?.state === 'active' ? 'active' : 'pending',
            sentAt: Date.now(),
            remaining: result.active ? (result.remaining || result.timeout || 300) : (result.timeout || 300),
            idleSince: before?.idleSince || null
        });
    } else {
        liveWanted.delete(id);
    }
    emitLiveState(id);
    return result;
}

// Fixes only seconds apart mean LIVE is really running on the tracker
function noteLiveFix(trackerId, prev, fixTime) {
    const w = liveWanted.get(liveKey(trackerId));
    if (!w || w.state === 'active' || !prev) return;
    if (fixTime - (prev.location.time || 0) <= 30) {
        w.state = 'active';
        logToFile(`[Live] ${liveKey(trackerId)} is now sending LIVE positions`);
        emitLiveState(trackerId);
    }
}

async function keepLiveAlive() {
    if (liveBusy || !authToken || Date.now() < rateLimitedUntil) return;
    liveBusy = true;
    try {
        for (const [id, w] of liveWanted) {
            const watching = io.sockets.adapter.rooms.get(trackerRoom(id))?.size || 0;
            if (!watching) {
                w.idleSince = w.idleSince || Date.now();
                if (Date.now() - w.idleSince > cfg.liveIdleMinutes * MINUTE_MS) {
                    logToFile(`[Live] ${id}: no page open for ${cfg.liveIdleMinutes} min, switching LIVE off to save battery`);
                    try { await setLive(id, false); } catch (_) { liveWanted.delete(id); }
                    continue;
                }
            } else {
                w.idleSince = null;
            }
            const since = Date.now() - w.sentAt;
            const due = w.state === 'pending'
                ? since > LIVE_RESEND_PENDING_MS
                : since > Math.max(w.remaining - LIVE_RENEW_BEFORE_S, 30) * 1000;
            if (due) {
                try { await setLive(id, true); }
                catch (err) { w.sentAt = Date.now(); logToFile(`[Live] renew failed for ${id}: ${err.message}`); }
            }
        }
    } finally {
        liveBusy = false;
    }
}

// Runs every second and reads the positions when it is time: every cfg.livePollSeconds while LIVE is confirmed
// running, otherwise every cfg.pollSeconds (Tractive rate-limits fast polling). Checking the settings here
// means a change works without a restart.
let lastPollAt = 0;
let lastLoginTryAt = Date.now();   // the first try is made at startup
function pollTick() {
    // The database was off at startup: read the settings once it is back
    if (!settingsLoaded && Date.now() - lastSettingsTryAt >= MINUTE_MS) {
        reloadSettings().catch(err => logToFile(`[Settings] Reload failed: ${err.message}`));
        return;
    }
    // Tractive login failed at startup (e.g. no internet yet): try again once a minute
    if (!authToken) {
        if (Date.now() - lastLoginTryAt < 60 * 1000) return;
        lastLoginTryAt = Date.now();
        ensureAuth().catch(err => logToFile(`[Auth] Login retry failed: ${err.message}`));
        return;
    }
    keepLiveAlive().catch(err => logToFile(`[Live] keep-alive error: ${err.message}`));
    const fast = [...liveWanted.values()].some(w => w.state === 'active');
    if (Date.now() - lastPollAt < (fast ? cfg.livePollSeconds : cfg.pollSeconds) * 1000 - 250) return;   // 250: timers aren't exact
    lastPollAt = Date.now();
    pollTrackers();
}

// Returns { accept: true } or { accept: false, reason }
function judgeFix(trackerId, prev, lat, lng, uncertainty, time) {
    const accept = () => { pendingJump.delete(trackerId); rejectingSince.delete(trackerId); return { accept: true }; };
    const reject = (reason) => {
        if (!rejectingSince.has(trackerId)) rejectingSince.set(trackerId, time);
        return { accept: false, reason };
    };

    if (!prev) return accept();                               // first fix after start: nothing to compare
    const since = rejectingSince.get(trackerId);
    if (since && (time - since) * 1000 > cfg.maxHoldMinutes * MINUTE_MS) return accept();   // don't stay stuck forever

    if (uncertainty > cfg.maxUncertaintyMeters)
        return reject(`accuracy ±${Math.round(uncertainty)} m is too poor`);

    const [pLat, pLng] = prev.location.latlong;
    const jump = haversineDistance(pLat, pLng, lat, lng);
    if (jump <= cfg.jumpMeters) return accept();

    // A big move is believable if it happened at a realistic speed and the fix is accurate,
    // e.g. 1.3 km in 7 minutes (~11 km/h). Glitches jump hundreds of metres in seconds.
    const secs = time - (prev.location.time || 0);
    if (secs > 0 && uncertainty <= cfg.trustedAccuracyMeters && jump / secs <= cfg.maxSpeedMps) return accept();

    const pending = pendingJump.get(trackerId);
    if (pending && haversineDistance(pending.lat, pending.lng, lat, lng) <= cfg.jumpConfirmMeters)
        return accept();                                      // two fixes agree: the pet really moved
    pendingJump.set(trackerId, { lat, lng });
    return reject(`jumped ${Math.round(jump)} m, waiting for the next fix to confirm`);
}

async function ensureAuth() {
    const { email, password } = tractiveAccount();
    if (!email || !password)
        throw new Error('No Tractive login: set it in Admin Panel → Settings, or TRACTIVE_EMAIL and TRACTIVE_PASSWORD in .env');
    const auth     = await authenticateTraactive(email, password);
    authToken      = auth.accessToken;
    tractiveUserId = auth.userId;
    logToFile(`[Auth] Authenticated as user ${tractiveUserId}`);
    trackers       = await getUserTrackers(tractiveUserId, authToken);
    logToFile(`[Auth] Found ${trackers.length} tracker(s): ${trackers.map(t => t._id).join(', ')}`);
}

// ─────────────────────────────────────────────
// Poll & geofence check
// ─────────────────────────────────────────────
function handleRateLimit(where, raw) {
    if (Date.now() < rateLimitedUntil) return;   // already paused
    const waitMs = 60 * 1000;
    rateLimitedUntil = Date.now() + waitMs;
    logToFile(`[Poll] Tractive rate limit hit (${where}). Pausing requests for ${waitMs / 1000}s. ${JSON.stringify(raw || '')}`);
}

async function pollTrackers() {
    if (!authToken || trackers.length === 0 || pollInProgress) return;
    if (Date.now() < rateLimitedUntil) return;   // waiting out a 429
    pollInProgress = true;

    try {
        for (const tracker of trackers) {
            const trackerId = tracker._id;
            try {
                // Battery / hardware: only every couple of minutes
                const hwCached = lastHw.get(trackerId);
                if (!hwCached || Date.now() - hwCached.at > cfg.batteryMinutes * MINUTE_MS) {
                    const hw = await getTrackerHwReport(trackerId);
                    if (hw.status === 429) { handleRateLimit('hw_report', hw.raw); return; }
                    if (hw.data) lastHw.set(trackerId, { data: hw.data, at: Date.now() });
                }
                const hwReport = lastHw.get(trackerId)?.data || null;

                const pos = await getTrackerPosition(trackerId);
                if (pos.status === 429) { handleRateLimit('pos_report', pos.raw); return; }

                const position = pos.data;
                if (!position || !position.latlong) {
                    // No position from Tractive right now. Keep showing the last REAL one (if any).
                    const reason = pos.status === 200 ? 'no latlong in response' : `HTTP ${pos.status}`;
                    if (lastPosStatus.get(trackerId) !== reason) {
                        logToFile(`[Poll] No position for ${trackerId} (${reason}): ${JSON.stringify(pos.raw).slice(0, 300)}`);
                        lastPosStatus.set(trackerId, reason);
                    }
                    continue;
                }
                lastPosStatus.delete(trackerId);

                const [lat, lng] = position.latlong;
                const prev = lastPayload.get(trackerId);
                const isNewFix = !prev || prev.location.time !== position.time;

                // Judge each new fix once; a rejected fix keeps the last good position on the map
                if (isNewFix && lastSeenFix.get(trackerId) === position.time) continue;
                if (isNewFix) {
                    lastSeenFix.set(trackerId, position.time);
                    await checkSignal(trackerId, position);   // judged on every new fix, even ones the filter drops
                    const verdict = judgeFix(trackerId, prev, lat, lng, position.pos_uncertainty || 0, position.time);
                    if (!verdict.accept) {
                        logToFile(`[Filter] Ignored fix for ${trackerId}: ${lat.toFixed(5)}, ${lng.toFixed(5)} ` +
                                  `(±${Math.round(position.pos_uncertainty || 0)} m, ${new Date(position.time * 1000).toLocaleTimeString()}): ${verdict.reason}`);
                        continue;
                    }
                }

                // Remember this fix as the last known good position when its accuracy is good
                const accuracy = Math.round(position.pos_uncertainty || 0);
                if (isNewFix && accuracy <= cfg.weakSignalMeters) await saveLastGood(trackerId, lat, lng, accuracy, position.time);

                const payload = {
                    trackerId,
                    lastGood: await getLastGood(trackerId),   // newest fix with good accuracy (may be this one)
                    location: {
                        latlong: position.latlong,
                        altitude: position.altitude || 0,
                        pos_uncertainty: position.pos_uncertainty || 0,
                        sensor_used: position.sensor_used || 'GPS',
                        time: position.time
                    },
                    hardware: {
                        battery_level: hwReport ? hwReport.battery_level : '--',
                        sensor_used:   hwReport ? hwReport.sensor_used   : (position.sensor_used || 'GPS')
                    }
                };
                lastPayload.set(trackerId, payload);
                io.to(trackerRoom(trackerId)).emit('tracker-location', payload);   // only the pet owner's pages

                if (isNewFix) {
                    logToFile(`[Poll] New position for ${trackerId}: ${lat.toFixed(5)}, ${lng.toFixed(5)} (${new Date(position.time * 1000).toLocaleTimeString()})`);
                    noteLiveFix(trackerId, prev, position.time);   // fixes seconds apart = LIVE really running
                    const battery = payload.hardware.battery_level;
                    await saveLocationHistory(trackerId, [{ lat, lng, time: position.time, altitude: position.altitude, accuracy,
                                                            battery: typeof battery === 'number' ? battery : null }]);
                    await catchUpRoute(trackerId, position.time);  // route points recorded between batch uploads
                }
                // Check zones on every poll with the latest accepted position, not only on new fixes:
                // a resting tracker can go many minutes without a fix, and a zone that is added, moved or
                // switched on must still be noticed. Alerts only fire when inside/outside changes.
                await checkGeofences(trackerId, lat, lng, isNewFix ? position.time : null);
            } catch (err) {
                console.error(`[Poll] Error for tracker ${trackerId}:`, err.message);
                logToFile(`[Poll] Error for tracker ${trackerId}: ${err.message}`);
                io.to(trackerRoom(trackerId)).emit('tracker-error', { message: err.message });
            }
        }
    } finally {
        pollInProgress = false;
    }
}

// ─────────────────────────────────────────────
// Socket.IO events
// ─────────────────────────────────────────────
// ── Socket login + per-tracker rooms ──────────────────────────────────────
// Each page sends its PAWS login token. A socket only joins the rooms of trackers
// that belong to that user's (active) pets, and positions/alerts go only to those rooms.
function trackerRoom(trackerId) { return `tracker-${String(trackerId).trim().toUpperCase()}`; }

async function userOwnsTracker(userId, trackerId) {
    const pool = await getDB();
    const [rows] = await pool.query(
        'SELECT id FROM pets WHERE ownerId = ? AND isActive = 1 AND UPPER(TRIM(trackerId)) = ? LIMIT 1',
        [userId, String(trackerId).trim().toUpperCase()]
    );
    return rows.length > 0;
}

io.use(async (socket, next) => {
    try {
        const token = socket.handshake.auth && socket.handshake.auth.token;
        if (!token || !/^[a-f0-9]{64}$/.test(token)) return next(new Error('Login required'));
        const pool = await getDB();
        const [rows] = await pool.query(
            `SELECT s.userId FROM session_tokens s JOIN users u ON u.id = s.userId
             WHERE s.token = ? AND s.expiresAt > NOW() AND u.isActive = 1 LIMIT 1`, [token]
        );
        if (!rows.length) return next(new Error('Login expired'));
        socket.data.userId = rows[0].userId;
        next();
    } catch (err) {
        logToFile(`[Socket] Login check failed: ${err.message}`);
        next(new Error('Server error'));
    }
});

io.on('connection', (socket) => {
    console.log(`[Socket] Client connected: ${socket.id} (user ${socket.data.userId})`);

    socket.on('update-client-location', () => { /* no longer used (fake locations removed) */ });

    // shortcut: ownership is checked when the page subscribes; if a pet is deleted, moved or
    // re-linked while a page is open, that page keeps access until it reloads.
    socket.on('subscribe-tracker', async (data) => {
        const wanted = data && data.trackerId ? String(data.trackerId).trim().toUpperCase() : '';
        if (!wanted) return;
        try {
            if (!(await userOwnsTracker(socket.data.userId, wanted))) {
                socket.emit('tracker-error', { message: 'This tracker is not linked to one of your pets.' });
                return;
            }
            socket.join(trackerRoom(wanted));
            // Is this a real tracker? (an empty list means we are not logged in to Tractive, so we can't tell)
            const state = !trackers.length ? 'unavailable' : trackers.some(t => liveKey(t._id) === wanted) ? 'found' : 'not-found';
            socket.emit('tracker-status', { trackerId: wanted, state });
            // Send the last known real position right away so the map isn't empty
            for (const [id, payload] of lastPayload) {
                if (id.toUpperCase() === wanted) socket.emit('tracker-location', payload);
            }
            const live = liveWanted.get(wanted);
            socket.emit('live-status', { trackerId: wanted, state: live ? live.state : 'off' });
        } catch (err) {
            logToFile(`[Socket] subscribe-tracker failed: ${err.message}`);
        }
    });

    socket.on('disconnect', () => {
        console.log(`[Socket] Client disconnected: ${socket.id}`);
    });
});

// ─────────────────────────────────────────────
// Start server
// ─────────────────────────────────────────────
server.listen(PORT, async () => {
    console.log(`\n🐾 PAWS and Pixels Tracker Server`);
    console.log(`   Listening on http://localhost:${PORT}`);

    await loadSettings();
    checkVaccineReminders();
    setInterval(checkVaccineReminders, VAX_CHECK_MS);
    cleanLocationHistory();
    setInterval(cleanLocationHistory, 60 * MINUTE_MS);

    try {
        await getDB(); // test DB connection
        await ensureAuth();
        lastPollAt = Date.now();
        await pollTrackers();
    } catch (err) {
        logToFile(`[Startup] Error: ${err.message}`);
        console.error('  → Check .env credentials and DB settings');
    }

    // Keeps running with no page open, so zone alerts and push notifications still go out
    setInterval(pollTick, 1000);
    logToFile(`[Poll] Started polling every ${cfg.pollSeconds} s (every ${cfg.livePollSeconds} s while LIVE is running)`);
});
