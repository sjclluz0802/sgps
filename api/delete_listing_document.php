<?php
/*
  Removes one supporting document. The listing owner can remove their own
  documents (a business listing must keep at least one); the HOA admin can
  remove any document, e.g. one that was uploaded by mistake.
  POST JSON { id }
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
sgpsEnsureDocumentsTable($conn);

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}

$userId = (int)$_SESSION['user_id'];
$isAdmin = ($_SESSION['role'] ?? '') === 'admin';
$data = json_decode(file_get_contents('php://input'), true) ?: [];
$id = (int)($data['id'] ?? 0);

$stmt = $conn->prepare('SELECT id, listing_type, listing_id, owner_id FROM listing_documents WHERE id = ? LIMIT 1');
$stmt->bind_param('i', $id);
$stmt->execute();
$doc = $stmt->get_result()->fetch_assoc();
$stmt->close();

if(!$doc || (!$isAdmin && (int)$doc['owner_id'] !== $userId)){
  http_response_code(404);
  echo json_encode(['success' => false, 'error' => 'Document not found.']);
  exit;
}

if(!$isAdmin && $doc['listing_type'] === 'business' && sgpsDocumentCount($conn, 'business', (int)$doc['listing_id']) <= 1){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'A business listing needs at least one document (its permit). Add the new one first, then remove this one.']);
  exit;
}

$stmt = $conn->prepare('DELETE FROM listing_documents WHERE id = ?');
$stmt->bind_param('i', $id);
$stmt->execute();
$stmt->close();

echo json_encode(['success' => true, 'message' => 'Document removed.']);
$conn->close();
