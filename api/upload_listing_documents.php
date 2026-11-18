<?php
/*
  The owner adds supporting documents to one of their listings.
  POST multipart: type=service|business, listing_id, documents[] (files)
  Adding documents does not change the listing's status. If the listing is
  already approved, the HOA admin is notified to check the new documents.
*/

header('Content-Type: application/json');
require_once __DIR__ . '/../config/session.php';

if($_SERVER['REQUEST_METHOD'] !== 'POST'){
  http_response_code(405);
  echo json_encode(['success' => false, 'error' => 'Method not allowed.']);
  exit;
}

require_once '../config/db.php';
require_once __DIR__ . '/../config/documents.php';
require_once __DIR__ . '/../config/notifications.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}

/* A request larger than post_max_size arrives with no fields at all. */
if(empty($_POST) && empty($_FILES) && (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 0){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'The files are too large. Each file can be up to 2 MB.']);
  exit;
}

$userId = (int)$_SESSION['user_id'];
$type = (string)($_POST['type'] ?? '');
$listingId = (int)($_POST['listing_id'] ?? 0);

if(!in_array($type, ['service', 'business'], true) || $listingId <= 0){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid request.']);
  exit;
}

$listing = sgpsListingOwner($conn, $type, $listingId);
if(!$listing || (int)$listing['owner_id'] !== $userId){
  http_response_code(404);
  echo json_encode(['success' => false, 'error' => 'Listing not found.']);
  exit;
}

$files = sgpsUploadedFiles($_FILES['documents'] ?? null);
if(!$files){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Please choose a file to upload.']);
  exit;
}

$result = sgpsSaveDocuments($conn, $type, $listingId, $userId, $files);
if(isset($result['error'])){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => $result['error']]);
  exit;
}

if($listing['status'] === 'approved'){
  $stmt = $conn->prepare('SELECT full_name FROM users WHERE id = ?');
  $stmt->bind_param('i', $userId);
  $stmt->execute();
  $who = $stmt->get_result()->fetch_assoc()['full_name'] ?? 'A resident';
  $stmt->close();
  notifySGPSAdmins(
    $conn,
    'New Documents to Check',
    $who . ' added ' . $result['saved'] . ' document' . ($result['saved'] === 1 ? '' : 's') . ' to the ' . $type . ' listing "' . $listing['name'] . '".',
    $type,
    'admin',
    $listingId
  );
}

echo json_encode([
  'success' => true,
  'saved' => $result['saved'],
  'message' => $result['saved'] === 1 ? 'Document uploaded.' : $result['saved'] . ' documents uploaded.'
]);
$conn->close();
