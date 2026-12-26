<?php
/**
 * User Authentication API
 * Handles user registration and login
 */

// Enable error reporting for debugging
error_reporting(E_ALL);
ini_set('display_errors', 0); // Don't display errors in output
ini_set('log_errors', 1);

// CORS headers
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Content-Type: application/json');

// Handle preflight requests
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// Include database configuration
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth-helper.php';
require_once __DIR__ . '/settings-helper.php';   // setting(), envValue(), sendSiteMail()

// Get request method and action
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';

// Initialize database connection
$database = new Database();
$db = $database->getConnection();

if (!$db) {
    http_response_code(500);
    echo json_encode([
        'status' => 500,
        'success' => false,
        'message' => 'Database connection failed'
    ]);
    exit();
}

// Route requests
switch ($action) {
    case 'register':
        if ($method === 'POST') {
            handleRegister($db);
        } else {
            methodNotAllowed();
        }
        break;

    case 'login':
        if ($method === 'POST') {
            handleLogin($db);
        } else {
            methodNotAllowed();
        }
        break;

    case 'logout':
        deleteSessionToken($db);
        echo json_encode(['status' => 200, 'success' => true, 'message' => 'Logged out']);
        break;

    case 'forgot':
        $method === 'POST' ? handleForgot($db) : methodNotAllowed();
        break;

    case 'reset':
        $method === 'POST' ? handleReset($db) : methodNotAllowed();
        break;

    case 'google':
        $method === 'POST' ? handleGoogle($db) : methodNotAllowed();
        break;

    case 'verify':
        $method === 'POST' ? handleVerify($db) : methodNotAllowed();
        break;

    case 'resend-verification':
        $method === 'POST' ? handleResendVerification($db) : methodNotAllowed();
        break;

    case 'profile':   // Manage Account page (login)
        if ($method === 'GET')     getProfile($db);
        elseif ($method === 'PUT') updateProfile($db);
        else methodNotAllowed();
        break;

    case 'change-password':
        $method === 'POST' ? changePassword($db) : methodNotAllowed();
        break;

    default:
        http_response_code(404);
        echo json_encode([
            'status' => 404,
            'success' => false,
            'message' => 'Invalid action. Use: register, login, logout, forgot, reset, google, verify, resend-verification'
        ]);
        break;
}

/**
 * Handle user registration
 */
function handleRegister($db) {
    try {
        // Get JSON input
        $input = json_decode(file_get_contents('php://input'), true);

        // Validate required fields
        $required = ['firstName', 'lastName', 'email', 'phone', 'password'];
        foreach ($required as $field) {
            if (!isset($input[$field]) || trim($input[$field]) === '') {
                http_response_code(400);
                echo json_encode([
                    'status' => 400,
                    'success' => false,
                    'message' => "Missing required field: {$field}"
                ]);
                return;
            }
        }

        $firstName = trim($input['firstName']);
        $lastName = trim($input['lastName']);
        $email = trim($input['email']);
        $password = $input['password'];
        $phone = trim($input['phone']);

        // Optional +, then 7 to 15 digits (spaces and dashes allowed), same rule as register.php
        $digits = strlen(preg_replace('/\D/', '', $phone));
        if (!preg_match('/^\+?[0-9 -]+$/', $phone) || $digits < 7 || $digits > 15) {
            jsonReply(400, 'Please enter a valid phone number.');
            return;
        }

        // Validate email format
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            http_response_code(400);
            echo json_encode([
                'status' => 400,
                'success' => false,
                'message' => 'Invalid email format'
            ]);
            return;
        }

        // The domain must be able to receive email (has a mail server, an MX record).
        // Catches made-up domains and typos like "gmial.com", which has a website but no mail server.
        $domain = substr(strrchr($email, '@'), 1);
        if (!checkdnsrr($domain, 'MX')) {
            jsonReply(400, "\"$domain\" can't receive email. Please check your email address for typos.");
            return;
        }

        // Validate password length
        if (strlen($password) < setting('userPasswordMin')) {
            http_response_code(400);
            echo json_encode([
                'status' => 400,
                'success' => false,
                'message' => 'Password must be at least ' . setting('userPasswordMin') . ' characters long'
            ]);
            return;
        }

        // Check if email already exists
        $checkQuery = "SELECT id FROM users WHERE email = :email";
        $checkStmt = $db->prepare($checkQuery);
        $checkStmt->bindParam(':email', $email);
        $checkStmt->execute();

        if ($checkStmt->rowCount() > 0) {
            http_response_code(409);
            echo json_encode([
                'status' => 409,
                'success' => false,
                'message' => 'Email already registered'
            ]);
            return;
        }

        ensureVerification($db);   // the new account starts unverified (emailVerifiedAt NULL)

        // Hash password
        $hashedPassword = password_hash($password, PASSWORD_BCRYPT);

        // Insert new user
        $insertQuery = "INSERT INTO users (firstName, lastName, email, phone, password, isActive, createdAt)
                       VALUES (:firstName, :lastName, :email, :phone, :password, 1, NOW())";
        $insertStmt = $db->prepare($insertQuery);
        $insertStmt->bindParam(':firstName', $firstName);
        $insertStmt->bindParam(':lastName', $lastName);
        $insertStmt->bindParam(':email', $email);
        $insertStmt->bindParam(':phone', $phone);
        $insertStmt->bindParam(':password', $hashedPassword);

        if ($insertStmt->execute()) {
            $userId = $db->lastInsertId();
            [$sent, $link] = sendVerificationEmail($db, $userId, $email, $firstName);

            http_response_code(201);
            echo json_encode(array_merge([
                'status' => 201,
                'success' => true,
                'message' => "Account created. We sent a verification link to $email. Open it to activate your account.",
                'data' => [
                    'userId' => $userId,
                    'email' => $email,
                    'firstName' => $firstName,
                    'lastName' => $lastName
                ]
            ], (!$sent && isLocalRequest()) ? ['devLink' => $link] : []));
        } else {
            throw new Exception('Failed to insert user');
        }

    } catch (Exception $e) {
        error_log("Registration error: " . $e->getMessage());
        http_response_code(500);
        echo json_encode([
            'status' => 500,
            'success' => false,
            'message' => 'Could not create the account. Please try again.'
        ]);
    }
}

/**
 * Counts this login try. Returns false when there were too many wrong ones.
 * Counted before the password check, so tries sent at the same time can't slip past the limit.
 */
function loginTryAllowed(PDO $db, $ip, $emailHash) {
    $db->exec("CREATE TABLE IF NOT EXISTS user_login_attempts (
        id        INT AUTO_INCREMENT PRIMARY KEY,
        ip        VARCHAR(45) NOT NULL,
        emailHash CHAR(64) NOT NULL,
        createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX (ip, createdAt)
    )");
    $db->exec("DELETE FROM user_login_attempts WHERE createdAt < NOW() - INTERVAL " . (int)setting('loginLockMinutes') . " MINUTE");
    $db->prepare("INSERT INTO user_login_attempts (ip, emailHash) VALUES (?, ?)")->execute([$ip, $emailHash]);
    $tryId = $db->lastInsertId();

    $count = $db->prepare("SELECT COUNT(*) AS byIp, COALESCE(SUM(emailHash = ?), 0) AS byEmail FROM user_login_attempts WHERE ip = ?");
    $count->execute([$emailHash, $ip]);
    $tries = $count->fetch(PDO::FETCH_ASSOC);
    if ($tries['byEmail'] <= setting('loginTriesPerEmail') && $tries['byIp'] <= setting('loginTriesPerIp')) return true;

    $db->prepare("DELETE FROM user_login_attempts WHERE id = ?")->execute([$tryId]);   // waiting must not extend the lock
    return false;
}

/**
 * Handle user login
 */
function handleLogin($db) {
    try {
        $input = json_decode(file_get_contents('php://input'), true);

        if (!isset($input['email']) || !isset($input['password'])) {
            http_response_code(400);
            echo json_encode([
                'status' => 400,
                'success' => false,
                'message' => 'Email and password are required'
            ]);
            return;
        }

        $email = trim($input['email']);
        $password = $input['password'];
        ensureVerification($db);

        $ip        = $_SERVER['REMOTE_ADDR'] ?? '';
        $emailHash = hash('sha256', strtolower($email));
        if (!loginTryAllowed($db, $ip, $emailHash)) {
            jsonReply(429, 'Too many wrong tries. Please wait ' . countText(setting('loginLockMinutes'), 'minute') . ', or use "Forgot password".');
            return;
        }

        // Fetch user by email
        $query = "SELECT id, firstName, lastName, email, phone, password, isActive, emailVerifiedAt FROM users WHERE email = :email LIMIT 1";
        $stmt = $db->prepare($query);
        $stmt->bindParam(':email', $email);
        $stmt->execute();
        $user = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$user || !password_verify($password, $user['password'])) {
            http_response_code(401);
            echo json_encode([
                'status' => 401,
                'success' => false,
                'message' => 'Invalid email or password'
            ]);
            return;
        }

        // Right password: forget the earlier wrong tries for this email
        $db->prepare("DELETE FROM user_login_attempts WHERE ip = ? AND emailHash = ?")->execute([$ip, $emailHash]);

        if (!$user['isActive']) {
            http_response_code(403);
            echo json_encode([
                'status' => 403,
                'success' => false,
                'message' => 'Your account is disabled. Please contact support.'
            ]);
            return;
        }

        // Checked after the password, so this can't be used to find out which emails have accounts
        if ($user['emailVerifiedAt'] === null) {
            jsonReply(403, 'Please verify your email first. Open the link we sent to ' . $user['email'] . ' (check Spam too).',
                      ['code' => 'unverified']);
            return;
        }

        // "Remember me" ticked: 30 days by default; not ticked: 1 day
        sendLoginSuccess($db, $user, setting(!empty($input['remember']) ? 'sessionDaysRemember' : 'sessionDaysShort'));

    } catch (Exception $e) {
        error_log('Login error: ' . $e->getMessage());
        http_response_code(500);
        echo json_encode([
            'status'  => 500,
            'success' => false,
            'message' => 'Could not log in right now. Please try again.'
        ]);
    }
}

/**
 * Create a login session (saved in the database, so the other APIs know who this is)
 * and send the reply the login page expects. Used by normal login and Google login.
 */
function sendLoginSuccess($db, $user, $days) {
    $token = createSessionToken($db, $user['id'], $days);

    $userData = [
        'id'        => $user['id'],
        'firstName' => $user['firstName'],
        'lastName'  => $user['lastName'],
        'email'     => $user['email'],
        'phone'     => $user['phone'],
    ];

    http_response_code(200);
    echo json_encode([
        'status'  => 200,
        'success' => true,
        'message' => 'Login successful',
        'data'    => [
            'token' => $token,
            'user'  => $userData
        ]
    ]);
}

function jsonReply($code, $message, $extra = []) {
    http_response_code($code);
    echo json_encode(array_merge(['status' => $code, 'success' => $code < 300, 'message' => $message], $extra));
}

// shortcut: when email isn't set up yet, links are shown only to someone using this PC itself.
// Tunnels (ngrok/Cloudflare) also arrive from 127.0.0.1 but add a forwarding header, so those
// are excluded.
function isLocalRequest() {
    return in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)
        && empty($_SERVER['HTTP_X_FORWARDED_FOR']) && empty($_SERVER['HTTP_CF_CONNECTING_IP'])
        && empty($_SERVER['HTTP_X_FORWARDED_HOST']);
}

// Email verification: users.emailVerifiedAt (NULL = not verified yet) + one-time links
function ensureVerification(PDO $db) {
    if (!$db->query("SHOW COLUMNS FROM users LIKE 'emailVerifiedAt'")->fetch()) {
        $db->exec("ALTER TABLE users ADD COLUMN emailVerifiedAt DATETIME NULL");
        // Accounts made before verification existed keep working
        $db->exec("UPDATE users SET emailVerifiedAt = createdAt");
    }
    $db->exec("CREATE TABLE IF NOT EXISTS email_verifications (
        id        INT AUTO_INCREMENT PRIMARY KEY,
        userId    INT NOT NULL,
        tokenHash CHAR(64) NOT NULL UNIQUE,
        expiresAt DATETIME NOT NULL,
        usedAt    DATETIME NULL,
        createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX (userId)
    )");
}

// Emails a one-time verification link; older unused links stop working. Returns [sent, link].
function sendVerificationEmail(PDO $db, $userId, $email, $firstName) {
    $db->prepare("UPDATE email_verifications SET usedAt = NOW() WHERE userId = :u AND usedAt IS NULL")
       ->execute([':u' => $userId]);
    $db->exec("DELETE FROM email_verifications WHERE expiresAt < NOW()");

    $token = bin2hex(random_bytes(32));
    $db->prepare("INSERT INTO email_verifications (userId, tokenHash, expiresAt)
                  VALUES (:u, :h, DATE_ADD(NOW(), INTERVAL " . (int)setting('verifyLinkHours') . " HOUR))")
       ->execute([':u' => $userId, ':h' => hash('sha256', $token)]);

    // Link built from APP_URL (never from the request's Host header, which an attacker controls)
    $base = rtrim(envValue('APP_URL') ?: 'http://localhost/pawsandpixels', '/');
    $link = "$base/verify-email.php?token=$token";
    $site = setting('siteName');
    $body = "Hi $firstName,\r\n\r\nWelcome to $site! Click the link below to verify your email address\r\n"
          . "and activate your account. It works once and expires in " . countText(setting('verifyLinkHours'), 'hour') . ".\r\n\r\n$link\r\n\r\n"
          . "If you didn't create this account, you can ignore this email.";
    return [sendSiteMail($email, "Verify your $site email", $body), $link];
}

/**
 * POST ?action=verify  { "token": "..." }
 * Marks the account's email as verified if the link is valid, unused and not expired.
 */
function handleVerify($db) {
    $input = json_decode(file_get_contents('php://input'), true);
    $token = $input['token'] ?? '';
    if (!preg_match('/^[a-f0-9]{64}$/', $token)) { jsonReply(400, 'This verification link is not valid.'); return; }

    try {
        ensureVerification($db);
        $stmt = $db->prepare("SELECT v.id, v.userId FROM email_verifications v
                              WHERE v.tokenHash = :h AND v.usedAt IS NULL AND v.expiresAt > NOW() LIMIT 1");
        $stmt->execute([':h' => hash('sha256', $token)]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) { jsonReply(400, 'This verification link has expired or was already used. Log in to get a new one.'); return; }

        $db->beginTransaction();
        $db->prepare("UPDATE users SET emailVerifiedAt = COALESCE(emailVerifiedAt, NOW()) WHERE id = :u")
           ->execute([':u' => $row['userId']]);
        $db->prepare("UPDATE email_verifications SET usedAt = NOW() WHERE id = :id")->execute([':id' => $row['id']]);
        $db->commit();

        jsonReply(200, 'Your email is verified. You can now log in.');
    } catch (Exception $e) {
        if ($db->inTransaction()) $db->rollBack();
        error_log('Verify email error: ' . $e->getMessage());
        jsonReply(500, 'Could not verify the email. Please try again.');
    }
}

/**
 * POST ?action=resend-verification  { "email": "..." }
 * Sends a new verification link to an unverified account. Always gives the same answer,
 * so nobody can use this to find out which emails have accounts.
 */
function handleResendVerification($db) {
    $input = json_decode(file_get_contents('php://input'), true);
    $email = trim($input['email'] ?? '');
    $generic = 'If that account still needs verifying, a new link has been sent. Check your inbox and Spam.';
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) { jsonReply(400, 'Please enter a valid email address.'); return; }

    try {
        ensureVerification($db);
        $stmt = $db->prepare("SELECT id, firstName FROM users WHERE email = :e AND isActive = 1 AND emailVerifiedAt IS NULL LIMIT 1");
        $stmt->execute([':e' => $email]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$user) { jsonReply(200, $generic); return; }

        // At most one email per account in this time, so the button can't be used to flood someone's inbox
        $recent = $db->prepare("SELECT 1 FROM email_verifications WHERE userId = :u AND createdAt > DATE_SUB(NOW(), INTERVAL " . (int)setting('resendWaitSeconds') . " SECOND) LIMIT 1");
        $recent->execute([':u' => $user['id']]);
        if ($recent->fetch()) { jsonReply(200, $generic); return; }

        [$sent, $link] = sendVerificationEmail($db, $user['id'], $email, $user['firstName']);
        jsonReply(200, $generic, (!$sent && isLocalRequest()) ? ['devLink' => $link] : []);
    } catch (Exception $e) {
        error_log('Resend verification error: ' . $e->getMessage());
        jsonReply(500, 'Could not send the email. Please try again.');
    }
}

function ensureResetTable(PDO $db) {
    // No foreign key on purpose: deleting a user only needs this table cleaned first, not a cascade
    $db->exec("CREATE TABLE IF NOT EXISTS password_resets (
        id        INT AUTO_INCREMENT PRIMARY KEY,
        userId    INT NOT NULL,
        tokenHash CHAR(64) NOT NULL UNIQUE,
        expiresAt DATETIME NOT NULL,
        usedAt    DATETIME NULL,
        createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX (userId)
    )");
}

/**
 * POST ?action=forgot  { "email": "..." }
 * Emails a one-time reset link. Always gives the same answer,
 * so nobody can use this to find out which emails have accounts.
 */
function handleForgot($db) {
    $input = json_decode(file_get_contents('php://input'), true);
    $email = trim($input['email'] ?? '');
    $generic = 'If that email has an account, a reset link has been sent. Check your inbox.';
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) { jsonReply(400, 'Please enter a valid email address.'); return; }

    try {
        $stmt = $db->prepare("SELECT id, firstName FROM users WHERE email = :e AND isActive = 1 LIMIT 1");
        $stmt->execute([':e' => $email]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$user) { jsonReply(200, $generic); return; }

        ensureResetTable($db);
        // Only the newest link works: cancel older unused ones, and tidy expired rows
        $db->prepare("UPDATE password_resets SET usedAt = NOW() WHERE userId = :u AND usedAt IS NULL")
           ->execute([':u' => $user['id']]);
        $db->exec("DELETE FROM password_resets WHERE expiresAt < NOW()");

        $token = bin2hex(random_bytes(32));
        $db->prepare("INSERT INTO password_resets (userId, tokenHash, expiresAt)
                      VALUES (:u, :h, DATE_ADD(NOW(), INTERVAL " . (int)setting('resetLinkMinutes') . " MINUTE))")
           ->execute([':u' => $user['id'], ':h' => hash('sha256', $token)]);

        // Link built from APP_URL (never from the request's Host header, which an attacker controls)
        $base = rtrim(envValue('APP_URL') ?: 'http://localhost/pawsandpixels', '/');
        $link = "$base/forgot-password.php?token=$token";

        $site = setting('siteName');
        $body = "Hi {$user['firstName']},\r\n\r\nClick the link below to set a new password for $site.\r\n"
              . "It works once and expires in " . countText(setting('resetLinkMinutes'), 'minute') . ".\r\n\r\n$link\r\n\r\n"
              . "If you didn't ask for this, you can ignore this email.";
        $sent = sendSiteMail($email, "Reset your $site password", $body);
        jsonReply(200, $generic, (!$sent && isLocalRequest()) ? ['devLink' => $link] : []);
    } catch (Exception $e) {
        error_log('Forgot password error: ' . $e->getMessage());
        jsonReply(500, 'Could not start the password reset. Please try again.');
    }
}

/**
 * POST ?action=reset  { "token": "...", "password": "..." }
 * Sets a new password if the link is valid, unused and not expired,
 * then logs the user out everywhere.
 */
function handleReset($db) {
    $input    = json_decode(file_get_contents('php://input'), true);
    $token    = $input['token'] ?? '';
    $password = $input['password'] ?? '';
    if (!preg_match('/^[a-f0-9]{64}$/', $token)) { jsonReply(400, 'This reset link is not valid.'); return; }
    if (strlen($password) < setting('userPasswordMin')) { jsonReply(400, 'Password must be at least ' . setting('userPasswordMin') . ' characters.'); return; }

    try {
        ensureResetTable($db);
        $stmt = $db->prepare("SELECT r.id, r.userId FROM password_resets r
                              JOIN users u ON u.id = r.userId AND u.isActive = 1
                              WHERE r.tokenHash = :h AND r.usedAt IS NULL AND r.expiresAt > NOW() LIMIT 1");
        $stmt->execute([':h' => hash('sha256', $token)]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) { jsonReply(400, 'This reset link has expired or was already used. Please request a new one.'); return; }

        ensureSessionTable($db);   // before the transaction: CREATE TABLE would commit it early in MySQL
        ensureVerification($db);
        $db->beginTransaction();
        // Opening the emailed link proves the user owns the email, so it also counts as verified
        $db->prepare("UPDATE users SET password = :p, emailVerifiedAt = COALESCE(emailVerifiedAt, NOW()) WHERE id = :u")
           ->execute([':p' => password_hash($password, PASSWORD_BCRYPT), ':u' => $row['userId']]);
        $db->prepare("UPDATE password_resets SET usedAt = NOW() WHERE id = :id")->execute([':id' => $row['id']]);
        $db->prepare("DELETE FROM session_tokens WHERE userId = :u")->execute([':u' => $row['userId']]);
        $db->commit();

        jsonReply(200, 'Your password has been changed. You can now log in.');
    } catch (Exception $e) {
        if ($db->inTransaction()) $db->rollBack();
        error_log('Reset password error: ' . $e->getMessage());
        jsonReply(500, 'Could not change the password. Please try again.');
    }
}

/**
 * POST ?action=google  { "credential": "<Google ID token>" }
 * Checks the token with Google, then logs in the matching user
 * (or creates an account for a new Google email).
 */
function handleGoogle($db) {
    $clientId = envValue('GOOGLE_CLIENT_ID');
    if ($clientId === '') { jsonReply(503, 'Google sign-in is not set up yet.'); return; }

    $input      = json_decode(file_get_contents('php://input'), true);
    $credential = $input['credential'] ?? '';
    if ($credential === '') { jsonReply(400, 'Missing Google credential.'); return; }

    // Google checks the token's signature and expiry for us and returns its contents
    $ctx  = stream_context_create(['http' => ['timeout' => 10, 'ignore_errors' => true]]);
    $raw  = @file_get_contents('https://oauth2.googleapis.com/tokeninfo?id_token=' . urlencode($credential), false, $ctx);
    if ($raw === false) { jsonReply(502, 'Could not reach Google. Check the internet connection.'); return; }
    $info = json_decode($raw, true) ?: [];

    $issuerOk   = in_array($info['iss'] ?? '', ['accounts.google.com', 'https://accounts.google.com'], true);
    $verifiedOk = ($info['email_verified'] ?? '') === 'true' || ($info['email_verified'] ?? false) === true; // Google sends the string "true"
    if (isset($info['error']) || ($info['aud'] ?? '') !== $clientId || !$issuerOk || !$verifiedOk || empty($info['email'])) {
        jsonReply(401, 'Google sign-in failed. Please try again.');
        return;
    }

    try {
        ensureVerification($db);
        $stmt = $db->prepare("SELECT id, firstName, lastName, email, phone, isActive FROM users WHERE email = :e LIMIT 1");
        $stmt->execute([':e' => $info['email']]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($user) {
            // Google has already verified this email
            $db->prepare("UPDATE users SET emailVerifiedAt = COALESCE(emailVerifiedAt, NOW()) WHERE id = :u")
               ->execute([':u' => $user['id']]);
        } else {
            // New account; random password so it can only be used with Google (or after "Forgot password")
            $db->prepare("INSERT INTO users (firstName, lastName, email, phone, password, isActive, createdAt, emailVerifiedAt)
                          VALUES (:f, :l, :e, NULL, :p, 1, NOW(), NOW())")
               ->execute([
                   ':f' => $info['given_name'] ?? ($info['name'] ?? 'Google'),
                   ':l' => $info['family_name'] ?? '',
                   ':e' => $info['email'],
                   ':p' => password_hash(bin2hex(random_bytes(32)), PASSWORD_BCRYPT),
               ]);
            $stmt->execute([':e' => $info['email']]);
            $user = $stmt->fetch(PDO::FETCH_ASSOC);
        }

        if (!$user['isActive']) { jsonReply(403, 'Your account is disabled. Please contact support.'); return; }
        sendLoginSuccess($db, $user, setting('sessionDaysRemember'));
    } catch (Exception $e) {
        error_log('Google login error: ' . $e->getMessage());
        jsonReply(500, 'Google sign-in failed. Please try again.');
    }
}

/**
 * GET ?action=profile: the logged-in user's details for the Manage Account page
 */
function getProfile($db) {
    $uid = requireUserId($db);
    $stmt = $db->prepare("SELECT id, firstName, lastName, email, phone, createdAt FROM users WHERE id = :u");
    $stmt->execute([':u' => $uid]);
    jsonReply(200, 'OK', ['data' => $stmt->fetch(PDO::FETCH_ASSOC)]);
}

/**
 * PUT ?action=profile  { "firstName", "lastName", "phone" }
 * Same rules as sign-up. Email isn't changed here (that would need verifying the new address).
 */
function updateProfile($db) {
    $uid   = requireUserId($db);
    $input = json_decode(file_get_contents('php://input'), true) ?: [];
    $first = trim($input['firstName'] ?? '');
    $last  = trim($input['lastName'] ?? '');
    $phone = trim($input['phone'] ?? '');

    if ($first === '' || $last === '')                 { jsonReply(400, 'Please enter your first and last name.'); return; }
    if (mb_strlen($first) > 100 || mb_strlen($last) > 100) { jsonReply(400, 'Names must be under 100 characters.'); return; }
    $digits = strlen(preg_replace('/\D/', '', $phone));
    if (!preg_match('/^\+?[0-9 -]+$/', $phone) || $digits < 7 || $digits > 15) {
        jsonReply(400, 'Please enter a valid phone number, e.g. +63 912 345 6789.'); return;
    }

    $db->prepare("UPDATE users SET firstName = :f, lastName = :l, phone = :p WHERE id = :u")
       ->execute([':f' => $first, ':l' => $last, ':p' => $phone, ':u' => $uid]);
    $stmt = $db->prepare("SELECT id, firstName, lastName, email, phone FROM users WHERE id = :u");
    $stmt->execute([':u' => $uid]);
    jsonReply(200, 'Your details have been saved.', ['data' => $stmt->fetch(PDO::FETCH_ASSOC)]);
}

/**
 * POST ?action=change-password  { "currentPassword", "newPassword" }
 * Needs the current password. Signs out every other device; this one stays logged in.
 */
function changePassword($db) {
    $uid   = requireUserId($db);
    $input = json_decode(file_get_contents('php://input'), true) ?: [];
    $current = $input['currentPassword'] ?? '';
    $new     = $input['newPassword'] ?? '';
    if (strlen($new) < setting('userPasswordMin')) { jsonReply(400, 'The new password must be at least ' . setting('userPasswordMin') . ' characters.'); return; }
    if ($new === $current) { jsonReply(400, 'The new password must be different from the current one.'); return; }

    $stmt = $db->prepare("SELECT password FROM users WHERE id = :u");
    $stmt->execute([':u' => $uid]);
    if (!password_verify($current, $stmt->fetchColumn())) { jsonReply(400, 'Your current password is not correct.'); return; }

    $db->beginTransaction();
    $db->prepare("UPDATE users SET password = :p WHERE id = :u")
       ->execute([':p' => password_hash($new, PASSWORD_BCRYPT), ':u' => $uid]);
    $db->prepare("DELETE FROM session_tokens WHERE userId = :u AND token <> :t")
       ->execute([':u' => $uid, ':t' => bearerToken()]);
    $db->commit();
    jsonReply(200, 'Your password has been changed. Other devices have been signed out.');
}

/**
 * Method not allowed response
 */
function methodNotAllowed() {
    http_response_code(405);
    echo json_encode([
        'status' => 405,
        'success' => false,
        'message' => 'Method not allowed'
    ]);
}
