<?php
ob_start();
header('Content-Type: text/plain; charset=utf-8');
ini_set('display_errors', '1');
error_reporting(E_ALL);
register_shutdown_function(function(){
  $e = error_get_last();
  if($e && in_array($e['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)){
    echo "\n!!! FATAL ERROR: {$e['message']}\n    in {$e['file']} line {$e['line']}\n";
  }
});

$root = __DIR__;
echo "== Server ==\n";
echo "PHP version: " . PHP_VERSION . "\n";
echo "Server API: " . PHP_SAPI . "\n";
foreach(['mysqli', 'json', 'session', 'mbstring', 'openssl', 'curl'] as $ext){
  echo "Extension $ext: " . (extension_loaded($ext) ? 'yes' : 'MISSING') . "\n";
}
echo "putenv allowed: " . (function_exists('putenv') ? 'yes' : 'NO') . "\n";
$sp = session_save_path() ?: sys_get_temp_dir();
echo "Session folder writable: " . (is_writable($sp) ? 'yes' : 'NO') . "\n";

echo "\n== Files ==\n";
echo ".env file present: " . (is_file("$root/.env") ? 'yes' : 'no') . "\n";
$dbFile = "$root/config/db.php";
echo "config/db.php present: " . (is_file($dbFile) ? 'yes' : 'NO') . "\n";
if(is_file($dbFile)){
  $src = file_get_contents($dbFile);
  echo "config/db.php has sgpsEnv (newest version): " . (strpos($src, 'sgpsEnv') !== false ? 'yes' : 'no') . "\n";
  echo "config/db.php last changed: " . date('Y-m-d H:i', filemtime($dbFile)) . "\n";
}
foreach(['config/session.php', 'config/categories.php', 'api/login.php', 'vendor/autoload.php'] as $f){
  echo "$f present: " . (is_file("$root/$f") ? 'yes' : 'NO') . "\n";
}

echo "\n== Database settings (names only, values hidden) ==\n";
$fromFile = [];
if(is_file("$root/.env")){
  foreach(file("$root/.env", FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $l){
    $l = trim(preg_replace('/^\xEF\xBB\xBF/', '', $l));
    if($l === '' || $l[0] === '#' || strpos($l, '=') === false) continue;
    [$k, $v] = array_map('trim', explode('=', $l, 2));
    $fromFile[$k] = trim($v, "\"'");
  }
}
$get = function(array $names, $def) use ($fromFile){
  foreach($names as $n){
    $v = getenv($n);
    if($v !== false && $v !== '') return [$v, "server variable $n"];
    if(isset($fromFile[$n]) && $fromFile[$n] !== '') return [$fromFile[$n], ".env $n"];
  }
  return [$def, 'NOT SET (using XAMPP default)'];
};
[$host, $hs] = $get(['SGPS_DB_HOST', 'MYSQLHOST'], 'localhost');
[$user, $us] = $get(['SGPS_DB_USER', 'MYSQLUSER'], 'root');
[$pass, $ps] = $get(['SGPS_DB_PASS', 'MYSQLPASSWORD'], '');
[$name, $ns] = $get(['SGPS_DB_NAME', 'MYSQLDATABASE'], 'sgps_db');
[$port, $pts] = $get(['SGPS_DB_PORT', 'MYSQLPORT'], 3306);
echo "Host: $host   (from $hs)\n";
echo "User: " . substr($user, 0, 3) . "***   (from $us)\n";
echo "Password: " . ($pass === '' ? '(empty)' : '(set, hidden)') . "   (from $ps)\n";
echo "Database: $name   (from $ns)\n";
echo "Port: $port   (from $pts)\n";

echo "\n== Connection test ==\n";
if(!extension_loaded('mysqli')){
  echo "Cannot test: the mysqli extension is missing.\n";
} else {
  mysqli_report(MYSQLI_REPORT_OFF);
  $c = @new mysqli($host, $user, $pass, $name, (int)$port);
  if($c->connect_error){
    echo "FAILED: " . $c->connect_error . "\n";
  } else {
    echo "Connected.\n";
    $t = [];
    if($r = $c->query('SHOW TABLES')) while($row = $r->fetch_row()) $t[] = $row[0];
    echo "Tables (" . count($t) . "): " . implode(', ', $t) . "\n";
    if(in_array('users', $t, true)){
      $r = $c->query("SELECT COUNT(*) FROM users WHERE role='admin' AND status='active'");
      echo "Active admin accounts: " . ($r ? $r->fetch_row()[0] : '?') . "\n";
    }
  }
}

echo "\n== Loading the site's own config (shows the real crash, if any) ==\n";
require_once "$root/config/session.php";
echo "config/session.php loaded\n";
require_once "$root/config/db.php";
echo "config/db.php loaded, connected as the site does.\n";
echo "\nDONE. Delete this file now.\n";
