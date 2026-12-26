<?php
/**
 * QR scan feature: shared database setup (used by api/qr-scan.php, api/pets.php and pet-info.php).
 * - qr_scans: what a finder sent from a pet's QR page (location and/or message)
 * - pets.showOwnerPhone: the owner's choice to show their phone number on that pet's QR page (off by default)
 */
function ensureQrSchema(PDO $db) {
    $db->exec("CREATE TABLE IF NOT EXISTS qr_scans (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        petId       INT NOT NULL,
        ownerId     INT NOT NULL,
        latitude    DECIMAL(10,8) NULL,
        longitude   DECIMAL(11,8) NULL,
        accuracy    INT NULL,
        message     VARCHAR(500) NULL,
        finderName  VARCHAR(80) NULL,
        finderPhone VARCHAR(30) NULL,
        ipHash      CHAR(64) NOT NULL,
        isRead      TINYINT NOT NULL DEFAULT 0,
        createdAt   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX (ownerId, createdAt),
        INDEX (ipHash, createdAt)
    )");
    if (!$db->query("SHOW COLUMNS FROM pets LIKE 'showOwnerPhone'")->fetch()) {
        $db->exec("ALTER TABLE pets ADD COLUMN showOwnerPhone TINYINT NOT NULL DEFAULT 0");
    }
}
