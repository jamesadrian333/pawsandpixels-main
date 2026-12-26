<?php
/**
 * Login sessions shared by all API files.
 *
 * When a user logs in, a random token is saved in the `session_tokens` table
 * (created automatically the first time). The browser sends it back on every
 * API call as "Authorization: Bearer <token>", so the server knows who is
 * logged in.
 *
 *   require_once __DIR__ . '/auth-helper.php';
 *   $userId = currentUserId($db);        // int or null
 *   $userId = requireUserId($db);        // int, or replies 401 and stops
 */

function ensureSessionTable(PDO $db) {
    static $done = false;
    if ($done) return;
    $db->exec("CREATE TABLE IF NOT EXISTS session_tokens (
        id        INT AUTO_INCREMENT PRIMARY KEY,
        userId    INT NOT NULL,
        token     CHAR(64) NOT NULL UNIQUE,
        expiresAt DATETIME NOT NULL,
        createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX (userId)
    )");
    $done = true;
}

// $days: how long the login lasts (Admin Panel → Settings → Accounts and login)
function createSessionToken(PDO $db, $userId, $days) {
    ensureSessionTable($db);
    $token = bin2hex(random_bytes(32));
    $stmt = $db->prepare("INSERT INTO session_tokens (userId, token, expiresAt)
                          VALUES (:u, :t, DATE_ADD(NOW(), INTERVAL " . (int)$days . " DAY))");
    $stmt->execute([':u' => (int)$userId, ':t' => $token]);
    // Tidy up old, expired sessions
    $db->exec("DELETE FROM session_tokens WHERE expiresAt < NOW()");
    return $token;
}

function bearerToken() {
    $auth = '';
    if (function_exists('getallheaders')) {
        foreach (getallheaders() as $k => $v) {
            if (strtolower($k) === 'authorization') { $auth = $v; break; }
        }
    }
    // Some Apache setups only pass the header through these variables
    if (!$auth) $auth = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    return preg_match('/Bearer\s+([a-f0-9]{64})/i', $auth, $m) ? strtolower($m[1]) : null;
}

function currentUserId(PDO $db) {
    $token = bearerToken();
    if (!$token) return null;
    ensureSessionTable($db);
    $stmt = $db->prepare("SELECT s.userId FROM session_tokens s
                          JOIN users u ON u.id = s.userId
                          WHERE s.token = :t AND s.expiresAt > NOW() AND u.isActive = 1
                          LIMIT 1");
    $stmt->execute([':t' => $token]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row ? (int)$row['userId'] : null;
}

function requireUserId(PDO $db) {
    $id = currentUserId($db);
    if (!$id) {
        http_response_code(401);
        echo json_encode([
            'status'        => 401,
            'loginRequired' => true,
            'message'       => 'Your login has expired. Please log in again.'
        ]);
        exit;
    }
    return $id;
}

function deleteSessionToken(PDO $db) {
    $token = bearerToken();
    if (!$token) return;
    ensureSessionTable($db);
    $db->prepare("DELETE FROM session_tokens WHERE token = :t")->execute([':t' => $token]);
}
