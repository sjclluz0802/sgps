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
require_once __DIR__ . '/../config/account_delete.php';

function sgpsFail(int $code, string $message){
  http_response_code($code);
  echo json_encode(['success' => false, 'error' => $message]);
  exit;
}

$data = json_decode(file_get_contents('php://input'), true) ?: [];
/* My Services → My Listing → Remove listing (the owner). */
if(empty($_SESSION['user_id'])) sgpsFail(401, 'Not logged in.');
$userId = (int)$_SESSION['user_id'];

$stmt = $conn->prepare('SELECT s.id, s.title, u.full_name FROM service_profiles s JOIN users u ON u.id = s.user_id WHERE s.user_id = ? LIMIT 1');
$stmt->bind_param('i', $userId);
$stmt->execute();
$listing = $stmt->get_result()->fetch_assoc();
$stmt->close();
if(!$listing) sgpsFail(404, 'You have no service listing.');

$stmt = $conn->prepare('DELETE FROM service_profiles WHERE user_id = ?');
$stmt->bind_param('i', $userId);
$stmt->execute();
$stmt->close();

sgpsDemoteIfNotProvider($conn, $userId);

$stmt = $conn->prepare('SELECT role FROM users WHERE id = ?');
$stmt->bind_param('i', $userId);
$stmt->execute();
$role = $stmt->get_result()->fetch_assoc()['role'] ?? 'resident';
$stmt->close();
$_SESSION['role'] = $role;

notifySGPSAdmins($conn, 'Service Listing Removed',
  $listing['full_name'] . ' removed their service listing "' . $listing['title'] . '".', 'service', 'admin', null);

echo json_encode([
  'success' => true,
  'role' => $role,
  'message' => $role === 'provider'
    ? 'Listing removed. You can still finish your open requests in My Services.'
    : 'Listing removed.'
]);
$conn->close();
