<?php
/**
 * Admin API Endpoint — PAWS and Pixels
 *
 * Auth flow:
 *   1. POST ?action=login  { "email": "...", "password": "..." }
 *      → checks the admins table (too many wrong tries = a wait)
 *      → returns a token, one per login (limits and times: Admin Panel → Settings)
 *
 *   All other actions require header:  X-Admin-Token: <token>
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Admin-Token');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/admin-helper.php';
require_once __DIR__ . '/auth-helper.php';   // ensureSessionTable()
require_once __DIR__ . '/settings-helper.php';

$database = new Database();
$db = $database->getConnection();

if (!$db) {
    http_response_code(500);
    echo json_encode(['status' => 500, 'message' => 'Database connection failed']);
    exit();
}

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$id     = isset($_GET['id']) ? (int)$_GET['id'] : null;

ensureAdminSchema($db);

// ── login is public (no token needed) ──────────────────────────────────────
if ($action === 'login') {
    if ($method !== 'POST') { methodNotAllowed(); exit(); }
    loginAdmin($db);
    exit();
}

// ── All other routes require a valid token ─────────────────────────────────
$token = $_SERVER['HTTP_X_ADMIN_TOKEN'] ?? '';
$admin = currentAdmin($db, $token);   // the logged-in admin; also used by logAdmin()
if (!$admin) {
    http_response_code(401);
    echo json_encode(['status' => 401, 'code' => 'session', 'message' => 'Unauthorized: invalid or expired admin token']);
    exit();
}

// ── Router ─────────────────────────────────────────────────────────────────
switch ($action) {

    // ── Dashboard stats ──────────────────────────────────────────────────
    case 'stats':
        if ($method !== 'GET') { methodNotAllowed(); break; }
        getStats($db);
        break;

    // ── Users ────────────────────────────────────────────────────────────
    case 'users':
        if ($method === 'GET') {
            getUsers($db);
        } elseif ($method === 'PATCH') {
            if (!$id) { badRequest('User ID required'); break; }
            toggleUser($db, $id);
        } else {
            methodNotAllowed();
        }
        break;

    // ── User detail (full profile + pets) ────────────────────────────────
    case 'user-detail':
        if ($method !== 'GET') { methodNotAllowed(); break; }
        if (!$id) { badRequest('User ID required'); break; }
        getUserDetail($db, $id);
        break;

    // ── Permanently delete a user (admin password re-checked) ────────────
    case 'delete-user':
        if ($method !== 'DELETE') { methodNotAllowed(); break; }
        if (!$id) { badRequest('User ID required'); break; }
        deleteUser($db, $id);
        break;

    // ── Reset a user's password ───────────────────────────────────────────
    case 'reset-password':
        if ($method !== 'POST') { methodNotAllowed(); break; }
        if (!$id) { badRequest('User ID required'); break; }
        resetUserPassword($db, $id);
        break;

    // ── Change the admin password ─────────────────────────────────────────
    case 'change-admin-password':
        if ($method !== 'POST') { methodNotAllowed(); break; }
        changeAdminPassword($db);
        break;

    // ── Pets ─────────────────────────────────────────────────────────────
    case 'pets':
        if ($method === 'GET') {
            getPets($db);
        } elseif ($method === 'DELETE') {
            if (!$id) { badRequest('Pet ID required'); break; }
            deletePet($db, $id);
        } else {
            methodNotAllowed();
        }
        break;

    // ── Pet detail (full info + owner) ────────────────────────────────────
    case 'pet-detail':
        if ($method !== 'GET') { methodNotAllowed(); break; }
        if (!$id) { badRequest('Pet ID required'); break; }
        getPetDetail($db, $id);
        break;

    // ── System info ──────────────────────────────────────────────────────
    case 'system':
        if ($method !== 'GET') { methodNotAllowed(); break; }
        getSystemInfo($db);
        break;

    // ── Geofences (all) ──────────────────────────────────────────────────
    case 'geofences':
        if ($method !== 'GET') { methodNotAllowed(); break; }
        getGeofences($db);
        break;

    case 'delete-geofence':
        if ($method !== 'DELETE') { methodNotAllowed(); break; }
        if (!$id) { badRequest('Geofence ID required'); break; }
        deleteGeofence($db, $id);
        break;

    // ── Alert logs (permanent copy of every geofence alert) ──────────────
    case 'alert-logs':
        if ($method !== 'GET') { methodNotAllowed(); break; }
        getAlertLogs($db);
        break;

    // ── Admin activity (who did what) ────────────────────────────────────
    case 'activity':
        if ($method !== 'GET') { methodNotAllowed(); break; }
        getActivity($db);
        break;

    // ── Site settings ────────────────────────────────────────────────────
    case 'settings':
        if ($method === 'GET')       getSettings($db);
        elseif ($method === 'PATCH') updateSettings($db);
        else methodNotAllowed();
        break;

    // ── Tractive account used by the live tracker (admin password re-checked) ──
    case 'tractive-login':
        if ($method === 'PUT')        saveTractiveLogin($db);
        elseif ($method === 'DELETE') removeTractiveLogin($db);
        else methodNotAllowed();
        break;

    case 'logout':
        if ($method !== 'POST') { methodNotAllowed(); break; }
        $db->prepare("DELETE FROM admin_sessions WHERE tokenHash = ?")->execute([hash('sha256', $token)]);
        echo json_encode(['status' => 200, 'message' => 'Signed out']);
        break;

    default:
        http_response_code(404);
        echo json_encode(['status' => 404, 'message' => 'Unknown action']);
        break;
}

// ══════════════════════════════════════════════════════════════════════════════
//  AUTH HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * POST body: { "email": "...", "password": "..." }
 * Limited number of wrong tries per IP address.
 */
function loginAdmin($db) {
    $body  = json_decode(file_get_contents('php://input'), true);
    $email = strtolower(trim($body['email'] ?? ''));
    $pw    = trim($body['password'] ?? '');

    if ($email === '' || $pw === '') { badRequest('Email and password required'); return; }

    try {
        // Count this try before checking the password, so tries sent at the same time can't slip past the limit
        $ip = $_SERVER['REMOTE_ADDR'] ?? '';
        $db->exec("DELETE FROM admin_login_attempts WHERE createdAt < NOW() - INTERVAL " . (int)setting('loginLockMinutes') . " MINUTE");
        $db->prepare("INSERT INTO admin_login_attempts (ip) VALUES (?)")->execute([$ip]);
        $tryId = $db->lastInsertId();
        $count = $db->prepare("SELECT COUNT(*) FROM admin_login_attempts WHERE ip = ?");
        $count->execute([$ip]);
        if ($count->fetchColumn() > setting('adminLoginTries')) {
            $db->prepare("DELETE FROM admin_login_attempts WHERE id = ?")->execute([$tryId]);   // waiting must not extend the lock
            http_response_code(429);
            echo json_encode(['status' => 429, 'message' => 'Too many wrong tries. Please wait ' . countText(setting('loginLockMinutes'), 'minute') . ' and try again.']);
            return;
        }

        $stmt = $db->prepare("SELECT id, name, password FROM admins WHERE email = ?");
        $stmt->execute([$email]);
        $row = $stmt->fetch();

        // Unknown emails are checked against a dummy hash, so they take as long as real ones
        $hash = $row['password'] ?? '$2y$10$abcdefghijklmnopqrstuuJ1cQ0m0J0m0J0m0J0m0J0m0J0m0J0m0';
        if (!password_verify($pw, $hash) || !$row) {
            http_response_code(401);
            echo json_encode(['status' => 401, 'message' => 'Incorrect email or password']);
            return;
        }

        $db->prepare("DELETE FROM admin_login_attempts WHERE ip = ?")->execute([$ip]);
        $db->exec("DELETE FROM admin_sessions WHERE expiresAt < NOW()");
        $token = bin2hex(random_bytes(32));
        $db->prepare("INSERT INTO admin_sessions (tokenHash, adminId, expiresAt) VALUES (?, ?, NOW() + INTERVAL " . (int)setting('adminSessionHours') . " HOUR)")
           ->execute([hash('sha256', $token), $row['id']]);

        $GLOBALS['admin'] = $row;
        logAdmin($db, 'login');

        // date('c') includes the time zone, so the browser reads the expiry correctly
        echo json_encode(['status' => 200, 'token' => $token, 'expires' => date('c', time() + setting('adminSessionHours') * 3600), 'name' => $row['name']]);
    } catch (PDOException $e) {
        serverError($e->getMessage());
    }
}

/** The admin this token belongs to, or null if it's wrong or expired. */
function currentAdmin($db, $token) {
    if (strlen($token) !== 64) return null;
    $stmt = $db->prepare(
        "SELECT a.id, a.name, a.password FROM admin_sessions s JOIN admins a ON a.id = s.adminId
         WHERE s.tokenHash = ? AND s.expiresAt > NOW()"
    );
    $stmt->execute([hash('sha256', $token)]);
    return $stmt->fetch() ?: null;
}

/** Saves what the logged-in admin just did (Admin Activity page). */
function logAdmin($db, $action, $detail = null) {
    global $admin;
    $db->prepare("INSERT INTO admin_activity (adminId, adminName, action, detail) VALUES (?, ?, ?, ?)")
       ->execute([$admin['id'], $admin['name'], $action, $detail === null ? null : mb_substr($detail, 0, 255)]);
}

// ══════════════════════════════════════════════════════════════════════════════
//  HANDLERS
// ══════════════════════════════════════════════════════════════════════════════

function getStats($db) {
    try {
        $stats = [];

        $stmt = $db->query("SELECT COUNT(*) as cnt FROM users");
        $stats['totalUsers'] = (int)$stmt->fetchColumn();

        $stmt = $db->query("SELECT COUNT(*) as cnt FROM users WHERE isActive = 1");
        $stats['activeUsers'] = (int)$stmt->fetchColumn();

        $stmt = $db->query("SELECT COUNT(*) as cnt FROM pets");
        $stats['totalPets'] = (int)$stmt->fetchColumn();

        $stmt = $db->query("SELECT COUNT(*) as cnt FROM pets WHERE isActive = 1");
        $stats['activePets'] = (int)$stmt->fetchColumn();

        try {
            $stmt = $db->query("SELECT COUNT(*) FROM geofences");
            $stats['totalGeofences'] = (int)$stmt->fetchColumn();
        } catch (Exception $e) { $stats['totalGeofences'] = 0; }

        try {
            $stmt = $db->query("SELECT COUNT(*) FROM geofence_alerts WHERE isRead = 0");
            $stats['unreadAlerts'] = (int)$stmt->fetchColumn();
        } catch (Exception $e) { $stats['unreadAlerts'] = 0; }

        echo json_encode(['status' => 200, 'data' => $stats]);
    } catch (PDOException $e) { serverError($e->getMessage()); }
}

function getUsers($db) {
    try {
        $stmt = $db->query(
            "SELECT id, firstName, lastName, email, phone, isActive, createdAt
             FROM users ORDER BY createdAt DESC"
        );
        $users = $stmt->fetchAll();

        $petStmt = $db->query("SELECT ownerId, COUNT(*) as cnt FROM pets GROUP BY ownerId");
        $petCounts = [];
        foreach ($petStmt->fetchAll() as $row) {
            $petCounts[$row['ownerId']] = (int)$row['cnt'];
        }

        foreach ($users as &$u) {
            $u['petCount'] = $petCounts[$u['id']] ?? 0;
            $u['isActive'] = (bool)$u['isActive'];
        }

        echo json_encode(['status' => 200, 'data' => $users]);
    } catch (PDOException $e) { serverError($e->getMessage()); }
}

function toggleUser($db, $id) {
    try {
        $stmt = $db->prepare("SELECT isActive, firstName, lastName FROM users WHERE id = :id");
        $stmt->bindParam(':id', $id);
        $stmt->execute();
        $user = $stmt->fetch();

        if (!$user) {
            http_response_code(404);
            echo json_encode(['status' => 404, 'message' => 'User not found']);
            return;
        }

        $newState = $user['isActive'] ? 0 : 1;
        $upStmt = $db->prepare("UPDATE users SET isActive = :state WHERE id = :id");
        $upStmt->bindParam(':state', $newState);
        $upStmt->bindParam(':id', $id);
        $upStmt->execute();
        logAdmin($db, $newState ? 'user-activated' : 'user-deactivated', "{$user['firstName']} {$user['lastName']}");

        echo json_encode([
            'status'  => 200,
            'message' => $newState ? 'User activated' : 'User deactivated',
            'data'    => ['isActive' => (bool)$newState]
        ]);
    } catch (PDOException $e) { serverError($e->getMessage()); }
}

function getUserDetail($db, $id) {
    try {
        $stmt = $db->prepare(
            "SELECT id, firstName, lastName, email, phone, isActive, createdAt
             FROM users WHERE id = :id LIMIT 1"
        );
        $stmt->bindParam(':id', $id);
        $stmt->execute();
        $user = $stmt->fetch();

        if (!$user) {
            http_response_code(404);
            echo json_encode(['status' => 404, 'message' => 'User not found']);
            return;
        }
        $user['isActive'] = (bool)$user['isActive'];

        $pStmt = $db->prepare(
            "SELECT id, name, type, breed, trackerId, isActive, createdAt
             FROM pets WHERE ownerId = :id ORDER BY createdAt DESC"
        );
        $pStmt->bindParam(':id', $id);
        $pStmt->execute();
        $pets = $pStmt->fetchAll();
        foreach ($pets as &$p) { $p['isActive'] = (bool)$p['isActive']; }

        echo json_encode(['status' => 200, 'data' => ['user' => $user, 'pets' => $pets]]);
    } catch (PDOException $e) { serverError($e->getMessage()); }
}

/** Leaves out deletes for tables that don't exist yet (several are only created the first time they are needed). */
function existingTablesOnly($db, $steps) {
    $tables = array_map('strtolower', $db->query("SHOW TABLES")->fetchAll(PDO::FETCH_COLUMN));
    return array_filter($steps, function ($sql) use ($tables) {
        return preg_match('/^DELETE FROM (\w+)/', $sql, $m) && in_array($m[1], $tables, true);
    });
}

/**
 * DELETE body: { "password": "<admin password>" }
 * Permanently deletes a user and everything that belongs to them
 * (pets, their location history, vaccinations, QR scans, geofences, alerts, push subscriptions,
 * logins and emailed links). Alert Logs keep their copy on purpose.
 */
function deleteUser($db, $id) {
    $body = json_decode(file_get_contents('php://input'), true);
    $pw   = trim($body['password'] ?? '');

    if ($pw === '') { badRequest('Your password is required'); return; }

    try {
        if (!password_verify($pw, $GLOBALS['admin']['password'])) {
            http_response_code(401);
            echo json_encode(['status' => 401, 'message' => 'Incorrect password']);
            return;
        }

        $stmt = $db->prepare("SELECT firstName, lastName FROM users WHERE id = :id LIMIT 1");
        $stmt->bindParam(':id', $id);
        $stmt->execute();
        $user = $stmt->fetch();
        if (!$user) {
            http_response_code(404);
            echo json_encode(['status' => 404, 'message' => 'User not found']);
            return;
        }

        // Foreign keys don't cascade, so remove child rows first (all or nothing)
        $petIds   = "SELECT id FROM pets WHERE ownerId = :id";
        $fenceIds = "SELECT id FROM geofences WHERE userId = :id OR petId IN ($petIds)";
        $steps = [
            "DELETE FROM geofence_alerts WHERE userId = :id
                OR petId IN ($petIds) OR geofenceId IN (SELECT id FROM ($fenceIds) f)",
            "DELETE FROM location_history WHERE petId IN ($petIds)",
            "DELETE FROM geofences WHERE userId = :id OR petId IN ($petIds)",
            "DELETE FROM vaccine_reminders_sent WHERE vaccinationId IN
                (SELECT id FROM pet_vaccinations WHERE petId IN ($petIds))",
            "DELETE FROM pet_vaccinations WHERE petId IN ($petIds)",
            "DELETE FROM qr_scans WHERE ownerId = :id OR petId IN ($petIds)",
            "DELETE FROM pets WHERE ownerId = :id",
            "DELETE FROM push_subscriptions WHERE userId = :id",
            "DELETE FROM session_tokens WHERE userId = :id",
            "DELETE FROM password_resets WHERE userId = :id",
            "DELETE FROM email_verifications WHERE userId = :id",
            "DELETE FROM user_preferences WHERE userId = :id",
            "DELETE FROM users WHERE id = :id",
        ];

        $steps = existingTablesOnly($db, $steps);
        $db->beginTransaction();
        foreach ($steps as $sql) {
            $s = $db->prepare($sql);
            $s->execute([':id' => $id]);
        }
        logAdmin($db, 'user-deleted', "{$user['firstName']} {$user['lastName']}");
        $db->commit();

        echo json_encode([
            'status'  => 200,
            'message' => "User {$user['firstName']} {$user['lastName']} deleted permanently"
        ]);
    } catch (PDOException $e) {
        if ($db->inTransaction()) $db->rollBack();
        serverError($e->getMessage());
    }
}

/**
 * POST body: { "newPassword": "..." }  (adminPasswordMin setting)
 * Admin sets a new password for any user.
 */
function resetUserPassword($db, $id) {
    $body      = json_decode(file_get_contents('php://input'), true);
    $newPw     = trim($body['newPassword'] ?? '');

    if (strlen($newPw) < setting('adminPasswordMin')) {
        badRequest('New password must be at least ' . setting('adminPasswordMin') . ' characters');
        return;
    }

    try {
        $stmt = $db->prepare("SELECT id, firstName, lastName FROM users WHERE id = :id LIMIT 1");
        $stmt->bindParam(':id', $id);
        $stmt->execute();
        $user = $stmt->fetch();

        if (!$user) {
            http_response_code(404);
            echo json_encode(['status' => 404, 'message' => 'User not found']);
            return;
        }

        $hash = password_hash($newPw, PASSWORD_BCRYPT);
        $upd  = $db->prepare("UPDATE users SET password = :hash WHERE id = :id");
        $upd->bindParam(':hash', $hash);
        $upd->bindParam(':id',   $id);
        $upd->execute();
        // Sign the user out everywhere, so an old login can't keep being used
        ensureSessionTable($db);
        $db->prepare("DELETE FROM session_tokens WHERE userId = ?")->execute([$id]);
        logAdmin($db, 'password-reset', "{$user['firstName']} {$user['lastName']}");

        echo json_encode([
            'status'  => 200,
            'message' => "Password reset for {$user['firstName']} {$user['lastName']}"
        ]);
    } catch (PDOException $e) { serverError($e->getMessage()); }
}

/**
 * POST body: { "currentPassword": "...", "newPassword": "..." }
 * Changes the logged-in admin's own password and ends all of their logins.
 */
function changeAdminPassword($db) {
    global $admin;
    $body    = json_decode(file_get_contents('php://input'), true);
    $current = trim($body['currentPassword'] ?? '');
    $newPw   = trim($body['newPassword']     ?? '');

    if ($current === '' || strlen($newPw) < setting('adminPasswordMin')) {
        badRequest('Current password and a new password (min ' . setting('adminPasswordMin') . ' chars) are required');
        return;
    }

    try {
        if (!password_verify($current, $admin['password'])) {
            http_response_code(401);
            echo json_encode(['status' => 401, 'message' => 'Current password is incorrect']);
            return;
        }

        $db->prepare("UPDATE admins SET password = ? WHERE id = ?")->execute([password_hash($newPw, PASSWORD_BCRYPT), $admin['id']]);
        logAdmin($db, 'own-password-changed');
        $db->prepare("DELETE FROM admin_sessions WHERE adminId = ?")->execute([$admin['id']]);

        echo json_encode(['status' => 200, 'message' => 'Password changed. Please log in again.']);
    } catch (PDOException $e) { serverError($e->getMessage()); }
}

function getActivity($db) {
    try {
        // shortcut: only the newest rows are sent to the page, add paging if more are ever needed
        $rows = $db->query("SELECT adminName, action, detail, UNIX_TIMESTAMP(createdAt) AS at
                            FROM admin_activity ORDER BY id DESC LIMIT " . (int)setting('adminActivityMax'))->fetchAll();
        echo json_encode(['status' => 200, 'data' => $rows]);
    } catch (PDOException $e) { serverError($e->getMessage()); }
}

/** Every setting with its current value, grouped for the Settings page. */
function getSettings($db) {
    $groups = settingGroups();
    foreach ($groups as &$group) {
        foreach ($group['settings'] as &$def) $def['value'] = setting($def['key']);
        unset($def);
    }
    unset($group);
    echo json_encode(['status' => 200, 'data' => ['groups' => $groups, 'tractive' => tractiveLoginInfo($db)]]);
}

/**
 * PATCH body: { "values": { "maxZonesPerUser": 3, "siteName": null } }   (null = back to the default)
 * Saves all of them or none, writes each change to Admin Activity and tells server.js to use the new values.
 */
function updateSettings($db) {
    $values = json_decode(file_get_contents('php://input'), true)['values'] ?? null;
    if (!is_array($values) || !$values) { badRequest('Nothing to save'); return; }

    try {
        $result = saveSettings($db, $values);
        if (isset($result['errors'])) {
            http_response_code(400);
            echo json_encode(['status' => 400, 'message' => 'Please check the marked settings. Nothing was saved.', 'errors' => $result['errors']]);
            return;
        }
        foreach ($result['changes'] as $change) logAdmin($db, 'setting-changed', $change);
        $trackerOn = !$result['changes'] || callTrackerServer('/settings/reload') !== null;
        echo json_encode(['status' => 200, 'message' => $trackerOn ? 'Settings saved.'
            : 'Settings saved. The tracker server is off; it will use them when it starts.']);
    } catch (PDOException $e) { serverError($e->getMessage()); }
}

/** Replies 401 and returns false unless the admin typed their own password again. */
function adminPasswordOk($password) {
    global $admin;
    if (password_verify(trim((string)$password), $admin['password'])) return true;
    http_response_code(401);
    echo json_encode(['status' => 401, 'message' => 'Incorrect admin password']);
    return false;
}

/**
 * PUT body: { "email", "password", "adminPassword" }
 * server.js tries the login at Tractive first, so a typo can't stop the tracking. Saved encrypted, never sent back.
 */
function saveTractiveLogin($db) {
    $in       = json_decode(file_get_contents('php://input'), true) ?: [];
    $email    = trim((string)($in['email'] ?? ''));
    $password = (string)($in['password'] ?? '');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $password === '') { badRequest('Enter the Tractive email and password'); return; }
    if (!adminPasswordOk($in['adminPassword'] ?? '')) return;
    if (!tractiveLoginInfo($db)['keyReady']) { badRequest('Add SETTINGS_KEY (at least 32 characters) to the .env file first. See .env.example.'); return; }

    $test = callTrackerServer('/tractive/test', ['email' => $email, 'password' => $password]);
    if (empty($test['ok'])) {
        http_response_code($test === null ? 503 : 400);
        echo json_encode(['status' => $test === null ? 503 : 400, 'message' => $test === null
            ? 'The tracker server is off, so the login could not be tested. Nothing was saved.'
            : (($test['message'] ?? 'Tractive did not accept this login.') . ' Nothing was saved.')]);
        return;
    }

    try {
        ensureSettingsTable($db);
        storeSetting($db, 'tractiveLogin', json_encode(['email' => $email, 'password' => encryptSecret($password)]));
        logAdmin($db, 'tractive-login-changed', $email);
        callTrackerServer('/settings/reload');
        echo json_encode(['status' => 200, 'message' => 'Tractive accepted the login. It is now in use.']);
    } catch (PDOException $e) { serverError($e->getMessage()); }
}

/** DELETE body: { "adminPassword" }. Goes back to the login in .env. */
function removeTractiveLogin($db) {
    $in = json_decode(file_get_contents('php://input'), true) ?: [];
    if (!adminPasswordOk($in['adminPassword'] ?? '')) return;
    try {
        ensureSettingsTable($db);
        storeSetting($db, 'tractiveLogin', null);
        logAdmin($db, 'tractive-login-changed', 'Back to the login in .env');
        callTrackerServer('/settings/reload');
        echo json_encode(['status' => 200, 'message' => 'The login from the .env file is now in use.']);
    } catch (PDOException $e) { serverError($e->getMessage()); }
}

function getPetDetail($db, $id) {
    try {
        $stmt = $db->prepare(
            "SELECT p.id, p.name, p.type, p.breed, p.gender, p.dateOfBirth,
                    p.color, p.weight, p.medicalNotes, p.isMicrochipped,
                    p.microchipNumber, p.trackerId, p.imageUrl, p.isActive,
                    p.createdAt, p.updatedAt,
                    u.id as ownerId, u.firstName, u.lastName, u.email, u.phone
             FROM pets p
             LEFT JOIN users u ON u.id = p.ownerId
             WHERE p.id = :id LIMIT 1"
        );
        $stmt->bindParam(':id', $id);
        $stmt->execute();
        $pet = $stmt->fetch();

        if (!$pet) {
            http_response_code(404);
            echo json_encode(['status' => 404, 'message' => 'Pet not found']);
            return;
        }

        $pet['isActive']       = (bool)$pet['isActive'];
        $pet['isMicrochipped'] = (bool)$pet['isMicrochipped'];
        $pet['owner'] = [
            'id'        => $pet['ownerId'],
            'firstName' => $pet['firstName'],
            'lastName'  => $pet['lastName'],
            'email'     => $pet['email'],
            'phone'     => $pet['phone'],
        ];
        unset($pet['ownerId'], $pet['firstName'], $pet['lastName'],
              $pet['email'], $pet['phone']);

        echo json_encode(['status' => 200, 'data' => $pet]);
    } catch (PDOException $e) { serverError($e->getMessage()); }
}

function getPets($db) {
    try {
        $stmt = $db->query(
            "SELECT p.id, p.name, p.type, p.breed, p.trackerId, p.isActive,
                    p.createdAt, u.firstName, u.lastName, u.email
             FROM pets p
             LEFT JOIN users u ON u.id = p.ownerId
             ORDER BY p.createdAt DESC"
        );
        $pets = $stmt->fetchAll();

        foreach ($pets as &$p) {
            $p['isActive']  = (bool)$p['isActive'];
            $p['ownerName'] = trim(($p['firstName'] ?? '') . ' ' . ($p['lastName'] ?? ''));
            unset($p['firstName'], $p['lastName']);
        }

        echo json_encode(['status' => 200, 'data' => $pets]);
    } catch (PDOException $e) { serverError($e->getMessage()); }
}

function deletePet($db, $id) {
    try {
        $stmt = $db->prepare("SELECT name FROM pets WHERE id = :id LIMIT 1");
        $stmt->bindParam(':id', $id);
        $stmt->execute();
        $pet = $stmt->fetch();
        if (!$pet) {
            http_response_code(404);
            echo json_encode(['status' => 404, 'message' => 'Pet not found']);
            return;
        }

        // Foreign keys don't cascade, so remove the pet's alerts, history and geofences first
        $steps = [
            "DELETE FROM geofence_alerts WHERE petId = :id
                OR geofenceId IN (SELECT id FROM geofences WHERE petId = :id)",
            "DELETE FROM location_history WHERE petId = :id",
            "DELETE FROM geofences WHERE petId = :id",
            "DELETE FROM vaccine_reminders_sent WHERE vaccinationId IN
                (SELECT id FROM pet_vaccinations WHERE petId = :id)",
            "DELETE FROM pet_vaccinations WHERE petId = :id",
            "DELETE FROM qr_scans WHERE petId = :id",
            "DELETE FROM pets WHERE id = :id",
        ];

        $steps = existingTablesOnly($db, $steps);
        $db->beginTransaction();
        foreach ($steps as $sql) {
            $s = $db->prepare($sql);
            $s->execute([':id' => $id]);
        }
        logAdmin($db, 'pet-deleted', $pet['name']);
        $db->commit();

        echo json_encode(['status' => 200, 'message' => "Pet \"{$pet['name']}\" deleted permanently"]);
    } catch (PDOException $e) {
        if ($db->inTransaction()) $db->rollBack();
        serverError($e->getMessage());
    }
}

function getGeofences($db) {
    try {
        $stmt = $db->query(
            "SELECT g.id, g.name, g.shape, g.centerLat, g.centerLng, g.radius,
                    g.coordinates, g.isActive, g.alertOnExit, g.alertOnEntry,
                    g.createdAt,
                    p.id as petId, p.name as petName, p.type as petType,
                    u.id as userId, u.firstName, u.lastName, u.email
             FROM geofences g
             LEFT JOIN pets  p ON p.id = g.petId
             LEFT JOIN users u ON u.id = g.userId
             ORDER BY g.createdAt DESC"
        );
        $rows = $stmt->fetchAll();

        foreach ($rows as &$r) {
            $r['isActive']     = (bool)$r['isActive'];
            $r['alertOnExit']  = (bool)$r['alertOnExit'];
            $r['alertOnEntry'] = (bool)$r['alertOnEntry'];
            $r['ownerName']    = trim(($r['firstName']??'').' '.($r['lastName']??''));
            if ($r['coordinates'] && is_string($r['coordinates'])) {
                $r['coordinates'] = json_decode($r['coordinates'], true);
            }
            unset($r['firstName'], $r['lastName']);
        }

        echo json_encode(['status' => 200, 'data' => $rows]);
    } catch (PDOException $e) { serverError($e->getMessage()); }
}

function deleteGeofence($db, $id) {
    try {
        $nameStmt = $db->prepare("SELECT name FROM geofences WHERE id = ?");
        $nameStmt->execute([$id]);
        $name = $nameStmt->fetchColumn();

        $stmt = $db->prepare("DELETE FROM geofences WHERE id = :id");
        $stmt->bindParam(':id', $id);
        $stmt->execute();

        if ($stmt->rowCount() > 0) {
            logAdmin($db, 'geofence-deleted', $name);
            echo json_encode(['status' => 200, 'message' => 'Geofence deleted']);
        } else {
            http_response_code(404);
            echo json_encode(['status' => 404, 'message' => 'Geofence not found']);
        }
    } catch (PDOException $e) { serverError($e->getMessage()); }
}

function getAlertLogs($db) {
    try {
        // server.js saves each new alert here. This also catches alerts saved before this log
        // existed or while an older server.js was running.
        $db->exec("CREATE TABLE IF NOT EXISTS alert_logs (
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
        )");
        // Tables made before weak-signal and vaccine alerts were logged
        $db->exec("ALTER TABLE alert_logs
            ADD COLUMN IF NOT EXISTS logKey VARCHAR(80) NULL UNIQUE,
            ADD COLUMN IF NOT EXISTS detail VARCHAR(255) NULL,
            MODIFY alertId INT NULL,
            MODIFY latitude DECIMAL(10,8) NULL,
            MODIFY longitude DECIMAL(11,8) NULL");
        $db->exec("INSERT IGNORE INTO alert_logs (alertId, alertType, petName, geofenceName, ownerName, latitude, longitude, createdAt)
                   SELECT a.id, a.alertType, p.name, g.name, TRIM(CONCAT(u.firstName, ' ', u.lastName)), a.latitude, a.longitude, a.createdAt
                   FROM geofence_alerts a
                   LEFT JOIN pets p ON p.id = a.petId
                   LEFT JOIN geofences g ON g.id = a.geofenceId
                   LEFT JOIN users u ON u.id = a.userId");

        $total = (int)$db->query("SELECT COUNT(*) FROM alert_logs")->fetchColumn();
        // shortcut: only the newest rows are sent to the page, add paging if the log ever outgrows that
        $rows = $db->query("SELECT id, alertType, petName, geofenceName, detail, ownerName, latitude, longitude, createdAt
                            FROM alert_logs ORDER BY createdAt DESC, id DESC LIMIT " . (int)setting('adminAlertLogMax'))->fetchAll();

        echo json_encode(['status' => 200, 'total' => $total, 'data' => $rows]);
    } catch (PDOException $e) { serverError($e->getMessage()); }
}

function getSystemInfo($db) {
    $dbOk = false; $dbVersion = 'N/A';
    try {
        $stmt = $db->query("SELECT VERSION() as v");
        $row  = $stmt->fetch();
        $dbVersion = $row['v'] ?? 'N/A';
        $dbOk = true;
    } catch (Exception $e) {}

    echo json_encode([
        'status' => 200,
        'data'   => [
            'phpVersion'  => PHP_VERSION,
            'serverTime'  => date('Y-m-d H:i:s'),
            'timezone'    => date_default_timezone_get(),
            'dbConnected' => $dbOk,
            'dbVersion'   => $dbVersion,
            'serverSoft'  => $_SERVER['SERVER_SOFTWARE'] ?? 'N/A',
            'memoryUsage' => round(memory_get_usage(true) / 1024 / 1024, 2) . ' MB',
            'memoryPeak'  => round(memory_get_peak_usage(true) / 1024 / 1024, 2) . ' MB',
        ]
    ]);
}

// ══════════════════════════════════════════════════════════════════════════════
//  HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function methodNotAllowed() {
    http_response_code(405);
    echo json_encode(['status' => 405, 'message' => 'Method not allowed']);
}

function badRequest($msg = 'Bad request') {
    http_response_code(400);
    echo json_encode(['status' => 400, 'message' => $msg]);
}

// The details go to the PHP error log only: they can show table names and data
function serverError($msg = '') {
    error_log('admin: ' . $msg);
    http_response_code(500);
    echo json_encode(['status' => 500, 'message' => 'Server error. Please try again.']);
}
