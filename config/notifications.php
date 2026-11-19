<?php

/*
  Central helper for SGPS in-app notifications. Each bell notification is
  also sent as a push notification to the user's devices (config/push.php).
  Notification failures are intentionally non-fatal: the main action
  (request update, approval, message, etc.) should still succeed.
*/

function sgpsNotificationLimit(string $value, int $length): string {
  return function_exists('mb_substr')
    ? mb_substr($value, 0, $length)
    : substr($value, 0, $length);
}

function createSGPSNotification(
  mysqli $conn,
  int $userId,
  string $title,
  string $message,
  string $type = 'info',
  ?string $targetPage = null,
  ?int $relatedId = null
): bool {
  if($userId <= 0){
    return false;
  }

  $title = trim($title);
  $message = trim($message);
  $type = trim($type) ?: 'info';
  $targetPage = $targetPage !== null ? trim($targetPage) : null;

  if($title === '' || $message === ''){
    return false;
  }

  $title = sgpsNotificationLimit($title, 120);
  $message = sgpsNotificationLimit($message, 500);
  $type = sgpsNotificationLimit($type, 30);
  $targetPage = ($targetPage === '' || $targetPage === null)
    ? null
    : sgpsNotificationLimit($targetPage, 40);

  try {
    $stmt = $conn->prepare(''
      . 'INSERT INTO notifications '
      . '(user_id, title, message, type, target_page, related_id, is_read) '
      . 'VALUES (?, ?, ?, ?, ?, ?, 0)'
    );

    if(!$stmt){
      throw new RuntimeException('Unable to prepare notification insert.');
    }

    $stmt->bind_param(
      'issssi',
      $userId,
      $title,
      $message,
      $type,
      $targetPage,
      $relatedId
    );

    $ok = $stmt->execute();
    $notificationId = (int)$stmt->insert_id;
    $stmt->close();

    /* Also send it as a push notification to the user's devices
       (config/push.php). Never affects the bell notification. */
    if($ok){
      try {
        require_once __DIR__ . '/push.php';
        if(sgpsPushConfig($conn) && sgpsShouldPush($type, $title)){
          $body = function_exists('mb_strimwidth') ? mb_strimwidth($message, 0, 180, '…') : substr($message, 0, 180);
          sgpsQueuePush($conn, $userId, [
            'title' => $title,
            'body' => $body,
            'url' => './#n=' . $notificationId . ($targetPage ? '&p=' . rawurlencode($targetPage) : ''),
            'tag' => 'sgps-' . $type . '-' . ($relatedId ?? $notificationId),
            'urgency' => in_array($type, ['request', 'notice', 'account'], true) ? 'high' : 'normal'
          ]);
        }
      } catch(Throwable $e){
        error_log('SGPS push queue error: ' . $e->getMessage());
      }
    }

    return $ok;
  } catch(Throwable $e){
    error_log('SGPS notification error: ' . $e->getMessage());
    return false;
  }
}

function createSGPSNotificationsForUsers(
  mysqli $conn,
  array $userIds,
  string $title,
  string $message,
  string $type = 'info',
  ?string $targetPage = null,
  ?int $relatedId = null
): int {
  $sent = 0;
  $seen = [];

  foreach($userIds as $userId){
    $userId = (int)$userId;

    if($userId <= 0 || isset($seen[$userId])){
      continue;
    }

    $seen[$userId] = true;

    if(createSGPSNotification(
      $conn,
      $userId,
      $title,
      $message,
      $type,
      $targetPage,
      $relatedId
    )){
      $sent++;
    }
  }

  return $sent;
}

function notifySGPSAdmins(
  mysqli $conn,
  string $title,
  string $message,
  string $type = 'info',
  ?string $targetPage = 'admin',
  ?int $relatedId = null
): int {
  $adminIds = [];

  try {
    $result = $conn->query("SELECT id FROM users WHERE role = 'admin' AND status = 'active'");

    if($result){
      while($row = $result->fetch_assoc()){
        $adminIds[] = (int)$row['id'];
      }
    }
  } catch(Throwable $e){
    error_log('SGPS admin notification lookup error: ' . $e->getMessage());
    return 0;
  }

  return createSGPSNotificationsForUsers(
    $conn,
    $adminIds,
    $title,
    $message,
    $type,
    $targetPage,
    $relatedId
  );
}

?>
