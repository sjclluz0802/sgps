<?php
/*
  Opens one supporting document (image or PDF) in the browser.
  Only the listing owner and the HOA admin. GET ?id=DOCUMENT_ID
*/

require_once __DIR__ . '/../config/session.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  header('Content-Type: text/plain');
  echo 'Please sign in.';
  exit;
}

require_once '../config/db.php';
require_once __DIR__ . '/../config/documents.php';
sgpsEnsureDocumentsTable($conn);

$userId = (int)$_SESSION['user_id'];
$isAdmin = ($_SESSION['role'] ?? '') === 'admin';
$id = (int)($_GET['id'] ?? 0);

$stmt = $conn->prepare('SELECT owner_id, file_name, mime_type, file_size, file_data FROM listing_documents WHERE id = ? LIMIT 1');
$stmt->bind_param('i', $id);
$stmt->execute();
$doc = $stmt->get_result()->fetch_assoc();
$stmt->close();
$conn->close();

if(!$doc || (!$isAdmin && (int)$doc['owner_id'] !== $userId)){
  http_response_code(404);
  header('Content-Type: text/plain');
  echo 'Document not found.';
  exit;
}

$allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
$mime = in_array($doc['mime_type'], $allowed, true) ? $doc['mime_type'] : 'application/octet-stream';
$ascii = preg_replace('/[^A-Za-z0-9._ -]/', '_', $doc['file_name']);

header('Content-Type: ' . $mime);
header('Content-Length: ' . strlen($doc['file_data']));
header('Content-Disposition: inline; filename="' . $ascii . '"; filename*=UTF-8\'\'' . rawurlencode($doc['file_name']));
header('X-Content-Type-Options: nosniff');
header('Cache-Control: private, no-store');
header('Referrer-Policy: no-referrer');
if(strpos($mime, 'image/') === 0){
  header("Content-Security-Policy: default-src 'none'; img-src 'self'; style-src 'unsafe-inline'");
}
echo $doc['file_data'];
