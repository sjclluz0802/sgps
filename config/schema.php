<?php
/*
  Small automatic database upgrade.

  Several services per account (2026-11-17): each service request records
  WHICH service the resident picked (service_requests.service_id), so the
  rating and jobs done of a service count only its own jobs.

  If the column is missing (database/migrations/2026-11-17_multiple_services.sql
  was not imported yet), it is added here once, and older requests are given
  the provider's first service. After that this only does a quick check for
  requests that still have no service (and fills those in the same way).
*/

/* Most services one account can list (spam guard). */
const SGPS_MAX_SERVICES = 5;

function sgpsEnsureServiceIdColumn(mysqli $conn): void {
  static $checked = false;
  if($checked) return;
  $checked = true;

  try {
    $res = $conn->query("SHOW COLUMNS FROM service_requests LIKE 'service_id'");
    if(!$res) return;

    if($res->num_rows === 0){
      if(!$conn->query('ALTER TABLE service_requests ADD COLUMN service_id INT NULL DEFAULT NULL AFTER provider_id, ADD KEY idx_service_requests_service (service_id)')){
        error_log('SGPS schema: could not add service_requests.service_id: ' . $conn->error);
        return;
      }
    } else {
      /* Requests saved without a service (e.g. imported demo data or an
         older page) are given the provider's first service. */
      $missing = $conn->query('
        SELECT 1 FROM service_requests rq
        JOIN service_profiles sp ON sp.user_id = rq.provider_id
        WHERE rq.service_id IS NULL
        LIMIT 1
      ');
      if(!$missing || $missing->num_rows === 0) return;
    }

    $conn->query('
      UPDATE service_requests rq
      JOIN (SELECT user_id, MIN(id) AS first_id FROM service_profiles GROUP BY user_id) f
        ON f.user_id = rq.provider_id
      SET rq.service_id = f.first_id
      WHERE rq.service_id IS NULL
    ');
  } catch(Throwable $e){
    /* e.g. the database user may not change tables: import the .sql file instead. */
    error_log('SGPS schema: ' . $e->getMessage());
  }
}
