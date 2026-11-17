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

$requester_id = (int)$_SESSION['user_id'];
$provider_id = (int)($data['provider_id'] ?? 0);
$preferred_date = trim($data['preferred_date'] ?? '');
$preferred_time = trim($data['preferred_time'] ?? '');
$notes = trim($data['notes'] ?? '');

if(!$provider_id || !$preferred_date || !$preferred_time){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Provider, preferred date and preferred time are required.']);
  exit;
}

if($provider_id === $requester_id){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'You cannot request your own service.']);
  exit;
}

$date = DateTime::createFromFormat('Y-m-d', $preferred_date);
$validDate = $date && $date->format('Y-m-d') === $preferred_date;
$today = new DateTime('today');
if(!$validDate || $date < $today){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Please select today or a future date.']);
  exit;
}

/* Preferred time, HH:MM (24-hour, as sent by the time picker). */
if(!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $preferred_time)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Please select a valid time.']);
  exit;
}
$scheduled = DateTime::createFromFormat('Y-m-d H:i', $preferred_date . ' ' . $preferred_time);
if(!$scheduled || $scheduled <= new DateTime('now')){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Please pick a time later than now.']);
  exit;
}
$preferred_time_db = $preferred_time . ':00';

if(strlen($notes) > 1000){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Notes are too long.']);
  exit;
}

require_once __DIR__ . '/../config/schema.php';
sgpsEnsureServiceIdColumn($conn);

/* The service the resident picked. A provider can list several services;
   without service_id the provider's first approved service is used. */
$service_id = (int)($data['service_id'] ?? 0);
$stmt = $conn->prepare('
  SELECT u.id, s.id AS service_id, s.title, s.availability
  FROM users u
  JOIN service_profiles s ON s.user_id = u.id
  WHERE u.id = ? AND u.role = "provider" AND u.status = "active"
    AND s.verification_status = "approved"
    AND (? = 0 OR s.id = ?)
  ORDER BY s.id ASC
  LIMIT 1
');
$stmt->bind_param('iii', $provider_id, $service_id, $service_id);
$stmt->execute();
$provider = $stmt->get_result()->fetch_assoc();
$stmt->close();
if(!$provider){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Selected provider is not available.']);
  exit;
}

if($provider['availability'] === 'offline'){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Selected provider is currently offline.']);
  exit;
}

/* Not more than 3 months ahead, and not within 30 minutes of another
   pending or confirmed request for this provider (config/schedule.php). */
require_once __DIR__ . '/../config/schedule.php';
$slotProblem = sgpsCheckRequestTime($conn, $provider_id, $preferred_date, $preferred_time);
if($slotProblem !== null){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => $slotProblem]);
  exit;
}
$service_type = $provider['title'];
$service_id = (int)$provider['service_id'];
$stmt = $conn->prepare('INSERT INTO service_requests (requester_id, provider_id, service_id, service_type, preferred_date, preferred_time, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, "pending")');
$stmt->bind_param('iiissss', $requester_id, $provider_id, $service_id, $service_type, $preferred_date, $preferred_time_db, $notes);

if($stmt->execute()){
  $requestId = (int)$stmt->insert_id;

  createSGPSNotification(
    $conn,
    $provider_id,
    'New Service Request',
    'You received a new request for "' . $service_type . '" on ' . $scheduled->format('M j, Y \a\t g:i A') . '.',
    'request',
    'myservices',
    $requestId
  );

  echo json_encode(['success' => true, 'message' => 'Service request submitted successfully.']);
} else {
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Failed to submit request.']);
}

$stmt->close();
$conn->close();

?>
