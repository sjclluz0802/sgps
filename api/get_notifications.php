<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';

if($_SERVER['REQUEST_METHOD'] !== 'GET'){
  http_response_code(405);
  echo json_encode([
    'success' => false,
    'error' => 'Method not allowed.'
  ]);
  exit;
}

require_once __DIR__ . '/../config/db.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode([
    'success' => false,
    'error' => 'Not logged in.'
  ]);
  exit;
}

$userId = (int)$_SESSION['user_id'];
$notifications = [];

$stmt = $conn->prepare(''
  . 'SELECT id, title, message, type, target_page, related_id, is_read, created_at '
  . 'FROM notifications '
  . 'WHERE user_id = ? '
  . 'ORDER BY created_at DESC, id DESC '
  . 'LIMIT 30'
);
$stmt->bind_param('i', $userId);
$stmt->execute();
$result = $stmt->get_result();

while($row = $result->fetch_assoc()){
  $row['id'] = (int)$row['id'];
  $row['related_id'] = $row['related_id'] !== null
    ? (int)$row['related_id']
    : null;
  $row['is_read'] = (bool)$row['is_read'];
  $notifications[] = $row;
}
$stmt->close();

$stmt = $conn->prepare('SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND is_read = 0');
$stmt->bind_param('i', $userId);
$stmt->execute();
$unreadCount = (int)($stmt->get_result()->fetch_assoc()['total'] ?? 0);
$stmt->close();

$conn->close();

echo json_encode([
  'success' => true,
  'unread_count' => $unreadCount,
  'notifications' => $notifications
]);

?>
