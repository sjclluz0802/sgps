<?php
/*
  GET api/get_messages.php?other_id=5                 latest 200 messages
  GET api/get_messages.php?other_id=5&before_id=900   the 200 before message 900 ("Show earlier messages")
  GET api/get_messages.php?other_id=5&after_id=950    only messages newer than 950 (live updates)

  Returns messages oldest-first, plus has_more = true when older messages exist.
  Messages from the other person are marked as read.
*/
header('Content-Type: application/json');
require_once __DIR__ . '/../config/session.php';
require_once '../config/db.php';

const SGPS_MESSAGE_PAGE = 200;

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}

$user_id   = (int)$_SESSION['user_id'];
$other_id  = (int)($_GET['other_id'] ?? 0);
$before_id = max(0, (int)($_GET['before_id'] ?? 0));
$after_id  = max(0, (int)($_GET['after_id'] ?? 0));

if(!$other_id){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Recipient is required.']);
  exit;
}
if($other_id === $user_id){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid conversation.']);
  exit;
}

/* Mark the other person's unread messages as read (only rows that change). */
$stmt = $conn->prepare('UPDATE messages SET is_read = 1 WHERE sender_id = ? AND receiver_id = ? AND is_read = 0');
$stmt->bind_param('ii', $other_id, $user_id);
$stmt->execute();
$stmt->close();

/* Both directions of the conversation, each read through its own index. */
$pair = '((m.sender_id = ? AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = ?))';

if($after_id > 0){
  /* new messages since the last one shown */
  $stmt = $conn->prepare("
    SELECT m.id, m.sender_id, m.body, m.is_read, m.sent_at, u.full_name AS sender_name
    FROM messages m JOIN users u ON u.id = m.sender_id
    WHERE $pair AND m.id > ?
    ORDER BY m.id ASC
    LIMIT 500
  ");
  $stmt->bind_param('iiiii', $user_id, $other_id, $other_id, $user_id, $after_id);
  $stmt->execute();
  $messages = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
  $stmt->close();
  echo json_encode(['success' => true, 'messages' => $messages, 'has_more' => null]);
  $conn->close();
  exit;
}

/* latest page, or the page before a given message; one extra row tells us if more exist */
$limit = SGPS_MESSAGE_PAGE + 1;
$beforeSql = $before_id > 0 ? 'AND m.id < ?' : '';
$stmt = $conn->prepare("
  SELECT m.id, m.sender_id, m.body, m.is_read, m.sent_at, u.full_name AS sender_name
  FROM messages m JOIN users u ON u.id = m.sender_id
  WHERE $pair $beforeSql
  ORDER BY m.id DESC
  LIMIT $limit
");
if($before_id > 0){
  $stmt->bind_param('iiiii', $user_id, $other_id, $other_id, $user_id, $before_id);
} else {
  $stmt->bind_param('iiii', $user_id, $other_id, $other_id, $user_id);
}
$stmt->execute();
$rows = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
$stmt->close();

$has_more = count($rows) > SGPS_MESSAGE_PAGE;
if($has_more) array_pop($rows);
$messages = array_reverse($rows);

echo json_encode(['success' => true, 'messages' => $messages, 'has_more' => $has_more]);
$conn->close();
