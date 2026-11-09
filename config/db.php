<?php

date_default_timezone_set('Asia/Manila');

/*
  Database credentials can be supplied through environment variables in
  production. The XAMPP defaults remain available for local development.
*/

$envFile = dirname(__DIR__) . '/.env';
if(is_file($envFile)){
  foreach(file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line){
    $line = trim($line);
    if($line === '' || $line[0] === '#' || strpos($line, '=') === false) continue;
    [$name, $value] = array_map('trim', explode('=', $line, 2));
    $value = trim($value, "\"'");
    if(getenv($name) === false){ putenv("$name=$value"); }
  }
}

function sgpsEnv(array $names, $default){
  foreach($names as $n){
    $v = getenv($n);
    if($v !== false && $v !== '') return $v;
  }
  return $default;
}
define('DB_HOST', sgpsEnv(['SGPS_DB_HOST', 'MYSQLHOST'], 'localhost'));
define('DB_USER', sgpsEnv(['SGPS_DB_USER', 'MYSQLUSER'], 'root'));
define('DB_PASS', sgpsEnv(['SGPS_DB_PASS', 'MYSQLPASSWORD'], ''));
define('DB_NAME', sgpsEnv(['SGPS_DB_NAME', 'MYSQLDATABASE'], 'sgps_db'));
define('DB_PORT', (int)sgpsEnv(['SGPS_DB_PORT', 'MYSQLPORT'], 3306));

mysqli_report(MYSQLI_REPORT_OFF);
$conn = @new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME, DB_PORT);

if ($conn->connect_error) {
  error_log('SGPS DB connect failed (' . DB_HOST . ':' . DB_PORT . '): ' . $conn->connect_error);
  http_response_code(500);
  die(json_encode([
    'success' => false,
    'error' => 'Database connection failed.'
  ]));
}

$conn->set_charset('utf8mb4');
$conn->query("SET time_zone = '+08:00'");

/*
  Any endpoint that already started a PHP session gets an automatic
  active-account check here. This prevents a suspended or deleted account
  from continuing to use an old session.
*/
if(session_status() === PHP_SESSION_ACTIVE && !empty($_SESSION['user_id'])){
  $sessionUserId = (int)$_SESSION['user_id'];
  $sessionStmt = $conn->prepare('SELECT role, status FROM users WHERE id = ? LIMIT 1');
  $sessionStmt->bind_param('i', $sessionUserId);
  $sessionStmt->execute();
  $sessionUser = $sessionStmt->get_result()->fetch_assoc();
  $sessionStmt->close();

  if(!$sessionUser || $sessionUser['status'] !== 'active'){
    session_unset();
    session_destroy();
    http_response_code(401);
    echo json_encode([
      'success' => false,
      'error' => 'Session expired or account is no longer active.'
    ]);
    exit;
  }

  $_SESSION['role'] = $sessionUser['role'];

  /*
    Create one CSRF token per authenticated session. All authenticated
    state-changing API requests must present the token in X-CSRF-Token.
  */
  if(empty($_SESSION['csrf_token'])){
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
  }

  if(strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST'){
    $providedToken = (string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');

    if(
      $providedToken === '' ||
      !hash_equals((string)$_SESSION['csrf_token'], $providedToken)
    ){
      http_response_code(419);
      echo json_encode([
        'success' => false,
        'error' => 'Your security token expired. Please refresh and try again.'
      ]);
      $conn->close();
      exit;
    }
  }
}

?>
