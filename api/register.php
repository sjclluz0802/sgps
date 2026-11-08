<?php

header('Content-Type: application/json');

if($_SERVER['REQUEST_METHOD'] !== 'POST'){
  http_response_code(405);
  echo json_encode(['success' => false, 'error' => 'Method not allowed.']);
  exit;
}

require_once '../config/db.php';
require_once __DIR__ . '/../config/privacy.php';
require_once __DIR__ . '/../config/notifications.php';

$data = json_decode(file_get_contents('php://input'), true);
if(!is_array($data)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid request data.']);
  exit;
}

$full_name = preg_replace('/\s+/', ' ', trim($data['full_name'] ?? ''));
$email = strtolower(trim($data['email'] ?? ''));
$password = $data['password'] ?? '';
$blockRaw = preg_replace('/^Block\s+/i', '', trim($data['block'] ?? ''));
$lotRaw = preg_replace('/^Lot\s+/i', '', trim($data['lot'] ?? ''));
$contact_number = preg_replace('/[\s()\-]/', '', trim($data['contact_number'] ?? ''));

if(!$full_name || !$email || !$password || !$blockRaw || !$lotRaw || !$contact_number){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'All fields are required.']);
  exit;
}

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

if(strlen($password) < 6 || strlen($password) > 255){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Password must be between 6 and 255 characters.']);
  exit;
}

if(!preg_match('/^[0-9]{1,4}$/', $blockRaw) || !preg_match('/^[0-9]{1,4}$/', $lotRaw)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid Block or Lot value.']);
  exit;
}

if(!preg_match('/^(09\d{9}|\+639\d{9})$/', $contact_number)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Enter a valid Philippine mobile number.']);
  exit;
}

if(($data['privacy_consent'] ?? false) !== true){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Please read and accept the Privacy Notice to register.']);
  exit;
}

$block = 'Block ' . $blockRaw;
$lot = 'Lot ' . $lotRaw;

$check = $conn->prepare('SELECT id FROM users WHERE email = ? LIMIT 1');
$check->bind_param('s', $email);
$check->execute();
$existing = $check->get_result()->fetch_assoc();
$check->close();

if($existing){
  http_response_code(409);
  echo json_encode(['success' => false, 'error' => 'An account with this email already exists.']);
  exit;
}

$password_hash = password_hash($password, PASSWORD_DEFAULT);

$privacyVersion = SGPS_PRIVACY_NOTICE_VERSION;

/* privacy_consent_at records when the user accepted the Privacy Notice (RA 10173). */
$stmt = $conn->prepare('INSERT INTO users (full_name, email, password_hash, role, block, lot, contact_number, status, privacy_consent_at, privacy_notice_version) VALUES (?, ?, ?, "resident", ?, ?, ?, "pending", NOW(), ?)');
$stmt->bind_param('sssssss', $full_name, $email, $password_hash, $block, $lot, $contact_number, $privacyVersion);

if($stmt->execute()){
  $newUserId = (int)$stmt->insert_id;

  notifySGPSAdmins(
    $conn,
    'New Resident Registration',
    $full_name . ' submitted a resident registration for ' . $block . ' ' . $lot . '.',
    'account',
    'admin',
    $newUserId
  );

  echo json_encode([
    'success' => true,
    'message' => 'Registration submitted. The HOA will review your account. Try signing in again later, or ask the HOA office if it takes a while.'
  ]);
} else {
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Registration failed. Please try again.']);
}

$stmt->close();
$conn->close();

?>
