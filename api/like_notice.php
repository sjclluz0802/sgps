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


$data = json_decode(
  file_get_contents('php://input'),
  true
);


$notice_id =
  (int)($data['notice_id'] ?? 0);


if(!$notice_id){

  http_response_code(400);

  echo json_encode([
    'success' => false,
    'error' => 'Invalid request.'
  ]);

  exit;
}


/* Make sure notice exists */

$stmt = $conn->prepare("
  SELECT id
  FROM notices
  WHERE id = ?
");


$stmt->bind_param(
  'i',
  $notice_id
);

$stmt->execute();

$notice =
  $stmt
    ->get_result()
    ->fetch_assoc();

$stmt->close();


if(!$notice){

  http_response_code(404);

  echo json_encode([
    'success' => false,
    'error' => 'Notice not found.'
  ]);

  exit;
}


/* Check existing like */

$stmt = $conn->prepare("
  SELECT id

  FROM notice_likes

  WHERE
    notice_id = ?
    AND user_id = ?
");


$stmt->bind_param(
  'ii',
  $notice_id,
  $user_id
);

$stmt->execute();

$existing =
  $stmt
    ->get_result()
    ->fetch_assoc();

$stmt->close();


if($existing){

  $stmt = $conn->prepare("
    DELETE FROM notice_likes

    WHERE
      notice_id = ?
      AND user_id = ?
  ");

  $stmt->bind_param(
    'ii',
    $notice_id,
    $user_id
  );

  $stmt->execute();
  $stmt->close();


  $stmt = $conn->prepare("
    UPDATE notices

    SET likes =
      GREATEST(likes - 1, 0)

    WHERE id = ?
  ");

  $stmt->bind_param(
    'i',
    $notice_id
  );

  $stmt->execute();
  $stmt->close();


  echo json_encode([
    'success' => true,
    'action' => 'unliked'
  ]);

} else {

  $stmt = $conn->prepare("
    INSERT INTO notice_likes
    (
      notice_id,
      user_id
    )

    VALUES (?, ?)
  ");

  $stmt->bind_param(
    'ii',
    $notice_id,
    $user_id
  );

  $stmt->execute();
  $stmt->close();


  $stmt = $conn->prepare("
    UPDATE notices

    SET likes = likes + 1

    WHERE id = ?
  ");

  $stmt->bind_param(
    'i',
    $notice_id
  );

  $stmt->execute();
  $stmt->close();


  echo json_encode([
    'success' => true,
    'action' => 'liked'
  ]);

}


$conn->close();

?>