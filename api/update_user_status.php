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


/* ─────────────────────────────────────
   ADMIN CHECK
───────────────────────────────────── */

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


/* ─────────────────────────────────────
   INPUT
───────────────────────────────────── */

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
      'active',
      'suspended',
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


/* ─────────────────────────────────────
   DO NOT ALLOW ADMIN TO CHANGE SELF
───────────────────────────────────── */

if(
  $id === (int)$_SESSION['user_id']
){

  http_response_code(403);

  echo json_encode([
    'success' => false,
    'error' =>
      'You cannot change your own account status.'
  ]);

  exit;
}


/* ─────────────────────────────────────
   GET TARGET USER
───────────────────────────────────── */

$stmt = $conn->prepare("
  SELECT
    id,
    full_name,
    email,
    role,
    status
  FROM users
  WHERE id = ?
  LIMIT 1
");


$stmt->bind_param(
  'i',
  $id
);


$stmt->execute();


$user =
  $stmt
    ->get_result()
    ->fetch_assoc();

/* Deleted (anonymised) accounts cannot be reactivated. */
if($user && $user['status'] === 'deleted'){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'This account was deleted and cannot be changed.']);
  exit;
}


$stmt->close();


if(!$user){

  http_response_code(404);

  echo json_encode([
    'success' => false,
    'error' => 'User not found.'
  ]);

  exit;
}


/* Prevent changing another admin */

if($user['role'] === 'admin'){

  http_response_code(403);

  echo json_encode([
    'success' => false,
    'error' =>
      'Admin accounts cannot be modified here.'
  ]);

  exit;
}


/*
  Save previous status so we know
  what kind of action the admin made.
*/

$previousStatus =
  $user['status'];


/* ─────────────────────────────────────
   UPDATE USER STATUS
───────────────────────────────────── */

$stmt = $conn->prepare("
  UPDATE users
  SET status = ?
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


/* ─────────────────────────────────────
   IN-APP NOTIFICATION
───────────────────────────────────── */

$notificationTitle = '';
$notificationMessage = '';
$notificationType = 'account';

if(
  $previousStatus === 'pending' &&
  $status === 'active'
){
  $notificationTitle =
    'Registration Approved';

  $notificationMessage =
    'Your SGPS account registration has been approved by the HOA administration. You may now sign in to the system.';
}
elseif(
  $previousStatus === 'pending' &&
  $status === 'suspended'
){
  $notificationTitle =
    'Registration Update';

  $notificationMessage =
    'Your SGPS account registration was not approved by the HOA administration. Please contact the SGPS HOA office if you need more information.';
}
elseif(
  $previousStatus === 'active' &&
  $status === 'suspended'
){
  $notificationTitle =
    'Account Suspended';

  $notificationMessage =
    'Your SGPS account has been suspended by the HOA administration. Please contact the SGPS HOA office if you need assistance.';
}
elseif(
  $previousStatus === 'suspended' &&
  $status === 'active'
){
  $notificationTitle =
    'Account Reactivated';

  $notificationMessage =
    'Your SGPS account has been reactivated by the HOA administration. You may now sign in again.';
}

$notificationCreated = false;

if($notificationTitle !== ''){
  $notificationCreated =
    createSGPSNotification(
      $conn,
      (int)$user['id'],
      $notificationTitle,
      $notificationMessage,
      $notificationType,
      'dashboard',
      (int)$user['id']
    );
}


/* ─────────────────────────────────────
   SUCCESS RESPONSE
───────────────────────────────────── */

echo json_encode([
  'success' => true,
  'message' =>
    'User status updated.',
  'notification_created' =>
    $notificationCreated
]);


$conn->close();

?>