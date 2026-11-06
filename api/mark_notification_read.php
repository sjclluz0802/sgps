<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';

if($_SERVER['REQUEST_METHOD'] !== 'POST'){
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
$data = json_decode(file_get_contents('php://input'), true);

if(!is_array($data)){
  http_response_code(400);
  echo json_encode([
    'success' => false,
    'error' => 'Invalid request data.'
  ]);
  exit;
}

$markAll = !empty($data['all']);
$notificationId = (int)($data['id'] ?? 0);

if($markAll){
  $stmt = $conn->prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0');
  $stmt->bind_param('i', $userId);
} elseif($notificationId > 0){
  $stmt = $conn->prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?');
  $stmt->bind_param('ii', $notificationId, $userId);
} else {
  http_response_code(400);
  echo json_encode([
    'success' => false,
    'error' => 'Notification ID is required.'
  ]);
  $conn->close();
  exit;
}

if(!$stmt->execute()){
  $stmt->close();
  http_response_code(500);
  echo json_encode([
    'success' => false,
    'error' => 'Unable to update notification.'
  ]);
  $conn->close();
  exit;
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
  'unread_count' => $unreadCount
]);

?>
