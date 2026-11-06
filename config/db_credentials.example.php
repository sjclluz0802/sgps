<?php
/*
  SGPS — live database login (template)

  1. Copy this file and name the copy  db_credentials.php  (same folder).
  2. Fill in the values from your web host's control panel
     (the MySQL database and user you created for the site).
  3. db_credentials.php is listed in .gitignore, so it is never uploaded
     to GitHub and updates never overwrite it.

  On localhost (XAMPP) you don't need this file: the app falls back to
  localhost / root / no password / sgps_db.
*/

$SGPS_DB = [
  'host' => 'localhost',                 // MySQL host (often "localhost" on the web host)
  'user' => 'your_database_user',        // MySQL username
  'pass' => 'your-database-password',    // MySQL user's password
  'name' => 'your_database_name',        // MySQL database name
];
