<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';

if($_SERVER['REQUEST_METHOD'] !== 'POST'){
  http_response_code(405);
  echo json_encode(['success' => false, 'error' => 'Method not allowed.']);
  exit;
}

require_once '../config/db.php';

if(empty($_SESSION['user_id']) || ($_SESSION['role'] ?? '') !== 'admin'){
  http_response_code(403);
  echo json_encode(['success' => false, 'error' => 'Admin access required.']);
  exit;
}

function normalizeLotPartUpdate(string $value, string $label): ?string {
  $value = trim($value);
  $value = preg_replace('/^' . preg_quote($label, '/') . '\s*/i', '', $value);
  $value = preg_replace('/^#\s*/', '', $value);
  $value = trim($value);
  if(!preg_match('/^[0-9]{1,4}$/', $value)) return null;
  return $label . ' ' . $value;
}

function displayLotValue(?string $value): string {
  return ($value === null || $value === '') ? 'None' : $value;
}

function validateHistoricalDateUpdate(?string $value): ?string {
  $value = trim((string)$value);
  if($value === '') return null;

  $date = DateTime::createFromFormat('Y-m-d', $value);
  $errors = DateTime::getLastErrors();
  if(!$date || ($errors && ($errors['warning_count'] > 0 || $errors['error_count'] > 0)) || $date->format('Y-m-d') !== $value){
    return false;
  }

  if($date > new DateTime('today')) return false;
  return $value;
}

function originLabel(string $origin): string {
  return $origin === 'historical' ? 'Existing / Historical' : 'New / Current';
}

$data = json_decode(file_get_contents('php://input'), true);
if(!is_array($data)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid request data.']);
  exit;
}

$id = (int)($data['id'] ?? 0);
$block = normalizeLotPartUpdate((string)($data['block'] ?? ''), 'Block');
$lot_number = normalizeLotPartUpdate((string)($data['lot_number'] ?? ''), 'Lot');
$owner_name = trim((string)($data['owner_name'] ?? ''));
$record_origin = strtolower(trim((string)($data['record_origin'] ?? 'current')));
$historical_since_raw = (string)($data['historical_since'] ?? '');
$historical_note = trim((string)($data['historical_note'] ?? ''));
$type = strtolower(trim((string)($data['type'] ?? 'residential')));
$status = strtolower(trim((string)($data['status'] ?? 'vacant')));
$admin_notes = trim((string)($data['notes'] ?? ''));
$changed_by = (int)$_SESSION['user_id'];

if($id <= 0 || !$block || !$lot_number){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Enter a valid lot record, Block, and Lot number.']);
  exit;
}

if((function_exists('mb_strlen') ? mb_strlen($owner_name) : strlen($owner_name)) > 150){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Owner name must be 150 characters or less.']);
  exit;
}
$owner_name_db = $owner_name === '' ? null : $owner_name;
$new_owner_display = $owner_name === '' ? 'No assigned owner' : $owner_name;

if(!in_array($record_origin, ['current', 'historical'], true)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid lot record type.']);
  exit;
}

$historical_since = validateHistoricalDateUpdate($historical_since_raw);
if($historical_since === false){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Historical occupancy date must be a valid date that is not in the future.']);
  exit;
}

if($record_origin === 'current'){
  $historical_since = null;
  $historical_note = null;
} else {
  if((function_exists('mb_strlen') ? mb_strlen($historical_note) : strlen($historical_note)) > 2000){
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Historical note must be 2,000 characters or less.']);
    exit;
  }
  if($historical_note === '') $historical_note = null;
}

if(!in_array($type, ['residential', 'lot_only', 'commercial'], true)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid property type.']);
  exit;
}
if(!in_array($status, ['occupied', 'vacant'], true)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid lot status.']);
  exit;
}

$stmt = $conn->prepare('SELECT id FROM lots WHERE block = ? AND lot_number = ? AND id != ? LIMIT 1');
$stmt->bind_param('ssi', $block, $lot_number, $id);
$stmt->execute();
$duplicate = $stmt->get_result()->fetch_assoc();
$stmt->close();
if($duplicate){
  http_response_code(409);
  echo json_encode(['success' => false, 'error' => 'Another lot already uses that Block and Lot number.']);
  exit;
}

$conn->begin_transaction();

try {
  $stmt = $conn->prepare("
    SELECT
      l.id, l.block, l.lot_number, l.type, l.status,
      l.record_origin, l.historical_since, l.historical_note,
      COALESCE(NULLIF(TRIM(l.owner_name), ''), 'No assigned owner') AS owner_name
    FROM lots l
    WHERE l.id = ?
    FOR UPDATE
  ");
  $stmt->bind_param('i', $id);
  $stmt->execute();
  $old = $stmt->get_result()->fetch_assoc();
  $stmt->close();

  if(!$old){
    $conn->rollback();
    http_response_code(404);
    echo json_encode(['success' => false, 'error' => 'Lot record not found.']);
    exit;
  }

  $changes = [];
  $historicalDetailsChanged = false;

  if($old['block'] !== $block || $old['lot_number'] !== $lot_number){
    $changes[] = 'Location: ' . $old['block'] . ' ' . $old['lot_number'] . ' → ' . $block . ' ' . $lot_number;
  }
  if($old['owner_name'] !== $new_owner_display){
    $changes[] = 'Owner: ' . $old['owner_name'] . ' → ' . $new_owner_display;
  }
  if($old['type'] !== $type){
    $changes[] = 'Type: ' . ucwords(str_replace('_', ' ', $old['type'])) . ' → ' . ucwords(str_replace('_', ' ', $type));
  }
  if($old['status'] !== $status){
    $changes[] = 'Status: ' . ucfirst($old['status']) . ' → ' . ucfirst($status);
  }
  if(($old['record_origin'] ?? 'current') !== $record_origin){
    $changes[] = 'Record type: ' . originLabel($old['record_origin'] ?? 'current') . ' → ' . originLabel($record_origin);
    $historicalDetailsChanged = true;
  }
  if((string)($old['historical_since'] ?? '') !== (string)($historical_since ?? '')){
    $changes[] = 'Existing since / occupancy date: ' . displayLotValue($old['historical_since'] ?? null) . ' → ' . displayLotValue($historical_since);
    $historicalDetailsChanged = true;
  }
  if((string)($old['historical_note'] ?? '') !== (string)($historical_note ?? '')){
    $changes[] = $historical_note ? 'Historical note updated: ' . $historical_note : 'Historical note cleared';
    $historicalDetailsChanged = true;
  }

  if(count($changes) === 0 && $admin_notes === ''){
    $conn->rollback();
    echo json_encode(['success' => true, 'message' => 'No lot changes to save.', 'changed' => false]);
    exit;
  }

  if(count($changes) > 0){
    $stmt = $conn->prepare('UPDATE lots SET block = ?, lot_number = ?, owner_name = ?, type = ?, status = ?, record_origin = ?, historical_since = ?, historical_note = ? WHERE id = ?');
    $stmt->bind_param('ssssssssi', $block, $lot_number, $owner_name_db, $type, $status, $record_origin, $historical_since, $historical_note, $id);
    if(!$stmt->execute()) throw new Exception('Unable to update lot.');
    $stmt->close();
  }

  $change_type = 'record_update';
  if($old['owner_name'] !== $new_owner_display) $change_type = 'ownership_transfer';
  elseif($historicalDetailsChanged) $change_type = 'historical_details_update';
  elseif($old['status'] !== $status) $change_type = 'status_update';
  elseif($old['block'] !== $block || $old['lot_number'] !== $lot_number) $change_type = 'location_update';
  elseif(count($changes) === 0 && $admin_notes !== '') $change_type = 'admin_note';

  if($admin_notes !== '') $changes[] = 'Admin note: ' . $admin_notes;
  $historyNote = implode('; ', $changes) . '.';
  $effective_date = ($historicalDetailsChanged && $record_origin === 'historical') ? $historical_since : null;

  $stmt = $conn->prepare('INSERT INTO lot_history (lot_id, changed_by, change_type, notes, effective_date) VALUES (?, ?, ?, ?, ?)');
  $stmt->bind_param('iisss', $id, $changed_by, $change_type, $historyNote, $effective_date);
  if(!$stmt->execute()) throw new Exception('Unable to save lot history.');
  $stmt->close();

  $conn->commit();
  echo json_encode(['success' => true, 'message' => 'Lot record updated and history saved.', 'changed' => true]);
} catch(Throwable $e){
  $conn->rollback();
  error_log('SGPS update lot error: ' . $e->getMessage());
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Unable to update the lot record. Please try again.']);
}

$conn->close();
?>
