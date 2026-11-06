<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';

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


if($_SESSION['role'] !== 'admin'){

  http_response_code(403);

  echo json_encode([
    'success' => false,
    'error' => 'Admin access required.'
  ]);

  exit;
}


$result = $conn->query("
  SELECT
    id,
    full_name,
    email,
    block,
    lot,
    contact_number,
    created_at

  FROM users

  WHERE
    status = 'pending'
    AND role = 'resident'

  ORDER BY created_at DESC
");


if(!$result){

  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' =>
      'Failed to load pending registrations.'
  ]);

  exit;
}


$users = [];


while($row = $result->fetch_assoc()){

  $users[] = $row;

}


echo json_encode([
  'success' => true,
  'users' => $users
]);


$conn->close();

?>