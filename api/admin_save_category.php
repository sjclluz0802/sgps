<?php
/*
  POST api/admin_save_category.php   (admin only)
  { action: "add",    type: "service"|"business", name: "Pet Grooming" }
  { action: "hide",   id }   no longer offered for new listings; existing listings keep it
  { action: "show",   id }   offered again
  { action: "delete", id }   only when no listing (any status) uses it
  "Other" can't be hidden or deleted.
*/
header('Content-Type: application/json');
require_once __DIR__ . '/../config/session.php';

if($_SERVER['REQUEST_METHOD'] !== 'POST'){
  http_response_code(405);
  echo json_encode(['success' => false, 'error' => 'Method not allowed.']);
  exit;
}

require_once '../config/db.php';
require_once __DIR__ . '/../config/categories.php';

function sgpsCatFail(int $code, string $message){
  http_response_code($code);
  echo json_encode(['success' => false, 'error' => $message]);
  exit;
}

if(empty($_SESSION['user_id']) || ($_SESSION['role'] ?? '') !== 'admin') sgpsCatFail(403, 'Admin access required.');
if(!sgpsCategoriesTableExists($conn)) sgpsCatFail(409, 'Run the categories database update first.');

$data = json_decode(file_get_contents('php://input'), true) ?: [];
$action = (string)($data['action'] ?? '');

if($action === 'add'){
  $type = (string)($data['type'] ?? '');
  if(!in_array($type, SGPS_CATEGORY_TYPES, true)) sgpsCatFail(400, 'Invalid category type.');
  $name = sgpsCleanCategoryName((string)($data['name'] ?? ''));
  if($name === null) sgpsCatFail(400, 'Use 2–40 letters or numbers (spaces, & / - . , ( ) are fine).');

  $stmt = $conn->prepare('SELECT id, name, is_active FROM categories WHERE type = ? AND name = ? LIMIT 1');
  $stmt->bind_param('ss', $type, $name);
  $stmt->execute();
  $existing = $stmt->get_result()->fetch_assoc();
  $stmt->close();
  if($existing){
    if((int)$existing['is_active'] === 1) sgpsCatFail(409, '"' . $existing['name'] . '" already exists.');
    $stmt = $conn->prepare('UPDATE categories SET is_active = 1 WHERE id = ?');
    $stmt->bind_param('i', $existing['id']);
    $stmt->execute();
    $stmt->close();
    echo json_encode(['success' => true, 'message' => '"' . $existing['name'] . '" was hidden; it is shown again.']);
    exit;
  }
  $stmt = $conn->prepare('INSERT INTO categories (type, name) VALUES (?, ?)');
  $stmt->bind_param('ss', $type, $name);
  $stmt->execute();
  $stmt->close();
  echo json_encode(['success' => true, 'message' => 'Category "' . $name . '" added.']);
  exit;
}

if(!in_array($action, ['hide', 'show', 'delete'], true)) sgpsCatFail(400, 'Invalid action.');

$id = (int)($data['id'] ?? 0);
$stmt = $conn->prepare('SELECT id, type, name, is_active FROM categories WHERE id = ?');
$stmt->bind_param('i', $id);
$stmt->execute();
$cat = $stmt->get_result()->fetch_assoc();
$stmt->close();
if(!$cat) sgpsCatFail(404, 'Category not found.');
if($cat['name'] === SGPS_PROTECTED_CATEGORY && $action !== 'show') sgpsCatFail(400, '"Other" is always available as a fallback.');

if($action === 'hide' || $action === 'show'){
  $active = $action === 'show' ? 1 : 0;
  $stmt = $conn->prepare('UPDATE categories SET is_active = ? WHERE id = ?');
  $stmt->bind_param('ii', $active, $id);
  $stmt->execute();
  $stmt->close();
  echo json_encode(['success' => true, 'message' => $active
    ? '"' . $cat['name'] . '" is offered again.'
    : '"' . $cat['name'] . '" is hidden. Listings already using it are not affected.']);
  exit;
}

/* delete: only when nothing uses it */
$table = sgpsCategoryListingTable($cat['type']);
$stmt = $conn->prepare("SELECT COUNT(*) AS n FROM {$table} WHERE category = ?");
$stmt->bind_param('s', $cat['name']);
$stmt->execute();
$used = (int)$stmt->get_result()->fetch_assoc()['n'];
$stmt->close();
if($used > 0){
  sgpsCatFail(409, '"' . $cat['name'] . '" is used by ' . $used . ' listing' . ($used === 1 ? '' : 's') . '. Hide it instead.');
}
$stmt = $conn->prepare('DELETE FROM categories WHERE id = ?');
$stmt->bind_param('i', $id);
$stmt->execute();
$stmt->close();
echo json_encode(['success' => true, 'message' => 'Category "' . $cat['name'] . '" deleted.']);
$conn->close();
