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


require_once '../config/db.php';
require_once __DIR__ . '/../config/notifications.php';


if(empty($_SESSION['user_id'])){

  http_response_code(401);

  echo json_encode([
    'success' => false,
    'error' => 'Not logged in.'
  ]);

  exit;
}


$sender_id =
  (int)$_SESSION['user_id'];


$data = json_decode(
  file_get_contents('php://input'),
  true
);


$receiver_id =
  (int)($data['receiver_id'] ?? 0);

$body =
  trim($data['body'] ?? '');


if(
  !$receiver_id ||
  !$body
){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' =>
      'Recipient and message are required.'
  ]);

  exit;
}


/* Prevent messaging yourself */

if($receiver_id === $sender_id){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' =>
      'You cannot send a message to yourself.'
  ]);

  exit;
}


/* Check receiver */

$stmt = $conn->prepare("
  SELECT
    id,
    status

  FROM users

  WHERE id = ?
");

$stmt->bind_param(
  'i',
  $receiver_id
);

$stmt->execute();

$receiver =
  $stmt
    ->get_result()
    ->fetch_assoc();

$stmt->close();


if(
  !$receiver ||
  $receiver['status'] !== 'active'
){

  http_response_code(404);

  echo json_encode([
    'success' => false,
    'error' =>
      'Recipient is not available.'
  ]);

  exit;
}


/* Only people this user is allowed to message (RA 10173): see config/messaging.php */
require_once __DIR__ . '/../config/messaging.php';

if(!sgpsCanMessage($conn, $sender_id, $receiver_id, ($_SESSION['role'] ?? '') === 'admin')){
  http_response_code(403);
  echo json_encode([
    'success' => false,
    'error' =>
      'You can message the HOA Office, service providers, business owners, and people you already have a conversation or request with.'
  ]);
  exit;
}

/* Send message */

$stmt = $conn->prepare("
  INSERT INTO messages
  (
    sender_id,
    receiver_id,
    body,
    is_read
  )

  VALUES
  (
    ?,
    ?,
    ?,
    0
  )
");


$stmt->bind_param(
  'iis',
  $sender_id,
  $receiver_id,
  $body
);


if($stmt->execute()){

  $messageId = (int)$stmt->insert_id;

  createSGPSNotification(
    $conn,
    $receiver_id,
    'New Message',
    'You received a new message in SGPS.',
    'message',
    'messages',
    $messageId
  );

  echo json_encode([
    'success' => true,
    'message' => 'Message sent.'
  ]);

} else {

  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' =>
      'Failed to send message.'
  ]);

}


$stmt->close();
$conn->close();

?>