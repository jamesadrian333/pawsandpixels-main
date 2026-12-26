<?php
/**
 * Proxy for tracker commands (light / sound / live / history / status).
 * The browser calls this file on Apache; PHP forwards the request to the
 * Node tracker server on this same computer (port 3002). This avoids
 * firewall / CORS problems when the site is opened from another device.
 *
 *   api/tracker.php?path=/tracker/OIISRLCX/light/on
 *   api/tracker.php?path=/tracker/OIISRLCX/live/on
 *   api/tracker.php?path=/tracker/OIISRLCX/history&from=...&to=...
 *   api/tracker.php?path=/tracker/OIISRLCX/status
 */
header('Content-Type: application/json');

$path = $_GET['path'] ?? '';
if (!preg_match('#^/tracker/([A-Za-z0-9]+)/((light|sound|live)/(on|off)|history|status)$#', $path, $pm)) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Invalid tracker path']);
    exit;
}

// Only the logged-in owner of an active pet with this tracker may control it or see its history
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth-helper.php';
$db  = (new Database())->getConnection();
if (!$db) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Database connection failed']);
    exit;
}
$uid = requireUserId($db);   // replies 401 and stops if not logged in
$own = $db->prepare("SELECT id FROM pets WHERE ownerId = :u AND isActive = 1 AND UPPER(TRIM(trackerId)) = :t LIMIT 1");
$own->execute([':u' => $uid, ':t' => strtoupper($pm[1])]);
if (!$own->fetch()) {
    http_response_code(403);
    echo json_encode(['ok' => false, 'error' => 'This tracker is not linked to one of your pets.']);
    exit;
}

$query = [];
foreach (['from', 'to'] as $k) {
    if (isset($_GET[$k]) && ctype_digit($_GET[$k])) $query[$k] = $_GET[$k];
}
$url = 'http://127.0.0.1:3002' . $path . ($query ? '?' . http_build_query($query) : '');

$ctx = stream_context_create(['http' => [
    'method'        => 'GET',
    'timeout'       => 20,
    'ignore_errors' => true,   // still read the body on 4xx/5xx
]]);
$body = @file_get_contents($url, false, $ctx);

if ($body === false) {
    http_response_code(503);
    echo json_encode(['ok' => false, 'error' => 'Tracker server is not running. Start it in VS Code with: npm run start']);
    exit;
}

$status = 200;
if (isset($http_response_header[0]) && preg_match('#\s(\d{3})\s#', $http_response_header[0], $m)) {
    $status = (int)$m[1];
}
if (json_decode($body) === null) {
    http_response_code(502);
    echo json_encode(['ok' => false, 'error' => 'Tracker server is running old code. Stop it (Ctrl+C) and run: npm run start']);
    exit;
}
http_response_code($status);
echo $body;
