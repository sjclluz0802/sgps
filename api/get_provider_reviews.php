<?php

header('Content-Type: application/json');
require_once __DIR__ . '/../config/session.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}

require_once '../config/db.php';

$provider_id = (int)($_GET['provider_id'] ?? 0);
/* Optional: only the reviews of one of the provider's services. */
$service_id = (int)($_GET['service_id'] ?? 0);
require_once __DIR__ . '/../config/schema.php';
sgpsEnsureServiceIdColumn($conn);

if(!$provider_id){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Provider ID required.']);
  exit;
}

$stmt = $conn->prepare('
  SELECT s.user_id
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
    COUNT(*) AS total_ratings,
    COALESCE(AVG(r.stars), 0) AS average_rating,
    COALESCE(SUM(CASE WHEN TRIM(COALESCE(r.review, "")) <> "" AND r.review_hidden = 0 THEN 1 ELSE 0 END), 0) AS review_count
  FROM ratings r
  JOIN service_requests sr
    ON sr.id = r.request_id
  WHERE r.provider_id = ?
    AND sr.provider_id = ?
    AND sr.status = "done"
    AND (? = 0 OR sr.service_id = ?)
');
$stmt->bind_param('iiii', $provider_id, $provider_id, $service_id, $service_id);
$stmt->execute();
$summary = $stmt->get_result()->fetch_assoc();
$stmt->close();

$stmt = $conn->prepare('
  SELECT
    r.stars,
    r.review,
    r.created_at,
    sr.id AS request_id,
    sr.service_type,
    sr.updated_at AS completed_at,
    u.full_name AS reviewer_name
  FROM ratings r
  JOIN service_requests sr
    ON sr.id = r.request_id
  JOIN users u
    ON u.id = r.rater_id
  WHERE r.provider_id = ?
    AND sr.provider_id = ?
    AND sr.status = "done"
    AND TRIM(COALESCE(r.review, "")) <> ""
    AND r.review_hidden = 0
    AND (? = 0 OR sr.service_id = ?)
  ORDER BY r.created_at DESC
  LIMIT 10
');
$stmt->bind_param('iiii', $provider_id, $provider_id, $service_id, $service_id);
$stmt->execute();
$result = $stmt->get_result();

$reviews = [];
while($row = $result->fetch_assoc()){
  $reviews[] = [
    'request_id' => (int)$row['request_id'],
    'reviewer_name' => $row['reviewer_name'],
    'service_type' => $row['service_type'],
    'stars' => (int)$row['stars'],
    'review' => $row['review'],
    'completed_at' => $row['completed_at'],
    'created_at' => $row['created_at']
  ];
}

$stmt->close();
$conn->close();

echo json_encode([
  'success' => true,
  'average_rating' => round((float)($summary['average_rating'] ?? 0), 2),
  'total_ratings' => (int)($summary['total_ratings'] ?? 0),
  'review_count' => (int)($summary['review_count'] ?? 0),
  'reviews' => $reviews
]);

?>
