<?php
/*
  Times a provider is already booked (pending or confirmed requests), from
  today up to SGPS_DAYS_AHEAD days ahead. Used by Request a Service to gray
  out times on the scroll wheel. Only dates and times are returned, never
  who made the request.
*/

header('Content-Type: application/json');
require_once __DIR__ . '/../config/session.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}

require_once '../config/db.php';
require_once __DIR__ . '/../config/schedule.php';

$providerId = (int)($_GET['provider_id'] ?? 0);
if($providerId <= 0){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Provider ID required.']);
  exit;
}

$today = date('Y-m-d');
$until = date('Y-m-d', strtotime('+' . SGPS_DAYS_AHEAD . ' days'));

$stmt = $conn->prepare("
  SELECT preferred_date, preferred_time
  FROM service_requests
  WHERE provider_id = ? AND status IN ('pending','confirmed')
    AND preferred_date BETWEEN ? AND ? AND preferred_time IS NOT NULL
  ORDER BY preferred_date, preferred_time
");
$stmt->bind_param('iss', $providerId, $today, $until);
$stmt->execute();
$res = $stmt->get_result();
$booked = [];
while($r = $res->fetch_assoc()){
  $booked[] = ['date' => $r['preferred_date'], 'time' => substr($r['preferred_time'], 0, 5)];
}
$stmt->close();

echo json_encode([
  'success' => true,
  'booked' => $booked,
  'today' => $today,
  'until' => $until,
  'gap_minutes' => SGPS_BOOKING_GAP,
  'minute_step' => SGPS_MINUTE_STEP
]);
$conn->close();
