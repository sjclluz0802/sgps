<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}

require_once '../config/db.php';

/*
  Named map destinations (gates, facilities, blocks, landmarks).
  Residents receive active places only. Administrators can request
  every place, including hidden ones, with ?all=1.
  Places never contain homeowner names or individual lot locations.
*/
$isAdmin = ($_SESSION['role'] ?? '') === 'admin';
$includeHidden = $isAdmin && (($_GET['all'] ?? '') === '1');

$sql = '
  SELECT id, name, category, latitude, longitude, is_active, updated_at
  FROM map_places
' . ($includeHidden ? '' : ' WHERE is_active = 1 ') . '
  ORDER BY FIELD(category, "gate", "facility", "landmark", "block"), name ASC
';

$result = $conn->query($sql);

if(!$result){
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Unable to load map places.']);
  $conn->close();
  exit;
}

$places = [];

while($row = $result->fetch_assoc()){
  $places[] = [
    'id' => (int)$row['id'],
    'name' => $row['name'],
    'category' => $row['category'],
    'latitude' => (float)$row['latitude'],
    'longitude' => (float)$row['longitude'],
    'is_active' => (int)$row['is_active'] === 1,
    'updated_at' => $row['updated_at']
  ];
}

echo json_encode([
  'success' => true,
  'places' => $places
]);

$conn->close();

?>
