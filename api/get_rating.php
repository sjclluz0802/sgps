<?php

header('Content-Type: application/json');
require_once __DIR__ . '/../config/session.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}

require_once '../config/db.php';

$rater_id = (int)$_SESSION['user_id'];
$request_id = (int)($_GET['request_id'] ?? 0);

if(!$request_id){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Service request ID required.']);
  exit;
}

$stmt = $conn->prepare('
  SELECT
    sr.id AS request_id,
    sr.provider_id,
    sr.service_type,
    r.stars,
    r.review
  FROM service_requests sr
  LEFT JOIN ratings r
    ON r.request_id = sr.id
  WHERE sr.id = ?
    AND sr.requester_id = ?
    AND sr.status = "done"
  LIMIT 1
');
$stmt->bind_param('ii', $request_id, $rater_id);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();
$conn->close();

if(!$row){
  http_response_code(404);
  echo json_encode([
    'success' => false,
    'error' => 'Completed service request not found.'
  ]);
  exit;
}

echo json_encode([
  'success' => true,
  'existing' => $row['stars'] !== null,
  'request_id' => (int)$row['request_id'],
  'provider_id' => (int)$row['provider_id'],
  'service_type' => $row['service_type'],
  'stars' => $row['stars'] !== null ? (int)$row['stars'] : null,
  'review' => $row['review'] ?? ''
]);

?>
