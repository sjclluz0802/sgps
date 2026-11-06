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
/* Admin → Residents → Delete: anonymises an account (when someone asks the HOA). */
if(empty($_SESSION['user_id']) || ($_SESSION['role'] ?? '') !== 'admin') sgpsFail(403, 'Admin access required.');

$targetId = (int)($data['user_id'] ?? 0);
if($targetId <= 0) sgpsFail(400, 'Account ID required.');
if($targetId === (int)$_SESSION['user_id']) sgpsFail(400, 'You cannot delete your own admin account.');

if(!sgpsAnonymizeUser($conn, $targetId)) sgpsFail(400, 'This account cannot be deleted (admin or already deleted).');

echo json_encode(['success' => true, 'message' => 'Account deleted. Personal details were erased.']);
$conn->close();
