<?php
/**
 * Pets API Endpoint
 * Handles CRUD operations for pets
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

// Handle preflight OPTIONS request
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
  http_response_code(200);
  exit();
}

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth-helper.php';
require_once __DIR__ . '/qr-helper.php';
require_once __DIR__ . '/settings-helper.php';

// Initialize database connection
$database = new Database();
$db = $database->getConnection();

if (!$db) {
  http_response_code(500);
  echo json_encode([
    'status' => 500,
    'message' => 'Database connection failed'
  ]);
  exit();
}

// Every pets request belongs to the logged-in user
define('CURRENT_USER_ID', requireUserId($db));

$method = $_SERVER['REQUEST_METHOD'];
$requestUri = $_SERVER['REQUEST_URI'];

// Parse request URI to get pet ID if present
$uriParts = explode('/', trim(parse_url($requestUri, PHP_URL_PATH), '/'));
$petId = end($uriParts);
if (!is_numeric($petId)) {
  // Try to get from query string as fallback
  $petId = isset($_GET['id']) ? $_GET['id'] : null;
}

// Ensure petId is either a number or null
if ($petId !== null && !is_numeric($petId)) {
  $petId = null;
}

switch ($method) {
  case 'GET':
    if ($petId) {
      // Get single pet
      getPet($db, $petId);
    } else {
      // Get all pets
      getAllPets($db);
    }
    break;

  case 'POST':
    // Create new pet
    createPet($db);
    break;

  case 'PUT':
  case 'PATCH':
    // Update pet
    if ($petId) {
      updatePet($db, $petId);
    } else {
      http_response_code(400);
      echo json_encode([
        'status' => 400,
        'message' => 'Pet ID required for update'
      ]);
    }
    break;

  case 'DELETE':
    // Delete pet
    if ($petId) {
      deletePet($db, $petId);
    } else {
      http_response_code(400);
      echo json_encode([
        'status' => 400,
        'message' => 'Pet ID required for deletion'
      ]);
    }
    break;

  default:
    http_response_code(405);
    echo json_encode([
      'status' => 405,
      'message' => 'Method not allowed'
    ]);
    break;
}

/**
 * Get all pets
 */
function getAllPets($db) {
  try {
    $query = "SELECT * FROM pets WHERE isActive = 1 AND ownerId = :uid ORDER BY createdAt DESC";
    $stmt = $db->prepare($query);
    $stmt->execute([':uid' => CURRENT_USER_ID]);

    $pets = $stmt->fetchAll();

    http_response_code(200);
    echo json_encode([
      'status' => 200,
      'data' => $pets
    ]);
  } catch (PDOException $e) {
    error_log('pets: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode([
      'status' => 500,
      'message' => 'Failed to fetch pets'
    ]);
  }
}

/**
 * Get single pet by ID
 */
function getPet($db, $petId) {
  try {
    $query = "SELECT * FROM pets WHERE id = :petId AND isActive = 1 AND ownerId = :uid";
    $stmt = $db->prepare($query);
    $stmt->bindParam(':petId', $petId);
    $stmt->bindValue(':uid', CURRENT_USER_ID);
    $stmt->execute();

    $pet = $stmt->fetch();

    if ($pet) {
      http_response_code(200);
      echo json_encode([
        'status' => 200,
        'data' => $pet
      ]);
    } else {
      http_response_code(404);
      echo json_encode([
        'status' => 404,
        'message' => 'Pet not found'
      ]);
    }
  } catch (PDOException $e) {
    error_log('pets: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode([
      'status' => 500,
      'message' => 'Failed to fetch pet'
    ]);
  }
}

/**
 * Is this tracker ID already used by another pet?
 * If only a pet you deleted still holds it, that pet gives it up, so you can use the tracker again.
 * Someone else's deleted pet keeps it: a new owner of the ID could see where that pet has been.
 * (An admin can free it by deleting that pet permanently.)
 */
function trackerIdTaken($db, $trackerId, $exceptPetId = 0) {
  $stmt = $db->prepare("SELECT id, ownerId, isActive FROM pets WHERE trackerId = :trackerId AND id <> :except LIMIT 1");
  $stmt->execute([':trackerId' => $trackerId, ':except' => $exceptPetId]);
  $other = $stmt->fetch();
  if (!$other) return false;
  if ($other['isActive'] || (int)$other['ownerId'] !== CURRENT_USER_ID) return true;

  // trackerId must be filled in and unique, so the deleted pet gets a placeholder
  $db->prepare("UPDATE pets SET trackerId = CONCAT('deleted-', id) WHERE id = :id")->execute([':id' => $other['id']]);
  return false;
}

/**
 * Create new pet
 */
function createPet($db) {
  try {
    $data = json_decode(file_get_contents("php://input"), true);

    // Validate required fields
    $requiredFields = ['name', 'type', 'breed', 'trackerId', 'gender', 'dateOfBirth', 'color', 'weight', 'medicalNotes', 'imageUrl'];
    foreach ($requiredFields as $field) {
      if (!isset($data[$field]) || (is_string($data[$field]) && trim($data[$field]) === '')) {
        http_response_code(400);
        echo json_encode([
          'status' => 400,
          'message' => "Missing required field: $field"
        ]);
        return;
      }
    }

    // Validate type
    if (!in_array($data['type'], petTypeNames(), true)) {
      http_response_code(400);
      echo json_encode([
        'status' => 400,
        'message' => 'Invalid pet type. Choose one of: ' . implode(', ', petTypeNames()) . '.'
      ]);
      return;
    }

    // The pet belongs to whoever is logged in
    $ownerId = CURRENT_USER_ID;

    // Optional fields
    $breed          = isset($data['breed'])          ? $data['breed']          : null;
    $gender         = isset($data['gender'])         ? $data['gender']         : null;
    $dateOfBirth    = isset($data['dateOfBirth'])    ? $data['dateOfBirth']    : null;
    $color          = isset($data['color'])          ? $data['color']          : null;

    // Validate Date of Birth (cannot be in the future)
    if ($dateOfBirth && strtotime($dateOfBirth) > time()) {
      http_response_code(400);
      echo json_encode([
        'status' => 400,
        'message' => 'Date of birth cannot be in the future'
      ]);
      return;
    }
    $weight         = isset($data['weight'])         ? $data['weight']         : null;
    $medicalNotes   = isset($data['medicalNotes'])   ? $data['medicalNotes']   : null;
    $isMicrochipped = isset($data['isMicrochipped']) ? ($data['isMicrochipped'] ? 1 : 0) : 0;
    $microchipNumber= isset($data['microchipNumber'])? $data['microchipNumber']: null;
    $imageUrl       = isset($data['imageUrl'])       ? $data['imageUrl']       : null;

    // Check if tracker ID already exists
    if (trackerIdTaken($db, $data['trackerId'])) {
      http_response_code(400);
      echo json_encode([
        'status' => 400,
        'message' => 'Tracker ID already in use'
      ]);
      return;
    }

    // Insert pet with all fields
    $query = "INSERT INTO pets
              (name, type, breed, trackerId, ownerId, gender, dateOfBirth, color, weight, medicalNotes, isMicrochipped, microchipNumber, imageUrl)
              VALUES
              (:name, :type, :breed, :trackerId, :ownerId, :gender, :dateOfBirth, :color, :weight, :medicalNotes, :isMicrochipped, :microchipNumber, :imageUrl)";

    $stmt = $db->prepare($query);
    $stmt->bindParam(':name',          $data['name']);
    $stmt->bindParam(':type',          $data['type']);
    $stmt->bindParam(':breed',         $breed);
    $stmt->bindParam(':trackerId',     $data['trackerId']);
    $stmt->bindParam(':ownerId',       $ownerId);
    $stmt->bindParam(':gender',        $gender);
    $stmt->bindParam(':dateOfBirth',   $dateOfBirth);
    $stmt->bindParam(':color',         $color);
    $stmt->bindParam(':weight',        $weight);
    $stmt->bindParam(':medicalNotes',  $medicalNotes);
    $stmt->bindParam(':isMicrochipped',$isMicrochipped);
    $stmt->bindParam(':microchipNumber',$microchipNumber);
    $stmt->bindParam(':imageUrl',      $imageUrl);

    if ($stmt->execute()) {
      $petId = $db->lastInsertId();

      // Fetch the created pet
      $fetchQuery = "SELECT * FROM pets WHERE id = :petId";
      $fetchStmt = $db->prepare($fetchQuery);
      $fetchStmt->bindParam(':petId', $petId);
      $fetchStmt->execute();
      $pet = $fetchStmt->fetch();

      http_response_code(201);
      echo json_encode([
        'status' => 201,
        'message' => 'Pet created successfully',
        'data' => $pet
      ]);
    } else {
      http_response_code(500);
      echo json_encode([
        'status' => 500,
        'message' => 'Failed to create pet'
      ]);
    }
  } catch (PDOException $e) {
    error_log('pets: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode([
      'status' => 500,
      'message' => 'Database error'
    ]);
  }
}

/**
 * Update existing pet
 */
function updatePet($db, $petId) {
  try {
    $data = json_decode(file_get_contents("php://input"), true);

    // Check the pet exists and belongs to this user
    $checkQuery = "SELECT id FROM pets WHERE id = :petId AND ownerId = :uid";
    $checkStmt = $db->prepare($checkQuery);
    $checkStmt->bindParam(':petId', $petId);
    $checkStmt->bindValue(':uid', CURRENT_USER_ID);
    $checkStmt->execute();

    if (!$checkStmt->fetch()) {
      http_response_code(404);
      echo json_encode([
        'status' => 404,
        'message' => 'Pet not found'
      ]);
      return;
    }

    // Build update query dynamically based on provided fields
    $updates = [];
    $params = [':petId' => $petId];

    // showOwnerPhone: show the owner's phone number on this pet's public QR page (0/1)
    if (isset($data['showOwnerPhone'])) {
      ensureQrSchema($db);
      $data['showOwnerPhone'] = $data['showOwnerPhone'] ? 1 : 0;
    }

    // PHP turns false into empty text, which a strict database (the Droplet) refuses for this 0/1 column
    if (isset($data['isMicrochipped'])) $data['isMicrochipped'] = $data['isMicrochipped'] ? 1 : 0;

    $allowedFields = ['name', 'type', 'breed', 'trackerId', 'gender', 'dateOfBirth', 'color', 'weight', 'medicalNotes', 'isMicrochipped', 'microchipNumber', 'imageUrl', 'showOwnerPhone'];
    foreach ($allowedFields as $field) {
      if (isset($data[$field])) {
        // Validate required fields if provided
        if (in_array($field, ['name', 'type', 'breed', 'trackerId', 'gender', 'dateOfBirth', 'color', 'weight', 'medicalNotes', 'imageUrl'])) {
          if (is_string($data[$field]) && trim($data[$field]) === '') {
            http_response_code(400);
            echo json_encode([
              'status' => 400,
              'message' => "Field $field cannot be empty"
            ]);
            return;
          }
        }

        // Validate type
        if ($field === 'type' && !in_array($data[$field], petTypeNames(), true)) {
          http_response_code(400);
          echo json_encode([
            'status' => 400,
            'message' => 'Invalid pet type. Choose one of: ' . implode(', ', petTypeNames()) . '.'
          ]);
          return;
        }

        // Validate Date of Birth (cannot be in the future)
        if ($field === 'dateOfBirth' && $data[$field] && strtotime($data[$field]) > time()) {
          http_response_code(400);
          echo json_encode([
            'status' => 400,
            'message' => 'Date of birth cannot be in the future'
          ]);
          return;
        }
        if ($field === 'trackerId' && trackerIdTaken($db, $data[$field], $petId)) {
          http_response_code(400);
          echo json_encode([
            'status' => 400,
            'message' => 'Tracker ID already in use'
          ]);
          return;
        }
        $updates[] = "$field = :$field";
        $params[":$field"] = $data[$field];
      }
    }

    if (empty($updates)) {
      http_response_code(400);
      echo json_encode([
        'status' => 400,
        'message' => 'No fields to update'
      ]);
      return;
    }

    $query = "UPDATE pets SET " . implode(', ', $updates) . " WHERE id = :petId";
    $stmt = $db->prepare($query);

    foreach ($params as $key => $value) {
      $stmt->bindValue($key, $value);
    }

    if ($stmt->execute()) {
      // Fetch updated pet
      $fetchQuery = "SELECT * FROM pets WHERE id = :petId";
      $fetchStmt = $db->prepare($fetchQuery);
      $fetchStmt->bindParam(':petId', $petId);
      $fetchStmt->execute();
      $pet = $fetchStmt->fetch();

      http_response_code(200);
      echo json_encode([
        'status' => 200,
        'message' => 'Pet updated successfully',
        'data' => $pet
      ]);
    } else {
      http_response_code(500);
      echo json_encode([
        'status' => 500,
        'message' => 'Failed to update pet'
      ]);
    }
  } catch (PDOException $e) {
    error_log('pets: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode([
      'status' => 500,
      'message' => 'Database error'
    ]);
  }
}

/**
 * Delete pet (soft delete by setting isActive = 0)
 */
function deletePet($db, $petId) {
  try {
    $query = "UPDATE pets SET isActive = 0 WHERE id = :petId AND ownerId = :uid";
    $stmt = $db->prepare($query);
    $stmt->bindParam(':petId', $petId);
    $stmt->bindValue(':uid', CURRENT_USER_ID);

    if ($stmt->execute() && $stmt->rowCount() > 0) {
      http_response_code(200);
      echo json_encode([
        'status' => 200,
        'message' => 'Pet deleted successfully'
      ]);
    } else {
      http_response_code(404);
      echo json_encode([
        'status' => 404,
        'message' => 'Pet not found'
      ]);
    }
  } catch (PDOException $e) {
    error_log('pets: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode([
      'status' => 500,
      'message' => 'Database error'
    ]);
  }
}
