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
  empty($_SESSION['role'])
){

  http_response_code(401);

  echo json_encode([
    'success' => false,
    'error' => 'Not logged in.'
  ]);

  exit;
}


if($_SESSION['role'] !== 'admin'){

  http_response_code(403);

  echo json_encode([
    'success' => false,
    'error' => 'Admin access required.'
  ]);

  exit;
}


/* ─────────────────────────────
   INPUT
───────────────────────────── */

$data = json_decode(
  file_get_contents('php://input'),
  true
);


$id =
  (int)($data['id'] ?? 0);

$status =
  trim($data['status'] ?? '');


if(
  !$id ||
  !in_array(
    $status,
    [
      'approved',
      'rejected'
    ],
    true
  )
){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' => 'Invalid request.'
  ]);

  exit;
}


/* ─────────────────────────────
   GET BUSINESS + OWNER
───────────────────────────── */

$stmt = $conn->prepare("
  SELECT
    b.id,
    b.business_name,
    b.status,

    u.id AS owner_user_id,
    u.full_name

  FROM businesses b

  LEFT JOIN users u
    ON b.owner_user_id = u.id

  WHERE b.id = ?

  LIMIT 1
");


$stmt->bind_param(
  'i',
  $id
);


$stmt->execute();


$business =
  $stmt
    ->get_result()
    ->fetch_assoc();


$stmt->close();


if(!$business){

  http_response_code(404);

  echo json_encode([
    'success' => false,
    'error' => 'Business not found.'
  ]);

  exit;
}


$previousStatus =
  $business['status'];


/* ─────────────────────────────
   UPDATE STATUS
───────────────────────────── */

if($status === 'approved'){

  $stmt = $conn->prepare("
    UPDATE businesses

    SET
      status = 'approved',
      approved_at = NOW()

    WHERE id = ?
  ");

} else {

  $stmt = $conn->prepare("
    UPDATE businesses

    SET
      status = 'rejected',
      approved_at = NULL

    WHERE id = ?
  ");

}


$stmt->bind_param(
  'i',
  $id
);


if(!$stmt->execute()){

  $stmt->close();

  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' =>
      'Failed to update business listing.'
  ]);

  $conn->close();

  exit;
}


$stmt->close();


/* ─────────────────────────────
   IN-APP NOTIFICATION
───────────────────────────── */

$notificationTitle = '';
$notificationMessage = '';

if(
  $previousStatus === 'pending' &&
  $status === 'approved'
){
  $notificationTitle = 'Business Listing Approved';
  $notificationMessage =
    "Your business listing \"{$business['business_name']}\" has been approved and is now visible in Internal Businesses.";
}
elseif(
  $previousStatus === 'pending' &&
  $status === 'rejected'
){
  $notificationTitle = 'Business Listing Update';
  $notificationMessage =
    "Your business listing \"{$business['business_name']}\" was not approved by the HOA administration.";
}
elseif(
  $previousStatus === 'approved' &&
  $status === 'rejected'
){
  $notificationTitle = 'Business Listing Disabled';
  $notificationMessage =
    "Your business listing \"{$business['business_name']}\" has been disabled and will no longer appear in Internal Businesses.";
}
elseif(
  $previousStatus === 'rejected' &&
  $status === 'approved'
){
  $notificationTitle = 'Business Listing Re-enabled';
  $notificationMessage =
    "Your business listing \"{$business['business_name']}\" has been approved again and is now visible to residents.";
}

$notificationCreated = false;

if(
  $notificationTitle !== '' &&
  !empty($business['owner_user_id'])
){
  $notificationCreated =
    createSGPSNotification(
      $conn,
      (int)$business['owner_user_id'],
      $notificationTitle,
      $notificationMessage,
      'business',
      'businesses',
      (int)$business['id']
    );
}


/* ─────────────────────────────
   SUCCESS
───────────────────────────── */

echo json_encode([
  'success' => true,
  'message' =>
    $status === 'approved'
      ? 'Business approved.'
      : (
          $previousStatus === 'approved'
            ? 'Business disabled.'
            : 'Business rejected.'
        ),
  'notification_created' =>
    $notificationCreated
]);


$conn->close();

?>