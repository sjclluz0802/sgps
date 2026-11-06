<?php

/*
  Data Privacy Act (RA 10173) consent for logged-in users.

  GET  -> { required: true|false } whether the user still has to accept
          the current Privacy Notice (new accounts accept it at registration;
          accounts created before this feature are asked once on login).
  POST -> { "accept": true } records the user's consent.
*/

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode([
    'success' => false,
    'error' => 'Not logged in.'
  ]);
  exit;
}

/* db.php also blocks inactive accounts and checks the CSRF token on POST. */
require_once '../config/db.php';
require_once __DIR__ . '/../config/privacy.php';

$userId = (int)$_SESSION['user_id'];
$privacyVersion = SGPS_PRIVACY_NOTICE_VERSION;
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if($method === 'GET'){
  $stmt = $conn->prepare(
    'SELECT privacy_consent_at, privacy_notice_version FROM users WHERE id = ? LIMIT 1'
  );
  $stmt->bind_param('i', $userId);
  $stmt->execute();
  $row = $stmt->get_result()->fetch_assoc();
  $stmt->close();

  $required =
    !$row ||
    empty($row['privacy_consent_at']) ||
    $row['privacy_notice_version'] !== $privacyVersion;

  echo json_encode([
    'success' => true,
    'required' => $required,
    'version' => $privacyVersion,
    'accepted_at' => $row['privacy_consent_at'] ?? null
  ]);

  $conn->close();
  exit;
}

if($method === 'POST'){
  $data = json_decode(file_get_contents('php://input'), true);

  if(!is_array($data) || ($data['accept'] ?? false) !== true){
    http_response_code(400);
    echo json_encode([
      'success' => false,
      'error' => 'Please accept the Privacy Notice to continue.'
    ]);
    exit;
  }

  $stmt = $conn->prepare(
    'UPDATE users SET privacy_consent_at = NOW(), privacy_notice_version = ? WHERE id = ?'
  );
  $stmt->bind_param('si', $privacyVersion, $userId);
  $ok = $stmt->execute();
  $stmt->close();

  if(!$ok){
    http_response_code(500);
    echo json_encode([
      'success' => false,
      'error' => 'Unable to save your consent. Please try again.'
    ]);
    exit;
  }

  echo json_encode([
    'success' => true,
    'message' => 'Thank you. Your consent has been recorded.'
  ]);

  $conn->close();
  exit;
}

http_response_code(405);
echo json_encode([
  'success' => false,
  'error' => 'Method not allowed.'
]);

?>
