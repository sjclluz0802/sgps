# SGPS — Integrated Web-Based Services and Mapping System for Savannah Green Plains Subdivision

A web system for the residents, service providers and HOA of Savannah Green Plains Subdivision
(Barangay Cuayan, Angeles City). Residents can find and request local services, browse local
businesses, message providers, read community notices, and get the shortest route inside the
subdivision. The HOA admin approves accounts and listings and manages lot records, map places,
categories and notices.

Capstone project, City College of Angeles.

## Tech stack

- **Front end:** HTML5, CSS3, JavaScript (ES6), Leaflet 1.9.4, OpenStreetMap data (`map.osm`)
- **Back end:** PHP 8, MySQL / MariaDB
- **Libraries (Composer):** google/apiclient (Google Sign-In), phpmailer/phpmailer
- **Algorithms:** Merge Sort (sorting providers), Trie (search suggestions and recipient search),
  Dijkstra (shortest route on the subdivision road graph)

## Folder overview

| Path | What it is |
|---|---|
| `index.html` | The whole app (single page) |
| `js/` | App logic (`app.js`, `admin.js`, `map.js`, `algorithms.js`, `icons.js`) |
| `css/styles.css` | All styling |
| `api/` | PHP endpoints called by the app |
| `config/` | Database connection, sessions, Google client ID, shared helpers |
| `database/` | Demo data and dated migration scripts |
| `sgps_db.sql` | **Clean install** of the database (all tables, 1 admin, categories, map places) |
| `uploads/permits/` | Protected folder (kept for older listings; no new uploads) |
| `map.osm` | Subdivision road data used for routing |

## Requirements

- PHP **8.1 or newer** with `mysqli`, `curl`, `json`, `mbstring`, `openssl`
- MySQL 8 or MariaDB 10.4+ (the files in `database/migrations/` use MariaDB syntax;
  `sgps_db.sql` works on both)
- Composer
- HTTPS on the live site (needed for Google Sign-In and secure session cookies)

## Run locally (XAMPP)

1. Put the project in `C:\xampp\htdocs\sgps`.
2. In the project folder, run `composer install` (downloads the `vendor/` folder).
3. phpMyAdmin → create a database named **`sgps_db`** (utf8mb4) → **Import** `sgps_db.sql`.
4. *(Optional)* Import `database/demo_data.sql` for sample residents, providers, businesses and
   requests. **It deletes every non-admin account**, so never run it on real data.
5. Open <http://localhost/sgps/>.

Locally, no config file is needed: the app connects to `localhost` / `root` / no password / `sgps_db`.

## Deploy to a web host

1. Upload all files to the site root (e.g. `public_html`), including `vendor/`.
   Either run `composer install` on the server (SSH), or run it locally and upload `vendor/`.
2. Create a MySQL database and user in the host's control panel, then **Import** `sgps_db.sql`.
3. Copy `config/db_credentials.example.php` to **`config/db_credentials.php`** and fill in the
   host, user, password and database name. This file is git-ignored; never commit it.
4. Turn on SSL/HTTPS for the domain.
5. **Google Sign-In:** Google Cloud Console → APIs & Services → Credentials → the OAuth client in
   `config/google.php` → add `https://<your-domain>` to **Authorized JavaScript origins**.
6. Make sure `uploads/permits/` keeps its `.htaccess` and `index.html` (they block direct access).
7. Sign in as the admin and **change the admin password immediately**
   (default account: `admin@sgps.ph`, ask the team for the initial password).
8. Admin Panel → check Categories and Map Places, then add lot records.

### Updating an existing live database

Run the scripts in `database/migrations/` that are newer than the live database, oldest first,
in phpMyAdmin → SQL. They are safe to run twice (they skip anything already added).

## Security notes

- Database login lives only in `config/db_credentials.php` (not in this repository).
- All database access uses prepared statements; state-changing requests require a CSRF token.
- Business permit photos are no longer collected (data minimization, RA 10173).
- Do not commit database exports from the live site; they contain residents' personal data.
