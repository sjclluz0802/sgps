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
/* Admin → Lot Records → Delete: removes a lot added by mistake, with its history. */
if(empty($_SESSION['user_id']) || ($_SESSION['role'] ?? '') !== 'admin') sgpsFail(403, 'Admin access required.');

$id = (int)($data['id'] ?? 0);
if($id <= 0) sgpsFail(400, 'Lot ID required.');

$stmt = $conn->prepare('DELETE FROM lot_history WHERE lot_id = ?');
$stmt->bind_param('i', $id);
$stmt->execute();
$stmt->close();

$stmt = $conn->prepare('DELETE FROM lots WHERE id = ?');
$stmt->bind_param('i', $id);
$stmt->execute();
$deleted = $stmt->affected_rows;
$stmt->close();

if($deleted < 1) sgpsFail(404, 'Lot record not found.');

echo json_encode(['success' => true, 'message' => 'Lot record deleted.']);
$conn->close();
