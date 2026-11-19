<?php
/*
  Web push notifications (2026-11-20).

  When the site creates a bell notification (config/notifications.php), it
  also sends a push message to every device the user turned push on for,
  so a pop-up appears even when SGPS is closed. The bell notification is
  always saved first; push is only an extra alert and never blocks it.

  How it works (Web Push standard, RFC 8030 / 8291 / 8292):
  - Each browser that allows notifications gives a "subscription": an
    endpoint URL on the browser's push service (Google, Mozilla, Apple) and
    two keys. It is saved in push_subscriptions for that user.
  - The message is encrypted for that browser only (aes128gcm), so the push
    service can deliver it but cannot read it, and signed with the site's
    VAPID key so the push service knows it comes from SGPS.
  - Messages are sent after the API response has been sent, so pages do
    not wait for them. Subscriptions the push service reports as gone
    (404 / 410) are deleted.

  Keys: nothing to set up. The first time push is needed, the site makes
  its own VAPID key pair and saves it in the site_settings table, so the
  private key stays in the database and never goes into GitHub. If the
  database is reset, new keys are made and users turn push on once more.

  Optional override (Railway variables or .env), used instead when set:
    SGPS_VAPID_PUBLIC_KEY   public key, base64url (given to browsers)
    SGPS_VAPID_PRIVATE_KEY  private key PEM, base64-encoded on one line
    SGPS_VAPID_SUBJECT      optional contact, e.g. mailto:hoa@example.com
  If the keys cannot be made or read, push is simply off and everything
  else works.

  No extra library is needed: PHP's openssl does the encryption.
*/

function sgpsPushEnv(string $name): string {
  if(isset($_ENV[$name]) && $_ENV[$name] !== '') return (string)$_ENV[$name];
  $v = getenv($name);
  if($v !== false && $v !== '') return (string)$v;
  /* Hosts where neither works: read the .env file directly. */
  static $file = null;
  if($file === null){
    $file = [];
    $path = dirname(__DIR__) . '/.env';
    if(is_file($path)){
      foreach(file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line){
        $line = trim(preg_replace('/^\xEF\xBB\xBF/', '', $line));
        if($line === '' || $line[0] === '#' || strpos($line, '=') === false) continue;
        [$k, $val] = array_map('trim', explode('=', $line, 2));
        $file[$k] = trim($val, "\"'");
      }
    }
  }
  return (string)($file[$name] ?? '');
}

function sgpsB64UrlEncode(string $data): string {
  return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}
function sgpsB64UrlDecode(string $data): string {
  $data = strtr(trim($data), '-_', '+/');
  return (string)base64_decode($data . str_repeat('=', (4 - strlen($data) % 4) % 4));
}

/* ['public' => base64url, 'private' => PEM, 'subject' => ...] or null when push is off. */
function sgpsPushConfig(?mysqli $conn = null): ?array {
  static $config = false;
  if($config !== false) return $config;
  $subject = sgpsPushEnv('SGPS_VAPID_SUBJECT') ?: sgpsDefaultPushSubject();

  /* 1. Keys set in Railway variables / .env win. */
  $public = sgpsPushEnv('SGPS_VAPID_PUBLIC_KEY');
  $privateB64 = sgpsPushEnv('SGPS_VAPID_PRIVATE_KEY');
  if($public !== '' && $privateB64 !== ''){
    $pem = (string)base64_decode($privateB64);
    if(strpos($pem, 'PRIVATE KEY') !== false && openssl_pkey_get_private($pem)){
      return $config = ['public' => $public, 'private' => $pem, 'subject' => $subject];
    }
  }

  /* 2. Otherwise the site's own keys, kept in the database. */
  if(!$conn && isset($GLOBALS['conn']) && $GLOBALS['conn'] instanceof mysqli) $conn = $GLOBALS['conn'];
  if(!$conn) return null; /* not cached: a later call with a connection can still load them */
  $keys = sgpsLoadOrCreatePushKeys($conn);
  return $config = $keys ? ['public' => $keys['public'], 'private' => $keys['private'], 'subject' => $subject] : null;
}

/* Contact sent to the push services: the site's own address. */
function sgpsDefaultPushSubject(): string {
  $host = strtolower((string)($_SERVER['HTTP_HOST'] ?? ''));
  $host = preg_replace('/:\d+$/', '', $host);
  if(preg_match('/^[a-z0-9.-]+\.[a-z]{2,}$/', $host)) return 'https://' . $host;
  return 'mailto:admin@sgps.local';
}

function sgpsEnsureSettingsTable(mysqli $conn): void {
  static $checked = false;
  if($checked) return;
  $checked = true;
  try {
    $conn->query("
      CREATE TABLE IF NOT EXISTS site_settings (
        setting_key VARCHAR(64) NOT NULL,
        setting_value TEXT NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (setting_key)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
  } catch(Throwable $e){
    error_log('SGPS settings table: ' . $e->getMessage());
  }
}

/* Reads the push keys from site_settings, making them the first time. */
function sgpsLoadOrCreatePushKeys(mysqli $conn): ?array {
  try {
    sgpsEnsureSettingsTable($conn);
    $keys = sgpsReadPushKeys($conn);
    if($keys) return $keys;

    $made = sgpsGeneratePushKeys();
    if(!$made) return null;
    $value = json_encode($made);
    $name = 'push_vapid_keys';
    /* INSERT IGNORE: if two requests make keys at the same moment, the
       first one saved wins and both use it. */
    $stmt = $conn->prepare('INSERT IGNORE INTO site_settings (setting_key, setting_value) VALUES (?, ?)');
    $stmt->bind_param('ss', $name, $value);
    $stmt->execute();
    $stmt->close();
    return sgpsReadPushKeys($conn);
  } catch(Throwable $e){
    error_log('SGPS push keys: ' . $e->getMessage());
    return null;
  }
}

function sgpsReadPushKeys(mysqli $conn): ?array {
  $name = 'push_vapid_keys';
  $stmt = $conn->prepare('SELECT setting_value FROM site_settings WHERE setting_key = ? LIMIT 1');
  $stmt->bind_param('s', $name);
  $stmt->execute();
  $row = $stmt->get_result()->fetch_assoc();
  $stmt->close();
  if(!$row) return null;
  $keys = json_decode((string)$row['setting_value'], true);
  if(!is_array($keys) || empty($keys['public']) || empty($keys['private'])) return null;
  if(strlen(sgpsB64UrlDecode($keys['public'])) !== 65 || !openssl_pkey_get_private($keys['private'])) return null;
  return ['public' => (string)$keys['public'], 'private' => (string)$keys['private']];
}

/* A new P-256 key pair: public key as base64url (65 bytes raw), private as PEM. */
function sgpsGeneratePushKeys(): ?array {
  $key = openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC]);
  if(!$key || !openssl_pkey_export($key, $pem)) return null;
  $d = openssl_pkey_get_details($key);
  if(empty($d['ec']['x']) || empty($d['ec']['y'])) return null;
  $raw = "\x04" . str_pad($d['ec']['x'], 32, "\x00", STR_PAD_LEFT) . str_pad($d['ec']['y'], 32, "\x00", STR_PAD_LEFT);
  return ['public' => sgpsB64UrlEncode($raw), 'private' => $pem];
}

function sgpsEnsurePushTable(mysqli $conn): void {
  static $checked = false;
  if($checked) return;
  $checked = true;
  try {
    $res = $conn->query("SHOW TABLES LIKE 'push_subscriptions'");
    if($res && $res->num_rows > 0) return;
    $conn->query("
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id INT NOT NULL AUTO_INCREMENT,
        user_id INT NOT NULL,
        endpoint TEXT NOT NULL,
        endpoint_hash CHAR(64) NOT NULL,
        p256dh VARCHAR(255) NOT NULL,
        auth VARCHAR(64) NOT NULL,
        user_agent VARCHAR(255) NULL DEFAULT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_success_at DATETIME NULL DEFAULT NULL,
        PRIMARY KEY (id),
        UNIQUE KEY uq_push_endpoint (endpoint_hash),
        KEY idx_push_user (user_id),
        CONSTRAINT fk_push_subscriptions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
  } catch(Throwable $e){
    error_log('SGPS push table: ' . $e->getMessage());
  }
}

/* Which bell notifications also go out as push. Community notices only
   when Urgent, so residents are not spammed. */
function sgpsShouldPush(string $type, string $title): bool {
  if($type === 'notice') return stripos($title, 'urgent') === 0;
  return true;
}

/*
  Queues a push message for every device of $userId. The devices are read
  now (while the database connection is open); the messages are sent when
  the request finishes.
*/
function sgpsQueuePush(mysqli $conn, int $userId, array $message): void {
  if(!sgpsPushConfig($conn) || $userId <= 0) return;
  sgpsEnsurePushTable($conn);
  try {
    $stmt = $conn->prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?');
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $res = $stmt->get_result();
    $subs = $res->fetch_all(MYSQLI_ASSOC);
    $stmt->close();
  } catch(Throwable $e){
    error_log('SGPS push lookup: ' . $e->getMessage());
    return;
  }
  if(!$subs) return;

  global $SGPS_PUSH_QUEUE;
  if(!is_array($SGPS_PUSH_QUEUE)){
    $SGPS_PUSH_QUEUE = [];
    register_shutdown_function('sgpsFlushPushQueue');
  }
  $payload = json_encode($message, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  foreach($subs as $s){
    $SGPS_PUSH_QUEUE[] = ['sub' => $s, 'payload' => $payload, 'urgency' => $message['urgency'] ?? 'normal'];
  }
}

/* Sends everything queued during this request (runs at the end of the request). */
function sgpsFlushPushQueue(): void {
  global $SGPS_PUSH_QUEUE;
  $queue = is_array($SGPS_PUSH_QUEUE) ? $SGPS_PUSH_QUEUE : [];
  $SGPS_PUSH_QUEUE = [];
  if(!$queue) return;

  /* Let the browser have its answer first, then send the pushes. */
  if(function_exists('frankenphp_finish_request')){ @frankenphp_finish_request(); }
  elseif(function_exists('fastcgi_finish_request')){ @fastcgi_finish_request(); }
  @set_time_limit(60);

  $results = sgpsSendPushBatch($queue);

  /* Forget devices the push service says are gone; note successful ones. */
  $gone = []; $ok = [];
  foreach($results as $i => $status){
    $id = (int)$queue[$i]['sub']['id'];
    if($status === 404 || $status === 410) $gone[$id] = true;
    elseif($status >= 200 && $status < 300) $ok[$id] = true;
    elseif($status !== 0) error_log('SGPS push: push service answered ' . $status);
  }
  if(!$gone && !$ok) return;
  try {
    if(!defined('DB_HOST')) return;
    $db = @new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME, defined('DB_PORT') ? DB_PORT : 3306);
    if($db->connect_error) return;
    if($gone) $db->query('DELETE FROM push_subscriptions WHERE id IN (' . implode(',', array_map('intval', array_keys($gone))) . ')');
    if($ok) $db->query('UPDATE push_subscriptions SET last_success_at = NOW() WHERE id IN (' . implode(',', array_map('intval', array_keys($ok))) . ')');
    $db->close();
  } catch(Throwable $e){
    error_log('SGPS push cleanup: ' . $e->getMessage());
  }
}

/* Sends a batch of pushes; returns the HTTP status of each (0 = not sent). */
function sgpsSendPushBatch(array $queue): array {
  $config = sgpsPushConfig();
  $results = array_fill(0, count($queue), 0);
  if(!$config) return $results;

  $requests = [];
  foreach($queue as $i => $item){
    try {
      $req = sgpsBuildPushRequest($config, $item['sub'], $item['payload'], $item['urgency']);
      if($req) $requests[$i] = $req;
    } catch(Throwable $e){
      error_log('SGPS push build: ' . $e->getMessage());
    }
  }
  if(!$requests) return $results;

  if(function_exists('curl_multi_init')){
    $mh = curl_multi_init();
    $handles = [];
    foreach($requests as $i => $r){
      $ch = curl_init($r['url']);
      curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $r['body'],
        CURLOPT_HTTPHEADER => $r['headers'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 10
      ]);
      curl_multi_add_handle($mh, $ch);
      $handles[$i] = $ch;
    }
    do {
      $status = curl_multi_exec($mh, $running);
      if($running) curl_multi_select($mh, 1.0);
    } while($running && $status === CURLM_OK);
    foreach($handles as $i => $ch){
      $results[$i] = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
      curl_multi_remove_handle($mh, $ch);
      curl_close($ch);
    }
    curl_multi_close($mh);
    return $results;
  }

  /* Without curl: plain PHP streams, one at a time. */
  foreach($requests as $i => $r){
    $ctx = stream_context_create(['http' => [
      'method' => 'POST',
      'header' => implode("\r\n", $r['headers']),
      'content' => $r['body'],
      'timeout' => 10,
      'ignore_errors' => true
    ]]);
    @file_get_contents($r['url'], false, $ctx);
    $code = 0;
    foreach(($http_response_header ?? []) as $h){
      if(preg_match('#^HTTP/\S+\s+(\d{3})#', $h, $m)) $code = (int)$m[1];
    }
    $results[$i] = $code;
  }
  return $results;
}

/* Builds one encrypted, signed push request. */
function sgpsBuildPushRequest(array $config, array $sub, string $payload, string $urgency): ?array {
  $endpoint = (string)$sub['endpoint'];
  $parts = parse_url($endpoint);
  if(($parts['scheme'] ?? '') !== 'https' && !getenv('SGPS_PUSH_ALLOW_HTTP')) return null;
  $audience = $parts['scheme'] . '://' . $parts['host'] . (isset($parts['port']) ? ':' . $parts['port'] : '');

  $body = sgpsEncryptPushPayload($payload, sgpsB64UrlDecode($sub['p256dh']), sgpsB64UrlDecode($sub['auth']));
  $jwt = sgpsVapidJwt($audience, $config['subject'], $config['private']);

  return [
    'url' => $endpoint,
    'body' => $body,
    'headers' => [
      'Content-Type: application/octet-stream',
      'Content-Encoding: aes128gcm',
      'Content-Length: ' . strlen($body),
      'TTL: 172800',
      'Urgency: ' . (in_array($urgency, ['very-low', 'low', 'normal', 'high'], true) ? $urgency : 'normal'),
      'Authorization: vapid t=' . $jwt . ', k=' . $config['public']
    ]
  ];
}

/* VAPID: a short-lived ES256-signed token that identifies the site (RFC 8292). */
function sgpsVapidJwt(string $audience, string $subject, string $privatePem): string {
  $header = sgpsB64UrlEncode(json_encode(['typ' => 'JWT', 'alg' => 'ES256']));
  $claims = sgpsB64UrlEncode(json_encode(['aud' => $audience, 'exp' => time() + 12 * 3600, 'sub' => $subject], JSON_UNESCAPED_SLASHES));
  $input = $header . '.' . $claims;
  if(!openssl_sign($input, $der, $privatePem, OPENSSL_ALGO_SHA256)){
    throw new RuntimeException('VAPID signing failed.');
  }
  return $input . '.' . sgpsB64UrlEncode(sgpsDerToRawSignature($der));
}

/* openssl gives a DER signature; JWT needs the raw 64-byte r||s form. */
function sgpsDerToRawSignature(string $der): string {
  $pos = 2;                                   // SEQUENCE tag + length
  if((ord($der[1]) & 0x80) !== 0) $pos += ord($der[1]) & 0x7f;
  $out = '';
  for($k = 0; $k < 2; $k++){
    $pos++;                                   // INTEGER tag
    $len = ord($der[$pos++]);
    $int = substr($der, $pos, $len);
    $pos += $len;
    $int = ltrim($int, "\x00");
    $out .= str_pad($int, 32, "\x00", STR_PAD_LEFT);
  }
  return $out;
}

/* A raw 65-byte P-256 public key as a PEM that openssl can use. */
function sgpsRawP256ToPem(string $raw): string {
  $der = hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200') . $raw;
  return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($der), 64, "\n") . "-----END PUBLIC KEY-----\n";
}

/* Encrypts the message for one browser (RFC 8291, aes128gcm). */
function sgpsEncryptPushPayload(string $plaintext, string $uaPublic, string $authSecret): string {
  if(strlen($uaPublic) !== 65 || $uaPublic[0] !== "\x04" || strlen($authSecret) < 16){
    throw new InvalidArgumentException('Invalid subscription keys.');
  }
  /* A fresh key pair for this message. */
  $local = openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC]);
  $details = openssl_pkey_get_details($local);
  $asPublic = "\x04" . str_pad($details['ec']['x'], 32, "\x00", STR_PAD_LEFT) . str_pad($details['ec']['y'], 32, "\x00", STR_PAD_LEFT);

  $shared = openssl_pkey_derive(openssl_pkey_get_public(sgpsRawP256ToPem($uaPublic)), $local);
  if($shared === false) throw new RuntimeException('Key agreement failed.');

  $ikm = hash_hkdf('sha256', $shared, 32, "WebPush: info\x00" . $uaPublic . $asPublic, $authSecret);
  $salt = random_bytes(16);
  $cek = hash_hkdf('sha256', $ikm, 16, "Content-Encoding: aes128gcm\x00", $salt);
  $nonce = hash_hkdf('sha256', $ikm, 12, "Content-Encoding: nonce\x00", $salt);

  /* One record: the message, then the 0x02 "last record" delimiter. */
  $cipher = openssl_encrypt($plaintext . "\x02", 'aes-128-gcm', $cek, OPENSSL_RAW_DATA, $nonce, $tag);
  if($cipher === false) throw new RuntimeException('Encryption failed.');

  return $salt . pack('N', 4096) . chr(65) . $asPublic . $cipher . $tag;
}
