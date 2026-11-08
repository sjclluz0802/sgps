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


$data = json_decode(
  file_get_contents('php://input'),
  true
);


$password =
  $data['password'] ?? '';


if(!$password){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' =>
      'Password is required.'
  ]);

  exit;
}


/*
  Google login must have happened
  first and stored verified data here.
*/

$pending =
  $_SESSION['pending_google']
  ?? null;


if(
  !is_array($pending) ||
  empty($pending['google_id']) ||
  empty($pending['email'])
){

  http_response_code(401);

  echo json_encode([
    'success' => false,
    'error' =>
      'Google verification expired. Please sign in with Google again.'
  ]);

  exit;
}


/*
  Allow 10 minutes to finish linking.
*/

$createdAt =
  (int)($pending['created_at'] ?? 0);


if(
  !$createdAt ||
  (time() - $createdAt) > 600
){

  unset(
    $_SESSION['pending_google']
  );


  http_response_code(401);

  echo json_encode([
    'success' => false,
    'error' =>
      'Google verification expired. Please sign in with Google again.'
  ]);

  exit;
}


$google_id =
  trim(
    $pending['google_id']
  );


$email =
  strtolower(
    trim(
      $pending['email']
    )
  );


/*
  Find the existing SGPS account
  using the verified Google email.
*/

$stmt = $conn->prepare("
  SELECT
    id,
    full_name,
    email,
    password_hash,
    google_id,
    auth_provider,
    role,
    block,
    lot,
    contact_number,
    status

  FROM users

  WHERE email = ?

  LIMIT 1
");


$stmt->bind_param(
  's',
  $email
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
    'error' =>
      'Existing SGPS account was not found.'
  ]);

  exit;
}


/*
  Account must have a normal
  SGPS password before it can
  be linked this way.
*/

if(
  empty(
    $user['password_hash']
  )
){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' =>
      'This account cannot be linked using a password.'
  ]);

  exit;
}


/*
  Confirm ownership of the
  existing SGPS account.
*/

if(
  !password_verify(
    $password,
    $user['password_hash']
  )
){

  http_response_code(401);

  echo json_encode([
    'success' => false,
    'error' =>
      'Incorrect SGPS password.'
  ]);

  exit;
}


/*
  Do not allow a Google identity
  to replace a different one.
*/

if(
  !empty($user['google_id']) &&
  $user['google_id'] !== $google_id
){

  http_response_code(409);

  echo json_encode([
    'success' => false,
    'error' =>
      'This SGPS account is already linked to another Google account.'
  ]);

  exit;
}


/*
  Keep normal account restrictions.
*/

if($user['status'] === 'pending'){

  http_response_code(403);

  echo json_encode([
    'success' => false,
    'error' =>
      'Your account is still waiting for HOA approval. Please try again later, or ask the HOA office.'
  ]);

  exit;
}


if($user['status'] === 'suspended'){

  http_response_code(403);

  echo json_encode([
    'success' => false,
    'error' =>
      'Your account has been suspended. Please contact the HOA.'
  ]);

  exit;
}


if($user['status'] !== 'active'){

  http_response_code(403);

  echo json_encode([
    'success' => false,
    'error' =>
      'Your account is not active.'
  ]);

  exit;
}


/*
  Link Google to the existing
  password account.

  Password login continues to work.
*/

$stmt = $conn->prepare("
  UPDATE users

  SET
    google_id = ?,
    auth_provider = 'both'

  WHERE id = ?
");


$user_id =
  (int)$user['id'];


$stmt->bind_param(
  'si',
  $google_id,
  $user_id
);


if(!$stmt->execute()){

  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' =>
      'Failed to link Google account.'
  ]);

  exit;
}


$stmt->close();


/*
  Start normal SGPS login session.
*/

session_regenerate_id(true);


$_SESSION['user_id'] =
  $user_id;


$_SESSION['role'] =
  $user['role'];

$_SESSION['csrf_token'] =
  bin2hex(random_bytes(32));


unset(
  $_SESSION['pending_google']
);


unset(
  $user['password_hash'],
  $user['google_id'],
  $user['auth_provider']
);


echo json_encode([
  'success' => true,
  'csrf_token' => $_SESSION['csrf_token'],
  'message' =>
    'Google account linked successfully.',
  'user' => $user
]);


$conn->close();

?>