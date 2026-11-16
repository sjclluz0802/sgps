<?php
/*
  A provider's schedule for the calendar (today to about 3 months ahead).

  Residents get: weekly working hours, days off (dates only) and booked
  times (date and time only, never who booked). The provider looking at
  their own schedule also gets the reasons for days off and the name of
  the resident for each job.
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
sgpsEnsureScheduleTables($conn);

$viewerId = (int)$_SESSION['user_id'];
$providerId = (int)($_GET['provider_id'] ?? $viewerId);
$own = $providerId === $viewerId;

$stmt = $conn->prepare("SELECT id FROM users WHERE id = ? AND status = 'active' LIMIT 1");
$stmt->bind_param('i', $providerId);
$stmt->execute();
$exists = (bool)$stmt->get_result()->fetch_assoc();
$stmt->close();
if(!$exists){
  http_response_code(404);
  echo json_encode(['success' => false, 'error' => 'Provider not found.']);
  exit;
}

$today = date('Y-m-d');
$until = date('Y-m-d', strtotime('+' . SGPS_SCHEDULE_DAYS_AHEAD . ' days'));

$weekly = sgpsWeeklyHours($conn, $providerId);

$stmt = $conn->prepare('SELECT off_date, reason FROM provider_days_off WHERE user_id = ? AND off_date BETWEEN ? AND ? ORDER BY off_date');
$stmt->bind_param('iss', $providerId, $today, $until);
$stmt->execute();
$res = $stmt->get_result();
$daysOff = [];
while($r = $res->fetch_assoc()){
  $daysOff[] = $own ? ['date' => $r['off_date'], 'reason' => $r['reason']] : ['date' => $r['off_date']];
}
$stmt->close();

$stmt = $conn->prepare("
  SELECT rq.preferred_date, rq.preferred_time, rq.status, rq.service_type, u.full_name
  FROM service_requests rq
  LEFT JOIN users u ON u.id = rq.requester_id
  WHERE rq.provider_id = ? AND rq.status IN ('pending','confirmed')
    AND rq.preferred_date BETWEEN ? AND ? AND rq.preferred_time IS NOT NULL
  ORDER BY rq.preferred_date, rq.preferred_time
");
$stmt->bind_param('iss', $providerId, $today, $until);
$stmt->execute();
$res = $stmt->get_result();
$booked = [];
while($r = $res->fetch_assoc()){
  $item = ['date' => $r['preferred_date'], 'time' => substr($r['preferred_time'], 0, 5)];
  if($own){
    $item['status'] = $r['status'];
    $item['service'] = $r['service_type'];
    $item['resident'] = $r['full_name'];
  }
  $booked[] = $item;
}
$stmt->close();

echo json_encode([
  'success' => true,
  'own' => $own,
  'has_schedule' => count($weekly) > 0 || count($daysOff) > 0,
  'weekly' => (object)$weekly,
  'days_off' => $daysOff,
  'booked' => $booked,
  'slot_minutes' => SGPS_SLOT_MINUTES,
  'default_hours' => ['start' => SGPS_OPEN_DEFAULT, 'end' => SGPS_CLOSE_DEFAULT],
  'today' => $today,
  'now' => date('H:i'),
  'until' => $until
]);
$conn->close();
