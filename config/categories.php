<?php
/*
  SGPS — categories managed by the HOA admin (table `categories`).
  Used by the listing forms (validation) and by the Categories admin tab.
*/

const SGPS_CATEGORY_TYPES = ['service', 'business'];
const SGPS_PROTECTED_CATEGORY = 'Other';

/* Lists used only if the categories migration has not been run yet. */
const SGPS_FALLBACK_CATEGORIES = [
  'service'  => ['Plumbing','Electrical','Cleaning','Carpentry','AC Repair','Landscaping','Catering','Tutoring','Other'],
  'business' => ['Sari-Sari Store','Food & Dining','Groceries','Laundry','Water Refilling','Repair','Beauty / Personal Care','Other'],
];

function sgpsCategoriesTableExists(mysqli $conn): bool {
  static $exists = null;
  if($exists === null){
    $res = $conn->query("SHOW TABLES LIKE 'categories'");
    $exists = $res && $res->num_rows > 0;
  }
  return $exists;
}

/* Table and column holding the category for each listing type. */
function sgpsCategoryListingTable(string $type): string {
  return $type === 'business' ? 'businesses' : 'service_profiles';
}

/*
  True when $name may be saved on a listing: it must be an active category,
  or the listing's current category (so editing a listing whose category
  was later hidden does not force a change).
*/
function sgpsCategoryAllowed(mysqli $conn, string $type, string $name, ?string $currentCategory = null): bool {
  if($name === '') return false;
  if($currentCategory !== null && strcasecmp($name, $currentCategory) === 0) return true;
  if(!sgpsCategoriesTableExists($conn)){
    return in_array($name, SGPS_FALLBACK_CATEGORIES[$type] ?? [], true);
  }
  $stmt = $conn->prepare('SELECT 1 FROM categories WHERE type = ? AND name = ? AND is_active = 1 LIMIT 1');
  $stmt->bind_param('ss', $type, $name);
  $stmt->execute();
  $ok = (bool)$stmt->get_result()->fetch_row();
  $stmt->close();
  return $ok;
}

/* Cleans an admin-typed name: single spaces, safe characters, 2–40 long. */
function sgpsCleanCategoryName(string $raw): ?string {
  $name = preg_replace('/\s+/u', ' ', trim($raw));
  if(mb_strlen($name) < 2 || mb_strlen($name) > 40) return null;
  if(!preg_match("/^[\\p{L}\\p{N} &\\/\\-'.,()]+$/u", $name)) return null;
  return $name;
}
