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

/*
  Bulk lot import for moving the HOA's existing Excel/paper records into SGPS.
  The browser reads the CSV file and sends its rows as JSON. Every row is
  validated with the same rules as Add Lot (api/add_lot.php). Each valid row is
  saved in its own transaction with a lot_history entry, so one bad row never
  blocks the others. Existing Block + Lot pairs are skipped, never overwritten.
*/

const SGPS_IMPORT_MAX_ROWS = 1000;

function importNormalizeLotPart(string $value, string $label): ?string {
  $value = trim($value);
  $value = preg_replace('/^' . preg_quote($label, '/') . '\s*/i', '', $value);
  $value = preg_replace('/^#\s*/', '', $value);
  $value = trim($value);
  if(!preg_match('/^[0-9]{1,4}$/', $value)) return null;
  return $label . ' ' . $value;
}

function importTextLength(string $value): int {
  return function_exists('mb_strlen') ? mb_strlen($value) : strlen($value);
}

/* Returns null for empty, false for invalid, or the Y-m-d string. */
function importValidateDate(string $value){
  $value = trim($value);
  if($value === '') return null;

  $date = DateTime::createFromFormat('Y-m-d', $value);
  if(!$date || $date->format('Y-m-d') !== $value) return false;
  if($date > new DateTime('today')) return false;

  return $value;
}

$data = json_decode(file_get_contents('php://input'), true);
$rows = is_array($data) ? ($data['rows'] ?? null) : null;

if(!is_array($rows) || count($rows) === 0){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'No rows to import.']);
  exit;
}

if(count($rows) > SGPS_IMPORT_MAX_ROWS){
  http_response_code(400);
  echo json_encode([
    'success' => false,
    'error' => 'Import at most ' . SGPS_IMPORT_MAX_ROWS . ' rows at a time. Split the file and try again.'
  ]);
  exit;
}

$changedBy = (int)$_SESSION['user_id'];

/* Existing Block + Lot pairs, to skip duplicates. */
$existing = [];
$result = $conn->query('SELECT block, lot_number FROM lots');
if($result){
  while($row = $result->fetch_assoc()){
    $existing[strtolower($row['block'] . '|' . $row['lot_number'])] = true;
  }
}

$typeAliases = [
  'residential' => 'residential',
  'house and lot' => 'residential',
  'house & lot' => 'residential',
  'lot_only' => 'lot_only',
  'lot only' => 'lot_only',
  'lot-only' => 'lot_only',
  'commercial' => 'commercial'
];

$originAliases = [
  'current' => 'current',
  'new' => 'current',
  'historical' => 'historical',
  'existing' => 'historical'
];

$inserted = 0;
$skipped = [];

foreach($rows as $index => $raw){
  /* Row 1 is the header, so data starts at row 2 in the spreadsheet. */
  $rowNumber = (int)($raw['row'] ?? ($index + 2));

  if(!is_array($raw)){
    $skipped[] = ['row' => $rowNumber, 'reason' => 'Unreadable row.'];
    continue;
  }

  $block = importNormalizeLotPart((string)($raw['block'] ?? ''), 'Block');
  $lotNumber = importNormalizeLotPart((string)($raw['lot_number'] ?? ''), 'Lot');
  $ownerName = preg_replace('/\s+/', ' ', trim((string)($raw['owner_name'] ?? '')));
  $typeKey = strtolower(trim((string)($raw['type'] ?? '')));
  $statusKey = strtolower(trim((string)($raw['status'] ?? '')));
  $originKey = strtolower(trim((string)($raw['record_origin'] ?? '')));
  $areaSqm = trim((string)($raw['area_sqm'] ?? ''));
  $historicalNote = trim((string)($raw['historical_note'] ?? ''));
  $historicalSince = importValidateDate((string)($raw['historical_since'] ?? ''));

  $label = trim(($raw['block'] ?? '') . ' / ' . ($raw['lot_number'] ?? ''), ' /');

  if(!$block || !$lotNumber){
    $skipped[] = ['row' => $rowNumber, 'lot' => $label, 'reason' => 'Invalid Block or Lot number.'];
    continue;
  }

  $label = $block . ' ' . $lotNumber;
  $key = strtolower($block . '|' . $lotNumber);

  if(isset($existing[$key])){
    $skipped[] = ['row' => $rowNumber, 'lot' => $label, 'reason' => 'Already exists (not changed).'];
    continue;
  }

  $type = $typeKey === '' ? 'residential' : ($typeAliases[$typeKey] ?? null);
  if(!$type){
    $skipped[] = ['row' => $rowNumber, 'lot' => $label, 'reason' => 'Type must be residential, lot_only, or commercial.'];
    continue;
  }

  if($statusKey === ''){
    $status = $ownerName !== '' ? 'occupied' : 'vacant';
  } elseif(in_array($statusKey, ['occupied', 'vacant'], true)){
    $status = $statusKey;
  } else {
    $skipped[] = ['row' => $rowNumber, 'lot' => $label, 'reason' => 'Status must be occupied or vacant.'];
    continue;
  }

  $origin = $originKey === '' ? 'historical' : ($originAliases[$originKey] ?? null);
  if(!$origin){
    $skipped[] = ['row' => $rowNumber, 'lot' => $label, 'reason' => 'Record type must be current or historical.'];
    continue;
  }

  if(importTextLength($ownerName) > 150){
    $skipped[] = ['row' => $rowNumber, 'lot' => $label, 'reason' => 'Owner name is longer than 150 characters.'];
    continue;
  }

  if($areaSqm !== '' && !preg_match('/^\d{1,6}(\.\d{1,2})?$/', $areaSqm)){
    $skipped[] = ['row' => $rowNumber, 'lot' => $label, 'reason' => 'Area must be a number in square metres.'];
    continue;
  }

  if($historicalSince === false){
    $skipped[] = ['row' => $rowNumber, 'lot' => $label, 'reason' => 'Existing-since date must be YYYY-MM-DD and not in the future.'];
    continue;
  }

  if(importTextLength($historicalNote) > 2000){
    $skipped[] = ['row' => $rowNumber, 'lot' => $label, 'reason' => 'Historical note is longer than 2,000 characters.'];
    continue;
  }

  if($origin === 'current'){
    $historicalSince = null;
    $historicalNote = '';
  }

  $ownerDb = $ownerName === '' ? null : $ownerName;
  $ownerDisplay = $ownerName === '' ? 'No assigned owner' : $ownerName;
  $areaDb = $areaSqm === '' ? null : $areaSqm;
  $noteDb = $historicalNote === '' ? null : $historicalNote;

  $conn->begin_transaction();

  try {
    $stmt = $conn->prepare('
      INSERT INTO lots
        (block, lot_number, owner_name, type, area_sqm, status, record_origin, historical_since, historical_note)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ');
    $stmt->bind_param(
      'sssssssss',
      $block,
      $lotNumber,
      $ownerDb,
      $type,
      $areaDb,
      $status,
      $origin,
      $historicalSince,
      $noteDb
    );
    if(!$stmt->execute()) throw new Exception('Lot insert failed.');
    $lotId = (int)$stmt->insert_id;
    $stmt->close();

    $typeLabel = ucwords(str_replace('_', ' ', $type));

    if($origin === 'historical'){
      $parts = [
        'Existing/historical property record for ' . $block . ' ' . $lotNumber,
        'Current owner: ' . $ownerDisplay,
        'Current status: ' . ucfirst($status),
        'Type: ' . $typeLabel,
        $historicalSince
          ? 'Existing since / occupancy date: ' . $historicalSince
          : 'Original occupancy date unavailable'
      ];
      if($noteDb) $parts[] = 'Historical note: ' . $noteDb;
      $historyNote = implode('; ', $parts) . '.';

      $stmt = $conn->prepare("INSERT INTO lot_history (lot_id, changed_by, change_type, notes, effective_date) VALUES (?, ?, 'historical_record', ?, ?)");
      $stmt->bind_param('iiss', $lotId, $changedBy, $historyNote, $historicalSince);
      if(!$stmt->execute()) throw new Exception('History insert failed.');
      $stmt->close();
    }

    $importNote = 'Imported from HOA CSV records; '
      . $block . ' ' . $lotNumber
      . '; Owner: ' . $ownerDisplay
      . '; Status: ' . ucfirst($status)
      . '; Type: ' . $typeLabel . '.';

    $stmt = $conn->prepare("INSERT INTO lot_history (lot_id, changed_by, change_type, notes) VALUES (?, ?, 'imported', ?)");
    $stmt->bind_param('iis', $lotId, $changedBy, $importNote);
    if(!$stmt->execute()) throw new Exception('History insert failed.');
    $stmt->close();

    $conn->commit();

    $existing[$key] = true;
    $inserted++;
  } catch(Throwable $e){
    $conn->rollback();
    error_log('SGPS lot import error on row ' . $rowNumber . ': ' . $e->getMessage());
    $skipped[] = ['row' => $rowNumber, 'lot' => $label, 'reason' => 'Could not be saved. Please try this row again.'];
  }
}

$conn->close();

echo json_encode([
  'success' => true,
  'inserted' => $inserted,
  'skipped' => $skipped,
  'message' => $inserted . ' lot record' . ($inserted === 1 ? '' : 's') . ' imported'
    . (count($skipped) ? ', ' . count($skipped) . ' skipped.' : '.')
]);

?>
