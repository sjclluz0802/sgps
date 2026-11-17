<?php
/*
  Request date and time rules (2026-11-18).

  Residents pick a date on a calendar (today up to SGPS_DAYS_AHEAD days
  ahead) and a time on a scroll wheel in 5-minute steps. A time can't be
  picked when:
  - it is today and the time has already passed, or
  - it is less than SGPS_BOOKING_GAP minutes from another pending or
    confirmed request for the same provider (so two residents can't book
    the same provider at the same time).
  The browser grays these times out; the server checks them again here.
*/

/* Same clock as the rest of the site, in case the host's PHP uses UTC. */
date_default_timezone_set('Asia/Manila');

const SGPS_DAYS_AHEAD    = 92;
const SGPS_BOOKING_GAP   = 30;   // minutes
const SGPS_MINUTE_STEP   = 5;

function sgpsTimeToMinutes(string $t): int {
  [$h, $m] = array_map('intval', explode(':', $t));
  return $h * 60 + $m;
}

/* Returns null when the date and time can be requested, or a message. */
function sgpsCheckRequestTime(mysqli $conn, int $providerId, string $date, string $time): ?string {
  $until = date('Y-m-d', strtotime('+' . SGPS_DAYS_AHEAD . ' days'));
  if($date > $until){
    return 'Please pick a date within the next 3 months.';
  }

  $minutes = sgpsTimeToMinutes($time);
  $from = $minutes - SGPS_BOOKING_GAP + 1;
  $to = $minutes + SGPS_BOOKING_GAP - 1;
  $fromTime = sprintf('%02d:%02d:00', intdiv(max(0, $from), 60), max(0, $from) % 60);
  $toTime = sprintf('%02d:%02d:59', intdiv(min(1439, $to), 60), min(1439, $to) % 60);

  $stmt = $conn->prepare("
    SELECT 1 FROM service_requests
    WHERE provider_id = ? AND preferred_date = ? AND status IN ('pending','confirmed')
      AND preferred_time BETWEEN ? AND ?
    LIMIT 1
  ");
  $stmt->bind_param('isss', $providerId, $date, $fromTime, $toTime);
  $stmt->execute();
  $taken = (bool)$stmt->get_result()->fetch_assoc();
  $stmt->close();

  if($taken){
    return 'The provider already has a request within 30 minutes of that time. Please pick another time.';
  }
  return null;
}
