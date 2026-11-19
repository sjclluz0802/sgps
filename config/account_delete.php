<?php
/*
  SGPS — deleting accounts and listings

  sgpsAnonymizeUser(): "Delete account" (by the person or by the HOA admin).
    Nothing that identifies the person is kept:
      - name → "Deleted user"; email, phone, block/lot, password, Google link erased
      - status → "deleted" (cannot sign in; hidden from lists and counts)
      - their service listing and businesses are removed (with permit photos)
      - their notifications are removed
      - the written text of their reviews is removed (stars still count)
    Kept, linked to the anonymous account: service requests, star ratings and
    messages. Deleting those rows would also change OTHER people's records,
    provider ratings and analytics (the tables use ON DELETE CASCADE).
    Under the Data Privacy Act (RA 10173), anonymised data counts as erased.

  sgpsDemoteIfNotProvider(): after a listing is removed, the account goes back
    to "resident" unless it still has an approved listing or open requests.
*/

function sgpsDeletePermitFile(?string $filename): void {
  $name = basename((string)$filename);
  if($name === '' || $name === '.' ) return;
  $path = __DIR__ . '/../uploads/permits/' . $name;
  if(is_file($path)) @unlink($path);
}

function sgpsDemoteIfNotProvider(mysqli $conn, int $userId): void {
  $stmt = $conn->prepare("
    UPDATE users u
    SET u.role = 'resident'
    WHERE u.id = ?
      AND u.role = 'provider'
      AND NOT EXISTS (
        SELECT 1 FROM service_profiles sp
        WHERE sp.user_id = u.id AND sp.verification_status = 'approved'
      )
      AND NOT EXISTS (
        SELECT 1 FROM service_requests rq
        WHERE rq.provider_id = u.id AND rq.status IN ('pending','confirmed')
      )
  ");
  $stmt->bind_param('i', $userId);
  $stmt->execute();
  $stmt->close();
}

/* Returns true on success. Admin accounts are never anonymised. */
function sgpsAnonymizeUser(mysqli $conn, int $userId): bool {
  $stmt = $conn->prepare('SELECT id, role, status FROM users WHERE id = ? LIMIT 1');
  $stmt->bind_param('i', $userId);
  $stmt->execute();
  $user = $stmt->get_result()->fetch_assoc();
  $stmt->close();

  if(!$user || $user['role'] === 'admin' || $user['status'] === 'deleted') return false;

  /* Permit photos of their businesses */
  $stmt = $conn->prepare('SELECT permit_image FROM businesses WHERE owner_user_id = ?');
  $stmt->bind_param('i', $userId);
  $stmt->execute();
  $photos = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
  $stmt->close();

  require_once __DIR__ . '/schedule.php';
  sgpsEnsureDaysOffTable($conn);
  require_once __DIR__ . '/documents.php';
  sgpsEnsureDocumentsTable($conn);
  require_once __DIR__ . '/push.php';
  sgpsEnsurePushTable($conn);

  $conn->begin_transaction();
  try {
    $queries = [
      'DELETE FROM service_profiles WHERE user_id = ?',
      'DELETE FROM provider_days_off WHERE user_id = ?',
      'DELETE FROM listing_documents WHERE owner_id = ?',
      'DELETE FROM push_subscriptions WHERE user_id = ?',
      'DELETE FROM businesses WHERE owner_user_id = ?',
      'DELETE FROM notifications WHERE user_id = ?',
      'UPDATE ratings SET review = NULL WHERE rater_id = ?',
      "UPDATE users
         SET full_name = 'Deleted user',
             email = CONCAT('deleted-', id, '@deleted.invalid'),
             google_id = NULL,
             auth_provider = 'local',
             password_hash = NULL,
             role = 'resident',
             block = NULL,
             lot = NULL,
             contact_number = NULL,
             status = 'deleted',
             privacy_consent_at = NULL,
             privacy_notice_version = NULL
       WHERE id = ?"
    ];
    foreach($queries as $sql){
      $stmt = $conn->prepare($sql);
      $stmt->bind_param('i', $userId);
      $stmt->execute();
      $stmt->close();
    }
    $conn->commit();
  } catch(Throwable $e){
    $conn->rollback();
    error_log('SGPS account delete error: ' . $e->getMessage());
    return false;
  }

  foreach($photos as $photo) sgpsDeletePermitFile($photo['permit_image'] ?? null);
  return true;
}
