<?php

header('Content-Type: application/json');

require_once __DIR__ . '/../config/session.php';

require_once '../config/db.php';


if(empty($_SESSION['user_id'])){

  http_response_code(401);

  echo json_encode([
    'success' => false,
    'error' => 'Not logged in.'
  ]);

  exit;
}


$user_id = (int)$_SESSION['user_id'];
$isAdmin = ($_SESSION['role'] ?? '') === 'admin';

/* Who this user may message: see config/messaging.php */
require_once __DIR__ . '/../config/messaging.php';

echo json_encode([
  'success' => true,
  'recipients' => sgpsMessageRecipients($conn, $user_id, $isAdmin)
]);

$conn->close();

?>
