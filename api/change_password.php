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


if(empty($_SESSION['user_id'])){

  http_response_code(401);

  echo json_encode([
    'success' => false,
    'error' => 'Not logged in.'
  ]);

  exit;
}


$user_id =
  (int)$_SESSION['user_id'];


$data = json_decode(
  file_get_contents('php://input'),
  true
);


$current =
  $data['current'] ?? '';

$new_pass =
  $data['new_password'] ?? '';

$confirm =
  $data['confirm'] ?? '';


if(
  !$current ||
  !$new_pass ||
  !$confirm
){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' => 'All fields are required.'
  ]);

  exit;
}


if($new_pass !== $confirm){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' =>
      'New passwords do not match.'
  ]);

  exit;
}


if(strlen($new_pass) < 6 || strlen($new_pass) > 255){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' =>
      'Password must be between 6 and 255 characters.'
  ]);

  exit;
}


/* Get current password */

$stmt = $conn->prepare("
  SELECT
    password_hash,
    auth_provider

  FROM users

  WHERE id = ?
");


$stmt->bind_param(
  'i',
  $user_id
);


$stmt->execute();

$user =
  $stmt
    ->get_result()
    ->fetch_assoc();

$stmt->close();

if(!$user){

  http_response_code(404);

  echo json_encode([
    'success' => false,
    'error' => 'Account not found.'
  ]);

  exit;
}


if(empty($user['password_hash'])){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' =>
      'This account uses Google Sign-In and does not have a local password.'
  ]);

  exit;
}

if(
  !$user ||
  !password_verify(
    $current,
    $user['password_hash']
  )
){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' =>
      'Current password is incorrect.'
  ]);

  exit;
}


/* Prevent same password */

if(
  password_verify(
    $new_pass,
    $user['password_hash']
  )
){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' =>
      'New password must be different from your current password.'
  ]);

  exit;
}


$new_hash =
  password_hash(
    $new_pass,
    PASSWORD_DEFAULT
  );


$stmt = $conn->prepare("
  UPDATE users

  SET password_hash = ?

  WHERE id = ?
");


$stmt->bind_param(
  'si',
  $new_hash,
  $user_id
);


if($stmt->execute()){

  session_regenerate_id(true);

  echo json_encode([
    'success' => true,
    'message' =>
      'Password changed successfully.'
  ]);

} else {

  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' =>
      'Failed to change password.'
  ]);

}


$stmt->close();
$conn->close();

?>