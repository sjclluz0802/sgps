<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';

if($_SERVER['REQUEST_METHOD'] !== 'POST'){

  http_response_code(405);

  echo json_encode([
    'success' => false,
    'error' => 'Method not allowed.'
  ]);

  exit;
}


require_once '../config/db.php';
require_once __DIR__ . '/../config/notifications.php';


if(empty($_SESSION['user_id'])){

  http_response_code(401);

  echo json_encode([
    'success' => false,
    'error' => 'Not logged in.'
  ]);

  exit;
}


$owner_user_id =
  (int)$_SESSION['user_id'];


/*
  The form is sent as multipart/form-data so it can include the supporting
  documents (business permit, at least one; config/documents.php).
*/
require_once __DIR__ . '/../config/documents.php';

/* A request larger than post_max_size arrives with no fields at all. */
if(empty($_POST) && empty($_FILES) && (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 0){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'The files are too large. Each file can be up to 2 MB.']);
  exit;
}
$isMultipart = stripos((string)($_SERVER['CONTENT_TYPE'] ?? ''), 'multipart/form-data') !== false;

if($isMultipart){
  $data = $_POST;
  $data['disclosure_consent'] = ($_POST['disclosure_consent'] ?? '') === '1';
} else {
  $data = json_decode(
    file_get_contents('php://input'),
    true
  );
}

if(!is_array($data)){
  http_response_code(400);
  echo json_encode([
    'success' => false,
    'error' => 'Invalid request data. If you attached large files, use files up to 2 MB each.'
  ]);
  exit;
}


$business_name =
  trim($data['business_name'] ?? '');

$category =
  trim($data['category'] ?? '');

$description =
  trim($data['description'] ?? '');

$block =
  trim($data['block'] ?? '');

$lot =
  trim($data['lot'] ?? '');

$contact_number =
  trim($data['contact_number'] ?? '');

$operating_hours =
  trim($data['operating_hours'] ?? '');

/* Contact number is optional, but must be a valid PH mobile number if given. */
$contact_number = preg_replace('/[\s()\-]/', '', $contact_number);

if($contact_number !== '' && !preg_match('/^(09\d{9}|\+639\d{9})$/', $contact_number)){
  http_response_code(400);
  echo json_encode([
    'success' => false,
    'error' => 'Enter a valid Philippine mobile number, e.g. 09171234567.'
  ]);
  exit;
}

/* Category must be one the HOA offers (Admin > Categories). */
require_once __DIR__ . '/../config/categories.php';
if($category !== '' && !sgpsCategoryAllowed($conn, 'business', $category)){
  http_response_code(400);
  echo json_encode([
    'success' => false,
    'error' => 'Please choose a category from the list.'
  ]);
  exit;
}

$permit_number =
  preg_replace('/\s+/', ' ', trim((string)($data['permit_number'] ?? '')));

$permit_expiry_raw =
  trim((string)($data['permit_expiry'] ?? ''));

$disclosure_consent =
  ($data['disclosure_consent'] ?? false) === true;

if(!$disclosure_consent){
  http_response_code(400);
  echo json_encode([
    'success' => false,
    'error' =>
      'Please agree to show the listed business details publicly.'
  ]);
  exit;
}

if(strlen($permit_number) > 60){
  http_response_code(400);
  echo json_encode([
    'success' => false,
    'error' =>
      'Permit number must be 60 characters or less.'
  ]);
  exit;
}

$permit_expiry = null;

if($permit_expiry_raw !== ''){
  $parsedExpiry = DateTime::createFromFormat('Y-m-d', $permit_expiry_raw);
  if(!$parsedExpiry || $parsedExpiry->format('Y-m-d') !== $permit_expiry_raw){
    http_response_code(400);
    echo json_encode([
      'success' => false,
      'error' =>
        'Enter a valid permit expiry date.'
    ]);
    exit;
  }
  $permit_expiry = $permit_expiry_raw;
}

$permit_number_db =
  $permit_number === '' ? null : $permit_number;

/* Permit photos are no longer collected (less personal data, RA 10173).
   The HOA verifies the permit in person or with the city. */
$permit_image = null;


if(
  !$business_name ||
  !$category ||
  !$block ||
  !$lot
){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' =>
      'Please complete all required fields.'
  ]);

  exit;
}


/* Check logged-in user */

$stmt = $conn->prepare("
  SELECT id, full_name, status
  FROM users
  WHERE id = ?
");

$stmt->bind_param(
  'i',
  $owner_user_id
);

$stmt->execute();

$user =
  $stmt
    ->get_result()
    ->fetch_assoc();

$stmt->close();


if(
  !$user ||
  $user['status'] !== 'active'
){

  http_response_code(403);

  echo json_encode([
    'success' => false,
    'error' => 'Account is not active.'
  ]);

  exit;
}


/* Required location pin for the Directions button (snapped to a road). */
require_once __DIR__ . '/../config/map_pins.php';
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


/* Supporting documents: at least one (the business permit), up to 3. */
$documents = $isMultipart ? sgpsUploadedFiles($_FILES['documents'] ?? null) : [];
if(!$documents){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Please attach your business permit (photo or PDF).']);
  exit;
}
if(count($documents) > SGPS_DOC_MAX_PER_LISTING){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'You can attach up to ' . SGPS_DOC_MAX_PER_LISTING . ' documents.']);
  exit;
}
foreach($documents as $doc){
  $checkDoc = sgpsCheckDocument($doc);
  if(isset($checkDoc['error'])){
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => $checkDoc['error']]);
    exit;
  }
}


/* Save business */

$stmt = $conn->prepare("
  INSERT INTO businesses
  (
    owner_user_id,
    business_name,
    category,
    description,
    block,
    lot,
    contact_number,
    operating_hours,
    permit_number,
    permit_expiry,
    permit_image,
    map_lat,
    map_lng,
    disclosure_consent_at,
    status
  )
  VALUES
  (
    ?,
    ?,
    ?,
    ?,
    ?,
    ?,
    ?,
    ?,
    ?,
    ?,
    ?,
    ?,
    ?,
    NOW(),
    'pending'
  )
");


$stmt->bind_param(
  'issssssssssdd',
  $owner_user_id,
  $business_name,
  $category,
  $description,
  $block,
  $lot,
  $contact_number,
  $operating_hours,
  $permit_number_db,
  $permit_expiry,
  $permit_image,
  $mapLat,
  $mapLng
);


if($stmt->execute()){

  $businessId = (int)$stmt->insert_id;

  $savedDocs = sgpsSaveDocuments($conn, 'business', $businessId, $owner_user_id, $documents);
  if(isset($savedDocs['error'])){
    /* Don't keep a business listing without its permit. */
    sgpsDeleteListingDocuments($conn, 'business', $businessId);
    $del = $conn->prepare('DELETE FROM businesses WHERE id = ?');
    $del->bind_param('i', $businessId);
    $del->execute();
    $del->close();
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => $savedDocs['error']]);
    $stmt->close();
    $conn->close();
    exit;
  }

  notifySGPSAdmins(
    $conn,
    'New Business Listing',
    ($user['full_name'] ?? 'A resident') . ' submitted the business listing "' . $business_name . '" for approval.',
    'business',
    'admin',
    $businessId
  );

  echo json_encode([
    'success' => true,
    'message' =>
      'Business submitted for admin review.'
  ]);

} else {

  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' =>
      'Failed to save business listing.'
  ]);

}


$stmt->close();
$conn->close();

?>