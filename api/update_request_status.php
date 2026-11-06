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
   SESSION CHECK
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


/* ─────────────────────────────
   INPUT
───────────────────────────── */

$data = json_decode(
  file_get_contents('php://input'),
  true
);


if(!is_array($data)){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' => 'Invalid request data.'
  ]);

  exit;
}


$id =
  (int)($data['id'] ?? 0);

$status =
  trim($data['status'] ?? '');


$validStatuses = [
  'pending',
  'confirmed',
  'done',
  'cancelled'
];


if(
  !$id ||
  !in_array(
    $status,
    $validStatuses,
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


$user_id =
  (int)$_SESSION['user_id'];

$role =
  $_SESSION['role'];


/* ─────────────────────────────
   GET REQUEST + USERS
───────────────────────────── */

$stmt = $conn->prepare("
  SELECT
    r.id,
    r.requester_id,
    r.provider_id,
    r.service_type,
    r.status,

    requester.full_name
      AS requester_name,

    requester.email
      AS requester_email,

    provider.full_name
      AS provider_name,

    provider.email
      AS provider_email

  FROM service_requests r

  JOIN users requester
    ON r.requester_id = requester.id

  JOIN users provider
    ON r.provider_id = provider.id

  WHERE r.id = ?

  LIMIT 1
");


$stmt->bind_param(
  'i',
  $id
);


$stmt->execute();


$request =
  $stmt
    ->get_result()
    ->fetch_assoc();


$stmt->close();


if(!$request){

  http_response_code(404);

  echo json_encode([
    'success' => false,
    'error' => 'Request not found.'
  ]);

  exit;
}


$current_status =
  $request['status'];


/* ─────────────────────────────
   STATE MACHINE + AUTHORIZATION
───────────────────────────── */

/*
  Request statuses are intentionally one-way:

  pending   → confirmed | cancelled
  confirmed → done      | cancelled
  done      → terminal
  cancelled → terminal

  Keeping the same transition map for providers and administrators
  prevents accidental jumps such as pending → done and prevents
  reopening a completed/cancelled request.
*/
$allowedTransitions = [
  'pending' => [
    'confirmed',
    'cancelled'
  ],
  'confirmed' => [
    'done',
    'cancelled'
  ],
  'done' => [],
  'cancelled' => []
];

$transitionAllowed =
  isset($allowedTransitions[$current_status]) &&
  in_array(
    $status,
    $allowedTransitions[$current_status],
    true
  );

$authorized = false;

/*
  Residents can only cancel their own request while it is pending.
*/
if($role === 'resident'){
  $authorized =
    (int)$request['requester_id'] === $user_id &&
    $current_status === 'pending' &&
    $status === 'cancelled';
}

/*
  Providers may transition only their own incoming requests and must
  follow the same state machine.
*/
elseif($role === 'provider'){
  $authorized =
    (int)$request['provider_id'] === $user_id &&
    $transitionAllowed;
}

/*
  Administrators can manage any request, but cannot bypass the
  lifecycle rules.
*/
elseif($role === 'admin'){
  $authorized = $transitionAllowed;
}

/*
  Any requester (including a provider who booked another provider) may
  cancel their own request while it is still pending.
*/
$isRequesterCancel =
  (int)$request['requester_id'] === $user_id &&
  $current_status === 'pending' &&
  $status === 'cancelled';

if($isRequesterCancel){
  $authorized = true;
}

/*
  responded_at = when the provider or HOA first answered a pending request
  (confirmed or declined). A requester cancelling their own request is not
  a response. completed_at = when the job was marked done.
  These timestamps feed the response-time analytics.
*/
$markResponded =
  $current_status === 'pending' &&
  in_array($status, ['confirmed', 'cancelled'], true) &&
  !$isRequesterCancel
    ? 1
    : 0;

$markCompleted =
  $status === 'done'
    ? 1
    : 0;

if(!$authorized){
  http_response_code(409);

  $fromLabel = ucfirst($current_status);
  $toLabel = ucfirst($status);

  echo json_encode([
    'success' => false,
    'error' =>
      "Cannot change a request from {$fromLabel} to {$toLabel}."
  ]);

  $conn->close();
  exit;
}


/* ─────────────────────────────
   UPDATE REQUEST
───────────────────────────── */

$conn->begin_transaction();


try {

  $stmt = $conn->prepare("
    UPDATE service_requests
    SET
      status = ?,
      responded_at =
        CASE WHEN ? = 1 AND responded_at IS NULL THEN NOW() ELSE responded_at END,
      completed_at =
        CASE WHEN ? = 1 THEN NOW() ELSE completed_at END
    WHERE id = ?
  ");

  $stmt->bind_param(
    'siii',
    $status,
    $markResponded,
    $markCompleted,
    $id
  );


  if(!$stmt->execute()){

    throw new Exception(
      'Request update failed.'
    );

  }


  $stmt->close();


  /* Completed-job totals are calculated directly from service_requests when needed. */

  $conn->commit();


} catch(Throwable $e){

  $conn->rollback();


  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' => 'Update failed.'
  ]);


  $conn->close();

  exit;
}


/* ─────────────────────────────
   IN-APP NOTIFICATIONS
───────────────────────────── */

$notificationsCreated = 0;

if($isRequesterCancel){
  $notificationsCreated += createSGPSNotification(
    $conn,
    (int)$request['provider_id'],
    'Service Request Cancelled',
    "{$request['requester_name']} cancelled the request for \"{$request['service_type']}\".",
    'request',
    'myservices',
    (int)$request['id']
  ) ? 1 : 0;
}
elseif($role === 'provider') {

  if(
    $current_status === 'pending' &&
    $status === 'confirmed'
  ){
    $notificationsCreated += createSGPSNotification(
      $conn,
      (int)$request['requester_id'],
      'Service Request Confirmed',
      "Your request for \"{$request['service_type']}\" was confirmed by {$request['provider_name']}.",
      'request',
      'dashboard',
      (int)$request['id']
    ) ? 1 : 0;
  }
  elseif(
    $current_status === 'confirmed' &&
    $status === 'done'
  ){
    $notificationsCreated += createSGPSNotification(
      $conn,
      (int)$request['requester_id'],
      'Service Request Completed',
      "Your request for \"{$request['service_type']}\" was marked completed by {$request['provider_name']}. You can now rate this completed service.",
      'request',
      'dashboard',
      (int)$request['id']
    ) ? 1 : 0;
  }
  elseif($status === 'cancelled'){
    $notificationsCreated += createSGPSNotification(
      $conn,
      (int)$request['requester_id'],
      'Service Request Cancelled',
      "Your request for \"{$request['service_type']}\" was cancelled by {$request['provider_name']}.",
      'request',
      'dashboard',
      (int)$request['id']
    ) ? 1 : 0;
  }
}
elseif(
  $role === 'resident' &&
  $status === 'cancelled'
){
  $notificationsCreated += createSGPSNotification(
    $conn,
    (int)$request['provider_id'],
    'Service Request Cancelled',
    "{$request['requester_name']} cancelled the request for \"{$request['service_type']}\".",
    'request',
    'myservices',
    (int)$request['id']
  ) ? 1 : 0;
}
elseif($role === 'admin'){
  if(
    $status === 'confirmed' &&
    $current_status !== 'confirmed'
  ){
    $notificationsCreated += createSGPSNotification(
      $conn,
      (int)$request['requester_id'],
      'Service Request Confirmed',
      "Your request for \"{$request['service_type']}\" was marked confirmed by the HOA administration.",
      'request',
      'dashboard',
      (int)$request['id']
    ) ? 1 : 0;

    $notificationsCreated += createSGPSNotification(
      $conn,
      (int)$request['provider_id'],
      'Service Request Confirmed',
      "The request for \"{$request['service_type']}\" from {$request['requester_name']} was marked confirmed by the HOA administration.",
      'request',
      'myservices',
      (int)$request['id']
    ) ? 1 : 0;
  }
  elseif(
    $status === 'done' &&
    $current_status !== 'done'
  ){
    $notificationsCreated += createSGPSNotification(
      $conn,
      (int)$request['requester_id'],
      'Service Request Completed',
      "Your request for \"{$request['service_type']}\" was marked completed by the HOA administration. You can now rate this completed service.",
      'request',
      'dashboard',
      (int)$request['id']
    ) ? 1 : 0;

    $notificationsCreated += createSGPSNotification(
      $conn,
      (int)$request['provider_id'],
      'Service Request Completed',
      "The request for \"{$request['service_type']}\" from {$request['requester_name']} was marked completed by the HOA administration.",
      'request',
      'myservices',
      (int)$request['id']
    ) ? 1 : 0;
  }
  elseif(
    $status === 'cancelled' &&
    $current_status !== 'cancelled'
  ){
    $notificationsCreated += createSGPSNotification(
      $conn,
      (int)$request['requester_id'],
      'Service Request Cancelled',
      "Your request for \"{$request['service_type']}\" was cancelled by the HOA administration.",
      'request',
      'dashboard',
      (int)$request['id']
    ) ? 1 : 0;

    $notificationsCreated += createSGPSNotification(
      $conn,
      (int)$request['provider_id'],
      'Service Request Cancelled',
      "The request for \"{$request['service_type']}\" from {$request['requester_name']} was cancelled by the HOA administration.",
      'request',
      'myservices',
      (int)$request['id']
    ) ? 1 : 0;
  }
}


/* ─────────────────────────────
   SUCCESS
───────────────────────────── */

echo json_encode([
  'success' => true,
  'message' =>
    'Request status updated.',
  'notifications_created' =>
    $notificationsCreated
]);


$conn->close();

?>