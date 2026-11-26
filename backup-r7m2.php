<?php
/*
  TEMPORARY DATABASE BACKUP PAGE - DELETE THIS FILE RIGHT AFTER USE.

  Lets a signed-in administrator download the whole SGPS database as one
  .sql file (table structure + all rows), so it can be imported into new
  hosting with phpMyAdmin. Only works for an active admin account.
*/
require_once __DIR__ . '/config/session.php';
require_once __DIR__ . '/config/db.php';

header('X-Robots-Tag: noindex, nofollow');
header('X-Frame-Options: DENY');

function sgpsBackupDeny(int $code, string $msg){
  http_response_code($code);
  header('Content-Type: text/html; charset=utf-8');
  echo '<!doctype html><meta charset="utf-8"><title>SGPS backup</title><body style="font-family:sans-serif;padding:40px">'
     . '<p>' . htmlspecialchars($msg) . '</p><p><a href="./">Back to SGPS</a></p></body>';
  exit;
}

if(!isset($conn) || $conn->connect_error) sgpsBackupDeny(500, 'Database connection failed.');

/* Admin check: session role AND the account is still an active admin in the database. */
$uid = (int)($_SESSION['user_id'] ?? 0);
if($uid <= 0 || ($_SESSION['role'] ?? '') !== 'admin') sgpsBackupDeny(403, 'Sign in to SGPS as the administrator first, then open this page again.');
$st = $conn->prepare('SELECT role, status FROM users WHERE id = ? LIMIT 1');
$st->bind_param('i', $uid);
$st->execute();
$me = $st->get_result()->fetch_assoc();
$st->close();
if(!$me || $me['role'] !== 'admin' || $me['status'] !== 'active') sgpsBackupDeny(403, 'Administrator access required.');

$conn->set_charset('utf8mb4');

/* (Download uses a GET link with a per-session token: the site's POST guard needs a header a plain link cannot send.) */
/* Base tables only, in name order. */
$tables = [];
$res = $conn->query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");
while($row = $res->fetch_row()) $tables[] = $row[0];
sort($tables);

if(empty($_SESSION['sgps_backup_token'])) $_SESSION['sgps_backup_token'] = bin2hex(random_bytes(16));
$token = $_SESSION['sgps_backup_token'];

/* ---------- Page with the download button ---------- */
if(!isset($_GET['dl'])){
  header('Content-Type: text/html; charset=utf-8');
  $rows = '';
  $total = 0;
  foreach($tables as $t){
    $n = (int)$conn->query('SELECT COUNT(*) FROM `' . str_replace('`', '``', $t) . '`')->fetch_row()[0];
    $total += $n;
    $rows .= '<tr><td>' . htmlspecialchars($t) . '</td><td style="text-align:right">' . number_format($n) . '</td></tr>';
  }
  echo '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
     . '<meta name="robots" content="noindex,nofollow"><title>SGPS database backup</title></head>'
     . '<body style="font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px;color:#1f2937">'
     . '<h2 style="color:#14532d">SGPS database backup</h2>'
     . '<p>This downloads the whole database as one <b>.sql</b> file. Keep the file private: do not upload it to GitHub or send it in group chats.</p>'
     . '<p><a href="?dl=' . htmlspecialchars($token) . '" style="display:inline-block;background:#14532d;color:#fff;text-decoration:none;border-radius:8px;padding:12px 20px;font-size:16px">Download backup (.sql)</a></p>'
     . '<p style="color:#b91c1c"><b>After downloading, delete <code>backup-r7m2.php</code> from GitHub and push again.</b></p>'
     . '<h3>What will be saved</h3><table style="border-collapse:collapse;width:100%" cellpadding="6" border="1">'
     . '<tr style="background:#f3f4f6"><th style="text-align:left">Table</th><th style="text-align:right">Rows</th></tr>' . $rows
     . '<tr style="background:#f3f4f6"><td><b>Total</b></td><td style="text-align:right"><b>' . number_format($total) . '</b></td></tr></table>'
     . '</body></html>';
  exit;
}

/* ---------- Download ---------- */
if(!hash_equals($token, (string)$_GET['dl'])) sgpsBackupDeny(400, 'This link expired. Go back, refresh the page, and try again.');

@set_time_limit(0);
@ini_set('memory_limit', '512M');
while(ob_get_level() > 0) ob_end_clean();

$filename = 'sgps_backup_' . date('Y-m-d_His') . '.sql';
header('Content-Type: application/sql; charset=utf-8');
header('Content-Disposition: attachment; filename="' . $filename . '"');
header('Cache-Control: no-store');

function out(string $s){ echo $s; }

out("-- SGPS database backup\n-- Created: " . date('Y-m-d H:i:s') . " (server time)\n");
out("-- Import with phpMyAdmin: select your database > Import > choose this file > Go.\n\n");
out("SET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS = 0;\nSET SQL_MODE = 'NO_AUTO_VALUE_ON_ZERO';\nSET time_zone = '+00:00';\n\n");
$conn->query("SET time_zone = '+00:00'");

$binaryTypes = [MYSQLI_TYPE_TINY_BLOB, MYSQLI_TYPE_MEDIUM_BLOB, MYSQLI_TYPE_LONG_BLOB, MYSQLI_TYPE_BLOB, MYSQLI_TYPE_STRING, MYSQLI_TYPE_VAR_STRING];

foreach($tables as $t){
  $q = '`' . str_replace('`', '``', $t) . '`';
  $create = $conn->query('SHOW CREATE TABLE ' . $q)->fetch_row()[1];
  /* MySQL 8 collations that MariaDB (InfinityFree, XAMPP) does not know */
  $create = str_replace(['utf8mb4_0900_ai_ci', 'utf8mb4_0900_as_ci', 'utf8mb4_0900_as_cs', 'utf8mb4_0900_bin'], 'utf8mb4_unicode_ci', $create);
  out("-- --------------------------------------------------------\n-- Table $q\n");
  out("DROP TABLE IF EXISTS $q;\n$create;\n\n");

  $res = $conn->query('SELECT * FROM ' . $q, MYSQLI_USE_RESULT);
  if(!$res) continue;
  $fields = $res->fetch_fields();
  $isBin = [];
  $cols = [];
  foreach($fields as $f){
    $cols[] = '`' . str_replace('`', '``', $f->name) . '`';
    /* charsetnr 63 = binary: real BLOB/VARBINARY data, written as hex so nothing gets corrupted */
    $isBin[] = in_array($f->type, $binaryTypes, true) && (int)$f->charsetnr === 63;
  }
  $head = "INSERT INTO $q (" . implode(', ', $cols) . ") VALUES\n";
  $batch = [];
  $batchBytes = 0;
  while($row = $res->fetch_row()){
    $vals = [];
    foreach($row as $i => $v){
      if($v === null) $vals[] = 'NULL';
      elseif($isBin[$i]) $vals[] = $v === '' ? "''" : '0x' . bin2hex($v);
      else $vals[] = "'" . $conn->real_escape_string($v) . "'";
    }
    $line = '(' . implode(', ', $vals) . ')';
    $batch[] = $line;
    $batchBytes += strlen($line);
    /* keep each INSERT under ~512 KB so small hosts can import it */
    if(count($batch) >= 200 || $batchBytes > 512000){
      out($head . implode(",\n", $batch) . ";\n");
      $batch = []; $batchBytes = 0;
      flush();
    }
  }
  if($batch) out($head . implode(",\n", $batch) . ";\n");
  $res->free();
  out("\n");
}

out("SET FOREIGN_KEY_CHECKS = 1;\n-- End of backup\n");
exit;
