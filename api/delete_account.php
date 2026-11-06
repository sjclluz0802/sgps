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
  "Delete my account" (My Profile). The person confirms with their password,
  or types DELETE if they only sign in with Google. The account is anonymised
  (see config/account_delete.php) and they are signed out.
*/
if(empty($_SESSION['user_id'])) sgpsFail(401, 'Not logged in.');
$userId = (int)$_SESSION['user_id'];

$stmt = $conn->prepare('SELECT role, password_hash FROM users WHERE id = ? LIMIT 1');
$stmt->bind_param('i', $userId);
$stmt->execute();
$user = $stmt->get_result()->fetch_assoc();
$stmt->close();

if(!$user) sgpsFail(404, 'Account not found.');
if($user['role'] === 'admin') sgpsFail(403, 'HOA admin accounts cannot be deleted here.');

if(!empty($user['password_hash'])){
  if(!password_verify((string)($data['password'] ?? ''), $user['password_hash'])){
    sgpsFail(400, 'Incorrect password.');
  }
} elseif(strtoupper(trim((string)($data['confirm_text'] ?? ''))) !== 'DELETE'){
  sgpsFail(400, 'Type DELETE to confirm.');
}

if(!sgpsAnonymizeUser($conn, $userId)) sgpsFail(500, 'Unable to delete the account. Please try again.');

$conn->close();
session_unset();
session_destroy();

echo json_encode(['success' => true, 'message' => 'Your account has been deleted.']);
