<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';

if($_SERVER['REQUEST_METHOD'] !== 'POST'){
  http_response_code(405);
  echo json_encode(['success' => false, 'error' => 'Method not allowed.']);
  exit;
}

require_once '../config/db.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}

$data = json_decode(file_get_contents('php://input'), true);

if(!is_array($data)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid request data.']);
  exit;
}

$user_id = (int)$_SESSION['user_id'];

$full_name = preg_replace('/\s+/', ' ', trim((string)($data['full_name'] ?? '')));
$email = strtolower(trim((string)($data['email'] ?? '')));
$contact_number = preg_replace('/[\s()\-]/', '', trim((string)($data['contact_number'] ?? '')));

if(strlen($full_name) < 3 || strlen($full_name) > 100){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Please enter a valid full name.']);
  exit;
}

if(!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 150){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid email address.']);
  exit;
}

if($contact_number && !preg_match('/^(09\d{9}|\+639\d{9})$/', $contact_number)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Enter a valid Philippine mobile number.']);
  exit;
}

$stmt = $conn->prepare('SELECT id FROM users WHERE email = ? AND id != ? LIMIT 1');
$stmt->bind_param('si', $email, $user_id);
$stmt->execute();
$existing = $stmt->get_result()->fetch_assoc();
$stmt->close();

if($existing){
  http_response_code(409);
  echo json_encode(['success' => false, 'error' => 'Email is already used by another account.']);
  exit;
}

/*
  Block and Lot are deliberately excluded here. After account approval,
  residence information is HOA-managed through Admin > Lot Records and
  cannot be changed by editing the browser request payload.
*/
$stmt = $conn->prepare("
  UPDATE users
  SET full_name = ?, email = ?, contact_number = ?
  WHERE id = ? AND status = 'active'
");
$stmt->bind_param('sssi', $full_name, $email, $contact_number, $user_id);

if(!$stmt->execute()){
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Failed to update profile.']);
  exit;
}

$stmt->close();
$conn->close();

echo json_encode(['success' => true, 'message' => 'Profile updated successfully.']);
?>
