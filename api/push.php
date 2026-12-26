<?php
/**
 * Push Subscription API
 * POST ?action=subscribe   — save a new push subscription for the authed user
 * POST ?action=unsubscribe — remove push subscription by endpoint
 * GET  ?action=vapid-key   — return the public VAPID key (no auth required)
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(200); exit; }

require_once __DIR__ . '/../config/database.php';

// Load VAPID public key from .env manually (server.js uses dotenv, PHP reads directly)
function getEnvVal($key) {
    $envFile = __DIR__ . '/../.env';
    if (!file_exists($envFile)) return null;
    foreach (file($envFile) as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#') continue;
        if (strpos($line, '=') === false) continue;
        [$k, $v] = explode('=', $line, 2);
        if (trim($k) === $key) return trim($v);
    }
    return null;
}

$db     = (new Database())->getConnection();
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$body   = json_decode(file_get_contents('php://input'), true) ?: [];

// ── Public VAPID key — no auth ─────────────────────────────────────────────
if ($action === 'vapid-key') {
    echo json_encode(['status' => 200, 'publicKey' => getEnvVal('VAPID_PUBLIC_KEY')]);
    exit;
}

// ── Auth: the logged-in user from the saved login session ───────────────────
require_once __DIR__ . '/auth-helper.php';
$userId = currentUserId($db);

if (!$userId) {
    http_response_code(401);
    echo json_encode(['status' => 401, 'message' => 'Invalid or expired token']);
    exit;
}

// ── Subscribe ───────────────────────────────────────────────────────────────
if ($action === 'subscribe' && $method === 'POST') {
    $endpoint = $body['endpoint'] ?? '';
    $p256dh   = $body['keys']['p256dh'] ?? '';
    $auth     = $body['keys']['auth']   ?? '';

    if (!$endpoint || !$p256dh || !$auth) {
        http_response_code(400);
        echo json_encode(['status' => 400, 'message' => 'Missing subscription fields']);
        exit;
    }

    // Upsert: remove old entry for this endpoint first
    $del = $db->prepare("DELETE FROM push_subscriptions WHERE endpoint = :e");
    $del->execute([':e' => $endpoint]);

    $ins = $db->prepare(
        "INSERT INTO push_subscriptions (userId, endpoint, p256dh, auth)
         VALUES (:uid, :ep, :p256, :auth)"
    );
    $ins->execute([':uid' => $userId, ':ep' => $endpoint, ':p256' => $p256dh, ':auth' => $auth]);

    echo json_encode(['status' => 200, 'message' => 'Subscribed']);
    exit;
}

// ── Unsubscribe ─────────────────────────────────────────────────────────────
if ($action === 'unsubscribe' && $method === 'POST') {
    $endpoint = $body['endpoint'] ?? '';
    $del = $db->prepare("DELETE FROM push_subscriptions WHERE endpoint = :e AND userId = :uid");
    $del->execute([':e' => $endpoint, ':uid' => $userId]);
    echo json_encode(['status' => 200, 'message' => 'Unsubscribed']);
    exit;
}

http_response_code(404);
echo json_encode(['status' => 404, 'message' => 'Unknown action']);
