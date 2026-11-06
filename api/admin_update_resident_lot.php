<?php
/*
  POST api/admin_update_resident_lot.php   (admin only)
  { user_id, block, lot }

  Residents can't change their own Block/Lot after approval (it is how the
  HOA verifies residency). When a resident moves within the subdivision or
  registered the wrong lot, the HOA admin updates it here after verifying.
  Service listings show the new address automatically (they read it from the
  account). Business listings keep their own address, since a business may
  operate from a different lot.
*/
header('Content-Type: application/json');
require_once __DIR__ . '/../config/session.php';

if($_SERVER['REQUEST_METHOD'] !== 'POST'){
  http_response_code(405);
  echo json_encode(['success' => false, 'error' => 'Method not allowed.']);
  exit;
}

require_once '../config/db.php';
require_once __DIR__ . '/../config/notifications.php';

function sgpsLotFail(int $code, string $message){
  http_response_code($code);
  echo json_encode(['success' => false, 'error' => $message]);
  exit;
}

if(empty($_SESSION['user_id']) || ($_SESSION['role'] ?? '') !== 'admin') sgpsLotFail(403, 'Admin access required.');

$data = json_decode(file_get_contents('php://input'), true) ?: [];
$userId = (int)($data['user_id'] ?? 0);
/* Same format as registration: "12" or "Block 12" -> "Block 12". */
$blockRaw = preg_replace('/^Block\s+/i', '', trim((string)($data['block'] ?? '')));
$lotRaw   = preg_replace('/^Lot\s+/i',   '', trim((string)($data['lot'] ?? '')));

if($userId <= 0) sgpsLotFail(400, 'Resident not found.');
if(!preg_match('/^[0-9]{1,4}$/', $blockRaw) || !preg_match('/^[0-9]{1,4}$/', $lotRaw)){
  sgpsLotFail(400, 'Enter a valid Block and Lot, e.g. 12 and 4.');
}
$block = 'Block ' . $blockRaw;
$lot   = 'Lot ' . $lotRaw;

$stmt = $conn->prepare('SELECT id, full_name, role, status, block, lot FROM users WHERE id = ?');
$stmt->bind_param('i', $userId);
$stmt->execute();
$user = $stmt->get_result()->fetch_assoc();
$stmt->close();

if(!$user || $user['status'] === 'deleted') sgpsLotFail(404, 'Resident not found.');
if($user['role'] === 'admin') sgpsLotFail(400, 'HOA admin accounts have no Block/Lot.');
if(strcasecmp((string)$user['block'], $block) === 0 && strcasecmp((string)$user['lot'], $lot) === 0){
  sgpsLotFail(400, 'That is already this resident\'s Block and Lot.');
}

$stmt = $conn->prepare('UPDATE users SET block = ?, lot = ? WHERE id = ?');
$stmt->bind_param('ssi', $block, $lot, $userId);
$stmt->execute();
$stmt->close();

$old = trim(($user['block'] ?? '') . ' ' . ($user['lot'] ?? ''));
createSGPSNotification(
  $conn, $userId,
  'Address Updated',
  'The HOA updated your address' . ($old !== '' ? ' from ' . $old : '') . ' to ' . $block . ' ' . $lot . '. Contact the HOA office if this is not correct.',
  'account', 'profile', null
);

echo json_encode([
  'success' => true,
  'message' => $user['full_name'] . '\'s address is now ' . $block . ' ' . $lot . '.',
  'block' => $block,
  'lot' => $lot,
]);
$conn->close();
