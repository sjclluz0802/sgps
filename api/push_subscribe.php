<?php
/*
  Saves this browser's push subscription for the signed-in user
  (My Profile → Push notifications, or the "Turn on" banner).
  POST JSON { subscription: { endpoint, keys: { p256dh, auth } } }
  A device belongs to one account at a time: signing in with another
  account on the same browser moves the subscription to that account.
*/

header('Content-Type: application/json');
require_once __DIR__ . '/../config/session.php';

if($_SERVER['REQUEST_METHOD'] !== 'POST'){
  http_response_code(405);
  echo json_encode(['success' => false, 'error' => 'Method not allowed.']);
  exit;
}

require_once '../config/db.php';
require_once __DIR__ . '/../config/push.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}
if(!sgpsPushConfig($conn)){
  http_response_code(503);
  echo json_encode(['success' => false, 'error' => 'Push notifications are not set up on this site yet.']);
  exit;
}

$data = json_decode(file_get_contents('php://input'), true) ?: [];
$sub = is_array($data['subscription'] ?? null) ? $data['subscription'] : [];
$endpoint = trim((string)($sub['endpoint'] ?? ''));
$p256dh = trim((string)($sub['keys']['p256dh'] ?? ''));
$auth = trim((string)($sub['keys']['auth'] ?? ''));

$validEndpoint = filter_var($endpoint, FILTER_VALIDATE_URL) && (stripos($endpoint, 'https://') === 0 || getenv('SGPS_PUSH_ALLOW_HTTP')) && strlen($endpoint) <= 2000;
$validKeys = strlen(sgpsB64UrlDecode($p256dh)) === 65 && strlen(sgpsB64UrlDecode($auth)) >= 16;
if(!$validEndpoint || !$validKeys){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'This browser sent an invalid subscription.']);
  exit;
}

sgpsEnsurePushTable($conn);
$userId = (int)$_SESSION['user_id'];
$hash = hash('sha256', $endpoint);
$agent = substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 250);

$stmt = $conn->prepare('
  INSERT INTO push_subscriptions (user_id, endpoint, endpoint_hash, p256dh, auth, user_agent)
  VALUES (?, ?, ?, ?, ?, ?)
  ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), p256dh = VALUES(p256dh), auth = VALUES(auth), user_agent = VALUES(user_agent)
');
$stmt->bind_param('isssss', $userId, $endpoint, $hash, $p256dh, $auth, $agent);
$ok = $stmt->execute();
$stmt->close();

echo json_encode($ok
  ? ['success' => true, 'message' => 'Push notifications are on for this device.']
  : ['success' => false, 'error' => 'Unable to turn on push notifications. Please try again.']);
$conn->close();
