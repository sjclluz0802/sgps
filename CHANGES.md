# SGPS update: panel improvements (2026-10-20)

## Install

**Back up first.** In phpMyAdmin: sgps_db → Export → Go. Also keep a copy of your current project folder.

1. Replace your project folder with the files in this zip. `vendor/` is unchanged.
2. Update the database, using **one** of these:
   - **Keep your current data (recommended):** phpMyAdmin → sgps_db → SQL → paste the contents of
     `database/migrations/2026-10-20_panel_improvements.sql` → Go. It's safe to run again; anything already added is skipped.
   - **Fresh install:** drop sgps_db, create it again, then import the new `sgps_db.sql`. It is the old
     export with the migration already applied.
3. Sign in as admin. You'll be asked to accept the Privacy Notice once (see 2 below).
4. Admin Panel → **Map Places**: add the main gate, facilities (courts, parks, chapel) and block labels.

The migration adds new tables and columns and drops the two unused tables, `map_nodes` and `map_edges`.

## What's new

### 1. Named map destinations (Subdivision Map)
- There's a new **Find a Route** panel with From/To dropdowns. They're grouped into Gates & Entrances,
  Facilities, Landmarks, Blocks and Streets.
- Street names and the Clubhouse are read automatically from `map.osm`. Admins add gates, facilities,
  landmarks and block labels under Admin Panel → **Map Places** by clicking a small map.
- Places also show as markers on the map. Clicking one sets it as the start or destination.
- Clicking the map still works as before. **Swap** reverses the route.
- Block markers show only "Blk 12". Homes and owners are never shown, which keeps the paper's privacy
  delimitation.
- Every destination snaps to its nearest road node, so Dijkstra's algorithm runs the same way as before.

### 2. Route metrics
- **Route via:** the streets the route uses, in order.
- **Algorithm details** (expandable): road graph size (nodes · edges), nodes visited by Dijkstra,
  nodes on the route, computation time in ms, and the edge weights (Haversine metres).
- `dijkstra()` now also returns `nodesVisited`. Nothing else in the algorithm changed.

### 3. Privacy (RA 10173, Data Privacy Act of 2012)
- **Privacy Notice** covers what's collected, why, who can see it, how it's protected, how long it's
  kept, your rights and the National Privacy Commission. It's linked from the login screen,
  registration and My Profile.
- **Registration** (password and Google) requires a consent checkbox. The server saves
  `privacy_consent_at` and the notice version.
- **Existing accounts** are asked once to accept after signing in. The prompt can't be skipped; they can
  accept or sign out.
- **Service and business listings** require consent before name, block/lot and contact number are
  shown publicly.
- **Before the defense:** the HOA should review the notice text in `index.html` (search
  `Privacy Notice`) and add its official contact details. If the text ever changes, update the
  version in `config/privacy.php` so everyone is asked again.

### 4. Analytics: Service Performance
- **Completion rate and cancellation rate:** based on closed requests (done + cancelled).
- **Average response time:** from request to the provider's confirm or decline.
- **Average time to complete:** from request to done.
- **Request status bars:** pending / confirmed / done / cancelled.
- **Top-rated providers:** ranked by a weighted rating, `(v/(v+3))·R + (3/(v+3))·C`, so a single
  5-star review doesn't outrank many good ones.
- **Demand vs supply (last 90 days):** requests per provider for each category, flagged "High demand",
  "No providers", "Balanced" or "No requests".
- **Searches with no results (last 90 days):** what residents looked for but couldn't find. Only the
  search words and the time are stored, never who searched. Press **Enter** in Find Services to search,
  or just pause typing.
- Export CSV includes all of the above.
- New `responded_at` and `completed_at` columns record the times. Older requests are filled in where
  possible.

### 5. HOA features
- **Lot CSV import** (Admin → Lot Records → Import CSV):
  - Save the HOA's Excel list as CSV. There's a downloadable template.
  - It shows a preview first, then imports.
  - Existing lots are skipped, never overwritten. Invalid rows are listed with the reason.
  - Each imported lot gets a history entry.
- **Review moderation** (Admin → Reviews):
  - Hiding a review needs a reason.
  - It hides only the written text; the stars still count, so admins can't change a provider's rating.
  - The reviewer is notified.
- **Business permits:** optional permit number, expiry date, and permit/certificate **photo** (JPG, PNG
  or WebP, up to 5 MB), visible only to the admin. Expired permits are flagged in red. Photos are saved
  in `uploads/permits/`, which blocks direct access; only the admin and the business owner can open
  them, through `api/get_permit_image.php`.
- **Notice event date:** the existing date field on notices is now saved. Notices show
  "Scheduled: …" with Upcoming / Today / Done, on the Notices page and on the dashboard.

### Bug fixes
- A provider who booked another provider couldn't cancel their own pending request. Fixed, and the
  right person is now notified.
- The migration backfill keeps the original `updated_at` values. Without that, MySQL would have reset
  them to today.

## Update (2026-10-21)
- Consent checkbox now sits beside its text. The stylesheet link has a new version tag, so browsers
  load the new styles instead of a cached copy.
- Map places use the same pin as Admin Panel → Map Places, with the name shown under each pin.
- The Find Route button was removed; the route appears as soon as From and To are both chosen.
- Clear now sits beside Reset View.
- Algorithm details show only to admins (handy for the defense demo).
- Permit/certificate photo upload for business listings.

## Update (2026-10-22): JavaScript moved out of index.html
`index.html` went from about 11,400 lines to about 2,350. The JavaScript is now in four files,
loaded in this order at the bottom of `index.html`:

| File | What's in it |
| --- | --- |
| `js/algorithms.js` | Merge Sort, Trie-Based Search, Haversine distance, Dijkstra's Algorithm |
| `js/map.js` | Map loading (map.osm), road graph, named places, markers, route display |
| `js/admin.js` | Analytics dashboard and Admin Panel tools |
| `js/app.js` | Login/session, navigation, dashboard, services, messages, notices, profile, requests |

No code was changed, only moved: the same 257 functions and variables, character for character.
All browser tests (60 checks) pass on the split version. Copy the whole `js/` folder with
`index.html`; the site won't work without it.

## Files

**New**
- api/get_map_places.php, api/save_map_place.php, api/delete_map_place.php
- api/get_admin_reviews.php, api/update_review_visibility.php
- api/import_lots.php
- api/privacy_consent.php, api/get_permit_image.php
- config/privacy.php, config/uploads.php
- uploads/permits/ (with .htaccess that blocks direct access)
- database/migrations/2026-10-20_panel_improvements.sql

**Changed**
- js/algorithms.js, js/map.js, js/admin.js, js/app.js (new folder)
- index.html, css/styles.css, sgps_db.sql
- api/register.php, api/complete_google_registration.php
- api/submit_service.php, api/submit_business.php, api/get_admin_businesses.php
- api/get_services.php, api/get_provider_reviews.php
- api/get_notices.php, api/post_notice.php, api/update_notice.php
- api/update_request_status.php, api/get_analytics.php

## Quick test checklist
1. Register without ticking consent → blocked. Tick it → submitted.
2. Sign in with an old account → Privacy Notice prompt → accept → not asked again.
3. Admin → Map Places → add "Main Gate" and "Block 4" → Map → pick From/To → route + details.
4. Click a block marker → it becomes the destination. Swap works.
5. Post a notice with a date → "Scheduled" chip shows. Edit it → the date is kept.
6. Admin → Lot Records → Import CSV with the template → rows imported. Import again → all skipped.
7. Admin → Reviews → Hide (with a reason) → review text gone from the provider's profile, stars unchanged.
8. List a business with a permit number and photo → admin sees the permit line and "View photo".
9. Find Services → search "aircon" + Enter → Analytics shows it under Searches With No Results.
10. Provider confirms a pending request → Analytics response time updates.

All of the above was tested automatically in a browser (42 checks, all passing) on a copy of your database.

## Paper updates needed
These features change what the paper should say. The SGPS Thesis Revision Guide doc has the details:
- Map Places as an admin process and data store in the DFD and ERD
- The search_logs table
- RA 10173 in Ethical Considerations
- The analytics measures
- The `nodesVisited` line in the Dijkstra listing

## Update (2026-10-22): look and feel, demo data
- **Line icons:** one consistent icon set (based on Feather Icons, MIT License) replaces the mix of emoji
  and symbols in the sidebar, header bell, dashboard and analytics cards, notifications, notices,
  businesses, profile and search boxes. The icons are stored in the new `js/icons.js`, so nothing
  loads from outside. `js/icons.js` must load first (it already does in `index.html`).
- **Service cards:** the "Rate Provider" button was removed from the card. Rating is still in the
  provider's details (click the card), and from My Service Requests on the dashboard. Cards now
  always show "View details →".
- **Local Businesses:** each category has its own icon and colour.
- **My Profile** now uses the same width as the other pages.
- **Demo data:** `database/demo_data.sql` replaces the test data with realistic sample records.
  It keeps admin accounts and map places and removes everything else, so **export a backup
  first**. Run it after the 2026-10-20 migration. All sample accounts use the password
  `Savannah2026!`; emails end in `@example.com` and phone numbers are placeholders.

## Update (2026-10-22): New Message recipients (privacy)
- **Who you can message:** residents and providers can start a conversation only with the
  HOA Office, approved service providers, owners of approved businesses, and people they already
  have a conversation or service request with. Residents can no longer see a list of every other
  resident (RA 10173). The HOA admin can still message any active account.
- The rule is in the new `config/messaging.php` and is checked by both
  `api/get_message_recipients.php` (the list) and `api/send_message.php` (sending), so it can't be
  bypassed from the browser.
- **Searchable picker:** the dropdown is replaced by a search box with groups (HOA Office, Recent,
  Service Providers, Businesses; admins also see Residents). Search by first or last name, service
  or business name. It uses the same Trie data structure as Find Services. Arrow keys and Enter
  work, and "Change" picks someone else.

## Update (2026-10-22): phone layout and empty states
- **Tables on phones:** on screens narrower than 640px, each table row is shown as a card with
  labelled lines (Service, Provider, Date, Status, Action…), so nothing is cut off and the action
  buttons are always reachable. This covers the dashboard, Professionals, My Services and every
  Admin Panel tab. Desktop tables are unchanged. The labels are copied automatically from each
  table's header (`labelTableCells()` in `js/app.js`).
- Panel headers (map, lot records, reviews…) wrap neatly on phones instead of overlapping.
- **Empty states:** pages with nothing to show now have an icon, a short explanation and, where
  useful, a button: e.g. "No service requests yet → Find a Service Provider", "No conversations
  yet → New Message", "No businesses match → Clear search", "No services found → Clear filters",
  "No map places yet → Add Place". One helper, `emptyStateHTML()`, draws all of them.

## Update (2026-10-22): service listings — provider only after approval, edit while pending
- **Role changes on approval, not on submission.** Submitting a listing keeps the account a
  resident. The HOA's Approve makes it a provider. Rejecting or disabling the listing turns it back
  into a resident, unless the person still has open (pending/confirmed) requests as a provider.
  The role is re-read from the database on each page load, so approval takes effect without
  signing out.
- **My Services for applicants:** someone with a pending or rejected listing sees My Services with
  only their listing and its status ("Waiting for HOA approval" / "Not approved — Edit and
  resubmit"). Incoming Requests and My Status appear once approved.
- **My Listing redesigned:** a status banner, a preview of the listing as residents see it
  (or will see it), and an **Edit listing** button that opens the form already filled in.
  - Editing a **pending** listing keeps it pending (adviser's request) and notifies the admin
    ("Pending Listing Updated").
  - Editing an **approved** listing sends it back for approval (with a clear warning first).
  - Saving without changes says "No changes to save" and does nothing.
  - The consent checkbox is asked only once. Availability is only in **My Status** (above the
    tabs) and never needs approval.
- **Find Services "+ List My Service"** takes people who already have a listing to My Listing
  (one listing per account). The modal now has the full category list.
- **Admin safeguard:** Approve sends the title and category the admin is looking at. If the
  provider edited the listing since, the server refuses ("This listing was just edited… Refresh")
  and the list reloads.

**Install:** copy the files, then run `database/migrations/2026-10-22_provider_on_approval.sql`
once in phpMyAdmin. It turns "providers" without an approved listing back into residents.

New: `api/get_my_service.php`, `database/migrations/2026-10-22_provider_on_approval.sql`
Changed: `index.html`, `css/styles.css`, `js/app.js`, `js/admin.js`, `api/submit_service.php`,
`api/update_service_status.php`, `api/get_session.php`, `database/demo_data.sql`

## Update (2026-10-22): cleaner "Searches with no results"
- Pausing while typing still shows results, but is **no longer recorded**. A search counts only
  when it's finished: the resident presses Enter, or leaves the same words in the box for
  5 seconds. Half-typed words like "sea" (while typing "sean") no longer appear in Analytics.
- Searches that are just a person's name (all words part of a registered user's name) are not
  recorded: a name isn't a service need, and who residents look up stays private.
- Changing a category/availability filter doesn't record the search again.
- Fix: a search with no matches shows "No services found · Clear filters" (it wrongly showed
  "No services listed yet").

## Update (2026-10-22): accurate routes + Directions to providers and businesses
**Backup:** `sgps_BACKUP_before_map_update.zip` has the files as they were before this update.

### Routes start and end at the pins
- Before, a clicked point snapped to the nearest *intersection* (graph node), which could be
  50–150 m away. Now it snaps to the nearest point **on a road segment** (perpendicular
  projection, `snapToRoad()` in `js/map.js`).
- That point is added to the graph **temporarily** by splitting the road segment it's on; Dijkstra
  runs unchanged and the temporary points are removed afterwards.
- A dashed grey line shows the short walk between each pin and its road (new legend item).
  Distance and walking time include it.
- Labels say "Near Laurel Street" (or "Selected point" on an unnamed road); "Route via" says
  "side street" instead of "unnamed road".

### Location pins and Directions
- List My Service, My Listing → Edit, and List My Business have an optional **Location for
  Directions** field: tap your street (or "Use my location"); the pin moves onto the nearest road,
  so the house is never marked. Checked on the server to be inside the subdivision
  (`config/map_pins.php`).
- Changing only the pin doesn't send a service listing back for HOA approval.
- **Directions** buttons appear on business cards, the provider details window and the
  Professionals table, for listings that have a pin. They open the map with the listing as the
  destination; if a starting point is already chosen, the route is drawn at once.
- Demo data: providers and businesses have pins on real subdivision roads (Kristine Yabut and
  Glam Corner by Jen have none, to show both states).

**Install:**
1. Copy the files.
2. Run `database/migrations/2026-10-22_map_pins.sql` once (adds `map_lat`, `map_lng` to
   `service_profiles` and `businesses`).
3. Optional: re-import `database/demo_data.sql` for the demo pins. It replaces all non-admin data.

## Update (2026-10-22): smaller map place markers
- Map places use small markers by category instead of tall blue pins: gate = green circle,
  facility = blue circle, landmark = gold circle, block = small "B12" tag.
- Names of gates, facilities and landmarks show when zoomed in (zoom 17+, the default view);
  zoomed out, they show on hover or tap. Block tags show their number; hovering shows "Block 12".
- Block tags hide when zoomed far out, so they don't cover the roads.
- Start and destination keep the green and red teardrop pins. Legend updated.
- The clubhouse (read from map.osm) has no marker; the base map labels it. It's still in the
  From/To lists.

## Update (2026-10-22): deleting things + page arrows on long tables
### Delete and remove
- **Delete my account** (My Profile, bottom; not shown to the HOA admin). Confirm with your
  password, or type DELETE for Google-only accounts. The account is **anonymised**: name becomes
  "Deleted user"; email, phone, block/lot, password and Google link are erased; service listing and
  businesses (with permit photos) are removed; the written text of their reviews is removed.
  Past requests, star ratings and messages stay, shown as "Deleted user", so other people's records,
  provider ratings and analytics don't change. The person is signed out and can't sign in again.
- **Admin → Residents → Delete**: the same, for when someone asks the HOA. Deleted accounts are
  hidden from lists and counts and can't be reactivated.
- **Remove listing** (My Services → My Listing). The account goes back to resident unless it still
  has open requests as a provider (then it can finish them).
- **Remove** on your own business card in Local Businesses.
- **Admin → Service / Business Listings → Delete** for pending or rejected listings (spam,
  duplicates). Approved listings must be disabled first. The owner is notified.
- **Admin → Lot Records → Delete** for lots added by mistake (with their history).
- Every delete asks for confirmation. Privacy Notice updated to describe account deletion.

### Page arrows
- Any table with more than 10 rows shows 10 at a time with « ‹ Page 1 of 6 › » underneath
  (all admin tabs, My Services requests, Professionals, Analytics tables…). Works on phones too.
  Searching or filtering starts again at page 1.

**Install:** copy the files, then run `database/migrations/2026-10-22_account_deletion.sql` once.

New: `config/account_delete.php`, `api/delete_account.php`, `api/admin_delete_user.php`,
`api/remove_my_service.php`, `api/remove_my_business.php`, `api/admin_delete_listing.php`,
`api/delete_lot.php`, `database/migrations/2026-10-22_account_deletion.sql`
Changed: `index.html`, `css/styles.css`, `js/app.js`, `js/admin.js`, `api/login.php`,
`api/get_residents.php`, `api/update_user_status.php`, `database/demo_data.sql`

## Update (2026-10-22): residents search + Privacy Notice version
- **Admin → Residents** has a search box: name, email, block/lot or phone number. Several words
  must all match (e.g. "maria example.com"). No match shows "No residents match · Clear search".
- **Privacy Notice version is now 2026-10-22** (`config/privacy.php`), because the notice now
  describes account deletion. Everyone who accepted the older version is asked to accept once more
  at their next sign-in. The demo data already uses the new version, so demo accounts aren't asked.

## Update (2026-10-22): consistent admin tables
- Every table button is the same size (30 px, one line); action buttons stay in one row.
- Phone numbers, block/lot, dates, statuses and roles never split across lines.
- Status badges are capitalised everywhere ("Pending", not "pending").
- Delete is the same red-outline button in every tab; Disable/Suspend/Reject/Hide stay solid red.
- Phone layout (row cards) unchanged.
- Panel header controls (filter dropdowns, search box, Refresh/Add buttons) are the same height
  (34 px) and style in every admin tab.

## Update (2026-10-23): Professionals merged into Find Services
- The **Professionals** page and sidebar item are gone. **Find Services** has a **Cards / List**
  switch next to the sort buttons; List view is the former Professionals table (provider, service
  and category, rating and jobs, contact, availability, Message / Request / Rate / Directions).
- Search (Trie), category and availability filters, and Merge Sort work the same in both views.
  Clicking a name in the list opens the provider's details. The chosen view is remembered.
- Old links and notifications that point to Professionals open Find Services in List view
  (without changing the saved choice).
- Consent text now says "shown to residents in Find Services".
- `api/get_professionals.php` is no longer used by the website (safe to keep or delete).

## Update (2026-10-23): preferred time for service requests
- The request form asks for **date and time** ("Preferred date and time"). Both are required;
  past dates can't be picked, and a time earlier than now is refused (checked in the browser and
  on the server).
- New column `service_requests.preferred_time` (older requests keep date only).
- The schedule shows as "Oct 24 · 10:30 AM" on the dashboard (My Service Requests), in
  My Services (Incoming Requests) and in Admin → Service Requests (which also shows
  "Requested Oct 21"). Those columns are now called **Schedule**.
- The provider's notification says: "…on Oct 24, 2026 at 10:30 AM."
- Demo data requests have times.

**Install:** copy the files, then run `database/migrations/2026-10-23_request_time.sql` once.
