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

$sql = "
  SELECT
    b.id,
    b.owner_user_id,
    b.business_name,
    b.category,
    b.description,
    b.block,
    b.lot,
    b.contact_number,
    b.operating_hours,
    b.status,
    b.created_at,
    b.approved_at,
    b.permit_number,
    b.permit_expiry,
    (b.permit_image IS NOT NULL AND b.permit_image <> '') AS has_permit_image,
    (SELECT COUNT(*) FROM listing_documents d WHERE d.listing_type = 'business' AND d.listing_id = b.id) AS doc_count,
    b.disclosure_consent_at,

    u.full_name AS owner_name

  FROM businesses b

  LEFT JOIN users u
    ON b.owner_user_id = u.id

  ORDER BY b.created_at DESC
";


$result = $conn->query($sql);


if(!$result){

  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' => 'Failed to load businesses.'
  ]);

  exit;
}


$businesses = [];


while($row = $result->fetch_assoc()){

  $businesses[] = $row;

}


echo json_encode([
  'success' => true,
  'businesses' => $businesses
]);


$conn->close();

?>