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
    s.id,
    s.title,
    s.category,
    s.description,
    s.created_at,

    u.full_name,
    u.block,
    u.lot

  FROM service_profiles s

  JOIN users u
    ON s.user_id = u.id

  WHERE s.verification_status = 'pending'

  ORDER BY s.created_at ASC
");


if(!$result){

  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' =>
      'Failed to load pending service listings.'
  ]);

  exit;
}


$services = [];


while($row = $result->fetch_assoc()){

  $services[] = $row;

}


echo json_encode([
  'success' => true,
  'services' => $services
]);


$conn->close();

?>