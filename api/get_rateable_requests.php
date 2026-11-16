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
$provider_id = (int)($_GET['provider_id'] ?? 0);
/* Optional: only the completed jobs of one of the provider's services. */
$service_id = (int)($_GET['service_id'] ?? 0);
require_once __DIR__ . '/../config/schema.php';
sgpsEnsureServiceIdColumn($conn);

if(!$provider_id){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Provider ID required.']);
  exit;
}

if($rater_id === $provider_id){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'You cannot rate yourself.']);
  exit;
}

$stmt = $conn->prepare('
  SELECT u.full_name
  FROM service_profiles s
  JOIN users u ON u.id = s.user_id
  WHERE s.user_id = ?
    AND s.verification_status = "approved"
    AND u.status = "active"
  LIMIT 1
');
$stmt->bind_param('i', $provider_id);
$stmt->execute();
$provider = $stmt->get_result()->fetch_assoc();
$stmt->close();

if(!$provider){
  http_response_code(404);
  echo json_encode(['success' => false, 'error' => 'Provider not found.']);
  $conn->close();
  exit;
}

$stmt = $conn->prepare('
  SELECT
    sr.id AS request_id,
    sr.service_type,
    sr.preferred_date,
    sr.requested_at,
    sr.updated_at AS completed_at,
    r.id AS rating_id,
    r.stars,
    r.review,
    r.created_at AS rating_created_at
  FROM service_requests sr
  LEFT JOIN ratings r
    ON r.request_id = sr.id
  WHERE sr.requester_id = ?
    AND sr.provider_id = ?
    AND sr.status = "done"
    AND (? = 0 OR sr.service_id = ?)
  ORDER BY sr.updated_at DESC, sr.id DESC
');
$stmt->bind_param('iiii', $rater_id, $provider_id, $service_id, $service_id);
$stmt->execute();
$result = $stmt->get_result();

$requests = [];
$unratedCount = 0;

while($row = $result->fetch_assoc()){
  $rated = !empty($row['rating_id']);
  if(!$rated){
    $unratedCount++;
  }

  $requests[] = [
    'request_id' => (int)$row['request_id'],
    'service_type' => $row['service_type'],
    'preferred_date' => $row['preferred_date'],
    'requested_at' => $row['requested_at'],
    'completed_at' => $row['completed_at'],
    'rated' => $rated,
    'stars' => $rated ? (int)$row['stars'] : null,
    'review' => $rated ? ($row['review'] ?? '') : '',
    'rating_created_at' => $rated ? $row['rating_created_at'] : null
  ];
}

$stmt->close();
$conn->close();

echo json_encode([
  'success' => true,
  'provider_name' => $provider['full_name'],
  'requests' => $requests,
  'unrated_count' => $unratedCount
]);

?>
