<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';

if($_SERVER['REQUEST_METHOD'] !== 'POST'){
  http_response_code(405);
  echo json_encode(['success' => false, 'error' => 'Method not allowed.']);
  exit;
}

require_once '../config/db.php';
require_once __DIR__ . '/../config/notifications.php';

if(empty($_SESSION['user_id']) || ($_SESSION['role'] ?? '') !== 'admin'){
  http_response_code(403);
  echo json_encode(['success' => false, 'error' => 'Admin access required.']);
  exit;
}

/*
  Review moderation hides only the written review text from public view.
  The star rating is never changed or removed, so provider averages stay
  the same and moderation cannot be used to favour or penalise a provider.
*/

$data = json_decode(file_get_contents('php://input'), true);

$ratingId = (int)($data['rating_id'] ?? 0);
$hide = !empty($data['hidden']);
$reason = preg_replace('/\s+/', ' ', trim((string)($data['reason'] ?? '')));
$adminId = (int)$_SESSION['user_id'];

if($ratingId <= 0){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Review ID required.']);
  exit;
}

$reasonLength = function_exists('mb_strlen') ? mb_strlen($reason) : strlen($reason);

if($hide && ($reasonLength < 3 || $reasonLength > 255)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Enter a reason for hiding this review (3 to 255 characters).']);
  exit;
}

$stmt = $conn->prepare('
  SELECT r.id, r.rater_id, sr.service_type, provider.full_name AS provider_name
  FROM ratings r
  JOIN service_requests sr ON sr.id = r.request_id
  JOIN users provider ON provider.id = r.provider_id
  WHERE r.id = ?
  LIMIT 1
');
$stmt->bind_param('i', $ratingId);
$stmt->execute();
$rating = $stmt->get_result()->fetch_assoc();
$stmt->close();

if(!$rating){
  http_response_code(404);
  echo json_encode(['success' => false, 'error' => 'Review not found.']);
  $conn->close();
  exit;
}

if($hide){
  $stmt = $conn->prepare('
    UPDATE ratings
    SET review_hidden = 1,
        review_hidden_reason = ?,
        review_hidden_by = ?,
        review_hidden_at = NOW()
    WHERE id = ?
  ');
  $stmt->bind_param('sii', $reason, $adminId, $ratingId);
} else {
  $stmt = $conn->prepare('
    UPDATE ratings
    SET review_hidden = 0,
        review_hidden_reason = NULL,
        review_hidden_by = NULL,
        review_hidden_at = NULL
    WHERE id = ?
  ');
  $stmt->bind_param('i', $ratingId);
}

if(!$stmt->execute()){
  $stmt->close();
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Unable to update the review.']);
  $conn->close();
  exit;
}

$stmt->close();

$serviceLabel = $rating['service_type'] ?: 'a completed service';

createSGPSNotification(
  $conn,
  (int)$rating['rater_id'],
  $hide ? 'Review Hidden' : 'Review Restored',
  $hide
    /* Reason first, so the notification preview shows it. */
    ? 'Reason: ' . $reason . '. Your review of ' . $rating['provider_name'] . ' (' . $serviceLabel . ') was hidden by the HOA. Your star rating still counts.'
    : 'Your review of ' . $rating['provider_name'] . ' (' . $serviceLabel . ') is visible again.',
  'rating',
  null,
  $ratingId
);

echo json_encode([
  'success' => true,
  'message' => $hide ? 'Review text hidden. The star rating still counts.' : 'Review is visible again.'
]);

$conn->close();

?>
