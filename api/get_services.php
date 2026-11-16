<?php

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

require_once '../config/db.php';
require_once __DIR__ . '/../config/schema.php';
sgpsEnsureServiceIdColumn($conn);

$category = trim($_GET['category'] ?? '');
$search   = trim($_GET['search']   ?? '');

$sql = 'SELECT s.id, s.title, s.category, s.description, s.availability, s.map_lat, s.map_lng,
               COALESCE((
                 SELECT ROUND(AVG(rt.stars), 2)
                 FROM ratings rt
                 JOIN service_requests rated_request ON rated_request.id = rt.request_id
                 WHERE rated_request.service_id = s.id
                   AND rated_request.status = "done"
               ), 0) AS rating,
               (SELECT COUNT(*) FROM service_requests sr WHERE sr.service_id = s.id AND sr.status = "done") AS total_jobs,
               u.id AS user_id, u.full_name, u.block, u.lot, u.contact_number
        FROM service_profiles s
        JOIN users u ON s.user_id = u.id
        WHERE s.verification_status = "approved"
        AND u.status = "active"';

$params = [];
$types  = '';

if($category && $category !== 'All'){
  $sql      .= ' AND s.category = ?';
  $params[]  = $category;
  $types    .= 's';
}

if($search){
  $sql      .= ' AND (s.title LIKE ? OR s.description LIKE ? OR u.full_name LIKE ?)';
  $like      = '%'.$search.'%';
  $params[]  = $like;
  $params[]  = $like;
  $params[]  = $like;
  $types    .= 'sss';
}

$sql .= ' ORDER BY rating DESC, total_jobs DESC';

if($params){
  $stmt = $conn->prepare($sql);
  $stmt->bind_param($types, ...$params);
  $stmt->execute();
  $result = $stmt->get_result();
} else {
  $result = $conn->query($sql);
}

if(!$result){
  http_response_code(500);

  echo json_encode([
    'success' => false,
    'error' => 'Failed to load services.'
  ]);

  if(isset($stmt)){
    $stmt->close();
  }

  $conn->close();
  exit;
}

$services = [];

while($row = $result->fetch_assoc()){
  $services[] = $row;
}

/*
  Unmet-demand analytics: remember search words that found no provider.
  Only the words, the category filter and the time are stored. No user ID.
  Each session logs at most 30 searches per hour and skips repeats of the
  same words within 10 minutes, so one person cannot inflate the numbers.
*/
/* Recorded only for finished searches (Enter, or the same words left in the
   box for 5 seconds), never for half-typed words. */
$logRequested = ($_GET['log'] ?? '') === '1';

if($logRequested && count($services) === 0 && $search !== ''){
  $term = strtolower(preg_replace('/\s+/', ' ', $search));
  $term = function_exists('mb_substr') ? mb_substr($term, 0, 100) : substr($term, 0, 100);
  $termLength = function_exists('mb_strlen') ? mb_strlen($term) : strlen($term);

  /* A person's name is not a service need, and who residents look up stays
     private: skip the words if they are all part of a registered name. */
  $isPersonName = false;
  $words = array_values(array_filter(explode(' ', $term), fn($w) => $w !== ''));
  if($words){
    $nameStmt = $conn->prepare("SELECT full_name FROM users WHERE LOWER(full_name) LIKE CONCAT('%', ?, '%') LIMIT 50");
    $nameStmt->bind_param('s', $words[0]);
    $nameStmt->execute();
    $nameResult = $nameStmt->get_result();
    while($nameRow = $nameResult->fetch_assoc()){
      $nameWords = preg_split('/[\s,.]+/', strtolower($nameRow['full_name']));
      if(!array_diff($words, $nameWords)){ $isPersonName = true; break; }
    }
    $nameStmt->close();
  }

  if($termLength >= 3 && !$isPersonName){
    $now = time();
    $recent = array_filter(
      (array)($_SESSION['sgps_search_logs'] ?? []),
      fn($entry) => is_array($entry) && ($now - (int)($entry['t'] ?? 0)) < 3600
    );

    $repeated = false;
    foreach($recent as $entry){
      if(($entry['q'] ?? '') === $term && ($now - (int)$entry['t']) < 600){
        $repeated = true;
        break;
      }
    }

    if(!$repeated && count($recent) < 30){
      $categoryValue = ($category && $category !== 'All') ? $category : null;

      try {
        $logStmt = $conn->prepare('INSERT INTO search_logs (term, category) VALUES (?, ?)');
        if($logStmt){
          $logStmt->bind_param('ss', $term, $categoryValue);
          $logStmt->execute();
          $logStmt->close();
        }
      } catch(Throwable $e){
        error_log('SGPS search log error: ' . $e->getMessage());
      }

      $recent[] = ['q' => $term, 't' => $now];
    }

    $_SESSION['sgps_search_logs'] = array_values($recent);
  }
}

echo json_encode([
  'success' => true,
  'services' => $services
]);

if(isset($stmt)){
  $stmt->close();
}

$conn->close();

?>
