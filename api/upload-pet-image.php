<?php
/**
 * Upload a pet photo.
 *   POST multipart/form-data with field "image" (login needed: Authorization: Bearer <token>)
 *   -> { status: 200, data: { imageUrl: "/pawsandpixels/uploads/pets/pet_xxx.jpg" } }
 * The returned imageUrl is then saved on the pet through api/pets.php.
 */
header('Content-Type: application/json');

function fail($code, $msg) {
    http_response_code($code);
    echo json_encode(['status' => $code, 'message' => $msg]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail(405, 'Use POST');

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth-helper.php';
require_once __DIR__ . '/settings-helper.php';
$db = (new Database())->getConnection();
if (!$db) fail(500, 'Database connection failed');
requireUserId($db);   // replies 401 and stops if not logged in

if (empty($_FILES['image'])) fail(400, 'No image received. The file may be larger than the server allows.');

$file = $_FILES['image'];
if ($file['error'] !== UPLOAD_ERR_OK) {
    $tooBig = in_array($file['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE]);
    fail(400, $tooBig ? 'Image is too large.' : 'Upload failed (error ' . $file['error'] . ').');
}
if ($file['size'] > setting('photoMaxMb') * 1024 * 1024) fail(400, 'Image is too large (max ' . setting('photoMaxMb') . ' MB).');

// Check it really is an image, and pick the extension from its real type
$info = @getimagesize($file['tmp_name']);
$allowed = [IMAGETYPE_JPEG => 'jpg', IMAGETYPE_PNG => 'png', IMAGETYPE_GIF => 'gif', IMAGETYPE_WEBP => 'webp'];
if (!$info || !isset($allowed[$info[2]])) fail(400, 'Please choose a JPG, PNG, GIF or WebP image.');
$ext = $allowed[$info[2]];

$dir = dirname(__DIR__) . '/uploads/pets';
if (!is_dir($dir) && !mkdir($dir, 0775, true)) fail(500, 'Could not create the uploads folder.');

$name = 'pet_' . date('Ymd_His') . '_' . bin2hex(random_bytes(4)) . '.' . $ext;
if (!move_uploaded_file($file['tmp_name'], "$dir/$name")) fail(500, 'Could not save the image.');

// Web path of the site root, e.g. "/pawsandpixels" (works even if the folder is renamed)
$base = rtrim(str_replace('\\', '/', dirname(dirname($_SERVER['SCRIPT_NAME']))), '/');
echo json_encode(['status' => 200, 'data' => ['imageUrl' => "$base/uploads/pets/$name"]]);
