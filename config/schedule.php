<?php
/*
  Provider schedule (2026-11-17).

  - provider_schedules: weekly working hours, one row per working day
    (0 = Sunday … 6 = Saturday). A day with no row is a day off.
  - provider_days_off: single dates the provider is not working.

  The schedule belongs to the person (like Available / Busy / Offline), so
  it applies to all of the provider's services. A provider with no rows at
  all has "no schedule set": residents can then pick any day, and any time
  between SGPS_OPEN_DEFAULT and SGPS_CLOSE_DEFAULT.

  Times are offered in 30-minute steps. A time is "booked" when the provider
  already has a pending or confirmed request starting within that step.
  The tables are created here once if they are missing (see also
  database/migrations/2026-11-17_provider_schedule.sql).
*/

/* Same clock as the rest of the site, in case the host's PHP uses UTC. */
date_default_timezone_set('Asia/Manila');

const SGPS_SLOT_MINUTES   = 30;
const SGPS_OPEN_DEFAULT   = '06:00';
const SGPS_CLOSE_DEFAULT  = '21:00';
const SGPS_SCHEDULE_DAYS_AHEAD = 92;

function sgpsEnsureScheduleTables(mysqli $conn): void {
  static $checked = false;
  if($checked) return;
  $checked = true;
  try {
    $res = $conn->query("SHOW TABLES LIKE 'provider_days_off'");
    if($res && $res->num_rows > 0) return;
    $conn->query("
      CREATE TABLE IF NOT EXISTS provider_schedules (
        id INT NOT NULL AUTO_INCREMENT,
        user_id INT NOT NULL,
        day_of_week TINYINT NOT NULL,
        start_time TIME NOT NULL,
        end_time TIME NOT NULL,
        PRIMARY KEY (id),
        UNIQUE KEY uq_provider_day (user_id, day_of_week),
        CONSTRAINT fk_provider_schedules_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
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
    error_log('SGPS schedule tables: ' . $e->getMessage());
  }
}

/* Weekly hours: [dow => ['start' => 'HH:MM', 'end' => 'HH:MM']] */
function sgpsWeeklyHours(mysqli $conn, int $userId): array {
  $stmt = $conn->prepare('SELECT day_of_week, start_time, end_time FROM provider_schedules WHERE user_id = ? ORDER BY day_of_week');
  $stmt->bind_param('i', $userId);
  $stmt->execute();
  $res = $stmt->get_result();
  $out = [];
  while($r = $res->fetch_assoc()){
    $out[(int)$r['day_of_week']] = ['start' => substr($r['start_time'], 0, 5), 'end' => substr($r['end_time'], 0, 5)];
  }
  $stmt->close();
  return $out;
}

/* Has the provider set any schedule (weekly hours or days off)? */
function sgpsHasSchedule(mysqli $conn, int $userId): bool {
  $stmt = $conn->prepare('SELECT (SELECT COUNT(*) FROM provider_schedules WHERE user_id = ?) + (SELECT COUNT(*) FROM provider_days_off WHERE user_id = ?) AS c');
  $stmt->bind_param('ii', $userId, $userId);
  $stmt->execute();
  $c = (int)$stmt->get_result()->fetch_assoc()['c'];
  $stmt->close();
  return $c > 0;
}

function sgpsTimeToMinutes(string $t): int {
  [$h, $m] = array_map('intval', explode(':', $t));
  return $h * 60 + $m;
}

/*
  Can a resident request this provider on $date (Y-m-d) at $time (HH:MM)?
  Returns null when allowed, or a message saying why not.
*/
function sgpsCheckScheduleSlot(mysqli $conn, int $providerId, string $date, string $time): ?string {
  sgpsEnsureScheduleTables($conn);
  $weekly = sgpsWeeklyHours($conn, $providerId);
  $hasWeekly = count($weekly) > 0;

  $stmt = $conn->prepare('SELECT 1 FROM provider_days_off WHERE user_id = ? AND off_date = ? LIMIT 1');
  $stmt->bind_param('is', $providerId, $date);
  $stmt->execute();
  $isOff = (bool)$stmt->get_result()->fetch_assoc();
  $stmt->close();
  if($isOff) return 'The provider is not working on that day. Please pick another date.';

  $minutes = sgpsTimeToMinutes($time);
  if($hasWeekly){
    $dow = (int)date('w', strtotime($date));
    if(!isset($weekly[$dow])) return 'The provider is not working on that day. Please pick another date.';
    $open = sgpsTimeToMinutes($weekly[$dow]['start']);
    $close = sgpsTimeToMinutes($weekly[$dow]['end']);
  } else {
    $open = sgpsTimeToMinutes(SGPS_OPEN_DEFAULT);
    $close = sgpsTimeToMinutes(SGPS_CLOSE_DEFAULT);
  }
  if($minutes < $open || $minutes + SGPS_SLOT_MINUTES > $close){
    return 'Please pick a time within the provider\'s working hours.';
  }

  /* Already booked: a pending or confirmed request starting in the same 30-minute step. */
  $slotStart = intdiv($minutes, SGPS_SLOT_MINUTES) * SGPS_SLOT_MINUTES;
  $from = sprintf('%02d:%02d:00', intdiv($slotStart, 60), $slotStart % 60);
  $slotEnd = $slotStart + SGPS_SLOT_MINUTES;
  $to = sprintf('%02d:%02d:00', intdiv($slotEnd, 60), $slotEnd % 60);
  $stmt = $conn->prepare("
    SELECT 1 FROM service_requests
    WHERE provider_id = ? AND preferred_date = ? AND status IN ('pending','confirmed')
      AND preferred_time >= ? AND preferred_time < ?
    LIMIT 1
  ");
  $stmt->bind_param('isss', $providerId, $date, $from, $to);
  $stmt->execute();
  $taken = (bool)$stmt->get_result()->fetch_assoc();
  $stmt->close();
  if($taken) return 'That time was just booked. Please pick another time.';

  return null;
}
