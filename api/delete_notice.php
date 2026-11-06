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
  ($_SESSION['role'] ?? '') !== 'admin'
){

  http_response_code(403);

  echo json_encode([
    'success' => false,
    'error' => 'Admin access required.'
  ]);

  exit;
}


$data = json_decode(
  file_get_contents('php://input'),
  true
);


$notice_id =
  (int)($data['notice_id'] ?? 0);


if(!$notice_id){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' => 'Invalid notice ID.'
  ]);

  exit;
}


$stmt = $conn->prepare("
  DELETE FROM notices
  WHERE id = ?
");


$stmt->bind_param(
  'i',
  $notice_id
);


if($stmt->execute()){

  echo json_encode([
    'success' => true,
    'message' => 'Notice deleted.'
  ]);

} else {

  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' => 'Failed to delete notice.'
  ]);

}


$stmt->close();
$conn->close();

?>