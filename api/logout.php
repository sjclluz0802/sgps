<?php

header('Content-Type: application/json');

if($_SERVER['REQUEST_METHOD'] !== 'POST'){
  http_response_code(405);
  echo json_encode(['success' => false, 'error' => 'Method not allowed.']);
  exit;
}

require_once __DIR__ . '/../config/session.php';

if(!empty($_SESSION['user_id'])){
  $providedToken = (string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
  $sessionToken = (string)($_SESSION['csrf_token'] ?? '');

  if(
    $providedToken === '' ||
    $sessionToken === '' ||
    !hash_equals($sessionToken, $providedToken)
  ){
    http_response_code(419);
    echo json_encode([
      'success' => false,
      'error' => 'Your security token expired. Please refresh and try again.'
    ]);
    exit;
  }
}

session_unset();

if(ini_get('session.use_cookies')){
  $params = session_get_cookie_params();
  setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], $params['secure'], $params['httponly']);
}

session_destroy();
echo json_encode(['success' => true]);

?>
