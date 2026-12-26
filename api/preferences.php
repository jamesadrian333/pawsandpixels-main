<?php
/**
 * Pet owner's alert preferences (Account page, login needed)
 * GET /api/preferences.php → { weakSignalAlerts, vaccineReminders, vaccineReminderDays, siteReminderDays }
 * PUT /api/preferences.php → saves them; vaccineReminderDays null or '' = use the site's number
 */
header('Content-Type: application/json');

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth-helper.php';
require_once __DIR__ . '/settings-helper.php';

function reply($code, $body) {
    http_response_code($code);
    echo json_encode(array_merge(['status' => $code], $body));
    exit;
}

$db = (new Database())->getConnection();
if (!$db) reply(500, ['message' => 'Database connection failed']);
$uid = requireUserId($db);

try {
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        reply(200, ['data' => userPreferences($db, $uid) + ['siteReminderDays' => setting('vaccineReminderDays')]]);
    }

    if ($_SERVER['REQUEST_METHOD'] === 'PUT') {
        $in   = json_decode(file_get_contents('php://input'), true) ?: [];
        $days = $in['vaccineReminderDays'] ?? null;
        if ($days === '') $days = null;
        if ($days !== null) {
            [$days, $error] = checkSetting(settingDefs()['vaccineReminderDays'], $days);
            if ($error !== null) reply(400, ['message' => "Days before: $error"]);
        }
        ensurePreferencesTable($db);
        $db->prepare("REPLACE INTO user_preferences (userId, weakSignalAlerts, vaccineReminders, vaccineReminderDays) VALUES (?, ?, ?, ?)")
           ->execute([$uid, empty($in['weakSignalAlerts']) ? 0 : 1, empty($in['vaccineReminders']) ? 0 : 1, $days]);
        reply(200, ['message' => 'Your alert preferences have been saved.']);
    }

    reply(405, ['message' => 'Method not allowed']);
} catch (PDOException $e) {
    error_log('preferences: ' . $e->getMessage());
    reply(500, ['message' => 'Could not save your preferences. Please try again.']);
}
