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
/* Internal Businesses → Remove (the business owner, on their own card). */
if(empty($_SESSION['user_id'])) sgpsFail(401, 'Not logged in.');
$userId = (int)$_SESSION['user_id'];
$businessId = (int)($data['id'] ?? 0);

$stmt = $conn->prepare('SELECT id, business_name, permit_image FROM businesses WHERE id = ? AND owner_user_id = ? LIMIT 1');
$stmt->bind_param('ii', $businessId, $userId);
$stmt->execute();
$business = $stmt->get_result()->fetch_assoc();
$stmt->close();
if(!$business) sgpsFail(404, 'Business not found, or it is not yours.');

require_once __DIR__ . '/../config/documents.php';
sgpsDeleteListingDocuments($conn, 'business', $businessId);

$stmt = $conn->prepare('DELETE FROM businesses WHERE id = ?');
$stmt->bind_param('i', $businessId);
$stmt->execute();
$stmt->close();
sgpsDeletePermitFile($business['permit_image']);

echo json_encode(['success' => true, 'message' => '"' . $business['business_name'] . '" was removed.']);
$conn->close();
