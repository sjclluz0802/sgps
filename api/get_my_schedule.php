<?php
/*
  My Services → My Schedule: the provider's own days off (with reasons) and
  upcoming jobs (pending or confirmed requests, with the resident's name),
  from today up to SGPS_DAYS_AHEAD days ahead.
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

$userId = (int)$_SESSION['user_id'];
$today = date('Y-m-d');
$until = date('Y-m-d', strtotime('+' . SGPS_DAYS_AHEAD . ' days'));

$stmt = $conn->prepare("
  SELECT rq.preferred_date, rq.preferred_time, rq.status, rq.service_type, u.full_name
  FROM service_requests rq
  LEFT JOIN users u ON u.id = rq.requester_id
  WHERE rq.provider_id = ? AND rq.status IN ('pending','confirmed')
    AND rq.preferred_date BETWEEN ? AND ?
  ORDER BY rq.preferred_date, rq.preferred_time
");
$stmt->bind_param('iss', $userId, $today, $until);
$stmt->execute();
$res = $stmt->get_result();
$jobs = [];
while($r = $res->fetch_assoc()){
  $jobs[] = [
    'date' => $r['preferred_date'],
    'time' => $r['preferred_time'] ? substr($r['preferred_time'], 0, 5) : null,
    'status' => $r['status'],
    'service' => $r['service_type'],
    'resident' => $r['full_name']
  ];
}
$stmt->close();

echo json_encode([
  'success' => true,
  'days_off' => sgpsDaysOff($conn, $userId, true),
  'jobs' => $jobs,
  'today' => $today,
  'until' => $until
]);
$conn->close();
