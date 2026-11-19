<?php
/*
  Removes this browser's push subscription (My Profile switch off, or
  signing out). POST JSON { endpoint }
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

$data = json_decode(file_get_contents('php://input'), true) ?: [];
$endpoint = trim((string)($data['endpoint'] ?? ''));

sgpsEnsurePushTable($conn);
$userId = (int)$_SESSION['user_id'];
$hash = hash('sha256', $endpoint);
$stmt = $conn->prepare('DELETE FROM push_subscriptions WHERE endpoint_hash = ? AND user_id = ?');
$stmt->bind_param('si', $hash, $userId);
$stmt->execute();
$stmt->close();

echo json_encode(['success' => true, 'message' => 'Push notifications are off for this device.']);
$conn->close();
