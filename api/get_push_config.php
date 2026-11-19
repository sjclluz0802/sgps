<?php
/*
  Tells the browser whether push notifications are set up on this site and
  gives the public key it needs to subscribe (config/push.php).
*/

header('Content-Type: application/json');
require_once __DIR__ . '/../config/session.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}

require_once '../config/db.php';
require_once __DIR__ . '/../config/push.php';

$config = sgpsPushConfig($conn);
$subscribed = false;
$endpoint = (string)($_GET['endpoint'] ?? '');
if($config && $endpoint !== ''){
  sgpsEnsurePushTable($conn);
  $hash = hash('sha256', $endpoint);
  $userId = (int)$_SESSION['user_id'];
  $stmt = $conn->prepare('SELECT 1 FROM push_subscriptions WHERE endpoint_hash = ? AND user_id = ? LIMIT 1');
  $stmt->bind_param('si', $hash, $userId);
  $stmt->execute();
  $subscribed = (bool)$stmt->get_result()->fetch_assoc();
  $stmt->close();
}

echo json_encode([
  'success' => true,
  'enabled' => (bool)$config,
  'public_key' => $config['public'] ?? null,
  'subscribed' => $subscribed
]);
$conn->close();
