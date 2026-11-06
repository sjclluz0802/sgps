<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';
require_once '../config/db.php';

if(empty($_SESSION['user_id']) || ($_SESSION['role'] ?? '') !== 'admin'){
  http_response_code(403);
  echo json_encode(['success' => false, 'error' => 'Admin access required.']);
  exit;
}

$result = $conn->query("
  SELECT
    l.id,
    l.block,
    l.lot_number,
    COALESCE(NULLIF(TRIM(l.owner_name), ''), '') AS owner_name,
    l.type,
    l.status,
    l.record_origin,
    l.historical_since,
    l.historical_note,
    l.updated_at
  FROM lots l
  ORDER BY l.block, l.lot_number
");

if(!$result){
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Failed to load lot records.']);
  exit;
}

$lots = [];
while($row = $result->fetch_assoc()) $lots[] = $row;

echo json_encode(['success' => true, 'lots' => $lots]);
$conn->close();
?>
