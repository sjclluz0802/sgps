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


require_once __DIR__ . '/../config/documents.php';
sgpsEnsureDocumentsTable($conn);

$result = $conn->query("
  SELECT
    (SELECT COUNT(*) FROM listing_documents d WHERE d.listing_type = 'service' AND d.listing_id = s.id) AS doc_count,
    s.id,
    s.user_id,
    s.title,
    s.category,
    s.description,
    s.verification_status,
    s.created_at,

    u.full_name,
    u.block,
    u.lot

  FROM service_profiles s

  JOIN users u
    ON s.user_id = u.id

  ORDER BY
    CASE s.verification_status
      WHEN 'pending' THEN 1
      WHEN 'approved' THEN 2
      WHEN 'rejected' THEN 3
      ELSE 4
    END,
    s.created_at DESC
");


if(!$result){

  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' =>
      'Failed to load service listings.'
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