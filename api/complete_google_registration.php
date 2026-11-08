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
require_once __DIR__ . '/../config/privacy.php';
require_once __DIR__ . '/../config/notifications.php';


/*
  Google must already have been
  verified by google_login.php.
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
  Google registration must be
  completed within 10 minutes.
*/

$createdAt =
  (int)(
    $pending['created_at']
    ?? 0
  );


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


/*
  Verified Google information.

  Do NOT accept these values
  from JavaScript.
*/

$google_id =
  trim(
    (string)$pending['google_id']
  );


$email =
  strtolower(
    trim(
      (string)$pending['email']
    )
  );


/*
  The form sends the subdivision information and the resident's
  full name (pre-filled from Google, editable). Email stays from Google.
*/

$data = json_decode(
  file_get_contents('php://input'),
  true
);


if(!is_array($data)){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' =>
      'Invalid registration data.'
  ]);

  exit;
}


$full_name =
  preg_replace(
    '/\s+/',
    ' ',
    trim(
      (string)(
        (is_string($data['full_name'] ?? null) ? $data['full_name'] : null)
        ?? $pending['full_name']
        ?? ''
      )
    )
  );


if(
  mb_strlen($full_name) < 3 ||
  mb_strlen($full_name) > 100
){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' =>
      'Please enter your full name (3 to 100 characters).'
  ]);

  exit;
}


if(($data['privacy_consent'] ?? false) !== true){
  http_response_code(400);
  echo json_encode([
    'success' => false,
    'error' =>
      'Please read and accept the Privacy Notice to register.'
  ]);
  exit;
}

$privacyVersion = SGPS_PRIVACY_NOTICE_VERSION;

$blockRaw =
  trim(
    $data['block']
    ?? ''
  );


$lotRaw =
  trim(
    $data['lot']
    ?? ''
  );


$contact =
  preg_replace(
    '/[\s()\-]/',
    '',
    trim(
      $data['contact_number']
      ?? ''
    )
  );


if(
  !preg_match(
    '/^[0-9]{1,4}$/',
    $blockRaw
  )
){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' =>
      'Invalid Block number.'
  ]);

  exit;
}


if(
  !preg_match(
    '/^[0-9]{1,4}$/',
    $lotRaw
  )
){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' =>
      'Invalid Lot number.'
  ]);

  exit;
}


if(
  !preg_match(
    '/^(09\d{9}|\+639\d{9})$/',
    $contact
  )
){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' =>
      'Enter a valid Philippine mobile number.'
  ]);

  exit;
}


$block =
  'Block ' . $blockRaw;


$lot =
  'Lot ' . $lotRaw;


/*
  Check again in case another
  account was created while the
  Google registration modal was open.
*/

$stmt = $conn->prepare("
  SELECT
    id,
    email,
    google_id

  FROM users

  WHERE
    email = ?
    OR google_id = ?

  LIMIT 1
");


$stmt->bind_param(
  'ss',
  $email,
  $google_id
);


$stmt->execute();


$existing =
  $stmt
    ->get_result()
    ->fetch_assoc();


$stmt->close();


if($existing){

  unset(
    $_SESSION['pending_google']
  );


  http_response_code(409);

  echo json_encode([
    'success' => false,
    'error' =>
      'An SGPS account already exists for this Google account or email.'
  ]);

  exit;
}


/*
  Google account:

  - no SGPS password
  - Resident initially
  - Pending HOA approval
*/

$stmt = $conn->prepare("
  INSERT INTO users
  (
    full_name,
    email,
    google_id,
    auth_provider,
    password_hash,
    role,
    block,
    lot,
    contact_number,
    status,
    privacy_consent_at,
    privacy_notice_version
  )

  VALUES
  (
    ?,
    ?,
    ?,
    'google',
    NULL,
    'resident',
    ?,
    ?,
    ?,
    'pending',
    NOW(),
    ?
  )
");


$stmt->bind_param(
  'sssssss',
  $full_name,
  $email,
  $google_id,
  $block,
  $lot,
  $contact,
  $privacyVersion
);


if(!$stmt->execute()){

  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' =>
      'Failed to create Google registration.'
  ]);

  exit;
}


$newUserId = (int)$stmt->insert_id;
$stmt->close();

notifySGPSAdmins(
  $conn,
  'New Google Resident Registration',
  $full_name . ' submitted a resident registration for ' . $block . ' ' . $lot . ' using Google Sign-In.',
  'account',
  'admin',
  $newUserId
);


unset(
  $_SESSION['pending_google']
);


echo json_encode([
  'success' => true,
  'message' =>
    'Registration submitted. The HOA will review your account. Try signing in again later, or ask the HOA office if it takes a while.'
]);


$conn->close();

?>