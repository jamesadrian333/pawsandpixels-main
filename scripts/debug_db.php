<?php
require_once __DIR__ . '/../config/database.php';

$database = new Database();
$db = $database->getConnection();

if (!$db) {
    die("Database connection failed");
}

$query = "SELECT id, name, type, trackerId, isActive FROM pets";
$stmt = $db->prepare($query);
$stmt->execute();

$pets = $stmt->fetchAll(PDO::FETCH_ASSOC);

echo "--- PETS IN DATABASE ---\n";
foreach ($pets as $pet) {
    printf("ID: %d | Name: %-10s | Type: %-10s | TrackerID: %-15s | Active: %d\n", 
           $pet['id'], $pet['name'], $pet['type'], $pet['trackerId'], $pet['isActive']);
}
echo "------------------------\n";
?>
