<?php
/*
  GET api/get_conversations.php
  The signed-in user's conversations: the other person, their latest message
  and how many of their messages are unread, newest conversation first.

  Works per conversation, not per message: it first finds each conversation's
  latest message (highest id, since ids increase in send order), then reads
  only those rows. Uses the idx_msg_from_to / idx_msg_to_from / idx_msg_unread
  indexes (database/migrations/2026-11-01_message_indexes.sql).
*/
header('Content-Type: application/json');
require_once __DIR__ . '/../config/session.php';
require_once '../config/db.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}
$user_id = (int)$_SESSION['user_id'];

$sql = "
  SELECT
    c.other_id,
    u.full_name   AS other_name,
    m.body        AS last_message,
    m.sent_at     AS last_time,
    COALESCE(ur.unread, 0) AS unread_count
  FROM (
    SELECT other_id, MAX(last_id) AS last_id
    FROM (
      SELECT receiver_id AS other_id, MAX(id) AS last_id
        FROM messages WHERE sender_id = ?   GROUP BY receiver_id
      UNION ALL
      SELECT sender_id   AS other_id, MAX(id) AS last_id
        FROM messages WHERE receiver_id = ? GROUP BY sender_id
    ) both_sides
    GROUP BY other_id
  ) c
  JOIN messages m ON m.id = c.last_id
  JOIN users u    ON u.id = c.other_id
  LEFT JOIN (
    SELECT sender_id, COUNT(*) AS unread
    FROM messages
    WHERE receiver_id = ? AND is_read = 0
    GROUP BY sender_id
  ) ur ON ur.sender_id = c.other_id
  ORDER BY m.sent_at DESC, m.id DESC
";

$stmt = $conn->prepare($sql);
$stmt->bind_param('iii', $user_id, $user_id, $user_id);
$stmt->execute();
$result = $stmt->get_result();

$conversations = [];
while($row = $result->fetch_assoc()){
  $conversations[] = $row;
}

echo json_encode(['success' => true, 'conversations' => $conversations]);
$stmt->close();
$conn->close();
