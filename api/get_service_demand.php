<?php
/*
  My Services → In Demand (service providers).

  Services residents searched for in the last 90 days but couldn't find,
  from search_logs (only the search words are stored, never who searched;
  see api/get_services.php). To keep it useful and private:
  - only words searched at least SGPS_DEMAND_MIN_SEARCHES times are shown,
  - words that now find an approved provider are left out (the words appear
    in a service's title, description or category, or contain its category
    or title, e.g. "plumbing service" when a Plumbing provider exists),
  - at most 10 are returned, most searched first.
*/

header('Content-Type: application/json');
require_once __DIR__ . '/../config/session.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}

if(!in_array($_SESSION['role'] ?? '', ['provider', 'admin'], true)){
  http_response_code(403);
  echo json_encode(['success' => false, 'error' => 'Only service providers can see this.']);
  exit;
}

require_once '../config/db.php';

const SGPS_DEMAND_DAYS = 90;
const SGPS_DEMAND_MIN_SEARCHES = 2;

$days = SGPS_DEMAND_DAYS;
$minSearches = SGPS_DEMAND_MIN_SEARCHES;

$result = $conn->query("
  SELECT term, COUNT(*) AS times, MAX(created_at) AS last_searched
  FROM search_logs
  WHERE created_at >= (NOW() - INTERVAL $days DAY)
  GROUP BY term
  HAVING COUNT(*) >= $minSearches
  ORDER BY times DESC, last_searched DESC
  LIMIT 30
");

/* A search that now finds an approved provider is no longer unmet. */
$found = $conn->prepare('
  SELECT 1
  FROM service_profiles s
  JOIN users u ON u.id = s.user_id
  WHERE s.verification_status = "approved" AND u.status = "active"
    AND (s.title LIKE ? OR s.description LIKE ? OR s.category LIKE ?
         OR ? LIKE CONCAT("%", s.category, "%") OR ? LIKE CONCAT("%", s.title, "%"))
  LIMIT 1
');

$searches = [];
if($result){
  while($row = $result->fetch_assoc()){
    $like = '%' . $row['term'] . '%';
    $term = $row['term'];
    $found->bind_param('sssss', $like, $like, $like, $term, $term);
    $found->execute();
    if($found->get_result()->fetch_assoc()) continue;

    $searches[] = [
      'term' => $row['term'],
      'times' => (int)$row['times'],
      'last_searched' => $row['last_searched']
    ];
    if(count($searches) >= 10) break;
  }
}
$found->close();

echo json_encode([
  'success' => true,
  'searches' => $searches,
  'days' => $days,
  'min_searches' => $minSearches
]);
$conn->close();
