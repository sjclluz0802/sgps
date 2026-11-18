<?php
/*
  Lists the supporting documents of one listing (names, types, sizes, dates;
  never the files themselves). Only the listing owner and the HOA admin.
  GET ?type=service|business&listing_id=ID
*/

header('Content-Type: application/json');
require_once __DIR__ . '/../config/session.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}

require_once '../config/db.php';
require_once __DIR__ . '/../config/documents.php';
sgpsEnsureDocumentsTable($conn);

$userId = (int)$_SESSION['user_id'];
$isAdmin = ($_SESSION['role'] ?? '') === 'admin';
$type = (string)($_GET['type'] ?? '');
$listingId = (int)($_GET['listing_id'] ?? 0);

if(!in_array($type, ['service', 'business'], true) || $listingId <= 0){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid request.']);
  exit;
}

$listing = sgpsListingOwner($conn, $type, $listingId);
if(!$listing || (!$isAdmin && (int)$listing['owner_id'] !== $userId)){
  http_response_code(404);
  echo json_encode(['success' => false, 'error' => 'Listing not found.']);
  exit;
}

$stmt = $conn->prepare('SELECT id, file_name, mime_type, file_size, created_at FROM listing_documents WHERE listing_type = ? AND listing_id = ? ORDER BY id');
$stmt->bind_param('si', $type, $listingId);
$stmt->execute();
$res = $stmt->get_result();
$docs = [];
while($r = $res->fetch_assoc()){
  $docs[] = [
    'id' => (int)$r['id'],
    'file_name' => $r['file_name'],
    'mime_type' => $r['mime_type'],
    'file_size' => (int)$r['file_size'],
    'created_at' => $r['created_at']
  ];
}
$stmt->close();

echo json_encode([
  'success' => true,
  'documents' => $docs,
  'listing_name' => $listing['name'],
  'can_edit' => (int)$listing['owner_id'] === $userId,
  'required' => $type === 'business',
  'max' => SGPS_DOC_MAX_PER_LISTING
]);
$conn->close();
