<?php
/**
 * Adds an admin account, or sets a new password if the email already has one (forgotten password).
 * Command line only:  php scripts/add-admin.php
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../api/admin-helper.php';
require_once __DIR__ . '/../api/settings-helper.php';

function ask($label, $hidden = false) {
    echo $label;
    $hide = $hidden && PHP_OS_FAMILY !== 'Windows' && stream_isatty(STDIN);
    if ($hide) shell_exec('stty -echo');
    $value = trim((string)fgets(STDIN));
    if ($hide) { shell_exec('stty echo'); echo "\n"; }
    return $value;
}

$db = (new Database())->getConnection();
if (!$db) { echo "Could not connect to the database. Is MySQL running?\n"; exit(1); }
ensureAdminSchema($db);

$name  = ask('Admin name: ');
$email = strtolower(ask('Admin email: '));
if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) { echo "Enter a name and a valid email.\n"; exit(1); }

$min = setting('adminPasswordMin');
$pw = ask("Password (at least $min characters): ", true);
if (strlen($pw) < $min) { echo "The password must be at least $min characters.\n"; exit(1); }
if ($pw !== ask('Repeat password: ', true)) { echo "The passwords do not match.\n"; exit(1); }

$db->prepare("INSERT INTO admins (name, email, password) VALUES (?, ?, ?)
              ON DUPLICATE KEY UPDATE name = VALUES(name), password = VALUES(password)")
   ->execute([$name, $email, password_hash($pw, PASSWORD_BCRYPT)]);
// Signs this admin out everywhere, in case the old password was known to someone else
$db->prepare("DELETE s FROM admin_sessions s JOIN admins a ON a.id = s.adminId WHERE a.email = ?")->execute([$email]);
echo "Saved. $email can now log in to the admin panel.\n";
