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


/* ─────────────────────────────
   ADMIN CHECK
───────────────────────────── */

if(
  empty($_SESSION['user_id']) ||
  ($_SESSION['role'] ?? '') !== 'admin'
){

  http_response_code(403);

  echo json_encode([
    'success' => false,
    'error' => 'Admin access required.'
  ]);

  exit;
}


$posted_by =
  (int)$_SESSION['user_id'];


/* ─────────────────────────────
   INPUT
───────────────────────────── */

$data = json_decode(
  file_get_contents('php://input'),
  true
);


$title =
  trim($data['title'] ?? '');

$body =
  trim($data['body'] ?? '');

$type =
  trim($data['type'] ?? 'normal');


if(!$title || !$body){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' => 'All fields are required.'
  ]);

  exit;
}


if(
  !in_array(
    $type,
    [
      'normal',
      'urgent',
      'info'
    ],
    true
  )
){

  $type = 'normal';

}



/* Optional event / schedule date (YYYY-MM-DD). Empty means no date. */
$event_date_raw =
  trim((string)($data['event_date'] ?? ''));

$event_date = null;

if($event_date_raw !== ''){
  $parsedEventDate = DateTime::createFromFormat('Y-m-d', $event_date_raw);
  if(!$parsedEventDate || $parsedEventDate->format('Y-m-d') !== $event_date_raw){
    http_response_code(400);
    echo json_encode([
      'success' => false,
      'error' => 'Enter a valid event date.'
    ]);
    exit;
  }
  $event_date = $event_date_raw;
}

/* ─────────────────────────────
   SAVE NOTICE FIRST
───────────────────────────── */

$stmt = $conn->prepare("
  INSERT INTO notices
  (
    posted_by,
    title,
    body,
    type,
    event_date
  )

  VALUES (?, ?, ?, ?, ?)
");


$stmt->bind_param(
  'issss',
  $posted_by,
  $title,
  $body,
  $type,
  $event_date
);


if(!$stmt->execute()){

  $stmt->close();

  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' => 'Failed to post notice.'
  ]);

  $conn->close();

  exit;
}


$noticeId = (int)$stmt->insert_id;
$stmt->close();


/*
  At this point the notice is already saved.

  Notification delivery must NOT undo it.
*/


/* ─────────────────────────────
   CREATE IN-APP NOTIFICATIONS
───────────────────────────── */

$recipientIds = [];

$stmt = $conn->prepare("
  SELECT id
  FROM users
  WHERE status = 'active'
    AND id <> ?
");
$stmt->bind_param('i', $posted_by);
$stmt->execute();
$result = $stmt->get_result();

while($row = $result->fetch_assoc()){
  $recipientIds[] = (int)$row['id'];
}
$stmt->close();

$notificationTitle =
  $type === 'urgent'
    ? 'Urgent Community Notice'
    : 'New Community Notice';

$scheduleText =
  $event_date
    ? ' (Scheduled: ' . date('M j, Y', strtotime($event_date)) . ')'
    : '';

$notificationMessage =
  sgpsNotificationLimit($title . $scheduleText . ' — ' . $body, 500);

$notificationsCreated =
  createSGPSNotificationsForUsers(
    $conn,
    $recipientIds,
    $notificationTitle,
    $notificationMessage,
    'notice',
    'notices',
    $noticeId
  );


/* ─────────────────────────────
   SUCCESS
───────────────────────────── */

echo json_encode([
  'success' => true,

  'message' =>
    'Notice posted successfully.',

  'notifications_created' =>
    $notificationsCreated
]);


$conn->close();

?>