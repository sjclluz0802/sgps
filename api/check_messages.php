<?php
/*
  GET api/check_messages.php
  A tiny "anything new?" check for the page's polling. Returns the newest
  message id involving the signed-in user and their unread total. The page
  reloads the conversation list (and fetches new chat messages) only when
  one of these changes. Both values come straight from indexes.
*/
header('Content-Type: application/json');
header('Cache-Control: no-store');
require_once __DIR__ . '/../config/session.php';
require_once '../config/db.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}
$user_id = (int)$_SESSION['user_id'];

$stmt = $conn->prepare("
  SELECT
    GREATEST(
      COALESCE((SELECT MAX(id) FROM messages WHERE sender_id = ?), 0),
      COALESCE((SELECT MAX(id) FROM messages WHERE receiver_id = ?), 0)
    ) AS last_id,
    (SELECT COUNT(*) FROM messages WHERE receiver_id = ? AND is_read = 0) AS unread
");
$stmt->bind_param('iii', $user_id, $user_id, $user_id);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();

echo json_encode([
  'success' => true,
  'last_id' => (int)$row['last_id'],
  'unread'  => (int)$row['unread'],
]);
$conn->close();
