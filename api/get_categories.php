<?php
/*
  GET api/get_categories.php
  Service and business categories for the forms, filters and the admin tab.
  Each row: name, active (offered for new listings), approved (live listings
  using it) and, for admins, listings (all listings using it, any status).
*/
header('Content-Type: application/json');
require_once __DIR__ . '/../config/session.php';
require_once '../config/db.php';
require_once __DIR__ . '/../config/categories.php';

if(empty($_SESSION['user_id'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}
$isAdmin = ($_SESSION['role'] ?? '') === 'admin';

$out = ['service' => [], 'business' => []];

if(!sgpsCategoriesTableExists($conn)){
  foreach(SGPS_FALLBACK_CATEGORIES as $type => $names){
    foreach($names as $name){
      $out[$type][] = ['id' => 0, 'name' => $name, 'active' => true, 'approved' => 0, 'protected' => $name === SGPS_PROTECTED_CATEGORY];
    }
  }
  echo json_encode(['success' => true, 'categories' => $out, 'managed' => false]);
  exit;
}

$sql = "
  SELECT c.id, c.type, c.name, c.is_active,
    CASE c.type
      WHEN 'service'  THEN (SELECT COUNT(*) FROM service_profiles sp WHERE sp.category = c.name)
      ELSE                 (SELECT COUNT(*) FROM businesses b WHERE b.category = c.name)
    END AS listings,
    CASE c.type
      WHEN 'service'  THEN (SELECT COUNT(*) FROM service_profiles sp WHERE sp.category = c.name AND sp.verification_status = 'approved')
      ELSE                 (SELECT COUNT(*) FROM businesses b WHERE b.category = c.name AND b.status = 'approved')
    END AS approved
  FROM categories c
  ORDER BY c.type, (c.name = 'Other'), c.name
";
$res = $conn->query($sql);
while($row = $res->fetch_assoc()){
  $item = [
    'id' => (int)$row['id'],
    'name' => $row['name'],
    'active' => (bool)$row['is_active'],
    'approved' => (int)$row['approved'],
    'protected' => $row['name'] === SGPS_PROTECTED_CATEGORY,
  ];
  if($isAdmin) $item['listings'] = (int)$row['listings'];
  $out[$row['type']][] = $item;
}

echo json_encode(['success' => true, 'categories' => $out, 'managed' => true]);
$conn->close();
