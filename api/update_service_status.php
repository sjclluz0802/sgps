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
      'rejected',
      'pending'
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
   GET SERVICE + OWNER
───────────────────────────── */

$stmt = $conn->prepare("
  SELECT
    s.id,
    s.title,
    s.category,
    s.verification_status,

    u.id AS owner_user_id,
    u.full_name

  FROM service_profiles s

  JOIN users u
    ON s.user_id = u.id

  WHERE s.id = ?

  LIMIT 1
");


$stmt->bind_param(
  'i',
  $id
);


$stmt->execute();


$service =
  $stmt
    ->get_result()
    ->fetch_assoc();


$stmt->close();


if(!$service){

  http_response_code(404);

  echo json_encode([
    'success' => false,
    'error' =>
      'Service listing not found.'
  ]);

  exit;
}


$previousStatus =
  $service['verification_status'];


/* ─────────────────────────────
   EDITED WHILE BEING REVIEWED?
   The admin's screen sends the title and category it showed. If the
   provider changed them since, the admin must look at the new version
   before approving.
───────────────────────────── */

if(
  isset($data['expected_title'], $data['expected_category']) &&
  (
    trim((string)$data['expected_title']) !== $service['title'] ||
    trim((string)$data['expected_category']) !== (string)$service['category']
  )
){
  http_response_code(409);
  echo json_encode([
    'success' => false,
    'stale' => true,
    'error' =>
      'This listing was just edited by the provider. Refresh to review the latest version.'
  ]);
  $conn->close();
  exit;
}


/* ─────────────────────────────
   UPDATE STATUS
───────────────────────────── */

$stmt = $conn->prepare("
  UPDATE service_profiles

  SET verification_status = ?

  WHERE id = ?
");


$stmt->bind_param(
  'si',
  $status,
  $id
);


if(!$stmt->execute()){

  $stmt->close();

  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' => 'Update failed.'
  ]);

  $conn->close();

  exit;
}


$stmt->close();


/* ─────────────────────────────
   ACCOUNT ROLE
   Approval makes the account a provider. Rejecting or disabling the
   listing turns it back into a resident, unless the person still has
   open requests as a provider (so they can finish those jobs).
───────────────────────────── */

$ownerId = (int)$service['owner_user_id'];

if($status === 'approved'){
  $stmt = $conn->prepare("UPDATE users SET role = 'provider' WHERE id = ? AND role = 'resident'");
  $stmt->bind_param('i', $ownerId);
  $stmt->execute();
  $stmt->close();
}
elseif($status === 'rejected'){
  $stmt = $conn->prepare("
    UPDATE users u
    SET u.role = 'resident'
    WHERE u.id = ?
      AND u.role = 'provider'
      AND NOT EXISTS (
        SELECT 1 FROM service_profiles sp
        WHERE sp.user_id = u.id AND sp.verification_status = 'approved'
      )
      AND NOT EXISTS (
        SELECT 1 FROM service_requests rq
        WHERE rq.provider_id = u.id AND rq.status IN ('pending','confirmed')
      )
  ");
  $stmt->bind_param('i', $ownerId);
  $stmt->execute();
  $stmt->close();
}


/* ─────────────────────────────
   IN-APP NOTIFICATION
───────────────────────────── */

$notificationTitle = '';
$notificationMessage = '';

if(
  $previousStatus === 'pending' &&
  $status === 'approved'
){
  $notificationTitle = 'Service Listing Approved';
  $notificationMessage =
    "Your service listing \"{$service['title']}\" has been approved and is now visible in the SGPS Services directory.";
}
elseif(
  $previousStatus === 'pending' &&
  $status === 'rejected'
){
  $notificationTitle = 'Service Listing Update';
  $notificationMessage =
    "Your service listing \"{$service['title']}\" was not approved by the HOA administration. You may revise it and submit it again.";
}
elseif(
  $previousStatus === 'approved' &&
  $status === 'rejected'
){
  $notificationTitle = 'Service Listing Disabled';
  $notificationMessage =
    "Your service listing \"{$service['title']}\" has been disabled and will no longer appear in the SGPS directories.";
}
elseif(
  $previousStatus === 'rejected' &&
  $status === 'approved'
){
  $notificationTitle = 'Service Listing Re-enabled';
  $notificationMessage =
    "Your service listing \"{$service['title']}\" has been approved again and is now visible to residents.";
}

$notificationCreated = false;

if($notificationTitle !== ''){
  $notificationCreated =
    createSGPSNotification(
      $conn,
      (int)$service['owner_user_id'],
      $notificationTitle,
      $notificationMessage,
      'service',
      'myservices',
      (int)$service['id']
    );
}


/* ─────────────────────────────
   SUCCESS
───────────────────────────── */

echo json_encode([
  'success' => true,
  'message' =>
    'Service listing status updated.',
  'notification_created' =>
    $notificationCreated
]);


$conn->close();

?>