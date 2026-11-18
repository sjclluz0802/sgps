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
/*
  Admin → Service Listings / Business Listings → Delete.
  Only pending or rejected listings can be deleted (e.g. spam or duplicates).
  An approved listing is disabled first, so the owner is told before it goes.
*/
if(empty($_SESSION['user_id']) || ($_SESSION['role'] ?? '') !== 'admin') sgpsFail(403, 'Admin access required.');

$type = (string)($data['type'] ?? '');
$id = (int)($data['id'] ?? 0);
if($id <= 0 || !in_array($type, ['service', 'business'], true)) sgpsFail(400, 'Invalid request.');

if($type === 'service'){
  $stmt = $conn->prepare('SELECT id, user_id AS owner_id, title AS name, verification_status AS status FROM service_profiles WHERE id = ?');
} else {
  $stmt = $conn->prepare('SELECT id, owner_user_id AS owner_id, business_name AS name, status, permit_image FROM businesses WHERE id = ?');
}
$stmt->bind_param('i', $id);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();

if(!$row) sgpsFail(404, 'Listing not found.');
if($row['status'] === 'approved') sgpsFail(400, 'Disable this listing first, then delete it.');

require_once __DIR__ . '/../config/documents.php';
sgpsDeleteListingDocuments($conn, $type, $id);

$stmt = $conn->prepare($type === 'service' ? 'DELETE FROM service_profiles WHERE id = ?' : 'DELETE FROM businesses WHERE id = ?');
$stmt->bind_param('i', $id);
$stmt->execute();
$stmt->close();

$ownerId = (int)($row['owner_id'] ?? 0);
if($type === 'service' && $ownerId) sgpsDemoteIfNotProvider($conn, $ownerId);
if($type === 'business') sgpsDeletePermitFile($row['permit_image'] ?? null);

if($ownerId){
  createSGPSNotification($conn, $ownerId,
    $type === 'service' ? 'Service Listing Removed' : 'Business Listing Removed',
    'Your ' . ($type === 'service' ? 'service' : 'business') . ' listing "' . $row['name'] . '" was removed by the HOA. You may submit a new one.',
    $type === 'service' ? 'service' : 'business', null, null);
}

echo json_encode(['success' => true, 'message' => 'Listing deleted.']);
$conn->close();
