<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';

if($_SERVER['REQUEST_METHOD'] !== 'POST'){
  http_response_code(405);
  echo json_encode(['success' => false, 'error' => 'Method not allowed.']);
  exit;
}

require_once '../config/db.php';

if(empty($_SESSION['user_id']) || ($_SESSION['role'] ?? '') !== 'admin'){
  http_response_code(403);
  echo json_encode(['success' => false, 'error' => 'Admin access required.']);
  exit;
}

/*
  Rough bounding box around Savannah Green Plains (with a small margin).
  The browser also checks the exact subdivision boundary from map.osm.
*/
const SGPS_MIN_LAT = 15.140;
const SGPS_MAX_LAT = 15.158;
const SGPS_MIN_LNG = 120.543;
const SGPS_MAX_LNG = 120.562;

$data = json_decode(file_get_contents('php://input'), true);

if(!is_array($data)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid request data.']);
  exit;
}

$id = (int)($data['id'] ?? 0);
$name = preg_replace('/\s+/', ' ', trim((string)($data['name'] ?? '')));
$category = strtolower(trim((string)($data['category'] ?? 'landmark')));
$latitude = filter_var($data['latitude'] ?? null, FILTER_VALIDATE_FLOAT);
$longitude = filter_var($data['longitude'] ?? null, FILTER_VALIDATE_FLOAT);
$isActive = !array_key_exists('is_active', $data) || !empty($data['is_active']) ? 1 : 0;

$nameLength = function_exists('mb_strlen') ? mb_strlen($name) : strlen($name);

if($nameLength < 2 || $nameLength > 100){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Place name must be 2 to 100 characters.']);
  exit;
}

if(!in_array($category, ['gate', 'facility', 'block', 'landmark'], true)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid place category.']);
  exit;
}

if(
  $latitude === false || $longitude === false ||
  $latitude < SGPS_MIN_LAT || $latitude > SGPS_MAX_LAT ||
  $longitude < SGPS_MIN_LNG || $longitude > SGPS_MAX_LNG
){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Pick a location inside Savannah Green Plains Subdivision.']);
  exit;
}

$adminId = (int)$_SESSION['user_id'];

/* Prevent two active places with the same name. */
$stmt = $conn->prepare('SELECT id FROM map_places WHERE LOWER(name) = LOWER(?) AND id <> ? LIMIT 1');
$stmt->bind_param('si', $name, $id);
$stmt->execute();
$duplicate = $stmt->get_result()->fetch_assoc();
$stmt->close();

if($duplicate){
  http_response_code(409);
  echo json_encode(['success' => false, 'error' => 'A map place with that name already exists.']);
  $conn->close();
  exit;
}

if($id > 0){
  $stmt = $conn->prepare('
    UPDATE map_places
    SET name = ?, category = ?, latitude = ?, longitude = ?, is_active = ?
    WHERE id = ?
  ');
  $stmt->bind_param('ssddii', $name, $category, $latitude, $longitude, $isActive, $id);
  $ok = $stmt->execute();
  $affected = $stmt->affected_rows;
  $stmt->close();

  if(!$ok){
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Unable to update the map place.']);
    $conn->close();
    exit;
  }

  if($affected === 0){
    $check = $conn->prepare('SELECT id FROM map_places WHERE id = ? LIMIT 1');
    $check->bind_param('i', $id);
    $check->execute();
    $exists = $check->get_result()->fetch_assoc();
    $check->close();

    if(!$exists){
      http_response_code(404);
      echo json_encode(['success' => false, 'error' => 'Map place not found.']);
      $conn->close();
      exit;
    }
  }

  echo json_encode(['success' => true, 'message' => 'Map place updated.', 'id' => $id]);
  $conn->close();
  exit;
}

$stmt = $conn->prepare('
  INSERT INTO map_places (name, category, latitude, longitude, is_active, created_by)
  VALUES (?, ?, ?, ?, ?, ?)
');
$stmt->bind_param('ssddii', $name, $category, $latitude, $longitude, $isActive, $adminId);

if(!$stmt->execute()){
  $stmt->close();
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Unable to save the map place.']);
  $conn->close();
  exit;
}

$newId = (int)$stmt->insert_id;
$stmt->close();

echo json_encode(['success' => true, 'message' => 'Map place added.', 'id' => $newId]);

$conn->close();

?>
