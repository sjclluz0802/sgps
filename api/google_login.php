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


require_once '../vendor/autoload.php';
require_once '../config/google.php';
require_once '../config/db.php';


$data = json_decode(
  file_get_contents('php://input'),
  true
);


$credential =
  trim($data['credential'] ?? '');


if(!$credential){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' =>
      'Google credential is missing.'
  ]);

  exit;
}


/*
  Verify Google's signed ID token.
*/

try {

  $client =
    new Google_Client([
      'client_id' =>
        GOOGLE_CLIENT_ID
    ]);


  $payload =
    $client->verifyIdToken(
      $credential
    );


} catch(Throwable $e){

  $payload = false;

}


if(!$payload){

  http_response_code(401);

  echo json_encode([
    'success' => false,
    'error' =>
      'Google sign-in could not be verified.'
  ]);

  exit;
}


/*
  Google Account information.
  sub = stable Google Account ID.
*/

$google_id =
  trim(
    (string)(
      $payload['sub'] ?? ''
    )
  );


$email =
  strtolower(
    trim(
      (string)(
        $payload['email'] ?? ''
      )
    )
  );


$full_name =
  trim(
    (string)(
      $payload['name'] ?? ''
    )
  );


$email_verified =
  filter_var(
    $payload['email_verified'] ?? false,
    FILTER_VALIDATE_BOOLEAN
  );


if(
  !$google_id ||
  !$email ||
  !$email_verified
){

  http_response_code(401);

  echo json_encode([
    'success' => false,
    'error' =>
      'Google account email could not be verified.'
  ]);

  exit;
}


/*
  FIRST:
  Look for an account already linked
  using Google's stable sub ID.
*/

$stmt = $conn->prepare("
  SELECT
    id,
    full_name,
    email,
    google_id,
    auth_provider,
    role,
    block,
    lot,
    contact_number,
    status

  FROM users

  WHERE google_id = ?

  LIMIT 1
");


$stmt->bind_param(
  's',
  $google_id
);


$stmt->execute();


$user =
  $stmt
    ->get_result()
    ->fetch_assoc();


$stmt->close();


/*
  Returning Google user.
*/

if($user){


  if($user['status'] === 'pending'){

    http_response_code(403);

    echo json_encode([
      'success' => false,
      'error' =>
        'Your account is still waiting for HOA approval. Please try again later, or ask the HOA office.'
    ]);

    $conn->close();

    exit;
  }


  if($user['status'] === 'suspended'){

    http_response_code(403);

    echo json_encode([
      'success' => false,
      'error' =>
        'Your account has been suspended. Please contact the HOA.'
    ]);

    $conn->close();

    exit;
  }


  if($user['status'] !== 'active'){

    http_response_code(403);

    echo json_encode([
      'success' => false,
      'error' =>
        'Your account is not active.'
    ]);

    $conn->close();

    exit;
  }


  session_regenerate_id(true);


  $_SESSION['user_id'] =
    (int)$user['id'];


  $_SESSION['role'] =
    $user['role'];

  $_SESSION['csrf_token'] =
    bin2hex(random_bytes(32));


  unset(
    $user['google_id'],
    $user['auth_provider']
  );


  echo json_encode([
    'success' => true,
    'action' => 'login',
    'csrf_token' => $_SESSION['csrf_token'],
    'user' => $user
  ]);


  $conn->close();

  exit;
}


/*
  SECOND:
  See if SGPS already has the same email.

  Do NOT automatically link it yet.
*/

$stmt = $conn->prepare("
  SELECT
    id,
    full_name,
    email,
    auth_provider,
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


$existing =
  $stmt
    ->get_result()
    ->fetch_assoc();


$stmt->close();


/*
  Store verified Google information
  temporarily in PHP session.

  The browser will NOT decide the
  Google ID when we finish registration
  or link an account.
*/

$_SESSION['pending_google'] = [
  'google_id' =>
    $google_id,

  'email' =>
    $email,

  'full_name' =>
    $full_name,

  'created_at' =>
    time()
];


/*
  Existing normal SGPS account
  using the same email.
*/

if($existing){

  echo json_encode([
    'success' => true,
    'action' => 'link_required',
    'email' => $email,
    'message' =>
      'An SGPS account already uses this email.'
  ]);


  $conn->close();

  exit;
}


/*
  Completely new Google user.
*/

echo json_encode([
  'success' => true,
  'action' =>
    'complete_registration',

  'profile' => [
    'full_name' =>
      $full_name,

    'email' =>
      $email
  ]
]);


$conn->close();

?>