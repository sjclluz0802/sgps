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
/* My Services → My Listings → Remove (the owner, one listing at a time). */
if(empty($_SESSION['user_id'])) sgpsFail(401, 'Not logged in.');
$userId = (int)$_SESSION['user_id'];

require_once __DIR__ . '/../config/schema.php';
sgpsEnsureServiceIdColumn($conn);

/* Which listing: service_id, or the only one if the account has just one. */
$serviceId = (int)($data['service_id'] ?? 0);
if($serviceId > 0){
  $stmt = $conn->prepare('SELECT s.id, s.title, u.full_name FROM service_profiles s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.user_id = ? LIMIT 1');
  $stmt->bind_param('ii', $serviceId, $userId);
} else {
  $stmt = $conn->prepare('SELECT s.id, s.title, u.full_name FROM service_profiles s JOIN users u ON u.id = s.user_id WHERE s.user_id = ? AND (SELECT COUNT(*) FROM service_profiles x WHERE x.user_id = s.user_id) = 1 LIMIT 1');
  $stmt->bind_param('i', $userId);
}
$stmt->execute();
$listing = $stmt->get_result()->fetch_assoc();
$stmt->close();
if(!$listing) sgpsFail(404, 'Service listing not found.');
$serviceId = (int)$listing['id'];

/* Jobs that are still open must be finished or cancelled first. */
$stmt = $conn->prepare("SELECT COUNT(*) AS c FROM service_requests WHERE service_id = ? AND status IN ('pending','confirmed')");
$stmt->bind_param('i', $serviceId);
$stmt->execute();
$open = (int)$stmt->get_result()->fetch_assoc()['c'];
$stmt->close();
if($open > 0){
  sgpsFail(400, 'This service still has ' . $open . ' open request' . ($open === 1 ? '' : 's') . '. Finish or cancel ' . ($open === 1 ? 'it' : 'them') . ' in Incoming Requests first.');
}

require_once __DIR__ . '/../config/documents.php';
sgpsDeleteListingDocuments($conn, 'service', $serviceId);

$stmt = $conn->prepare('DELETE FROM service_profiles WHERE id = ? AND user_id = ?');
$stmt->bind_param('ii', $serviceId, $userId);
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
  'message' => 'Listing removed.'
]);
$conn->close();
