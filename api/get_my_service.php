<?php
/*
  Returns the signed-in user's own service listings (an account can list
  several services, up to SGPS_MAX_SERVICES), each with its approval status, so My Services can show "Approved / Pending / Not
  approved" and pre-fill the edit form.

  Also re-reads the account role from the database, so a listing approved
  while the user is signed in takes effect without signing out.
*/

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}

require_once '../config/db.php';

$userId = (int)$_SESSION['user_id'];

$stmt = $conn->prepare('SELECT role FROM users WHERE id = ? LIMIT 1');
$stmt->bind_param('i', $userId);
$stmt->execute();
$userRow = $stmt->get_result()->fetch_assoc();
$stmt->close();

$role = $userRow['role'] ?? 'resident';
$_SESSION['role'] = $role;

require_once __DIR__ . '/../config/schema.php';
sgpsEnsureServiceIdColumn($conn);
require_once __DIR__ . '/../config/documents.php';
sgpsEnsureDocumentsTable($conn);

/* All of this account's services (several are allowed), oldest first.
   Rating and jobs done count only the requests made for that service. */
$stmt = $conn->prepare("
  SELECT
    s.id,
    s.title,
    s.category,
    s.description,
    s.availability,
    s.verification_status,
    s.created_at,
    s.display_consent_at,
    s.map_lat,
    s.map_lng,
    COALESCE((
      SELECT ROUND(AVG(r.stars), 2)
      FROM ratings r
      JOIN service_requests rq ON rq.id = r.request_id
      WHERE rq.service_id = s.id AND rq.status = 'done'
    ), 0) AS rating,
    (
      SELECT COUNT(*)
      FROM ratings r
      JOIN service_requests rq ON rq.id = r.request_id
      WHERE rq.service_id = s.id AND rq.status = 'done'
    ) AS rating_count,
    (SELECT COUNT(*) FROM service_requests rq WHERE rq.service_id = s.id AND rq.status = 'done') AS total_jobs,
    (SELECT COUNT(*) FROM service_requests rq WHERE rq.service_id = s.id AND rq.status IN ('pending','confirmed')) AS open_requests,
    (SELECT COUNT(*) FROM listing_documents d WHERE d.listing_type = 'service' AND d.listing_id = s.id) AS doc_count
  FROM service_profiles s
  WHERE s.user_id = ?
  ORDER BY s.id ASC
");
$stmt->bind_param('i', $userId);
$stmt->execute();
$result = $stmt->get_result();
$listings = [];
while($row = $result->fetch_assoc()){
  $listings[] = $row;
}
$stmt->close();

echo json_encode([
  'success' => true,
  'role' => $role,
  'listings' => $listings,
  'max_services' => SGPS_MAX_SERVICES
]);

$conn->close();
