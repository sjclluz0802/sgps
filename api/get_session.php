<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);

  echo json_encode([
    'success' => false,
    'error' => 'Not logged in'
  ]);

  exit;
}

require_once '../config/db.php';

$user_id = (int)$_SESSION['user_id'];

$stmt = $conn->prepare(
  'SELECT
    id,
    full_name,
    email,
    role,
    block,
    lot,
    contact_number,
    status
   FROM users
   WHERE id = ?'
);

$stmt->bind_param('i', $user_id);
$stmt->execute();

$user = $stmt
  ->get_result()
  ->fetch_assoc();

if(
  !$user ||
  $user['status'] !== 'active'
){
  session_unset();
  session_destroy();

  http_response_code(401);

  echo json_encode([
    'success' => false,
    'error' => 'Session expired'
  ]);

  exit;
}

/* Keep the session role in step with the database (e.g. a listing approved
   while this user was signed in). */
$_SESSION['role'] = $user['role'];

echo json_encode([
  'success' => true,
  'csrf_token' => $_SESSION['csrf_token'] ?? '',
  'user' => $user
]);

$stmt->close();
$conn->close();

?>