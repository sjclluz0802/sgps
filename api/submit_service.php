<?php
/*
  Create or edit one of the signed-in user's service listings.
  An account can list several services (up to SGPS_MAX_SERVICES); each one
  is reviewed by the HOA on its own.

  - A new listing starts as "pending". The account becomes a provider only
    when the HOA approves it (api/update_service_status.php).
  - Editing a pending listing keeps it pending (it does not lose its place).
  - Editing an approved or rejected listing sends it back to "pending" for
    HOA review; the listing is hidden from residents until approved again.
  - Availability is not part of the review; providers change it with the
    My Status buttons (api/update_availability.php).
  - Consent to show listing details (RA 10173) is asked once.
  - A location pin (for Directions) is required. It can change without HOA
    review: it only marks a point on the road, and the block and lot are
    already public.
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
require_once __DIR__ . '/../config/map_pins.php';

if(empty($_SESSION['user_id']) || empty($_SESSION['role'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}

$user_id = (int)$_SESSION['user_id'];
$data = json_decode(file_get_contents('php://input'), true) ?: [];

$title        = preg_replace('/\s+/', ' ', trim((string)($data['title'] ?? '')));
$category     = trim((string)($data['category'] ?? ''));
$description  = trim((string)($data['description'] ?? ''));
$availability = trim((string)($data['availability'] ?? 'available'));
$consentGiven = ($data['display_consent'] ?? false) === true;

if($title === '' || $category === ''){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Title and category are required.']);
  exit;
}

if(!in_array($availability, ['available','busy','offline'], true)){
  $availability = 'available';
}

$pin = sgpsReadMapPin($data['map_lat'] ?? null, $data['map_lng'] ?? null);
if($pin === false){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Please pin a street inside Savannah Green Plains.']);
  exit;
}
[$mapLat, $mapLng] = $pin;
if($mapLat === null){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Please set your location on the map.']);
  exit;
}

/* Account must be active */
$stmt = $conn->prepare('SELECT id, full_name, role, status FROM users WHERE id = ?');
$stmt->bind_param('i', $user_id);
$stmt->execute();
$user = $stmt->get_result()->fetch_assoc();
$stmt->close();

if(!$user || $user['status'] !== 'active'){
  http_response_code(403);
  echo json_encode(['success' => false, 'error' => 'Account is not active.']);
  exit;
}

$name = $user['full_name'] ?: 'A resident';

/* Which listing? An account can list several services (up to
   SGPS_MAX_SERVICES). service_id edits one of the user's own listings;
   without it a new listing is created. */
require_once __DIR__ . '/../config/schema.php';
$serviceId = (int)($data['service_id'] ?? 0);
$existing = null;

if($serviceId > 0){
  $stmt = $conn->prepare('
    SELECT id, title, category, description, verification_status, display_consent_at, map_lat, map_lng
    FROM service_profiles
    WHERE id = ? AND user_id = ?
    LIMIT 1
  ');
  $stmt->bind_param('ii', $serviceId, $user_id);
  $stmt->execute();
  $existing = $stmt->get_result()->fetch_assoc();
  $stmt->close();

  if(!$existing){
    http_response_code(404);
    echo json_encode(['success' => false, 'error' => 'Service listing not found.']);
    exit;
  }
} else {
  $stmt = $conn->prepare('SELECT COUNT(*) AS c FROM service_profiles WHERE user_id = ?');
  $stmt->bind_param('i', $user_id);
  $stmt->execute();
  $count = (int)$stmt->get_result()->fetch_assoc()['c'];
  $stmt->close();

  if($count >= SGPS_MAX_SERVICES){
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'You can list up to ' . SGPS_MAX_SERVICES . ' services. Remove one to add another.']);
    exit;
  }
}

/* The same service twice (same title and category) is not allowed. */
$stmt = $conn->prepare('SELECT id FROM service_profiles WHERE user_id = ? AND LOWER(title) = LOWER(?) AND category = ? AND id <> ? LIMIT 1');
$stmt->bind_param('issi', $user_id, $title, $category, $serviceId);
$stmt->execute();
$duplicate = $stmt->get_result()->fetch_assoc();
$stmt->close();
if($duplicate){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'You already have a listing with this title and category.']);
  exit;
}

/* Category must be one the HOA offers (Admin > Categories). An edit may keep
   the listing's current category even if the HOA has since hidden it. */
require_once __DIR__ . '/../config/categories.php';
if(!sgpsCategoryAllowed($conn, 'service', $category, $existing['category'] ?? null)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Please choose a category from the list.']);
  exit;
}

/* Consent is needed only if it was never given for this listing */
$needsConsent = !$existing || empty($existing['display_consent_at']);
if($needsConsent && !$consentGiven){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Please agree to show your listing details to residents.']);
  exit;
}


/* ── EDIT ─────────────────────────────────────────────────────────────── */
if($existing){
  $unchanged =
    $existing['title'] === $title &&
    $existing['category'] === $category &&
    trim((string)$existing['description']) === $description;

  $oldLat = $existing['map_lat'] === null ? null : round((float)$existing['map_lat'], 7);
  $oldLng = $existing['map_lng'] === null ? null : round((float)$existing['map_lng'], 7);
  $pinChanged = $oldLat !== $mapLat || $oldLng !== $mapLng;
  $existingId = (int)$existing['id'];

  if($unchanged && !$pinChanged){
    echo json_encode([
      'success' => true,
      'unchanged' => true,
      'status' => $existing['verification_status'],
      'message' => 'No changes to save.'
    ]);
    $conn->close();
    exit;
  }

  /* Only the pin moved: save it without sending the listing for review. */
  if($unchanged){
    $stmt = $conn->prepare('UPDATE service_profiles SET map_lat = ?, map_lng = ? WHERE id = ?');
    $stmt->bind_param('ddi', $mapLat, $mapLng, $existingId);
    $stmt->execute();
    $stmt->close();
    echo json_encode([
      'success' => true,
      'status' => $existing['verification_status'],
      'message' => $mapLat === null ? 'Location removed.' : 'Location saved. Your listing status did not change.'
    ]);
    $conn->close();
    exit;
  }

  $wasPending = $existing['verification_status'] === 'pending';

  $stmt = $conn->prepare("
    UPDATE service_profiles
    SET title = ?,
        category = ?,
        description = ?,
        verification_status = 'pending',
        display_consent_at = COALESCE(display_consent_at, NOW()),
        map_lat = ?,
        map_lng = ?
    WHERE id = ?
  ");
  $stmt->bind_param('sssddi', $title, $category, $description, $mapLat, $mapLng, $existingId);

  if(!$stmt->execute()){
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Failed to update service listing.']);
    exit;
  }
  $stmt->close();

  if($wasPending){
    notifySGPSAdmins(
      $conn,
      'Pending Listing Updated',
      $name . ' updated a pending service listing (now: "' . $title . '", ' . $category . ').',
      'service',
      'admin',
      $existingId
    );
    $message = 'Changes saved. Your listing is still waiting for HOA approval.';
  } else {
    notifySGPSAdmins(
      $conn,
      'Service Listing Resubmitted',
      $name . ' updated the service listing "' . $title . '" (' . $category . ') for admin review.',
      'service',
      'admin',
      $existingId
    );
    $message = 'Changes sent to the HOA for approval. Your listing is hidden until it is approved.';
  }

  echo json_encode(['success' => true, 'status' => 'pending', 'message' => $message, 'service_id' => $existingId]);
  $conn->close();
  exit;
}


/* ── NEW LISTING ──────────────────────────────────────────────────────── */
/* Available / Busy / Offline is one status for the whole person, so a new
   service takes the status of the provider's other services. */
$stmt = $conn->prepare('SELECT availability FROM service_profiles WHERE user_id = ? ORDER BY id ASC LIMIT 1');
$stmt->bind_param('i', $user_id);
$stmt->execute();
$current = $stmt->get_result()->fetch_assoc();
$stmt->close();
if($current && in_array($current['availability'], ['available','busy','offline'], true)){
  $availability = $current['availability'];
}

$stmt = $conn->prepare("
  INSERT INTO service_profiles
    (user_id, title, category, description, availability, verification_status, display_consent_at, map_lat, map_lng)
  VALUES
    (?, ?, ?, ?, ?, 'pending', NOW(), ?, ?)
");
$stmt->bind_param('issssdd', $user_id, $title, $category, $description, $availability, $mapLat, $mapLng);

if(!$stmt->execute()){
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Failed to submit service listing.']);
  exit;
}

$serviceId = (int)$stmt->insert_id;
$stmt->close();

notifySGPSAdmins(
  $conn,
  'New Service Listing',
  $name . ' submitted the service listing "' . $title . '" (' . $category . ') for approval.',
  'service',
  'admin',
  $serviceId
);

/* The account stays a resident until the HOA approves the listing. */

echo json_encode([
  'success' => true,
  'status' => 'pending',
  'service_id' => $serviceId,
  'message' => 'Service listing submitted. You can follow it in My Services while the HOA reviews it.'
]);

$conn->close();
