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
require_once __DIR__ . '/../config/schema.php';
sgpsEnsureServiceIdColumn($conn);

$result = $conn->query(
  'SELECT
      s.id,
      s.title,
      s.category,
      s.description,
      s.availability,
      s.map_lat,
      s.map_lng,
      COALESCE((
        SELECT ROUND(AVG(rt.stars), 2)
        FROM ratings rt
        JOIN service_requests rated_request ON rated_request.id = rt.request_id
        WHERE rated_request.service_id = s.id
          AND rated_request.status = "done"
      ), 0) AS rating,
      (SELECT COUNT(*) FROM service_requests sr WHERE sr.service_id = s.id AND sr.status = "done") AS total_jobs,
      s.created_at,

      u.id AS user_id,
      u.full_name,
      u.block,
      u.lot,
      u.contact_number

   FROM service_profiles s

   JOIN users u
      ON s.user_id = u.id

   WHERE s.verification_status = "approved"
   AND u.status = "active"

   ORDER BY u.full_name ASC'
);

if(!$result){
  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' => 'Failed to load professionals.'
  ]);

  $conn->close();
  exit;
}

$professionals = [];

while($row = $result->fetch_assoc()){
  $professionals[] = $row;
}

echo json_encode([
  'success' => true,
  'professionals' => $professionals
]);

$conn->close();

?>
