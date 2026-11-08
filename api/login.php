<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';

if($_SERVER['REQUEST_METHOD'] !== 'POST'){
  http_response_code(405);
  die(json_encode([
    'error' => 'Method not allowed'
  ]));
}

require_once '../config/db.php';

$data = json_decode(
  file_get_contents('php://input'),
  true
);

$email = strtolower(trim($data['email'] ?? ''));
$password = $data['password'] ?? '';

if(!$email || $password === ''){
  http_response_code(400);
  die(json_encode([
    'error' => 'Email and password are required'
  ]));
}

if(!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 150 || strlen($password) > 255){
  http_response_code(400);
  die(json_encode([
    'error' => 'Invalid email or password'
  ]));
}

$stmt = $conn->prepare(
  'SELECT
    id,
    full_name,
    email,
    password_hash,
    auth_provider,
    role,
    block,
    lot,
    contact_number,
    status
   FROM users
   WHERE email = ?'
);

$stmt->bind_param('s', $email);
$stmt->execute();

$user = $stmt
  ->get_result()
  ->fetch_assoc();

/* Deleted (anonymised) accounts can never sign in. */
if(!$user || $user['status'] === 'deleted'){

  http_response_code(401);

  die(json_encode([
    'error' => 'Invalid email or password'
  ]));
}


if(empty($user['password_hash'])){

  http_response_code(401);

  die(json_encode([
    'error' =>
      'This account uses Google Sign-In. Please continue with Google.'
  ]));
}


if(
  !password_verify(
    $password,
    $user['password_hash']
  )
){

  http_response_code(401);

  die(json_encode([
    'error' => 'Invalid email or password'
  ]));
}

if($user['status'] === 'pending'){
  http_response_code(403);
  die(json_encode([
    'error' =>
      'Your account is still waiting for HOA approval. Please try again later, or ask the HOA office.'
  ]));
}

if($user['status'] === 'suspended'){
  http_response_code(403);
  die(json_encode([
    'error' =>
      'Your account has been suspended. Please contact the HOA.'
  ]));
}

session_regenerate_id(true);

$_SESSION['user_id'] = (int)$user['id'];
$_SESSION['role'] = $user['role'];
$_SESSION['csrf_token'] = bin2hex(random_bytes(32));
unset($_SESSION['pending_google']);


unset($user['password_hash']);

echo json_encode([
  'success' => true,
  'csrf_token' => $_SESSION['csrf_token'],
  'user' => $user
]);

$stmt->close();
$conn->close();

?>