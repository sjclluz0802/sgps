<?php
/*
  A provider's days off (dates only, never the reason), from today up to
  SGPS_DAYS_AHEAD days ahead. Request a Service fades these days on the
  calendar so residents can't pick them.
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

echo json_encode(['success' => true, 'days_off' => sgpsDaysOff($conn, $providerId, false)]);
$conn->close();
