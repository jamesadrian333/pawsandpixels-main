<?php
require_once __DIR__ . '/../../shared/lib/asset.php';
/**
 * Public Pet Information Page
 * Accessible via QR code scan
 */

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../api/qr-helper.php';
require_once __DIR__ . '/../../../api/settings-helper.php';

$petId = isset($_GET['id']) ? $_GET['id'] : null;

if (!$petId) {
    die("Pet ID is required.");
}

$database = new Database();
$db = $database->getConnection();

ensureQrSchema($db);
// The owner's phone is only shown when they turned on showOwnerPhone for this pet (My Pets)
$query = "SELECT p.*, u.phone AS ownerPhone FROM pets p JOIN users u ON u.id = p.ownerId
          WHERE p.id = :petId AND p.isActive = 1";
$stmt = $db->prepare($query);
$stmt->bindParam(':petId', $petId);
$stmt->execute();
$pet = $stmt->fetch(PDO::FETCH_ASSOC);

if (!$pet) {
    $error = "Pet not found or is no longer active.";
}

// Days counted by MySQL (follows this PC's clock); PHP here is set to Europe/Berlin
$vaccinations = [];
if ($pet) {
    try {
        $stmt = $db->prepare("SELECT name, dateGiven, nextDue, DATEDIFF(nextDue, CURDATE()) AS daysLeft
                              FROM pet_vaccinations WHERE petId = :petId
                              ORDER BY nextDue IS NULL, nextDue ASC, dateGiven DESC");
        $stmt->execute([':petId' => $pet['id']]);
        $vaccinations = $stmt->fetchAll(PDO::FETCH_ASSOC);
    } catch (PDOException $e) {
        // The table is created on first use by api/vaccinations.php, so it may not exist yet
        error_log('pet-info vaccinations: ' . $e->getMessage());
    }
}
$ownerPhone = ($pet && $pet['showOwnerPhone'] && $pet['ownerPhone']) ? $pet['ownerPhone'] : '';

// Everything shown here is typed in by users, and this page is public
function e($value) {
    return htmlspecialchars((string)$value, ENT_QUOTES, 'UTF-8');
}

function calculateAge($dateOfBirth) {
    if (!$dateOfBirth) return 'Unknown';
    $dob = new DateTime($dateOfBirth);
    $now = new DateTime();
    $diff = $now->diff($dob);

    if ($diff->y > 0) return $diff->y . ($diff->y === 1 ? ' year old' : ' years old');
    if ($diff->m > 0) return $diff->m . ($diff->m === 1 ? ' month old' : ' months old');
    return 'Less than a month old';
}

// Same rules as the Vaccination Records tab in My Pets
function vaccineStatus($vaccine) {
    if ($vaccine['nextDue'] === null) return ['ok', 'Up to Date'];
    if ((int)$vaccine['daysLeft'] < 0) return ['over', 'Overdue'];
    if ((int)$vaccine['daysLeft'] <= setting('vaccineDueSoonDays')) return ['soon', 'Due Soon'];
    return ['ok', 'Up to Date'];
}

function formatDay($date) {
    return date('M j, Y', strtotime($date));
}
?>
<!DOCTYPE html>
<html lang="en" data-bs-theme="dark">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <base href="/pawsandpixels/">
    <?php require_once __DIR__ . '/../../shared/config/config.php'; ?>
    <title><?php echo $pet ? e($pet['name']) . "'s Profile" : "Pet Not Found"; ?> - <?php echo settingHtml('siteName'); ?></title>
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.0/font/bootstrap-icons.css">
    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
    <link rel="stylesheet" href="<?php echo asset('src/shared/ui/theme.css'); ?>">
    <link rel="stylesheet" href="<?php echo asset('src/pages/pet-info/ui/pet-info.css'); ?>">
</head>
<body>

<div class="profile">
    <div class="brand"><i class="paw" aria-hidden="true"></i> <?php echo settingHtml('siteName'); ?></div>

    <?php if (isset($error)): ?>
        <div class="hero tag-hang">
            <div class="pet-avatar"><i class="bi bi-question-lg" aria-hidden="true"></i></div>
            <h1 class="pet-name">Pet not found</h1>
            <p class="pet-sub"><?php echo e($error); ?></p>
        </div>
    <?php else: ?>
        <div class="hero tag-hang">
            <?php if ($pet['imageUrl']): ?>
                <img src="<?php echo e($pet['imageUrl']); ?>" class="pet-avatar" alt="<?php echo e($pet['name']); ?>">
            <?php else: ?>
                <div class="pet-avatar"><?php echo e(petTypeIcon($pet['type'])); ?></div>
            <?php endif; ?>
            <h1 class="pet-name"><?php echo e($pet['name']); ?></h1>
            <p class="pet-sub"><?php echo e($pet['type']); ?>, <?php echo e(calculateAge($pet['dateOfBirth'])); ?></p>
        </div>

        <section class="section">
            <h2 class="section-title">Details</h2>
            <dl class="facts">
                <div><dt>Breed</dt><dd><?php echo e($pet['breed'] ?: 'Not specified'); ?></dd></div>
                <div><dt>Gender</dt><dd><?php echo e($pet['gender'] ?: 'Not specified'); ?></dd></div>
                <div><dt>Color</dt><dd><?php echo e($pet['color'] ?: 'Not specified'); ?></dd></div>
                <div><dt>Weight</dt><dd><?php echo $pet['weight'] ? e($pet['weight']) . ' kg' : 'Not specified'; ?></dd></div>
            </dl>
        </section>

        <section class="section">
            <h2 class="section-title">
                Vaccinations
                <span class="count"><?php echo count($vaccinations); ?></span>
            </h2>
            <?php if (!$vaccinations): ?>
                <p class="empty">No vaccinations recorded yet.</p>
            <?php endif; ?>
            <?php foreach ($vaccinations as $vaccine): ?>
                <?php [$statusClass, $statusLabel] = vaccineStatus($vaccine); ?>
                <div class="vaccine">
                    <div class="vaccine-head">
                        <span class="vaccine-name"><?php echo e($vaccine['name']); ?></span>
                        <span class="chip <?php echo $statusClass; ?>"><?php echo $statusLabel; ?></span>
                    </div>
                    <div class="vaccine-dates">
                        <span><i class="bi bi-calendar-check"></i>Given: <?php echo e(formatDay($vaccine['dateGiven'])); ?></span>
                        <span><i class="bi bi-clock"></i>Next due: <?php echo $vaccine['nextDue'] ? e(formatDay($vaccine['nextDue'])) : '—'; ?></span>
                    </div>
                </div>
            <?php endforeach; ?>
        </section>

        <?php if ($pet['medicalNotes']): ?>
        <section class="section">
            <h2 class="section-title">Medical notes</h2>
            <p class="notes"><?php echo nl2br(e($pet['medicalNotes'])); ?></p>
        </section>
        <?php endif; ?>

        <section class="section found" id="found">
            <h2 class="section-title">Found <?php echo e($pet['name']); ?>?</h2>
            <p class="found-hint">Let the owner know where <?php echo e($pet['name']); ?> is. Nothing is sent until you tap <strong>Send to owner</strong>.</p>

            <button type="button" class="btn-loc" id="loc-btn"><i class="bi bi-crosshair"></i> Share my location</button>
            <div class="loc-status" id="loc-status" role="status"></div>
            <button type="button" class="link-btn" id="pick-btn">Or pick the spot on a map</button>
            <div class="finder-map d-none" id="finder-map"></div>

            <label class="field-label" for="f-msg">Message to the owner</label>
            <textarea class="field" id="f-msg" rows="3" maxlength="<?php echo setting('qrMessageMax'); ?>"
                      placeholder="e.g. I found <?php echo e($pet['name']); ?> near the 7-Eleven on Main St. I'll keep them with me."></textarea>
            <div class="two">
                <div>
                    <label class="field-label" for="f-name">Your name <span>(optional)</span></label>
                    <input class="field" id="f-name" maxlength="80" autocomplete="name">
                </div>
                <div>
                    <label class="field-label" for="f-phone">Your phone <span>(optional)</span></label>
                    <input class="field" id="f-phone" type="tel" maxlength="30" autocomplete="tel" placeholder="+63 9…">
                </div>
            </div>

            <button type="button" class="btn-send" id="send-btn"><i class="bi bi-send-fill"></i> Send to owner</button>
            <div class="send-result" id="send-result" role="status"></div>

            <?php if ($ownerPhone): ?>
            <div class="contact">
                <a class="btn-contact" href="tel:<?php echo e(preg_replace('/[^0-9+]/', '', $ownerPhone)); ?>"><i class="bi bi-telephone-fill"></i> Call owner</a>
                <a class="btn-contact" id="sms-btn" href="#"><i class="bi bi-chat-dots-fill"></i> Text owner</a>
            </div>
            <?php endif; ?>
        </section>

        <p class="found-note">Thank you for helping <?php echo e($pet['name']); ?> get home.</p>
        <div class="footer">&copy; <?php echo date('Y'); ?> <?php echo settingHtml('siteName'); ?>. <?php echo settingHtml('tagline'); ?></div>
    <?php endif; ?>
</div>

<?php if ($pet): ?>
<script>
  // Values only PHP knows, used by pet-info.js
  const PET_ID = <?php echo (int)$pet['id']; ?>;
  const PET_NAME = <?php echo json_encode($pet['name']); ?>;
  const OWNER_PHONE = <?php echo json_encode(preg_replace('/[^0-9+]/', '', $ownerPhone)); ?>;
</script>
<script src="<?php echo asset('src/pages/pet-info/model/pet-info.js'); ?>"></script>
<?php endif; ?>

</body>
</html>
