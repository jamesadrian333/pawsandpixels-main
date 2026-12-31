<?php
/**
 * Geofence API
 * All routes need a login and only touch the logged-in user's own zones.
 * GET    /api/geofence           → list your geofences (?petId= for one pet)
 * GET    /api/geofence/{id}      → one of your geofences
 * POST   /api/geofence           → create a geofence on one of your pets
 * PUT    /api/geofence/{id}      → edit one of your geofences (send only what changes; PATCH does the same)
 * DELETE /api/geofence/{id}      → delete one of your geofences (and its alerts)
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(200); exit; }

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth-helper.php';
require_once __DIR__ . '/settings-helper.php';

$db = (new Database())->getConnection();
if (!$db) {
    http_response_code(500);
    echo json_encode(['status' => 500, 'message' => 'Database connection failed']);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'];

// ── Resolve record ID from URL path or query string ─────────────────────────
// Handles both /api/geofence?id=5  and  /api/geofence/5
$id = isset($_GET['id']) && is_numeric($_GET['id']) ? (int)$_GET['id'] : null;

if (!$id) {
    // Try from URL path: /api/geofence/5
    $parts = explode('/', trim(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH), '/'));
    $last  = end($parts);
    if (is_numeric($last)) $id = (int)$last;
}

// ── Who is asking ────────────────────────────────────────────────────────────
// Every route needs a login (auth-helper.php). A zone belongs to a user when they
// created it (g.userId) or it is on one of their pets (p.ownerId).
const OWNS_ZONE = '(g.userId = :uid OR p.ownerId = :uid)';

// Most safe zones one user may have, across all their pets (geofence.php reads it from the list reply)
$maxZones = setting('maxZonesPerUser');

// ── ROUTES ────────────────────────────────────────────────────────────────────

// PATCH /api/geofence/alerts?read=<id>|all — mark the logged-in user's alert(s) as read
if ($method === 'PATCH' && isset($_GET['alerts'])) {
    $uid  = requireUserId($db);
    $read = $_GET['read'] ?? '';
    if ($read !== 'all' && !ctype_digit($read)) {
        http_response_code(400);
        echo json_encode(['status' => 400, 'message' => 'Use ?read=<alert id> or ?read=all']);
        exit;
    }
    try {
        $sql    = "UPDATE geofence_alerts SET isRead = 1 WHERE userId = :uid";
        $params = [':uid' => $uid];
        if ($read !== 'all') { $sql .= " AND id = :id"; $params[':id'] = (int)$read; }
        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        echo json_encode(['status' => 200, 'updated' => $stmt->rowCount()]);
    } catch (PDOException $e) {
        error_log('geofence: ' . $e->getMessage());
        http_response_code(500);
        echo json_encode(['status' => 500, 'message' => 'Database error. Please try again.']);
    }
    exit;
}

// GET /api/geofence/alerts — the logged-in user's alerts (?unreadOnly=true for unread only)
if ($method === 'GET' && isset($_GET['alerts'])) {
    $uid = requireUserId($db);
    try {
        $unreadOnly = ($_GET['unreadOnly'] ?? '') === 'true';
        $stmt = $db->prepare(
            "SELECT a.*, UNIX_TIMESTAMP(a.createdAt) AS at, g.name as geofenceName, p.name as petName
             FROM geofence_alerts a
             LEFT JOIN geofences g ON g.id = a.geofenceId
             LEFT JOIN pets p ON p.id = a.petId
             WHERE a.userId = :uid" . ($unreadOnly ? " AND a.isRead = 0" : "") . "
             ORDER BY a.createdAt DESC"
        );
        $stmt->execute([':uid' => $uid]);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) { $r['isRead'] = (bool)$r['isRead']; }

        http_response_code(200);
        echo json_encode(['status' => 200, 'data' => $rows]);
    } catch (PDOException $e) {
        error_log('geofence: ' . $e->getMessage());
        http_response_code(500);
        echo json_encode(['status' => 500, 'message' => 'Database error. Please try again.']);
    }
    exit;
}

// GET — list the logged-in user's geofences (optionally only one pet's: ?petId=)
if ($method === 'GET' && !$id) {
    $uid = requireUserId($db);
    try {
        $conditions = [OWNS_ZONE];
        $params     = [':uid' => $uid];

        if (isset($_GET['petId']) && is_numeric($_GET['petId'])) {
            $conditions[] = 'g.petId = :petId';
            $params[':petId'] = (int)$_GET['petId'];
        }

        $where = 'WHERE ' . implode(' AND ', $conditions);
        $stmt  = $db->prepare(
            "SELECT g.*, p.name as petName
             FROM geofences g
             LEFT JOIN pets p ON p.id = g.petId
             $where
             ORDER BY g.createdAt DESC"
        );
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        // Cast booleans and parse coordinates JSON
        foreach ($rows as &$r) {
            $r['isActive']     = (bool)$r['isActive'];
            $r['alertOnExit']  = (bool)$r['alertOnExit'];
            $r['alertOnEntry'] = (bool)$r['alertOnEntry'];
            if ($r['coordinates'] && is_string($r['coordinates'])) {
                $r['coordinates'] = json_decode($r['coordinates'], true);
            }
        }

        http_response_code(200);
        echo json_encode(['status' => 200, 'data' => $rows, 'limit' => $maxZones]);
    } catch (PDOException $e) {
        error_log('geofence: ' . $e->getMessage());
        http_response_code(500);
        echo json_encode(['status' => 500, 'message' => 'Database error. Please try again.']);
    }
    exit;
}

// GET — single geofence by id (only if it is yours; otherwise "not found")
if ($method === 'GET' && $id) {
    $uid = requireUserId($db);
    try {
        $stmt = $db->prepare("SELECT g.* FROM geofences g LEFT JOIN pets p ON p.id = g.petId
                              WHERE g.id = :id AND " . OWNS_ZONE . " LIMIT 1");
        $stmt->execute([':id' => $id, ':uid' => $uid]);
        $row = $stmt->fetch();
        if (!$row) {
            http_response_code(404);
            echo json_encode(['status' => 404, 'message' => 'Geofence not found']);
            exit;
        }
        $row['isActive']     = (bool)$row['isActive'];
        $row['alertOnExit']  = (bool)$row['alertOnExit'];
        $row['alertOnEntry'] = (bool)$row['alertOnEntry'];
        if ($row['coordinates'] && is_string($row['coordinates'])) {
            $row['coordinates'] = json_decode($row['coordinates'], true);
        }
        http_response_code(200);
        echo json_encode(['status' => 200, 'data' => $row]);
    } catch (PDOException $e) {
        error_log('geofence: ' . $e->getMessage());
        http_response_code(500);
        echo json_encode(['status' => 500, 'message' => 'Database error. Please try again.']);
    }
    exit;
}

// POST — create geofence
if ($method === 'POST') {
    try {
        $data = json_decode(file_get_contents('php://input'), true) ?: [];

        $name        = trim($data['name']   ?? '');
        $petId       = isset($data['petId']) ? (int)$data['petId'] : null;
        // Owner = the logged-in user only (a userId sent by the page is ignored)
        $userId      = requireUserId($db);
        $shape       = $data['shape']       ?? 'circle';
        $alertOnExit = !empty($data['alertOnExit'])  ? 1 : 0;
        $alertOnEntry= !empty($data['alertOnEntry']) ? 1 : 0;

        if (!$name || !$petId) {
            http_response_code(400);
            echo json_encode(['status' => 400, 'message' => 'name and petId are required']);
            exit;
        }

        // The pet must be one of yours
        $own = $db->prepare("SELECT id FROM pets WHERE id = :p AND ownerId = :u AND isActive = 1 LIMIT 1");
        $own->execute([':p' => $petId, ':u' => $userId]);
        if (!$own->fetch()) {
            http_response_code(403);
            echo json_encode(['status' => 403, 'message' => 'You can only add safe zones to your own pets.']);
            exit;
        }

        $count = $db->prepare("SELECT COUNT(*) FROM geofences g LEFT JOIN pets p ON p.id = g.petId WHERE " . OWNS_ZONE);
        $count->execute([':uid' => $userId]);
        if ((int)$count->fetchColumn() >= $maxZones) {
            http_response_code(409);
            echo json_encode(['status' => 409, 'message' => 'You can have up to ' . countText($maxZones, 'safe zone') . '. Delete one to add another.']);
            exit;
        }

        if ($shape === 'circle') {
            $centerLat   = $data['centerLat'] ?? null;
            $centerLng   = $data['centerLng'] ?? null;
            $radius      = isset($data['radius']) ? (int)$data['radius'] : null;
            $coordinates = null;
        } else {
            $centerLat   = null;
            $centerLng   = null;
            $radius      = null;
            $coordinates = isset($data['coordinates']) ? json_encode($data['coordinates']) : null;
        }

        $stmt = $db->prepare(
            "INSERT INTO geofences
             (name, petId, userId, shape, centerLat, centerLng, radius, coordinates, alertOnExit, alertOnEntry)
             VALUES (:name, :petId, :userId, :shape, :centerLat, :centerLng, :radius, :coordinates, :alertOnExit, :alertOnEntry)"
        );
        $stmt->execute([
            ':name'        => $name,
            ':petId'       => $petId,
            ':userId'      => $userId,
            ':shape'       => $shape,
            ':centerLat'   => $centerLat,
            ':centerLng'   => $centerLng,
            ':radius'      => $radius,
            ':coordinates' => $coordinates,
            ':alertOnExit' => $alertOnExit,
            ':alertOnEntry'=> $alertOnEntry,
        ]);

        $newId = $db->lastInsertId();
        http_response_code(201);
        echo json_encode(['status' => 201, 'message' => 'Geofence created', 'data' => ['id' => $newId]]);
    } catch (PDOException $e) {
        error_log('geofence: ' . $e->getMessage());
        http_response_code(500);
        echo json_encode(['status' => 500, 'message' => 'Database error. Please try again.']);
    }
    exit;
}

// PUT / PATCH — edit a geofence: name, isActive, alertOnExit, alertOnEntry and its area. Fields left out stay as they are.
if ($method === 'PUT' || $method === 'PATCH') {
    $uid = requireUserId($db);
    $bad = function ($message) {
        http_response_code(400);
        echo json_encode(['status' => 400, 'message' => $message]);
        exit;
    };
    if (!$id) $bad('Geofence ID required');
    $data = json_decode(file_get_contents('php://input'), true) ?: [];

    try {
        // Only your own zone (someone else's looks like "not found")
        $stmt = $db->prepare("SELECT g.* FROM geofences g LEFT JOIN pets p ON p.id = g.petId
                              WHERE g.id = :id AND " . OWNS_ZONE . " LIMIT 1");
        $stmt->execute([':id' => $id, ':uid' => $uid]);
        $zone = $stmt->fetch();
        if (!$zone) {
            http_response_code(404);
            echo json_encode(['status' => 404, 'message' => 'Geofence not found']);
            exit;
        }

        $set = [];
        if (isset($data['name'])) {
            $set['name'] = is_string($data['name']) ? trim($data['name']) : '';
            if ($set['name'] === '' || mb_strlen($set['name']) > 100) $bad('Enter a zone name (up to 100 characters).');
        }
        foreach (['isActive', 'alertOnExit', 'alertOnEntry'] as $f) {
            if (isset($data[$f])) $set[$f] = $data[$f] ? 1 : 0;
        }

        // The area is checked as a whole, so a zone can't end up half circle, half polygon
        if (array_intersect(['shape', 'centerLat', 'centerLng', 'radius', 'coordinates'], array_keys($data))) {
            $validPoint = function ($lat, $lng) {
                return is_numeric($lat) && is_numeric($lng) && abs($lat) <= 90 && abs($lng) <= 180;
            };
            $shape = $data['shape'] ?? $zone['shape'];
            if ($shape === 'circle') {
                $lat    = $data['centerLat'] ?? $zone['centerLat'];
                $lng    = $data['centerLng'] ?? $zone['centerLng'];
                $radius = $data['radius']    ?? $zone['radius'];
                if (!$validPoint($lat, $lng))                    $bad('The center of the circle is not valid.');
                if (!is_numeric($radius) || (int)$radius < 1)    $bad('The radius must be at least 1 meter.');
                $set += ['shape' => 'circle', 'centerLat' => $lat, 'centerLng' => $lng, 'radius' => (int)$radius, 'coordinates' => null];
            } elseif ($shape === 'polygon') {
                $points = $data['coordinates'] ?? json_decode((string)$zone['coordinates'], true);
                if (!is_array($points) || count($points) < 3)    $bad('A polygon needs at least 3 corners.');
                foreach ($points as $p) {
                    if (!is_array($p) || !$validPoint($p['lat'] ?? null, $p['lng'] ?? null)) $bad('A corner of the polygon is not valid.');
                }
                $set += ['shape' => 'polygon', 'centerLat' => null, 'centerLng' => null, 'radius' => null, 'coordinates' => json_encode(array_values($points))];
            } else {
                $bad('Shape must be circle or polygon.');
            }
        }
        if (!$set) $bad('No fields to update');

        // Column names come from the fixed list above, never from the request
        $columns = implode(', ', array_map(function ($c) { return "$c = :$c"; }, array_keys($set)));
        $db->prepare("UPDATE geofences SET $columns WHERE id = :id")->execute($set + ['id' => $id]);
        echo json_encode(['status' => 200, 'message' => 'Geofence updated']);
    } catch (PDOException $e) {
        error_log('geofence: ' . $e->getMessage());
        http_response_code(500);
        echo json_encode(['status' => 500, 'message' => 'Database error. Please try again.']);
    }
    exit;
}

// DELETE — remove geofence
if ($method === 'DELETE') {
    if (!$id) {
        http_response_code(400);
        echo json_encode(['status' => 400, 'message' => 'Geofence ID required']);
        exit;
    }
    $uid = requireUserId($db);
    try {
        // Only your own zone (someone else's looks like "not found")
        $chk = $db->prepare("SELECT g.id FROM geofences g LEFT JOIN pets p ON p.id = g.petId
                             WHERE g.id = :id AND " . OWNS_ZONE . " LIMIT 1");
        $chk->execute([':id' => $id, ':uid' => $uid]);
        if (!$chk->fetch()) {
            http_response_code(404);
            echo json_encode(['status' => 404, 'message' => 'Geofence not found']);
            exit;
        }

        // Alerts point at the zone (foreign key without cascade), so remove them first, all or nothing
        $db->beginTransaction();
        $db->prepare("DELETE FROM geofence_alerts WHERE geofenceId = :id")->execute([':id' => $id]);
        $db->prepare("DELETE FROM geofences WHERE id = :id")->execute([':id' => $id]);
        $db->commit();
        http_response_code(200);
        echo json_encode(['status' => 200, 'message' => 'Geofence deleted']);
    } catch (PDOException $e) {
        if ($db->inTransaction()) $db->rollBack();
        error_log('geofence: ' . $e->getMessage());
        http_response_code(500);
        echo json_encode(['status' => 500, 'message' => 'Database error. Please try again.']);
    }
    exit;
}

// Fallback
http_response_code(405);
echo json_encode(['status' => 405, 'message' => 'Method not allowed']);
