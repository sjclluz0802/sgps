<?php

header('Content-Type: application/json');
require_once __DIR__ . '/../config/session.php';
require_once '../config/db.php';

if(empty($_SESSION['user_id']) || ($_SESSION['role'] ?? '') !== 'admin'){
  http_response_code(empty($_SESSION['user_id']) ? 401 : 403);
  echo json_encode([
    'success' => false,
    'error' => empty($_SESSION['user_id']) ? 'Not logged in.' : 'Admin access required.'
  ]);
  exit;
}

$result = $conn->query('SELECT id, full_name, email, block, lot, contact_number, role, status, created_at FROM users WHERE role != "admin" AND status <> "deleted" ORDER BY created_at DESC');

if(!$result){
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Failed to load residents.']);
  exit;
}

$residents = [];
while($row = $result->fetch_assoc()) $residents[] = $row;

echo json_encode(['success' => true, 'residents' => $residents]);
$conn->close();

?>
