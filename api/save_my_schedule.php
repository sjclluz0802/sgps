<?php
/*
  Provider saves their weekly working hours (My Services → My Schedule).
  Body: { days: [ { day: 0-6, start: "HH:MM", end: "HH:MM" }, ... ] }
  Days that are not sent are days off. Sending no days clears the schedule.
*/

header('Content-Type: application/json');
require_once __DIR__ . '/../config/session.php';

if($_SERVER['REQUEST_METHOD'] !== 'POST'){
  http_response_code(405);
  echo json_encode(['success' => false, 'error' => 'Method not allowed.']);
  exit;
}

require_once '../config/db.php';
require_once __DIR__ . '/../config/schedule.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}
if(($_SESSION['role'] ?? '') !== 'provider'){
  http_response_code(403);
  echo json_encode(['success' => false, 'error' => 'Only service providers can set a schedule.']);
  exit;
}

sgpsEnsureScheduleTables($conn);
$userId = (int)$_SESSION['user_id'];
$data = json_decode(file_get_contents('php://input'), true) ?: [];
$days = is_array($data['days'] ?? null) ? $data['days'] : [];

$clean = [];
foreach($days as $d){
  $day = (int)($d['day'] ?? -1);
  $start = (string)($d['start'] ?? '');
  $end = (string)($d['end'] ?? '');
  if($day < 0 || $day > 6 || isset($clean[$day])){
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Invalid day.']);
    exit;
  }
  if(!preg_match('/^([01]\d|2[0-3]):(00|30)$/', $start) || !preg_match('/^([01]\d|2[0-3]):(00|30)$/', $end)){
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Please choose valid start and end times.']);
    exit;
  }
  if(sgpsTimeToMinutes($end) - sgpsTimeToMinutes($start) < SGPS_SLOT_MINUTES){
    $names = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => $names[$day] . ': the end time must be later than the start time.']);
    exit;
  }
  $clean[$day] = [$start, $end];
}

$conn->begin_transaction();
try {
  $stmt = $conn->prepare('DELETE FROM provider_schedules WHERE user_id = ?');
  $stmt->bind_param('i', $userId);
  $stmt->execute();
  $stmt->close();

  $stmt = $conn->prepare('INSERT INTO provider_schedules (user_id, day_of_week, start_time, end_time) VALUES (?, ?, ?, ?)');
  foreach($clean as $day => [$start, $end]){
    $s = $start . ':00';
    $e = $end . ':00';
    $stmt->bind_param('iiss', $userId, $day, $s, $e);
    $stmt->execute();
  }
  $stmt->close();
  $conn->commit();
} catch(Throwable $e){
  $conn->rollback();
  error_log('SGPS save schedule: ' . $e->getMessage());
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Unable to save your schedule. Please try again.']);
  exit;
}

echo json_encode([
  'success' => true,
  'message' => count($clean) ? 'Schedule saved.' : 'Schedule cleared. Residents can pick any day.'
]);
$conn->close();
