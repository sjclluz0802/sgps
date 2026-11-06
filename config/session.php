<?php

/*
  Centralized secure PHP session bootstrap for every SGPS API endpoint.
  HTTPS deployments receive Secure cookies automatically, while local
  XAMPP over HTTP remains usable during development.
*/
if(session_status() !== PHP_SESSION_ACTIVE){
  if(!headers_sent()){
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
  }

  ini_set('session.use_strict_mode', '1');
  ini_set('session.use_only_cookies', '1');

  $isHttps =
    (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ||
    ((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');

  session_set_cookie_params([
    'httponly' => true,
    'samesite' => 'Lax',
    'secure' => $isHttps,
    'path' => '/'
  ]);

  session_start();
}

?>
