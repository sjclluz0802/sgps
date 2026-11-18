<?php
/*
  Supporting documents for service and business listings (2026-11-18):
  licenses, certificates, proof of work, business permits.

  - Stored in the database (table listing_documents), not in a folder, so
    they survive redeploys on hosts that wipe uploaded files, and can never
    be opened by a direct link. They are served only by
    api/get_listing_document.php to the listing owner and the HOA admin.
  - JPG, PNG, WebP or PDF, up to SGPS_DOC_MAX_BYTES each and
    SGPS_DOC_MAX_PER_LISTING per listing. The real file contents are
    checked, not the file name. Large photos are shrunk in the browser first.
  - A business listing needs at least one document (its permit); for a
    service listing documents are optional.
  - Documents are deleted with the listing or the account.
*/

const SGPS_DOC_MAX_BYTES = 2 * 1024 * 1024;   // 2 MB (works with default PHP upload limits)
const SGPS_DOC_MAX_PER_LISTING = 3;

function sgpsEnsureDocumentsTable(mysqli $conn): void {
  static $checked = false;
  if($checked) return;
  $checked = true;
  try {
    $res = $conn->query("SHOW TABLES LIKE 'listing_documents'");
    if($res && $res->num_rows > 0) return;
    $conn->query("
      CREATE TABLE IF NOT EXISTS listing_documents (
        id INT NOT NULL AUTO_INCREMENT,
        listing_type ENUM('service','business') NOT NULL,
        listing_id INT NOT NULL,
        owner_id INT NOT NULL,
        file_name VARCHAR(150) NOT NULL,
        mime_type VARCHAR(50) NOT NULL,
        file_size INT NOT NULL,
        file_data MEDIUMBLOB NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_listing_documents_listing (listing_type, listing_id),
        KEY idx_listing_documents_owner (owner_id),
        CONSTRAINT fk_listing_documents_owner FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
  } catch(Throwable $e){
    error_log('SGPS documents table: ' . $e->getMessage());
  }
}

/* Normalises $_FILES['documents'] (single or multiple) into a list. */
function sgpsUploadedFiles(?array $field): array {
  if(!$field || !isset($field['name'])) return [];
  if(!is_array($field['name'])){
    return ($field['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE ? [] : [$field];
  }
  $out = [];
  foreach($field['name'] as $i => $name){
    if(($field['error'][$i] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) continue;
    $out[] = [
      'name' => $name,
      'type' => $field['type'][$i] ?? '',
      'tmp_name' => $field['tmp_name'][$i] ?? '',
      'error' => $field['error'][$i] ?? UPLOAD_ERR_NO_FILE,
      'size' => $field['size'][$i] ?? 0
    ];
  }
  return $out;
}

/*
  Checks one uploaded file. Returns ['mime' => ..., 'name' => ...] or
  ['error' => message].
*/
function sgpsCheckDocument(array $upload): array {
  $error = (int)($upload['error'] ?? UPLOAD_ERR_NO_FILE);
  $label = '"' . mb_substr((string)($upload['name'] ?? 'file'), 0, 60) . '"';
  if($error === UPLOAD_ERR_INI_SIZE || $error === UPLOAD_ERR_FORM_SIZE){
    return ['error' => $label . ' is too large. Each file can be up to 2 MB.'];
  }
  if($error !== UPLOAD_ERR_OK || !is_uploaded_file($upload['tmp_name'] ?? '')){
    return ['error' => $label . ' could not be uploaded. Please try again.'];
  }
  if((int)$upload['size'] <= 0 || (int)$upload['size'] > SGPS_DOC_MAX_BYTES){
    return ['error' => $label . ' is too large. Each file can be up to 2 MB.'];
  }

  $mime = null;
  $info = @getimagesize($upload['tmp_name']);
  $images = [IMAGETYPE_JPEG => 'image/jpeg', IMAGETYPE_PNG => 'image/png', IMAGETYPE_WEBP => 'image/webp'];
  if($info && isset($images[$info[2]])){
    $mime = $images[$info[2]];
  } else {
    $head = (string)@file_get_contents($upload['tmp_name'], false, null, 0, 5);
    if($head === '%PDF-') $mime = 'application/pdf';
  }
  if(!$mime){
    return ['error' => $label . ' must be a JPG, PNG or WebP photo, or a PDF.'];
  }

  /* Keep a readable, safe file name for the admin's list. */
  $name = basename(str_replace('\\', '/', (string)$upload['name']));
  $name = preg_replace('/[\x00-\x1F\x7F<>:"\/\\\\|?*]+/u', '', $name);
  $name = trim($name) === '' ? 'document' : $name;
  if(mb_strlen($name) > 120) $name = mb_substr($name, 0, 120);
  return ['mime' => $mime, 'name' => $name];
}

/* Number of documents a listing has. */
function sgpsDocumentCount(mysqli $conn, string $type, int $listingId): int {
  sgpsEnsureDocumentsTable($conn);
  $stmt = $conn->prepare('SELECT COUNT(*) AS c FROM listing_documents WHERE listing_type = ? AND listing_id = ?');
  $stmt->bind_param('si', $type, $listingId);
  $stmt->execute();
  $c = (int)$stmt->get_result()->fetch_assoc()['c'];
  $stmt->close();
  return $c;
}

/*
  Checks and saves uploaded files for a listing. All files are checked
  before any is saved. Returns ['saved' => n] or ['error' => message].
*/
function sgpsSaveDocuments(mysqli $conn, string $type, int $listingId, int $ownerId, array $uploads): array {
  sgpsEnsureDocumentsTable($conn);
  if(!$uploads) return ['saved' => 0];

  $existing = sgpsDocumentCount($conn, $type, $listingId);
  if($existing + count($uploads) > SGPS_DOC_MAX_PER_LISTING){
    $left = max(0, SGPS_DOC_MAX_PER_LISTING - $existing);
    return ['error' => 'Each listing can have up to ' . SGPS_DOC_MAX_PER_LISTING . ' documents' .
      ($left ? '. You can add ' . $left . ' more.' : '. Remove one to add another.')];
  }

  $checked = [];
  foreach($uploads as $u){
    $c = sgpsCheckDocument($u);
    if(isset($c['error'])) return $c;
    $checked[] = [$u, $c];
  }

  $stmt = $conn->prepare('
    INSERT INTO listing_documents (listing_type, listing_id, owner_id, file_name, mime_type, file_size, file_data)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  ');
  $saved = 0;
  foreach($checked as [$u, $c]){
    $size = (int)$u['size'];
    $null = null;
    $stmt->bind_param('siissib', $type, $listingId, $ownerId, $c['name'], $c['mime'], $size, $null);
    /* Send the file in pieces so large files don't hit packet limits. */
    $fh = fopen($u['tmp_name'], 'rb');
    while(!feof($fh)){
      $stmt->send_long_data(6, fread($fh, 512 * 1024));
    }
    fclose($fh);
    if(!$stmt->execute()){
      $stmt->close();
      return ['error' => 'The server could not save "' . $c['name'] . '". Please try again.'];
    }
    $saved++;
  }
  $stmt->close();
  return ['saved' => $saved];
}

/* Deletes all documents of a listing (when the listing is removed). */
function sgpsDeleteListingDocuments(mysqli $conn, string $type, int $listingId): void {
  sgpsEnsureDocumentsTable($conn);
  $stmt = $conn->prepare('DELETE FROM listing_documents WHERE listing_type = ? AND listing_id = ?');
  $stmt->bind_param('si', $type, $listingId);
  $stmt->execute();
  $stmt->close();
}

/* The listing's owner, or null if the listing does not exist. */
function sgpsListingOwner(mysqli $conn, string $type, int $listingId): ?array {
  if($type === 'service'){
    $stmt = $conn->prepare('SELECT user_id AS owner_id, title AS name, verification_status AS status FROM service_profiles WHERE id = ?');
  } else {
    $stmt = $conn->prepare('SELECT owner_user_id AS owner_id, business_name AS name, status FROM businesses WHERE id = ?');
  }
  $stmt->bind_param('i', $listingId);
  $stmt->execute();
  $row = $stmt->get_result()->fetch_assoc();
  $stmt->close();
  return $row ?: null;
}
