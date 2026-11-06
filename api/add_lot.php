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

function normalizeLotPart(string $value, string $label): ?string {
  $value = trim($value);
  $value = preg_replace('/^' . preg_quote($label, '/') . '\s*/i', '', $value);
  $value = preg_replace('/^#\s*/', '', $value);
  $value = trim($value);

  if(!preg_match('/^[0-9]{1,4}$/', $value)) return null;
  return $label . ' ' . $value;
}

function validateHistoricalDate(?string $value): ?string {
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

$data = json_decode(file_get_contents('php://input'), true);
if(!is_array($data)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid request data.']);
  exit;
}

$block = normalizeLotPart((string)($data['block'] ?? ''), 'Block');
$lot_number = normalizeLotPart((string)($data['lot_number'] ?? ''), 'Lot');
$owner_name = trim((string)($data['owner_name'] ?? ''));
$record_origin = strtolower(trim((string)($data['record_origin'] ?? 'current')));
$historical_since_raw = (string)($data['historical_since'] ?? '');
$historical_note = trim((string)($data['historical_note'] ?? ''));
$type = strtolower(trim((string)($data['type'] ?? 'residential')));
$status = strtolower(trim((string)($data['status'] ?? 'vacant')));
$notes = trim((string)($data['notes'] ?? ''));
$changed_by = (int)$_SESSION['user_id'];

if(!$block || !$lot_number){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Enter a valid Block and Lot number.']);
  exit;
}

if((function_exists('mb_strlen') ? mb_strlen($owner_name) : strlen($owner_name)) > 150){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Owner name must be 150 characters or less.']);
  exit;
}
$owner_name_db = $owner_name === '' ? null : $owner_name;
$owner_display = $owner_name === '' ? 'No assigned owner' : $owner_name;

if(!in_array($record_origin, ['current', 'historical'], true)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid lot record type.']);
  exit;
}

$historical_since = validateHistoricalDate($historical_since_raw);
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

$stmt = $conn->prepare('SELECT id FROM lots WHERE block = ? AND lot_number = ? LIMIT 1');
$stmt->bind_param('ss', $block, $lot_number);
$stmt->execute();
$duplicate = $stmt->get_result()->fetch_assoc();
$stmt->close();

if($duplicate){
  http_response_code(409);
  echo json_encode(['success' => false, 'error' => 'That Block and Lot already exists. Edit the existing lot instead.']);
  exit;
}

$conn->begin_transaction();

try {
  $stmt = $conn->prepare('INSERT INTO lots (block, lot_number, owner_name, type, status, record_origin, historical_since, historical_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  $stmt->bind_param('ssssssss', $block, $lot_number, $owner_name_db, $type, $status, $record_origin, $historical_since, $historical_note);
  if(!$stmt->execute()) throw new Exception('Unable to create lot.');
  $lot_id = (int)$stmt->insert_id;
  $stmt->close();

  if($record_origin === 'historical'){
    $historicalParts = [
      'Existing/historical property record for ' . $block . ' ' . $lot_number,
      'Current owner: ' . $owner_display,
      'Current status: ' . ucfirst($status),
      'Type: ' . ucwords(str_replace('_', ' ', $type))
    ];

    if($historical_since) $historicalParts[] = 'Existing since / occupancy date: ' . $historical_since;
    else $historicalParts[] = 'Original occupancy date unavailable';
    if($historical_note) $historicalParts[] = 'Historical note: ' . $historical_note;
    else $historicalParts[] = 'Marked as an existing property record before SGPS digital system implementation';

    $historicalHistoryNote = implode('; ', $historicalParts) . '.';
    $stmt = $conn->prepare("INSERT INTO lot_history (lot_id, changed_by, change_type, notes, effective_date) VALUES (?, ?, 'historical_record', ?, ?)");
    $stmt->bind_param('iiss', $lot_id, $changed_by, $historicalHistoryNote, $historical_since);
    if(!$stmt->execute()) throw new Exception('Unable to save historical lot history.');
    $stmt->close();

    $digitalParts = [
      'Existing property record entered into the SGPS digital system',
      'Owner at time of entry: ' . $owner_display,
      'Status at time of entry: ' . ucfirst($status)
    ];
    if($notes !== '') $digitalParts[] = 'Admin note: ' . $notes;
    $digitalNote = implode('; ', $digitalParts) . '.';

    $stmt = $conn->prepare("INSERT INTO lot_history (lot_id, changed_by, change_type, notes) VALUES (?, ?, 'digital_record_created', ?)");
    $stmt->bind_param('iis', $lot_id, $changed_by, $digitalNote);
    if(!$stmt->execute()) throw new Exception('Unable to save digital lot history.');
    $stmt->close();
  } else {
    $historyParts = [
      'Created ' . $block . ' ' . $lot_number,
      'Owner: ' . $owner_display,
      'Status: ' . ucfirst($status),
      'Type: ' . ucwords(str_replace('_', ' ', $type))
    ];

    if($notes !== '') $historyParts[] = 'Admin note: ' . $notes;
    $historyNote = implode('; ', $historyParts) . '.';

    $stmt = $conn->prepare("INSERT INTO lot_history (lot_id, changed_by, change_type, notes) VALUES (?, ?, 'created', ?)");
    $stmt->bind_param('iis', $lot_id, $changed_by, $historyNote);
    if(!$stmt->execute()) throw new Exception('Unable to save lot history.');
    $stmt->close();
  }

  $conn->commit();
  echo json_encode([
    'success' => true,
    'message' => $record_origin === 'historical'
      ? 'Existing lot record added with historical history.'
      : 'Lot record added successfully.',
    'lot_id' => $lot_id
  ]);
} catch(Throwable $e){
  $conn->rollback();
  error_log('SGPS add lot error: ' . $e->getMessage());
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Unable to save the lot record. Please try again.']);
}

$conn->close();
?>
