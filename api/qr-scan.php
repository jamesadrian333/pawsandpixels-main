<?php
/**
 * QR scan API
 * POST  /api/qr-scan.php                → public (no login): a finder sends { petId, lat?, lng?, accuracy?, message?, finderName?, finderPhone? }
 *                                         Saves it, emails the owner and asks server.js to push + pop up + log it.
 * GET   /api/qr-scan.php                → owner (login): their pets' scans for the navbar bell
 * PATCH /api/qr-scan.php?read=<id>|all  → owner (login): mark scan(s) as read
 */
header('Content-Type: application/json');

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth-helper.php';
require_once __DIR__ . '/qr-helper.php';
require_once __DIR__ . '/settings-helper.php';

$db = (new Database())->getConnection();
if (!$db) { reply(500, ['message' => 'Database connection failed']); }
$method = $_SERVER['REQUEST_METHOD'];

function reply($code, $body) {
    http_response_code($code);
    echo json_encode(array_merge(['status' => $code], $body));
    exit;
}

try {
    ensureQrSchema($db);

    if ($method === 'POST') {
        $in      = json_decode(file_get_contents('php://input'), true) ?: [];
        $petId   = (int)($in['petId'] ?? 0);
        $message = trim((string)($in['message'] ?? ''));
        $name    = trim((string)($in['finderName'] ?? ''));
        $phone   = trim((string)($in['finderPhone'] ?? ''));
        $hasLoc  = isset($in['lat'], $in['lng']) && is_numeric($in['lat']) && is_numeric($in['lng']);
        $lat     = $hasLoc ? (float)$in['lat'] : null;
        $lng     = $hasLoc ? (float)$in['lng'] : null;
        $acc     = isset($in['accuracy']) && is_numeric($in['accuracy']) ? max(0, min(100000, (int)round($in['accuracy']))) : null;

        if ($hasLoc && ($lat < -90 || $lat > 90 || $lng < -180 || $lng > 180)) reply(400, ['message' => 'That location is not valid.']);
        if (!$hasLoc && $message === '')  reply(400, ['message' => 'Share your location or write a message for the owner.']);
        if (mb_strlen($message) > setting('qrMessageMax')) reply(400, ['message' => 'Please keep the message to ' . setting('qrMessageMax') . ' characters.']);
        if (mb_strlen($name) > 80)        reply(400, ['message' => 'Please keep your name under 80 characters.']);
        $digits = strlen(preg_replace('/\D/', '', $phone));
        if ($phone !== '' && (!preg_match('/^\+?[0-9 -]+$/', $phone) || $digits < 7 || $digits > 15)) {
            reply(400, ['message' => 'Please enter a valid phone number, or leave it empty.']);
        }

        $s = $db->prepare("SELECT p.id, p.name, p.ownerId, u.email, u.firstName FROM pets p JOIN users u ON u.id = p.ownerId
                           WHERE p.id = :p AND p.isActive = 1 AND u.isActive = 1 LIMIT 1");
        $s->execute([':p' => $petId]);
        $pet = $s->fetch(PDO::FETCH_ASSOC);
        if (!$pet) reply(404, ['message' => 'Pet not found.']);

        $ipHash = hash('sha256', $_SERVER['REMOTE_ADDR'] ?? '');
        $count = $db->prepare("SELECT COUNT(*) FROM qr_scans WHERE ipHash = :h AND createdAt > DATE_SUB(NOW(), INTERVAL 1 HOUR)");
        $count->execute([':h' => $ipHash]);
        if ((int)$count->fetchColumn() >= setting('qrPerFinderHour')) reply(429, ['message' => 'You have already sent several messages. Please wait a while before sending another.']);
        $count = $db->prepare("SELECT COUNT(*) FROM qr_scans WHERE petId = :p AND createdAt > DATE_SUB(NOW(), INTERVAL 1 HOUR)");
        $count->execute([':p' => $petId]);
        if ((int)$count->fetchColumn() >= setting('qrPerPetHour')) reply(429, ['message' => 'The owner has already received many messages about this pet. Please try again later.']);

        $db->prepare("INSERT INTO qr_scans (petId, ownerId, latitude, longitude, accuracy, message, finderName, finderPhone, ipHash)
                      VALUES (:p, :o, :lat, :lng, :acc, :m, :n, :ph, :h)")
           ->execute([':p' => $petId, ':o' => $pet['ownerId'], ':lat' => $lat, ':lng' => $lng, ':acc' => $acc,
                      ':m' => $message ?: null, ':n' => $name ?: null, ':ph' => $phone ?: null, ':h' => $ipHash]);
        $scanId = (int)$db->lastInsertId();

        // 1) Email the owner (works even when the tracker server is off)
        $base = rtrim(envValue('APP_URL') ?: 'http://localhost/pawsandpixels', '/');
        $body = "Hi {$pet['firstName']},\r\n\r\nSomeone scanned {$pet['name']}'s QR tag.\r\n\r\n"
              . ($hasLoc ? "Where they are: https://www.google.com/maps?q=$lat,$lng" . ($acc !== null ? " (within about {$acc} m)" : '') . "\r\n"
                         : "They didn't share a location.\r\n")
              . ($message !== '' ? "Their message: $message\r\n" : '')
              . ($name !== '' ? "Name: $name\r\n" : '')
              . ($phone !== '' ? "Phone: $phone\r\n" : '')
              . "\r\nOpen " . setting('siteName') . ": $base/index.php?pet={$pet['id']}\r\n";
        sendSiteMail($pet['email'], 'Someone found ' . $pet['name'], $body);

        // 2) Push notification, live pop-up and Admin log: done by server.js (it has the push keys and open pages)
        $ctx = stream_context_create(['http' => ['method' => 'POST', 'timeout' => 5, 'ignore_errors' => true]]);
        @file_get_contents("http://127.0.0.1:3002/qr-scan/$scanId", false, $ctx);

        reply(200, ['message' => "Thank you! {$pet['name']}'s owner has been notified."]);
    }

    if ($method === 'GET') {
        $uid = requireUserId($db);
        $s = $db->prepare("SELECT q.id, q.petId, p.name AS petName, q.latitude, q.longitude, q.accuracy, q.message,
                                  q.finderName, q.finderPhone, q.isRead, UNIX_TIMESTAMP(q.createdAt) AS at
                           FROM qr_scans q JOIN pets p ON p.id = q.petId
                           WHERE q.ownerId = :u AND q.createdAt > DATE_SUB(NOW(), INTERVAL " . (int)setting('qrBellDays') . " DAY)
                           ORDER BY q.createdAt DESC LIMIT " . (int)setting('qrBellMax'));
        $s->execute([':u' => $uid]);
        reply(200, ['data' => $s->fetchAll(PDO::FETCH_ASSOC)]);
    }

    if ($method === 'PATCH') {
        $uid  = requireUserId($db);
        $read = $_GET['read'] ?? '';
        if ($read === 'all') {
            $db->prepare("UPDATE qr_scans SET isRead = 1 WHERE ownerId = :u")->execute([':u' => $uid]);
        } else {
            $db->prepare("UPDATE qr_scans SET isRead = 1 WHERE id = :id AND ownerId = :u")->execute([':id' => (int)$read, ':u' => $uid]);
        }
        reply(200, ['message' => 'Marked as read']);
    }

    reply(405, ['message' => 'Method not allowed']);
} catch (PDOException $e) {
    error_log('qr-scan: ' . $e->getMessage());
    reply(500, ['message' => 'Could not save the message. Please try again.']);
}
