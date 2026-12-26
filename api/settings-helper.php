<?php
/**
 * Site settings (Admin Panel → Settings) and pet owners' alert preferences.
 *
 *   setting('maxZonesPerUser')      // the admin's value, or the default from config/settings.json
 *
 * - config/settings.json lists every setting once: label, type, default and allowed range. server.js reads it too.
 * - Table app_settings holds only values that differ from the default, so "Reset" just deletes the row.
 * - If the database can't be reached, every setting has its default.
 */
require_once __DIR__ . '/../config/database.php';

/** Every setting's definition, by key. */
function settingDefs() {
    static $defs = null;
    if ($defs === null) {
        $defs = [];
        foreach (settingGroups() as $group) {
            foreach ($group['settings'] as $def) $defs[$def['key']] = $def;
        }
    }
    return $defs;
}

function settingGroups() {
    static $groups = null;
    if ($groups === null) $groups = json_decode(file_get_contents(__DIR__ . '/../config/settings.json'), true)['groups'];
    return $groups;
}

/** Saved values by key. $reload reads them again after a save. */
function savedSettings($reload = false) {
    static $saved = null;
    if ($saved === null || $reload) {
        $saved = [];
        try {
            $db = (new Database())->getConnection();
            if ($db) {
                foreach ($db->query("SELECT settingKey, value FROM app_settings")->fetchAll() as $row) {
                    $def = settingDefs()[$row['settingKey']] ?? null;
                    if (!$def) continue;   // the Tractive login, or a setting that no longer exists
                    [$value, $error] = checkSetting($def, json_decode($row['value'], true));
                    if ($error === null) $saved[$row['settingKey']] = $value;
                }
            }
        } catch (PDOException $e) {
            // The table is created on the first save, so it may not exist yet
        }
    }
    return $saved;
}

function setting($key) {
    $saved = savedSettings();
    return array_key_exists($key, $saved) ? $saved[$key] : settingDefs()[$key]['default'];
}

/** A text setting, ready to print in HTML. */
function settingHtml($key) {
    return htmlspecialchars((string)setting($key), ENT_QUOTES, 'UTF-8');
}

/** The settings the browser may see ("public" in settings.json), for src/shared/config/config.php. */
function publicSettings() {
    $out = [];
    foreach (settingDefs() as $key => $def) {
        if (!empty($def['public'])) $out[$key] = setting($key);
    }
    return $out;
}

/** Checks one value against its definition. Returns [clean value, null] or [null, message]. */
function checkSetting($def, $value) {
    $textOk = function ($text, $max) {
        return is_string($text) && trim($text) !== '' && mb_strlen(trim($text)) <= $max && !preg_match('/[\x00-\x1F\x7F<>]/', $text);
    };
    switch ($def['type']) {
        case 'int':
        case 'number':
            $number = filter_var($value, $def['type'] === 'int' ? FILTER_VALIDATE_INT : FILTER_VALIDATE_FLOAT);
            if (is_bool($value) || $number === false || $number < $def['min'] || $number > $def['max']) {
                return [null, ($def['type'] === 'int' ? 'Enter a whole number' : 'Enter a number') . " from {$def['min']} to {$def['max']}."];
            }
            return [$number, null];

        case 'color':
            if (!is_string($value) || !preg_match('/^#[0-9a-f]{6}$/i', $value)) return [null, 'Enter a color like #667eea.'];
            return [strtolower($value), null];

        case 'url':
            if (!$textOk($value, $def['max']) || !preg_match('#^https://[^\s"\'<>]+$#', trim($value))) return [null, 'Enter an address that starts with https://'];
            foreach ($def['must'] ?? [] as $part) {
                if (strpos($value, $part) === false) return [null, 'The address must contain ' . implode(', ', $def['must']) . '.'];
            }
            return [trim($value), null];

        case 'list':
        case 'petTypes':
            $isTypes = $def['type'] === 'petTypes';
            if (!is_array($value) || !$value || count($value) > 50) return [null, 'Enter 1 to 50 lines.'];
            $clean = []; $names = [];
            foreach ($value as $item) {
                $name = $isTypes ? ($item['name'] ?? null) : $item;
                if (!$textOk($name, $isTypes ? 50 : $def['max'])) return [null, 'Every line needs a name of up to ' . ($isTypes ? 50 : $def['max']) . ' characters, without < or >.'];
                if ($isTypes && !$textOk($item['icon'] ?? null, 8)) return [null, 'Every line needs a name, a comma and an icon, e.g. Dog, 🐶'];
                $name = trim($name);
                if (in_array(mb_strtolower($name), $names, true)) return [null, "\"$name\" is listed twice."];
                $names[] = mb_strtolower($name);
                $clean[] = $isTypes ? ['name' => $name, 'icon' => trim($item['icon'])] : $name;
            }
            return [$clean, null];

        default:   // text
            if (!$textOk($value, $def['max'])) return [null, "Enter 1 to {$def['max']} characters on one line, without < or >."];
            return [trim($value), null];
    }
}

function ensureSettingsTable(PDO $db) {
    $db->exec("CREATE TABLE IF NOT EXISTS app_settings (
        settingKey VARCHAR(60) PRIMARY KEY,
        value      TEXT NOT NULL,
        updatedAt  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) DEFAULT CHARSET=utf8mb4");
}

/** Saves one row; null deletes it (back to the default). */
function storeSetting(PDO $db, $key, $json) {
    $db->prepare("DELETE FROM app_settings WHERE settingKey = ?")->execute([$key]);
    if ($json !== null) $db->prepare("INSERT INTO app_settings (settingKey, value) VALUES (?, ?)")->execute([$key, $json]);
}

/**
 * Checks and saves several settings, all or nothing. A null value means "back to the default".
 * Returns ['errors' => [key => message]] or ['changes' => ["Label: old → new", ...]].
 */
function saveSettings(PDO $db, $values) {
    $errors = []; $new = []; $changes = [];
    foreach ($values as $key => $value) {
        $def = settingDefs()[$key] ?? null;
        if (!$def) { $errors[$key] = 'Unknown setting.'; continue; }
        [$clean, $error] = $value === null ? [$def['default'], null] : checkSetting($def, $value);
        if ($error === null && $def['type'] === 'petTypes') $error = petTypesStillUsed($db, $clean);
        if ($error !== null) { $errors[$key] = $error; continue; }
        if ($clean != setting($key)) {
            $new[$key] = $clean;
            $changes[] = $def['label'] . ': ' . settingText(setting($key)) . ' → ' . settingText($clean);
        }
    }
    if ($errors) return ['errors' => $errors];

    ensureSettingsTable($db);   // before the transaction: CREATE TABLE would commit it early in MySQL
    $db->beginTransaction();
    try {
        foreach ($new as $key => $value) {
            storeSetting($db, $key, $value == settingDefs()[$key]['default'] ? null : json_encode($value));   // emoji become \u codes, which the utf8 connection can store
        }
        $db->commit();
    } catch (PDOException $e) {
        $db->rollBack();
        throw $e;
    }
    savedSettings(true);
    return ['changes' => $changes];
}

/** Error text if pets still use a type that is missing from the new list, otherwise null. */
function petTypesStillUsed(PDO $db, $types) {
    $names = array_map(function ($t) { return mb_strtolower($t['name']); }, $types);
    foreach ($db->query("SELECT DISTINCT type FROM pets WHERE isActive = 1")->fetchAll(PDO::FETCH_COLUMN) as $used) {
        if (!in_array(mb_strtolower($used), $names, true)) return "\"$used\" is still used by a pet, so it can't be removed.";
    }
    return null;
}

/** A setting's value as short text, for Admin Activity. */
function settingText($value) {
    if (is_array($value)) $value = implode(', ', array_map(function ($v) { return is_array($v) ? $v['name'] : $v; }, $value));
    return preg_replace('/[\x{10000}-\x{10FFFF}]/u', '', (string)$value);   // the utf8 connection can't store emoji
}

/** countText(1, 'minute') → "1 minute", countText(15, 'minute') → "15 minutes" */
function countText($n, $word) {
    return "$n $word" . ($n == 1 ? '' : 's');
}

/** Names of the pet types a pet may have. */
function petTypeNames() {
    return array_column(setting('petTypes'), 'name');
}

function petTypeIcon($type) {
    foreach (setting('petTypes') as $t) {
        if (mb_strtolower($t['name']) === mb_strtolower((string)$type)) return $t['icon'];
    }
    return '🐾';
}

// ── .env, email and the tracker server ──────────────────────────────────────

// Read a value from the project's .env
function envValue($key) {
    $envFile = __DIR__ . '/../.env';
    if (!file_exists($envFile)) return '';
    foreach (file($envFile) as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#' || strpos($line, '=') === false) continue;
        [$k, $v] = explode('=', $line, 2);
        if (trim($k) === $key) return trim($v);
    }
    return '';
}

// Send a plain-text email from the site (XAMPP: sendmail + Gmail; Droplet: msmtp + Brevo)
function sendSiteMail($to, $subject, $body) {
    // Site name without the characters that have a meaning in email headers
    $from = trim(preg_replace('/[<>"\\\\,;:@()\[\]\r\n]/', '', setting('siteName')));
    $subject = preg_replace('/[\r\n]+/', ' ', $subject);
    return @mail($to, mb_encode_mimeheader($subject, 'UTF-8'), $body, [
        'From'         => mb_encode_mimeheader($from, 'UTF-8') . ' <' . (envValue('MAIL_FROM') ?: 'no-reply@pawsandpixels.local') . '>',
        'MIME-Version' => '1.0',
        'Content-Type' => 'text/plain; charset=UTF-8'
    ]);
}

/** POST to server.js on this PC. Returns its reply as an array, or null when it isn't running. */
function callTrackerServer($path, $body = []) {
    $ctx = stream_context_create(['http' => [
        'method' => 'POST', 'timeout' => 20, 'ignore_errors' => true,
        'header' => 'Content-Type: application/json', 'content' => json_encode($body)
    ]]);
    $reply = @file_get_contents('http://127.0.0.1:3002' . $path, false, $ctx);
    return $reply === false ? null : json_decode($reply, true);
}

// ── Tractive login (saved encrypted; server.js decrypts it with the same key) ───────────────────

/** AES-256-GCM with SETTINGS_KEY from .env. Result: base64 of nonce (12 bytes) + tag (16) + encrypted text. */
function encryptSecret($text) {
    $nonce = random_bytes(12);
    $data  = openssl_encrypt($text, 'aes-256-gcm', hash('sha256', envValue('SETTINGS_KEY'), true), OPENSSL_RAW_DATA, $nonce, $tag);
    return base64_encode($nonce . $tag . $data);
}

/** What the Settings page may know about the Tractive login. Never the password. */
function tractiveLoginInfo(PDO $db) {
    try {
        $row = $db->query("SELECT value FROM app_settings WHERE settingKey = 'tractiveLogin'")->fetch();
    } catch (PDOException $e) { $row = false; }   // no table yet
    $saved = $row ? json_decode($row['value'], true) : null;
    return [
        'source'   => $saved ? 'panel' : (envValue('TRACTIVE_EMAIL') !== '' ? 'env' : 'none'),
        'email'    => $saved ? $saved['email'] : envValue('TRACTIVE_EMAIL'),
        'keyReady' => strlen(envValue('SETTINGS_KEY')) >= 32
    ];
}

// ── Pet owners' alert preferences (Account page) ────────────────────────────────────────────────

function ensurePreferencesTable(PDO $db) {
    $db->exec("CREATE TABLE IF NOT EXISTS user_preferences (
        userId              INT PRIMARY KEY,
        weakSignalAlerts    TINYINT NOT NULL DEFAULT 1,
        vaccineReminders    TINYINT NOT NULL DEFAULT 1,
        vaccineReminderDays INT NULL
    )");
}

/** vaccineReminderDays is null when the owner uses the site's number. */
function userPreferences(PDO $db, $userId) {
    ensurePreferencesTable($db);
    $stmt = $db->prepare("SELECT weakSignalAlerts, vaccineReminders, vaccineReminderDays FROM user_preferences WHERE userId = ?");
    $stmt->execute([$userId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return [
        'weakSignalAlerts'    => $row ? (bool)$row['weakSignalAlerts'] : true,
        'vaccineReminders'    => $row ? (bool)$row['vaccineReminders'] : true,
        'vaccineReminderDays' => $row && $row['vaccineReminderDays'] !== null ? (int)$row['vaccineReminderDays'] : null
    ];
}
