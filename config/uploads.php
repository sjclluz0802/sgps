<?php

/*
  Private upload settings for business permit / certificate photos.
  Files are saved outside public access (uploads/permits/.htaccess denies
  direct requests) and are served only by api/get_permit_image.php.
*/
define('SGPS_PERMIT_UPLOAD_DIR', __DIR__ . '/../uploads/permits');
define('SGPS_PERMIT_MAX_BYTES', 5 * 1024 * 1024);

/*
  Validates and stores an uploaded permit photo.
  Returns ['file' => stored file name] on success, ['file' => null] when no
  file was sent, or ['error' => message] when the upload is not acceptable.
*/
function sgpsStorePermitImage(?array $upload): array {
  if(!$upload || ($upload['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE){
    return ['file' => null];
  }

  $error = (int)($upload['error'] ?? UPLOAD_ERR_NO_FILE);

  if($error === UPLOAD_ERR_INI_SIZE || $error === UPLOAD_ERR_FORM_SIZE){
    return ['error' => 'The permit photo is too large. Use a photo up to 5 MB.'];
  }

  if($error !== UPLOAD_ERR_OK || !is_uploaded_file($upload['tmp_name'] ?? '')){
    return ['error' => 'The permit photo could not be uploaded. Please try again.'];
  }

  if((int)$upload['size'] > SGPS_PERMIT_MAX_BYTES){
    return ['error' => 'The permit photo is too large. Use a photo up to 5 MB.'];
  }

  /* Check the real file contents, not the file name or browser-sent type. */
  $info = @getimagesize($upload['tmp_name']);
  $allowed = [
    IMAGETYPE_JPEG => 'jpg',
    IMAGETYPE_PNG => 'png',
    IMAGETYPE_WEBP => 'webp'
  ];

  if(!$info || !isset($allowed[$info[2]])){
    return ['error' => 'The permit photo must be a JPG, PNG, or WebP image.'];
  }

  if(!is_dir(SGPS_PERMIT_UPLOAD_DIR) && !@mkdir(SGPS_PERMIT_UPLOAD_DIR, 0755, true)){
    return ['error' => 'The server could not save the permit photo.'];
  }

  $fileName = bin2hex(random_bytes(16)) . '.' . $allowed[$info[2]];

  if(!move_uploaded_file($upload['tmp_name'], SGPS_PERMIT_UPLOAD_DIR . '/' . $fileName)){
    return ['error' => 'The server could not save the permit photo.'];
  }

  return ['file' => $fileName];
}

?>
