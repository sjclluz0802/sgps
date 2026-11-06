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

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}

$data = json_decode(file_get_contents('php://input'), true);
if(!is_array($data)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid request data.']);
  exit;
}

$rater_id = (int)$_SESSION['user_id'];
$request_id = (int)($data['request_id'] ?? 0);
$provider_id = (int)($data['provider_id'] ?? 0);
$stars = (int)($data['stars'] ?? 0);
$review = trim((string)($data['review'] ?? ''));

if(!$request_id || !$provider_id || $stars < 1 || $stars > 5){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid rating data.']);
  exit;
}

if($rater_id === $provider_id){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'You cannot rate yourself.']);
  exit;
}

if(strlen($review) > 1000){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Review must be 1,000 characters or fewer.']);
  exit;
}

/*
  A rating belongs to one concrete completed service request.
  This is the authoritative eligibility check and prevents a user
  from rating a provider for a job that is not theirs or not done.
*/
$stmt = $conn->prepare('
  SELECT sr.id
  FROM service_requests sr
  JOIN service_profiles sp
    ON sp.user_id = sr.provider_id
  JOIN users provider
    ON provider.id = sr.provider_id
  WHERE sr.id = ?
    AND sr.requester_id = ?
    AND sr.provider_id = ?
    AND sr.status = "done"
    AND sp.verification_status = "approved"
    AND provider.status = "active"
  LIMIT 1
');
$stmt->bind_param('iii', $request_id, $rater_id, $provider_id);
$stmt->execute();
$completedRequest = $stmt->get_result()->fetch_assoc();
$stmt->close();

if(!$completedRequest){
  http_response_code(403);
  echo json_encode([
    'success' => false,
    'error' => 'You can only rate one of your completed service requests.'
  ]);
  exit;
}

$conn->begin_transaction();

try {
  $stmt = $conn->prepare('SELECT id FROM ratings WHERE request_id = ? LIMIT 1');
  $stmt->bind_param('i', $request_id);
  $stmt->execute();
  $existing = $stmt->get_result()->fetch_assoc();
  $stmt->close();

  if($existing){
    $rating_id = (int)$existing['id'];
    $stmt = $conn->prepare('
      UPDATE ratings
      SET stars = ?, review = ?, created_at = NOW()
      WHERE id = ? AND rater_id = ? AND provider_id = ? AND request_id = ?
    ');
    $stmt->bind_param('isiiii', $stars, $review, $rating_id, $rater_id, $provider_id, $request_id);
  } else {
    $stmt = $conn->prepare('
      INSERT INTO ratings (request_id, rater_id, provider_id, stars, review)
      VALUES (?, ?, ?, ?, ?)
    ');
    $stmt->bind_param('iiiis', $request_id, $rater_id, $provider_id, $stars, $review);
  }

  if(!$stmt->execute()){
    throw new Exception('Rating save failed.');
  }
  $stmt->close();

  /*
    Provider averages are computed from ratings attached to completed
    service requests only. Each completed request can contribute at most
    one rating because ratings.request_id is unique.
  */
  $stmt = $conn->prepare('
    SELECT COALESCE(AVG(r.stars), 0) AS avg_rating
    FROM ratings r
    JOIN service_requests sr
      ON sr.id = r.request_id
    WHERE r.provider_id = ?
      AND sr.provider_id = ?
      AND sr.status = "done"
  ');
  $stmt->bind_param('ii', $provider_id, $provider_id);
  $stmt->execute();
  $row = $stmt->get_result()->fetch_assoc();
  $stmt->close();

  $newRating = round((float)($row['avg_rating'] ?? 0), 2);

  $stmt = $conn->prepare('UPDATE service_profiles SET rating = ? WHERE user_id = ?');
  $stmt->bind_param('di', $newRating, $provider_id);
  if(!$stmt->execute()){
    throw new Exception('Provider rating update failed.');
  }
  $stmt->close();

  $conn->commit();

  createSGPSNotification(
    $conn,
    $provider_id,
    $existing ? 'Review Updated' : 'New Provider Review',
    ($existing ? 'A resident updated a review for a completed service.' : 'You received a new review for a completed service.') . ' Rating: ' . $stars . '/5.',
    'rating',
    'myservices',
    $request_id
  );

} catch(Throwable $e){
  $conn->rollback();
  error_log('SGPS rating error: ' . $e->getMessage());
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Unable to save the rating. Please try again.']);
  $conn->close();
  exit;
}

$conn->close();

echo json_encode([
  'success' => true,
  'message' => $existing ? 'Review updated successfully.' : 'Review submitted successfully.',
  'request_id' => $request_id,
  'new_rating' => $newRating
]);

?>
