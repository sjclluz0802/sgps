<?php
/*
  Request date and time rules (2026-11-18).

  Residents pick a date on a calendar (today up to SGPS_DAYS_AHEAD days
  ahead) and a time on a scroll wheel in 5-minute steps. Times that have
  already passed today are grayed out in the browser, and submit_request.php
  rejects them too. Days the provider marked as a day off (My Services →
  My Schedule) can't be picked either. The provider confirms or cancels
  each request.
*/

/* Same clock as the rest of the site, in case the host's PHP uses UTC. */
date_default_timezone_set('Asia/Manila');

const SGPS_DAYS_AHEAD = 92;

/* Returns null when the date can be requested, or a message. */
function sgpsCheckRequestTime(string $date): ?string {
  $until = date('Y-m-d', strtotime('+' . SGPS_DAYS_AHEAD . ' days'));
  if($date > $until){
    return 'Please pick a date within the next 3 months.';
  }
  return null;
}

/* Days off table, created here once if it is missing
   (see also database/migrations/2026-11-18_provider_days_off.sql). */
function sgpsEnsureDaysOffTable(mysqli $conn): void {
  static $checked = false;
  if($checked) return;
  $checked = true;
  try {
    $res = $conn->query("SHOW TABLES LIKE 'provider_days_off'");
    if($res && $res->num_rows > 0) return;
    $conn->query("
      CREATE TABLE IF NOT EXISTS provider_days_off (
        id INT NOT NULL AUTO_INCREMENT,
        user_id INT NOT NULL,
        off_date DATE NOT NULL,
        reason VARCHAR(100) NULL DEFAULT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_provider_off (user_id, off_date),
        CONSTRAINT fk_provider_days_off_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
  } catch(Throwable $e){
    error_log('SGPS days off table: ' . $e->getMessage());
  }
}

/* The provider's days off from today up to SGPS_DAYS_AHEAD days ahead.
   Residents get the dates only; the provider also gets the reasons. */
function sgpsDaysOff(mysqli $conn, int $providerId, bool $withReasons): array {
  sgpsEnsureDaysOffTable($conn);
  $today = date('Y-m-d');
  $until = date('Y-m-d', strtotime('+' . SGPS_DAYS_AHEAD . ' days'));
  $stmt = $conn->prepare('SELECT off_date, reason FROM provider_days_off WHERE user_id = ? AND off_date BETWEEN ? AND ? ORDER BY off_date');
  $stmt->bind_param('iss', $providerId, $today, $until);
  $stmt->execute();
  $res = $stmt->get_result();
  $out = [];
  while($r = $res->fetch_assoc()){
    $out[] = $withReasons ? ['date' => $r['off_date'], 'reason' => $r['reason']] : ['date' => $r['off_date']];
  }
  $stmt->close();
  return $out;
}

/* Returns a message when $date is one of the provider's days off, else null. */
function sgpsCheckDayOff(mysqli $conn, int $providerId, string $date): ?string {
  sgpsEnsureDaysOffTable($conn);
  $stmt = $conn->prepare('SELECT 1 FROM provider_days_off WHERE user_id = ? AND off_date = ? LIMIT 1');
  $stmt->bind_param('is', $providerId, $date);
  $stmt->execute();
  $isOff = (bool)$stmt->get_result()->fetch_assoc();
  $stmt->close();
  return $isOff ? 'The provider is not available on that day. Please pick another date.' : null;
}
