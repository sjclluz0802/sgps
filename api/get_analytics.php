<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';

require_once '../config/db.php';
require_once __DIR__ . '/../config/schema.php';
sgpsEnsureServiceIdColumn($conn);


if(
  empty($_SESSION['user_id']) ||
  empty($_SESSION['role'])
){

  http_response_code(401);

  echo json_encode([
    'success' => false,
    'error' => 'Not logged in.'
  ]);

  exit;
}


$isAdmin =
  $_SESSION['role'] === 'admin';


/* ========================================
   BASIC DASHBOARD DATA
   Available to logged-in users
======================================== */


/* Service requests by category */

$catResult = $conn->query("
  SELECT
    s.category,
    COUNT(r.id) AS count

  FROM service_requests r

  JOIN service_profiles s
    ON s.id = r.service_id

  GROUP BY s.category

  ORDER BY count DESC
");


$categories = [];


if($catResult){

  while(
    $row = $catResult->fetch_assoc()
  ){

    $categories[] = $row;

  }

}


/* Basic totals */

$result = $conn->query("
  SELECT COUNT(*) AS c

  FROM users

  WHERE status = 'active'
");


$totalUsers =
  $result
    ? (int)$result->fetch_assoc()['c']
    : 0;



$result = $conn->query("
  SELECT COUNT(DISTINCT user_id) AS c

  FROM service_profiles

  WHERE verification_status = 'approved'
");


$totalProviders =
  $result
    ? (int)$result->fetch_assoc()['c']
    : 0;



$result = $conn->query("
  SELECT COUNT(*) AS c
  FROM service_requests
");


$totalRequests =
  $result
    ? (int)$result->fetch_assoc()['c']
    : 0;



$result = $conn->query("
  SELECT COUNT(*) AS c
  FROM lots
");


$totalLots =
  $result
    ? (int)$result->fetch_assoc()['c']
    : 0;


$stats = [
  'total_users' =>
    $totalUsers,

  'total_providers' =>
    $totalProviders,

  'total_requests' =>
    $totalRequests,

  'total_lots' =>
    $totalLots
];


/* ========================================
   NON-ADMIN

   Dashboard only.
   Do not expose admin logs.
======================================== */

if(!$isAdmin){

  echo json_encode([
    'success' => true,
    'categories' => $categories,
    'stats' => $stats
  ]);


  $conn->close();

  exit;
}


/* ========================================
   ADMIN ANALYTICS
======================================== */


/* Monthly service requests */

$year =
  (int)date('Y');


$monthResult = $conn->query("
  SELECT
    MONTH(requested_at) AS month,
    COUNT(*) AS count

  FROM service_requests

  WHERE
    YEAR(requested_at) = $year

  GROUP BY
    MONTH(requested_at)

  ORDER BY month ASC
");


$monthly =
  array_fill(
    1,
    12,
    0
  );


if($monthResult){

  while(
    $row =
      $monthResult->fetch_assoc()
  ){

    $month =
      (int)$row['month'];

    $monthly[$month] =
      (int)$row['count'];

  }

}


/* Lot ownership/change history */

$lotLog = [];


$logResult = $conn->query("
  SELECT
    l.block,
    l.lot_number,
    lh.change_type,
    lh.changed_at,
    lh.notes

  FROM lot_history lh

  JOIN lots l
    ON lh.lot_id = l.id

  ORDER BY
    lh.changed_at DESC

  LIMIT 10
");


if($logResult){

  while(
    $row =
      $logResult->fetch_assoc()
  ){

    $lotLog[] = $row;

  }

}


/* Recent Internal Businesses */

$bizResult = $conn->query("
  SELECT
    business_name,
    category,
    created_at,
    status

  FROM businesses

  ORDER BY
    created_at DESC

  LIMIT 10
");


$businesses = [];


if($bizResult){

  while(
    $row =
      $bizResult->fetch_assoc()
  ){

    $businesses[] = $row;

  }

}


/* ========================================
   SERVICE PERFORMANCE ANALYTICS
======================================== */

/* Request status breakdown (all time) */

$statusCounts = [
  'pending' => 0,
  'confirmed' => 0,
  'done' => 0,
  'cancelled' => 0
];

$statusResult = $conn->query("
  SELECT status, COUNT(*) AS c
  FROM service_requests
  GROUP BY status
");

if($statusResult){
  while($row = $statusResult->fetch_assoc()){
    if(isset($statusCounts[$row['status']])){
      $statusCounts[$row['status']] = (int)$row['c'];
    }
  }
}

$closedRequests = $statusCounts['done'] + $statusCounts['cancelled'];

/*
  Rates use closed requests (done + cancelled) as the base, so open
  requests that are still in progress do not lower the completion rate.
*/
$completionRate = $closedRequests > 0
  ? round($statusCounts['done'] / $closedRequests * 100, 1)
  : null;

$cancellationRate = $closedRequests > 0
  ? round($statusCounts['cancelled'] / $closedRequests * 100, 1)
  : null;


/* Average response and completion times (in minutes) */

$timing = [
  'avg_response_minutes' => null,
  'response_sample' => 0,
  'avg_completion_minutes' => null,
  'completion_sample' => 0
];

$timingResult = $conn->query("
  SELECT
    AVG(CASE
      WHEN responded_at IS NOT NULL AND responded_at >= requested_at
      THEN TIMESTAMPDIFF(MINUTE, requested_at, responded_at)
    END) AS avg_response,
    SUM(CASE
      WHEN responded_at IS NOT NULL AND responded_at >= requested_at
      THEN 1 ELSE 0
    END) AS response_sample,
    AVG(CASE
      WHEN status = 'done' AND completed_at IS NOT NULL AND completed_at >= requested_at
      THEN TIMESTAMPDIFF(MINUTE, requested_at, completed_at)
    END) AS avg_completion,
    SUM(CASE
      WHEN status = 'done' AND completed_at IS NOT NULL AND completed_at >= requested_at
      THEN 1 ELSE 0
    END) AS completion_sample
  FROM service_requests
");

if($timingResult){
  $row = $timingResult->fetch_assoc();
  $timing = [
    'avg_response_minutes' =>
      $row['avg_response'] !== null ? round((float)$row['avg_response'], 1) : null,
    'response_sample' => (int)$row['response_sample'],
    'avg_completion_minutes' =>
      $row['avg_completion'] !== null ? round((float)$row['avg_completion'], 1) : null,
    'completion_sample' => (int)$row['completion_sample']
  ];
}


/*
  Top providers (one row per service, since a provider can list several;
  each service counts only its own jobs and ratings).
  Ranked by a weighted rating so one 5-star review does not outrank many
  good reviews:

    score = (v / (v + m)) * R + (m / (v + m)) * C

  v = provider's number of ratings, R = provider's average,
  C = average of all ratings, m = 3 (minimum ratings for full weight).
*/

$providerRows = [];

$providerResult = $conn->query("
  SELECT
    u.id AS user_id,
    u.full_name,
    s.title,
    s.category,
    (
      SELECT COUNT(*)
      FROM service_requests done_request
      WHERE done_request.service_id = s.id
        AND done_request.status = 'done'
    ) AS jobs_done,
    (
      SELECT COUNT(*)
      FROM ratings r
      JOIN service_requests rated ON rated.id = r.request_id
      WHERE rated.service_id = s.id AND rated.status = 'done'
    ) AS rating_count,
    (
      SELECT AVG(r.stars)
      FROM ratings r
      JOIN service_requests rated ON rated.id = r.request_id
      WHERE rated.service_id = s.id AND rated.status = 'done'
    ) AS avg_rating
  FROM service_profiles s
  JOIN users u ON u.id = s.user_id
  WHERE s.verification_status = 'approved'
    AND u.status = 'active'
");

if($providerResult){
  while($row = $providerResult->fetch_assoc()){
    $providerRows[] = $row;
  }
}

$allRatings = $conn->query("
  SELECT AVG(r.stars) AS overall
  FROM ratings r
  JOIN service_requests rated ON rated.id = r.request_id
  WHERE rated.status = 'done'
");

$overallAverage = 0.0;

if($allRatings){
  $overallAverage = (float)($allRatings->fetch_assoc()['overall'] ?? 0);
}

$minimumRatings = 3;

$topProviders = [];

foreach($providerRows as $row){
  $votes = (int)$row['rating_count'];
  $average = $row['avg_rating'] !== null ? (float)$row['avg_rating'] : 0.0;

  $score = $votes > 0
    ? ($votes / ($votes + $minimumRatings)) * $average
      + ($minimumRatings / ($votes + $minimumRatings)) * $overallAverage
    : 0.0;

  $topProviders[] = [
    'user_id' => (int)$row['user_id'],
    'full_name' => $row['full_name'],
    'title' => $row['title'],
    'category' => $row['category'],
    'jobs_done' => (int)$row['jobs_done'],
    'rating_count' => $votes,
    'avg_rating' => $votes > 0 ? round($average, 2) : null,
    'weighted_score' => round($score, 2)
  ];
}

usort($topProviders, function($a, $b){
  return [$b['weighted_score'], $b['rating_count'], $b['jobs_done']]
    <=> [$a['weighted_score'], $a['rating_count'], $a['jobs_done']];
});

$topProviders = array_slice($topProviders, 0, 5);


/*
  Demand vs supply per category, last 90 days.
  A category is flagged when its requests per provider are well above the
  subdivision average, or when residents request it but no provider is listed.
*/

$demandWindowDays = 90;

$demand = [];

$supplyResult = $conn->query("
  SELECT
    s.category,
    COUNT(DISTINCT s.user_id) AS providers,
    COUNT(DISTINCT CASE WHEN s.availability = 'available' THEN s.user_id END) AS available_providers
  FROM service_profiles s
  JOIN users u ON u.id = s.user_id
  WHERE s.verification_status = 'approved'
    AND u.status = 'active'
  GROUP BY s.category
");

if($supplyResult){
  while($row = $supplyResult->fetch_assoc()){
    $demand[$row['category']] = [
      'category' => $row['category'],
      'providers' => (int)$row['providers'],
      'available_providers' => (int)$row['available_providers'],
      'requests' => 0,
      'cancelled' => 0
    ];
  }
}

$demandResult = $conn->query("
  SELECT
    s.category,
    COUNT(r.id) AS requests,
    SUM(CASE WHEN r.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled
  FROM service_requests r
  JOIN service_profiles s ON s.id = r.service_id
  WHERE r.requested_at >= (NOW() - INTERVAL $demandWindowDays DAY)
  GROUP BY s.category
");

if($demandResult){
  while($row = $demandResult->fetch_assoc()){
    $category = $row['category'];
    if(!isset($demand[$category])){
      $demand[$category] = [
        'category' => $category,
        'providers' => 0,
        'available_providers' => 0,
        'requests' => 0,
        'cancelled' => 0
      ];
    }
    $demand[$category]['requests'] = (int)$row['requests'];
    $demand[$category]['cancelled'] = (int)$row['cancelled'];
  }
}

$totalDemandRequests = array_sum(array_column($demand, 'requests'));
$totalDemandProviders = array_sum(array_column($demand, 'providers'));

$averagePerProvider = $totalDemandProviders > 0
  ? $totalDemandRequests / $totalDemandProviders
  : 0;

foreach($demand as &$item){
  $item['requests_per_provider'] = $item['providers'] > 0
    ? round($item['requests'] / $item['providers'], 2)
    : null;

  $item['cancel_rate'] = $item['requests'] > 0
    ? round($item['cancelled'] / $item['requests'] * 100, 1)
    : null;

  if($item['providers'] === 0 && $item['requests'] > 0){
    $item['signal'] = 'no_providers';
  } elseif(
    $item['requests'] >= 3 &&
    $item['requests_per_provider'] !== null &&
    $item['requests_per_provider'] >= max(2, $averagePerProvider * 1.5)
  ){
    $item['signal'] = 'high_demand';
  } elseif($item['requests'] === 0){
    $item['signal'] = 'no_requests';
  } else {
    $item['signal'] = 'balanced';
  }
}
unset($item);

$demand = array_values($demand);

usort($demand, function($a, $b){
  return [$b['requests'], $a['providers']] <=> [$a['requests'], $b['providers']];
});


/* Searches that found no provider (last 90 days, no user IDs stored) */

$missedSearches = [];

$searchResult = $conn->query("
  SELECT
    term,
    COUNT(*) AS times,
    MAX(created_at) AS last_searched
  FROM search_logs
  WHERE created_at >= (NOW() - INTERVAL $demandWindowDays DAY)
  GROUP BY term
  ORDER BY times DESC, last_searched DESC
  LIMIT 10
");

if($searchResult){
  while($row = $searchResult->fetch_assoc()){
    $missedSearches[] = [
      'term' => $row['term'],
      'times' => (int)$row['times'],
      'last_searched' => $row['last_searched']
    ];
  }
}


$performance = [
  'status_counts' => $statusCounts,
  'closed_requests' => $closedRequests,
  'completion_rate' => $completionRate,
  'cancellation_rate' => $cancellationRate,
  'timing' => $timing,
  'top_providers' => $topProviders,
  'demand' => $demand,
  'demand_window_days' => $demandWindowDays,
  'average_requests_per_provider' => round($averagePerProvider, 2),
  'missed_searches' => $missedSearches
];


/* Full admin response */

echo json_encode([
  'success' =>
    true,

  'categories' =>
    $categories,

  'monthly' =>
    array_values($monthly),

  'stats' =>
    $stats,

  'lot_log' =>
    $lotLog,

  'businesses' =>
    $businesses,

  'performance' =>
    $performance
]);


$conn->close();

?>