<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';
require_once '../config/db.php';

if(empty($_SESSION['user_id']) || ($_SESSION['role'] ?? '') !== 'admin'){
  http_response_code(403);
  echo json_encode(['success' => false, 'error' => 'Admin access required.']);
  exit;
}

$filter = $_GET['filter'] ?? 'all';

$where = 'TRIM(COALESCE(r.review, "")) <> ""';

if($filter === 'hidden'){
  $where .= ' AND r.review_hidden = 1';
} elseif($filter === 'visible'){
  $where .= ' AND r.review_hidden = 0';
}

$result = $conn->query("
  SELECT
    r.id,
    r.request_id,
    r.stars,
    r.review,
    r.created_at,
    r.review_hidden,
    r.review_hidden_reason,
    r.review_hidden_at,
    sr.service_type,
    provider.full_name AS provider_name,
    reviewer.full_name AS reviewer_name,
    moderator.full_name AS hidden_by_name
  FROM ratings r
  JOIN service_requests sr ON sr.id = r.request_id
  JOIN users provider ON provider.id = r.provider_id
  JOIN users reviewer ON reviewer.id = r.rater_id
  LEFT JOIN users moderator ON moderator.id = r.review_hidden_by
  WHERE $where
  ORDER BY r.created_at DESC
  LIMIT 300
");

if(!$result){
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Unable to load reviews.']);
  $conn->close();
  exit;
}

$reviews = [];

while($row = $result->fetch_assoc()){
  $reviews[] = [
    'id' => (int)$row['id'],
    'request_id' => (int)$row['request_id'],
    'stars' => (int)$row['stars'],
    'review' => $row['review'],
    'created_at' => $row['created_at'],
    'hidden' => (int)$row['review_hidden'] === 1,
    'hidden_reason' => $row['review_hidden_reason'],
    'hidden_at' => $row['review_hidden_at'],
    'hidden_by_name' => $row['hidden_by_name'],
    'service_type' => $row['service_type'],
    'provider_name' => $row['provider_name'],
    'reviewer_name' => $row['reviewer_name']
  ];
}

echo json_encode(['success' => true, 'reviews' => $reviews]);

$conn->close();

?>
