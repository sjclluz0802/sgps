<?php

header('Content-Type: application/json');
require_once __DIR__ . '/../config/session.php';
require_once '../config/db.php';

if(empty($_SESSION['user_id']) || empty($_SESSION['role'])){
  http_response_code(401);
  echo json_encode(['success' => false, 'error' => 'Not logged in.']);
  exit;
}

$user_id = (int)$_SESSION['user_id'];
$role = $_SESSION['role'];
$view = trim($_GET['view'] ?? '');

if($view === ''){
  $view = $role === 'admin' ? 'admin' : ($role === 'provider' ? 'provider' : 'requester');
}

if(!in_array($view, ['requester','provider','admin'], true)){
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Invalid request view.']);
  exit;
}

if($view === 'admin' && $role !== 'admin'){
  http_response_code(403);
  echo json_encode(['success' => false, 'error' => 'Admin access required.']);
  exit;
}

if($view === 'provider' && $role !== 'provider'){
  http_response_code(403);
  echo json_encode(['success' => false, 'error' => 'Provider access required.']);
  exit;
}

if($view === 'admin'){
  $result = $conn->query('SELECT r.id, r.service_type, r.preferred_date, r.preferred_time, r.notes, r.status, r.requested_at, u1.full_name AS requester_name, u1.block AS requester_block, u1.lot AS requester_lot, u2.full_name AS provider_name FROM service_requests r JOIN users u1 ON r.requester_id = u1.id LEFT JOIN users u2 ON r.provider_id = u2.id ORDER BY r.requested_at DESC');
} elseif($view === 'provider'){
  $stmt = $conn->prepare('SELECT r.id, r.service_type, r.preferred_date, r.preferred_time, r.notes, r.status, r.requested_at, u.full_name AS requester_name, u.block AS requester_block, u.lot AS requester_lot FROM service_requests r JOIN users u ON r.requester_id = u.id WHERE r.provider_id = ? ORDER BY r.requested_at DESC');
  $stmt->bind_param('i', $user_id);
  $stmt->execute();
  $result = $stmt->get_result();
} else {
  $stmt = $conn->prepare('SELECT r.id, r.provider_id, r.service_type, r.preferred_date, r.preferred_time, r.notes, r.status, r.requested_at, r.updated_at, u.full_name AS provider_name, CASE WHEN rt.id IS NULL THEN 0 ELSE 1 END AS rated FROM service_requests r LEFT JOIN users u ON r.provider_id = u.id LEFT JOIN ratings rt ON rt.request_id = r.id WHERE r.requester_id = ? ORDER BY r.requested_at DESC');
  $stmt->bind_param('i', $user_id);
  $stmt->execute();
  $result = $stmt->get_result();
}

if(!$result){
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Failed to load service requests.']);
  exit;
}

$requests = [];
while($row = $result->fetch_assoc()) $requests[] = $row;

echo json_encode(['success' => true, 'requests' => $requests]);
if(isset($stmt)) $stmt->close();
$conn->close();

?>
