<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';
require_once '../config/db.php';

if(empty($_SESSION['user_id']) || ($_SESSION['role'] ?? '') !== 'admin'){
  http_response_code(403);
  echo json_encode(['success' => false, 'error' => 'Admin access required.']);
  exit;
}

$lot_id = isset($_GET['lot_id']) ? (int)$_GET['lot_id'] : 0;

if($lot_id <= 0){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid lot record.']);
  exit;
}

$stmt = $conn->prepare("
  SELECT
    lh.id,
    lh.change_type,
    lh.notes,
    lh.effective_date,
    lh.changed_at,
    COALESCE(u.full_name, 'System') AS changed_by_name
  FROM lot_history lh
  LEFT JOIN users u ON lh.changed_by = u.id
  WHERE lh.lot_id = ?
  ORDER BY COALESCE(lh.effective_date, DATE(lh.changed_at)) DESC, lh.changed_at DESC, lh.id DESC
");
$stmt->bind_param('i', $lot_id);
$stmt->execute();
$result = $stmt->get_result();

$history = [];
while($row = $result->fetch_assoc()) $history[] = $row;

$stmt->close();
$conn->close();

echo json_encode(['success' => true, 'history' => $history]);
?>
