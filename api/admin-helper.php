<?php
/**
 * Admin accounts: shared database setup (used by api/admin.php and scripts/add-admin.php).
 * - admins:               one account per admin (bcrypt password)
 * - admin_sessions:       one row per login, so admins don't sign each other out (only a hash of the token is saved)
 * - admin_login_attempts: failed logins, for the try limit
 * - admin_activity:       who did what; keeps the admin's name even if the account is removed
 */
function ensureAdminSchema(PDO $db) {
    $db->exec("CREATE TABLE IF NOT EXISTS admins (
        id        INT AUTO_INCREMENT PRIMARY KEY,
        name      VARCHAR(100) NOT NULL,
        email     VARCHAR(190) NOT NULL UNIQUE,
        password  VARCHAR(255) NOT NULL,
        createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) DEFAULT CHARSET=utf8mb4");
    $db->exec("CREATE TABLE IF NOT EXISTS admin_sessions (
        tokenHash CHAR(64) PRIMARY KEY,
        adminId   INT NOT NULL,
        expiresAt DATETIME NOT NULL
    )");
    $db->exec("CREATE TABLE IF NOT EXISTS admin_login_attempts (
        id        INT AUTO_INCREMENT PRIMARY KEY,
        ip        VARCHAR(45) NOT NULL,
        createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX (ip, createdAt)
    )");
    $db->exec("CREATE TABLE IF NOT EXISTS admin_activity (
        id        INT AUTO_INCREMENT PRIMARY KEY,
        adminId   INT NOT NULL,
        adminName VARCHAR(100) NOT NULL,
        action    VARCHAR(40) NOT NULL,
        detail    VARCHAR(255) NULL,
        createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX (createdAt)
    ) DEFAULT CHARSET=utf8mb4");
}
