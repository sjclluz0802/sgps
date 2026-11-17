<?php
/*
  Provider adds or removes a day off (My Services → My Schedule).
  Body: { action: "add" | "remove", date: "YYYY-MM-DD", reason?: string }
  The reason is shown only to the provider. Requests already made for that
  day are not changed; the provider can still confirm or cancel them.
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
  echo json_encode(['success' => false, 'error' => 'Only service providers can set days off.']);
  exit;
}

sgpsEnsureDaysOffTable($conn);
$userId = (int)$_SESSION['user_id'];
$data = json_decode(file_get_contents('php://input'), true) ?: [];
$action = (string)($data['action'] ?? '');
$date = (string)($data['date'] ?? '');
$reason = trim(preg_replace('/\s+/', ' ', (string)($data['reason'] ?? '')));

$d = DateTime::createFromFormat('Y-m-d', $date);
if(!$d || $d->format('Y-m-d') !== $date){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid date.']);
  exit;
}

if($action === 'add'){
  if($date < date('Y-m-d') || $date > date('Y-m-d', strtotime('+' . SGPS_DAYS_AHEAD . ' days'))){
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Please pick a date from today up to 3 months ahead.']);
    exit;
  }
  if(mb_strlen($reason) > 100) $reason = mb_substr($reason, 0, 100);
  $reasonDb = $reason === '' ? null : $reason;
  $stmt = $conn->prepare('INSERT INTO provider_days_off (user_id, off_date, reason) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE reason = VALUES(reason)');
  $stmt->bind_param('iss', $userId, $date, $reasonDb);
  $stmt->execute();
  $stmt->close();

  $stmt = $conn->prepare("SELECT COUNT(*) AS c FROM service_requests WHERE provider_id = ? AND preferred_date = ? AND status IN ('pending','confirmed')");
  $stmt->bind_param('is', $userId, $date);
  $stmt->execute();
  $open = (int)$stmt->get_result()->fetch_assoc()['c'];
  $stmt->close();

  echo json_encode([
    'success' => true,
    'message' => $open > 0
      ? 'Day off saved. You still have ' . $open . ' request' . ($open === 1 ? '' : 's') . ' that day: confirm or cancel ' . ($open === 1 ? 'it' : 'them') . ' in Incoming Requests.'
      : 'Day off saved.'
  ]);
} elseif($action === 'remove'){
  $stmt = $conn->prepare('DELETE FROM provider_days_off WHERE user_id = ? AND off_date = ?');
  $stmt->bind_param('is', $userId, $date);
  $stmt->execute();
  $stmt->close();
  echo json_encode(['success' => true, 'message' => 'Day off removed.']);
} else {
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid request.']);
}
$conn->close();
