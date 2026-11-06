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


$user_id =
  (int)$_SESSION['user_id'];


$stmt = $conn->prepare("
  SELECT
    n.id,
    n.title,
    n.body,
    n.type,
    n.likes,
    n.posted_at,
    n.event_date,

    u.full_name,

    CASE
      WHEN nl.id IS NULL
        THEN 0
      ELSE 1
    END AS user_liked

  FROM notices n

  JOIN users u
    ON n.posted_by = u.id

  LEFT JOIN notice_likes nl
    ON nl.notice_id = n.id
    AND nl.user_id = ?

  ORDER BY n.posted_at DESC
");


$stmt->bind_param(
  'i',
  $user_id
);

$stmt->execute();

$result =
  $stmt->get_result();


$notices = [];


while($row = $result->fetch_assoc()){

  $row['user_liked'] =
    (bool)$row['user_liked'];

  $notices[] = $row;
}


echo json_encode([
  'success' => true,
  'notices' => $notices
]);


$stmt->close();
$conn->close();

?>