<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);

  echo json_encode([
    'success' => false,
    'error' => 'Not logged in.'
  ]);

  exit;
}

require_once '../config/db.php';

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
    b.map_lat,
    b.map_lng,
    b.created_at
  FROM businesses b
  WHERE b.status = 'approved'
  ORDER BY b.business_name ASC
";

$result = $conn->query($sql);

if(!$result){
  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' => 'Failed to load businesses.'
  ]);

  $conn->close();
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
