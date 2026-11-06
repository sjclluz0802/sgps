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


$data = json_decode(
  file_get_contents('php://input'),
  true
);


$notice_id =
  (int)($data['notice_id'] ?? 0);

$title =
  trim($data['title'] ?? '');

$body =
  trim($data['body'] ?? '');

$type =
  trim($data['type'] ?? 'normal');


if(
  !$notice_id ||
  !$title ||
  !$body
){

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
    ['normal', 'urgent', 'info'],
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

$stmt = $conn->prepare("
  UPDATE notices
  SET
    title = ?,
    body = ?,
    type = ?,
    event_date = ?
  WHERE id = ?
");

$stmt->bind_param(
  'ssssi',
  $title,
  $body,
  $type,
  $event_date,
  $notice_id
);


if($stmt->execute()){

  echo json_encode([
    'success' => true,
    'message' =>
      'Notice updated successfully.'
  ]);

} else {

  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' => 'Failed to update notice.'
  ]);

}


$stmt->close();
$conn->close();

?>