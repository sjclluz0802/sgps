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
  empty($_SESSION['role'])
){

  http_response_code(401);

  echo json_encode([
    'success' => false,
    'error' => 'Not logged in.'
  ]);

  exit;
}


/* Only providers can change availability */

if($_SESSION['role'] !== 'provider'){

  http_response_code(403);

  echo json_encode([
    'success' => false,
    'error' =>
      'Provider access required.'
  ]);

  exit;
}


$user_id =
  (int)$_SESSION['user_id'];


$data = json_decode(
  file_get_contents('php://input'),
  true
);


$availability =
  trim($data['availability'] ?? '');


if(
  !in_array(
    $availability,
    [
      'available',
      'busy',
      'offline'
    ],
    true
  )
){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' => 'Invalid availability.'
  ]);

  exit;
}


/* Check service profile */

$stmt = $conn->prepare("
  SELECT id
  FROM service_profiles
  WHERE user_id = ?
");

$stmt->bind_param(
  'i',
  $user_id
);

$stmt->execute();

$profile =
  $stmt
    ->get_result()
    ->fetch_assoc();

$stmt->close();


if(!$profile){

  http_response_code(404);

  echo json_encode([
    'success' => false,
    'error' =>
      'Service profile not found.'
  ]);

  exit;
}


/* Update availability */

$stmt = $conn->prepare("
  UPDATE service_profiles

  SET availability = ?

  WHERE user_id = ?
");

$stmt->bind_param(
  'si',
  $availability,
  $user_id
);


if($stmt->execute()){

  echo json_encode([
    'success' => true,
    'message' =>
      'Availability updated.'
  ]);

} else {

  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' =>
      'Failed to update availability.'
  ]);

}


$stmt->close();
$conn->close();

?>