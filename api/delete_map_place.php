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

$data = json_decode(file_get_contents('php://input'), true);
$id = (int)($data['id'] ?? 0);

if($id <= 0){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Map place ID required.']);
  exit;
}

$stmt = $conn->prepare('DELETE FROM map_places WHERE id = ?');
$stmt->bind_param('i', $id);
$stmt->execute();
$deleted = $stmt->affected_rows;
$stmt->close();
$conn->close();

if($deleted < 1){
  http_response_code(404);
  echo json_encode(['success' => false, 'error' => 'Map place not found.']);
  exit;
}

echo json_encode(['success' => true, 'message' => 'Map place deleted.']);

?>
