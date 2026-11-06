<?php
/* Permit photos are no longer collected or shown (data minimization, RA 10173). */
http_response_code(410);
header('Content-Type: application/json');
echo json_encode(['success' => false, 'error' => 'Permit photos are no longer available.']);
