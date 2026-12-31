<?php
/**
 * Vaccination records API (logged-in owner only)
 * GET    /api/vaccinations.php?petId=5   → that pet's vaccinations
 * GET    /api/vaccinations.php?dueSoon=1 → your pets' vaccinations due today or within your reminder days
 * POST   /api/vaccinations.php           → add one { petId, name, dateGiven, nextDue? }
 * PATCH  /api/vaccinations.php?id=12     → edit one { name?, dateGiven?, nextDue? }; fields left out stay as they are (nextDue empty = none)
 * DELETE /api/vaccinations.php?id=12     → delete one
 * Dates are YYYY-MM-DD. The table is created automatically on first use.
 */
header('Content-Type: application/json');

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth-helper.php';
require_once __DIR__ . '/settings-helper.php';

$db = (new Database())->getConnection();
if (!$db) {
    http_response_code(500);
    echo json_encode(['status' => 500, 'message' => 'Database connection failed']);
    exit;
}

$uid    = requireUserId($db);   // replies 401 and stops if not logged in
$method = $_SERVER['REQUEST_METHOD'];

function reply($code, $body) {
    http_response_code($code);
    echo json_encode(array_merge(['status' => $code], $body));
    exit;
}

// No foreign key on purpose: deleting a pet elsewhere must not fail because of its records
$db->exec("CREATE TABLE IF NOT EXISTS pet_vaccinations (
    id        INT AUTO_INCREMENT PRIMARY KEY,
    petId     INT NOT NULL,
    name      VARCHAR(120) NOT NULL,
    dateGiven DATE NOT NULL,
    nextDue   DATE NULL,
    createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (petId)
)");

function ownsPet($db, $petId, $uid) {
    $s = $db->prepare("SELECT id FROM pets WHERE id = :p AND ownerId = :u AND isActive = 1 LIMIT 1");
    $s->execute([':p' => $petId, ':u' => $uid]);
    return (bool)$s->fetch();
}

function validDate($d) {
    $dt = DateTime::createFromFormat('Y-m-d', (string)$d);
    return $dt && $dt->format('Y-m-d') === $d;
}

try {
    if ($method === 'GET' && isset($_GET['dueSoon'])) {
        // The owner's own choice (Account page), otherwise the site's number
        $prefs = userPreferences($db, $uid);
        if (!$prefs['vaccineReminders']) reply(200, ['data' => []]);
        $days  = (int)($prefs['vaccineReminderDays'] ?? setting('vaccineReminderDays'));
        // Days counted by MySQL (follows this PC's clock); PHP here is set to Europe/Berlin
        // at: when the reminder started ($days before the due date, or when a later record was added); the bell sorts by it
        $s = $db->prepare("SELECT v.id, v.petId, p.name AS petName, v.name, v.nextDue,
                                  DATEDIFF(v.nextDue, CURDATE()) AS daysLeft,
                                  UNIX_TIMESTAMP(GREATEST(v.createdAt, DATE_SUB(v.nextDue, INTERVAL $days DAY))) AS at
                           FROM pet_vaccinations v JOIN pets p ON p.id = v.petId
                           WHERE p.ownerId = :u AND p.isActive = 1
                             AND v.nextDue BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL $days DAY)
                           ORDER BY v.nextDue ASC");
        $s->execute([':u' => $uid]);
        reply(200, ['data' => $s->fetchAll(PDO::FETCH_ASSOC)]);
    }

    if ($method === 'GET') {
        $petId = (int)($_GET['petId'] ?? 0);
        if (!$petId || !ownsPet($db, $petId, $uid)) reply(404, ['message' => 'Pet not found']);
        $s = $db->prepare("SELECT id, petId, name, dateGiven, nextDue, createdAt FROM pet_vaccinations
                           WHERE petId = :p ORDER BY nextDue IS NULL, nextDue ASC, dateGiven DESC");
        $s->execute([':p' => $petId]);
        reply(200, ['data' => $s->fetchAll(PDO::FETCH_ASSOC)]);
    }

    if ($method === 'POST') {
        $in        = json_decode(file_get_contents('php://input'), true) ?: [];
        $petId     = (int)($in['petId'] ?? 0);
        $name      = trim($in['name'] ?? '');
        $dateGiven = $in['dateGiven'] ?? '';
        $nextDue   = ($in['nextDue'] ?? '') === '' ? null : $in['nextDue'];

        if ($name === '' || mb_strlen($name) > 120)  reply(400, ['message' => 'Enter the vaccine name (up to 120 characters).']);
        if (!validDate($dateGiven))                  reply(400, ['message' => 'Enter a valid "Date given".']);
        // "Today" from MySQL (follows this PC's clock); PHP here is set to Europe/Berlin, a day behind in the morning
        $today = $db->query("SELECT CURDATE()")->fetchColumn();
        if ($dateGiven > $today)                     reply(400, ['message' => '"Date given" cannot be in the future.']);
        if ($nextDue !== null && !validDate($nextDue)) reply(400, ['message' => 'Enter a valid "Next due" date.']);
        if ($nextDue !== null && $nextDue <= $dateGiven) reply(400, ['message' => '"Next due" must be after "Date given".']);
        if (!$petId || !ownsPet($db, $petId, $uid))  reply(404, ['message' => 'Pet not found']);

        $s = $db->prepare("INSERT INTO pet_vaccinations (petId, name, dateGiven, nextDue) VALUES (:p, :n, :g, :d)");
        $s->execute([':p' => $petId, ':n' => $name, ':g' => $dateGiven, ':d' => $nextDue]);
        reply(201, ['message' => 'Vaccination added', 'data' => ['id' => (int)$db->lastInsertId()]]);
    }

    if ($method === 'PATCH') {
        $id      = (int)($_GET['id'] ?? 0);
        $in      = json_decode(file_get_contents('php://input'), true) ?: [];

        // Only a record on one of your own pets (someone else's looks like "not found")
        $s = $db->prepare("SELECT v.name, v.dateGiven, v.nextDue FROM pet_vaccinations v JOIN pets p ON p.id = v.petId
                           WHERE v.id = :id AND p.ownerId = :u");
        $s->execute([':id' => $id, ':u' => $uid]);
        $old = $s->fetch(PDO::FETCH_ASSOC);
        if (!$old) reply(404, ['message' => 'Vaccination record not found']);
        if (!array_intersect(['name', 'dateGiven', 'nextDue'], array_keys($in))) reply(400, ['message' => 'No fields to update']);

        $name      = trim($in['name'] ?? $old['name']);
        $dateGiven = $in['dateGiven'] ?? $old['dateGiven'];
        $nextDue   = array_key_exists('nextDue', $in) ? $in['nextDue'] : $old['nextDue'];
        if ($nextDue === '') $nextDue = null;
        if ($name === '' || mb_strlen($name) > 120)    reply(400, ['message' => 'Enter the vaccine name (up to 120 characters).']);
        if (!validDate($dateGiven))                    reply(400, ['message' => 'Enter a valid "Date given".']);
        if ($dateGiven > $db->query("SELECT CURDATE()")->fetchColumn()) reply(400, ['message' => '"Date given" cannot be in the future.']);
        if ($nextDue !== null && !validDate($nextDue)) reply(400, ['message' => 'Enter a valid "Next due" date.']);
        if ($nextDue !== null && $nextDue <= $dateGiven) reply(400, ['message' => '"Next due" must be after "Date given".']);

        $s = $db->prepare("UPDATE pet_vaccinations SET name = :n, dateGiven = :g, nextDue = :d WHERE id = :id");
        $s->execute([':n' => $name, ':g' => $dateGiven, ':d' => $nextDue, ':id' => $id]);
        reply(200, ['message' => 'Vaccination updated']);
    }

    if ($method === 'DELETE') {
        $id = (int)($_GET['id'] ?? 0);
        // Only a record on one of your own pets (someone else's looks like "not found")
        $s = $db->prepare("DELETE v FROM pet_vaccinations v JOIN pets p ON p.id = v.petId
                           WHERE v.id = :id AND p.ownerId = :u");
        $s->execute([':id' => $id, ':u' => $uid]);
        if ($s->rowCount() === 0) reply(404, ['message' => 'Vaccination record not found']);
        reply(200, ['message' => 'Vaccination deleted']);
    }

    reply(405, ['message' => 'Method not allowed']);
} catch (PDOException $e) {
    error_log('vaccinations: ' . $e->getMessage());
    reply(500, ['message' => 'Database error']);
}
