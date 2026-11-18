/*
  SGPS — Analytics dashboard and Admin Panel
  Analytics, service performance, map places, review moderation, lot CSV
  import, lot records, registrations, and other admin tools.
*/

// ── ANALYTICS ────────────────────────────────────────────────────────────
let analyticsData = null;

async function loadAnalytics(){
  try {
    const res = await fetch('api/get_analytics.php');
    if(!res.ok) throw new Error('Unable to load data. Please try again.');

    const data = await res.json();
    analyticsData = data;

    const stats = data.stats || {};
    const categories = Array.isArray(data.categories) ? data.categories : [];
    const monthly = Array.isArray(data.monthly) ? data.monthly : [];
    const lotLog = Array.isArray(data.lot_log) ? data.lot_log : [];
    const businesses = Array.isArray(data.businesses) ? data.businesses : [];

    document.getElementById('monthly-activity-title').textContent =
      `Monthly Activity (${new Date().getFullYear()})`;

    document.getElementById('an-users').textContent = stats.total_users ?? 0;
    document.getElementById('an-total').textContent = stats.total_requests ?? 0;
    document.getElementById('an-providers').textContent = stats.total_providers ?? 0;
    document.getElementById('an-lots').textContent = stats.total_lots ?? 0;

    renderAnalyticsBars(categories);
    renderMonthlyChart(monthly);
    renderAnalyticsLogs(lotLog, businesses);
    renderServicePerformance(data.performance || null);
  } catch(err){
    document.getElementById('analytics-bars').innerHTML =
      '<p class="text-muted">Unable to load data. Please try again.</p>';
    document.getElementById('monthly-chart').innerHTML = '';
    document.getElementById('monthly-labels').innerHTML = '';
    document.getElementById('monthly-summary').textContent = '';
    document.getElementById('lots-log-table').innerHTML =
      '<tr><td colspan="3" style="text-align:center;color:#b91c1c;padding:16px">Unable to load data. Please try again.</td></tr>';
    document.getElementById('biz-table').innerHTML =
      '<tr><td colspan="4" style="text-align:center;color:#b91c1c;padding:16px">Unable to load data. Please try again.</td></tr>';
  }
}

// ── SERVICE PERFORMANCE ANALYTICS ────────────────────────────────────────
function formatDurationMinutes(minutes){
  const value = Number(minutes);
  if(minutes === null || minutes === undefined || !Number.isFinite(value)) return '—';
  if(value < 60) return `${Math.round(value)} min`;
  if(value < 60 * 24) return `${(value / 60).toFixed(1)} hrs`;
  return `${(value / 60 / 24).toFixed(1)} days`;
}

function formatPercent(value){
  return value === null || value === undefined ? '—' : `${Number(value).toFixed(1)}%`;
}

const DEMAND_SIGNALS = {
  high_demand:  { label: 'High demand', badge: 'badge-red' },
  no_providers: { label: 'No providers', badge: 'badge-red' },
  balanced:     { label: 'Balanced', badge: 'badge-green' },
  no_requests:  { label: 'No requests', badge: 'badge-gray' }
};

function renderServicePerformance(performance){
  const setText = (id, value) => {
    const el = document.getElementById(id);
    if(el) el.textContent = value;
  };

  if(!performance){
    ['an-completion','an-cancellation','an-response','an-completion-time']
      .forEach(id => setText(id, '—'));
    return;
  }

  const closed = Number(performance.closed_requests) || 0;
  const timing = performance.timing || {};

  setText('an-completion', formatPercent(performance.completion_rate));
  setText('an-cancellation', formatPercent(performance.cancellation_rate));
  setText('an-completion-sub', closed ? `Of ${closed} closed request${closed === 1 ? '' : 's'}` : 'No closed requests yet');
  setText('an-cancellation-sub', closed ? `Of ${closed} closed request${closed === 1 ? '' : 's'}` : 'No closed requests yet');

  setText('an-response', formatDurationMinutes(timing.avg_response_minutes));
  setText('an-response-sub', timing.response_sample
    ? `Based on ${timing.response_sample} request${timing.response_sample === 1 ? '' : 's'}`
    : 'No provider replies recorded yet');

  setText('an-completion-time', formatDurationMinutes(timing.avg_completion_minutes));
  setText('an-completion-time-sub', timing.completion_sample
    ? `Based on ${timing.completion_sample} completed job${timing.completion_sample === 1 ? '' : 's'}`
    : 'No completed jobs recorded yet');

  // Request status bars
  const statusBox = document.getElementById('analytics-status-bars');
  if(statusBox){
    const counts = performance.status_counts || {};
    const rows = [
      ['pending', 'Pending'],
      ['confirmed', 'Confirmed'],
      ['done', 'Done'],
      ['cancelled', 'Cancelled']
    ];
    const total = rows.reduce((sum, [key]) => sum + (Number(counts[key]) || 0), 0);
    const max = Math.max(...rows.map(([key]) => Number(counts[key]) || 0), 1);

    statusBox.innerHTML = total === 0
      ? '<p class="text-muted">No service requests yet.</p>'
      : rows.map(([key, label]) => {
          const count = Number(counts[key]) || 0;
          const pct = Math.round(count / max * 100);
          const share = total ? Math.round(count / total * 100) : 0;
          return `<div class="analytics-item">
            <span class="analytics-label">${label}</span>
            <div class="analytics-bar-wrap"><div class="analytics-bar status-${key}" style="width:0%" data-w="${pct}%"></div></div>
            <span class="analytics-count" title="${share}% of all requests">${count}</span>
          </div>`;
        }).join('');
  }

  // Top providers
  const topTable = document.getElementById('top-providers-table');
  if(topTable){
    const providers = Array.isArray(performance.top_providers) ? performance.top_providers : [];
    topTable.innerHTML = providers.length === 0
      ? '<tr><td colspan="4" class="table-state">No approved providers yet.</td></tr>'
      : providers.map(p => {
          const ratingText = p.rating_count > 0
            ? `★ ${Number(p.avg_rating).toFixed(2)} <span class="muted-inline">(${p.rating_count})</span>`
            : '<span class="muted-inline">No ratings yet</span>';
          return `<tr>
            <td><strong>${escapeHTML(p.full_name)}</strong><div style="font-size:11px;color:#999">${escapeHTML(p.title || '')}</div></td>
            <td>${escapeHTML(p.category || '—')}</td>
            <td style="white-space:nowrap">${ratingText}</td>
            <td>${Number(p.jobs_done) || 0}</td>
          </tr>`;
        }).join('');
  }

  // Demand vs supply
  const windowDays = Number(performance.demand_window_days) || 90;
  setText('demand-title', `Service Demand vs Supply (last ${windowDays} days)`);
  setText('missed-search-title', `Searches With No Results (last ${windowDays} days)`);

  const demandTable = document.getElementById('demand-table');
  if(demandTable){
    const demand = Array.isArray(performance.demand) ? performance.demand : [];
    demandTable.innerHTML = demand.length === 0
      ? '<tr><td colspan="5" class="table-state">No categories yet.</td></tr>'
      : demand.map(d => {
          const signal = DEMAND_SIGNALS[d.signal] || DEMAND_SIGNALS.balanced;
          const cancelNote = d.cancel_rate !== null && d.cancel_rate !== undefined && d.requests > 0
            ? `<div style="font-size:10.5px;color:#999">${Number(d.cancel_rate).toFixed(0)}% cancelled</div>`
            : '';
          return `<tr>
            <td><strong>${escapeHTML(d.category)}</strong></td>
            <td>${Number(d.requests) || 0}${cancelNote}</td>
            <td>${Number(d.providers) || 0}<div style="font-size:10.5px;color:#999">${Number(d.available_providers) || 0} available</div></td>
            <td>${d.requests_per_provider === null ? '—' : Number(d.requests_per_provider).toFixed(1)}</td>
            <td><span class="badge ${signal.badge}">${signal.label}</span></td>
          </tr>`;
        }).join('');
  }

  const missedTable = document.getElementById('missed-search-table');
  if(missedTable){
    const missed = Array.isArray(performance.missed_searches) ? performance.missed_searches : [];
    missedTable.innerHTML = missed.length === 0
      ? '<tr><td colspan="3" class="table-state">No unmatched searches recorded.</td></tr>'
      : missed.map(m => `<tr>
          <td><strong>${escapeHTML(m.term)}</strong></td>
          <td>${Number(m.times) || 0}</td>
          <td>${escapeHTML(formatDate(m.last_searched, {month:'short', day:'numeric', year:'numeric'}))}</td>
        </tr>`).join('');
  }

  setText(
    'analytics-footnote',
    `Rates use closed requests (done + cancelled). "High demand" means at least 3 requests and requests per provider ` +
    `at least 1.5× the subdivision average (${Number(performance.average_requests_per_provider || 0).toFixed(1)}). ` +
    `Top providers are ranked by a weighted rating, so a single 5-star review does not outrank many good reviews. ` +
    `Unmatched searches are stored without any user information.`
  );

  setTimeout(animateBars, 400);
}

function renderAnalyticsBars(categories){
  if(!categories || categories.length === 0){
    document.getElementById('analytics-bars').innerHTML = '<p class="text-muted">No service request data yet.</p>';
    return;
  }
  const max = Math.max(...categories.map(c => parseInt(c.count) || 0), 1);
  document.getElementById('analytics-bars').innerHTML = categories.map(c => {
    const count = parseInt(c.count) || 0;
    const pct = Math.round((count / max) * 100);
    return `<div class="analytics-item">
      <span class="analytics-label">${escapeHTML(c.category)}</span>
      <div class="analytics-bar-wrap"><div class="analytics-bar" style="width:0%" data-w="${pct}%"></div></div>
      <span class="analytics-count">${count}</span>
    </div>`;
  }).join('');
  setTimeout(animateBars, 400);
}

/* Monthly Activity: service requests made each month of this year.
   The count is shown on each bar; empty months show a thin line and "0",
   months still to come are lighter, and the current month is darker. */
function renderMonthlyChart(monthly){
  const values = Array.from({length: 12}, (_, i) => Number(monthly?.[i]) || 0);
  const max = Math.max(...values, 1);
  const short = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const long = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const nowMonth = new Date().getMonth();
  const total = values.reduce((a, b) => a + b, 0);

  document.getElementById('monthly-summary').textContent =
    `Service requests made each month · ${total.toLocaleString()} total this year`;

  document.getElementById('monthly-chart').innerHTML = values.map((v, i) => {
    const pct = v ? Math.max(4, Math.round((v / max) * 100)) : 0;
    const cls = [
      'month-col',
      i === nowMonth ? 'is-current' : '',
      i > nowMonth ? 'is-future' : '',
      v ? '' : 'is-empty'
    ].filter(Boolean).join(' ');
    const label = i > nowMonth ? `${long[i]}: not yet` : `${long[i]}: ${v} request${v === 1 ? '' : 's'}`;
    return `<div class="${cls}" title="${label}" aria-label="${label}">
      <span class="month-count">${i > nowMonth && !v ? '' : v}</span>
      <div class="month-bar" style="height:${pct}%"></div>
    </div>`;
  }).join('');

  document.getElementById('monthly-labels').innerHTML = short.map((l, i) =>
    `<div class="month-label ${i === nowMonth ? 'is-current' : ''} ${i > nowMonth ? 'is-future' : ''}">${l}</div>`
  ).join('');
}

function renderAnalyticsLogs(lotLog, businesses){
  // Lot history
  const lotTable = document.getElementById('lots-log-table');
  if(lotTable){
    if(!lotLog || lotLog.length === 0){
      lotTable.innerHTML = '<tr><td colspan="3" style="text-align:center;color:#999;padding:16px">No lot history yet.</td></tr>';
    } else {
      lotTable.innerHTML = lotLog.map(l => `
        <tr>
          <td>${escapeBusinessHTML(formatBlockLot(l.block, l.lot_number))}</td>
          <td>${escapeBusinessHTML(String(l.change_type || 'update').replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase()))}</td>
          <td>
            ${escapeHTML(formatDate(l.changed_at,{month:'short',day:'numeric',year:'numeric'}))}
          </td>
        </tr>
      `).join('');
    }
  }

  // New businesses
  const bizTable =
    document.getElementById('biz-table');
  if(bizTable){
    if(
      !businesses ||
      businesses.length === 0
    ){
      bizTable.innerHTML = `
        <tr>
          <td
            colspan="4"
            style="text-align:center;color:#999;padding:16px">
            No businesses yet.
          </td>
        </tr>
      `;
    } else {
      bizTable.innerHTML =
        businesses.map(b => {
          const name =
            escapeBusinessHTML(
              b.business_name || '—'
            );
          const category =
            escapeBusinessHTML(
              b.category || '—'
            );
          const status = ['approved','pending','rejected'].includes(b.status)
            ? b.status
            : 'rejected';
          return `
            <tr>
              <td>
                <strong>${name}</strong>
              </td>
              <td>
                ${category}
              </td>
              <td>
                ${escapeHTML(b.created_at ? formatDate(b.created_at,{month:'short',year:'numeric'}) : '—')}
              </td>
              <td>
                <span
                  class="badge ${
                    status === 'approved'
                      ? 'badge-green'
                      : status === 'pending'
                      ? 'badge-gold'
                      : 'badge-red'
                  }">
                  ${escapeHTML(capitalize(status))}
                </span>
              </td>
            </tr>
          `;
        }).join('');
    }
  }
}

function exportCSV(){
  if(!analyticsData){
    showToast('No data to export.');
    return;
  }
  const rows = [];
  // Summary
  rows.push(['SGPS Analytics Summary']);
  rows.push([]);
  rows.push(['Metric', 'Value']);
  rows.push(['Total Users', analyticsData.stats?.total_users ?? 0]);
  rows.push(['Service Requests', analyticsData.stats?.total_requests ?? 0]);
  rows.push(['Providers Listed', analyticsData.stats?.total_providers ?? 0]);
  rows.push(['Total Lots', analyticsData.stats?.total_lots ?? 0]);
  rows.push([]);
  rows.push(['Requests by Category']);
  rows.push(['Category', 'Requests']);
  (analyticsData.categories || []).forEach(c => {
    rows.push([
      c.category,
      c.count
    ]);
  });
  rows.push([]);
  rows.push([
    `Monthly Activity (${new Date().getFullYear()})`
  ]);
  rows.push(['Month', 'Requests']);
  const months = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December'
  ];
  (analyticsData.monthly || []).forEach((count, index) => {
    rows.push([
      months[index],
      count
    ]);
  });
  const performance = analyticsData.performance;
  if(performance){
    const timing = performance.timing || {};
    rows.push([]);
    rows.push(['Service Performance']);
    rows.push(['Metric', 'Value']);
    rows.push(['Closed Requests', performance.closed_requests ?? 0]);
    rows.push(['Completion Rate (%)', performance.completion_rate ?? '']);
    rows.push(['Cancellation Rate (%)', performance.cancellation_rate ?? '']);
    rows.push(['Avg. Response Time (minutes)', timing.avg_response_minutes ?? '']);
    rows.push(['Response Time Sample', timing.response_sample ?? 0]);
    rows.push(['Avg. Time to Complete (minutes)', timing.avg_completion_minutes ?? '']);
    rows.push(['Completion Time Sample', timing.completion_sample ?? 0]);
    rows.push([]);
    rows.push(['Request Status']);
    rows.push(['Status', 'Requests']);
    Object.entries(performance.status_counts || {}).forEach(([status, count]) => {
      rows.push([capitalize(status), count]);
    });
    rows.push([]);
    rows.push(['Top-Rated Providers']);
    rows.push(['Provider', 'Category', 'Average Rating', 'Ratings', 'Weighted Score', 'Jobs Done']);
    (performance.top_providers || []).forEach(p => {
      rows.push([p.full_name, p.category, p.avg_rating ?? '', p.rating_count, p.weighted_score, p.jobs_done]);
    });
    rows.push([]);
    rows.push([`Service Demand vs Supply (last ${performance.demand_window_days || 90} days)`]);
    rows.push(['Category', 'Requests', 'Cancelled', 'Providers', 'Available Providers', 'Requests per Provider', 'Signal']);
    (performance.demand || []).forEach(d => {
      rows.push([
        d.category,
        d.requests,
        d.cancelled,
        d.providers,
        d.available_providers,
        d.requests_per_provider ?? '',
        (DEMAND_SIGNALS[d.signal] || DEMAND_SIGNALS.balanced).label
      ]);
    });
    rows.push([]);
    rows.push([`Searches With No Results (last ${performance.demand_window_days || 90} days)`]);
    rows.push(['Search Words', 'Times', 'Last Searched']);
    (performance.missed_searches || []).forEach(m => {
      rows.push([m.term, m.times, m.last_searched]);
    });
  }

  const escapeCSV = value => {
    const text = String(value ?? '');
    return `"${text.replace(/"/g, '""')}"`;
  };
  const csv = rows
    .map(row =>
      row.map(escapeCSV).join(',')
    )
    .join('\n');
  const blob = new Blob(
    [csv],
    {
      type: 'text/csv;charset=utf-8;'
    }
  );

  const url =
    URL.createObjectURL(blob);

  const a =
    document.createElement('a');

  a.href = url;
  a.download =
    `sgps-analytics-${new Date().getFullYear()}.csv`;

  document.body.appendChild(a);

  a.click();

  document.body.removeChild(a);

  URL.revokeObjectURL(url);

  showToast('Analytics CSV exported.');
}

// ── ADMIN ────────────────────────────────────────────────────────────────
// ── ADMIN: MAP PLACES ─────────────────────────────────────────────────────
let adminMapPlaces = [];
let placePickerMap = null;
let placePickerMarker = null;
let placePickerLatLng = null;
let placePickerBoundaryLayer = null;

const PLACE_CATEGORY_LABELS = {
  gate: 'Gate / Entrance',
  facility: 'Facility',
  landmark: 'Landmark',
  block: 'Block label'
};

async function loadAdminMapPlaces(){
  const tbody = document.getElementById('map-places-table');
  if(!tbody) return;

  tbody.innerHTML = '<tr><td colspan="5" class="table-state">Loading...</td></tr>';

  try {
    const res = await fetch('api/get_map_places.php?all=1');
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success) throw new Error(data.error || UI_MESSAGES.load);

    adminMapPlaces = Array.isArray(data.places) ? data.places : [];

    if(adminMapPlaces.length === 0){
      tbody.innerHTML = emptyRowHTML(5, {icon:'map-pin', title:'No map places yet', text:'Add the main gate, clubhouse, courts or block labels so residents can pick them as route destinations.', action:{label:'+ Add Place', onclick:'openMapPlaceModal()'}});
      return;
    }

    tbody.innerHTML = adminMapPlaces.map(place => {
      const id = Number(place.id);
      const active = place.is_active !== false;
      return `<tr>
        <td><strong>${escapeHTML(place.name)}</strong></td>
        <td>${escapeHTML(PLACE_CATEGORY_LABELS[place.category] || 'Landmark')}</td>
        <td style="font-size:11px;color:var(--mid-gray)">${Number(place.latitude).toFixed(6)}, ${Number(place.longitude).toFixed(6)}</td>
        <td><span class="badge ${active ? 'badge-green' : 'badge-gray'}">${active ? 'Shown' : 'Hidden'}</span></td>
        <td>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button class="btn btn-outline btn-sm" data-place-edit="${id}">Edit</button>
            <button class="btn btn-outline btn-sm" data-place-toggle="${id}">${active ? 'Hide' : 'Show'}</button>
            <button class="btn btn-outline btn-sm btn-danger-outline" data-place-delete="${id}">Delete</button>
          </div>
        </td>
      </tr>`;
    }).join('');

    tbody.querySelectorAll('[data-place-edit]').forEach(btn =>
      btn.addEventListener('click', () => openMapPlaceModal(Number(btn.dataset.placeEdit)))
    );
    tbody.querySelectorAll('[data-place-toggle]').forEach(btn =>
      btn.addEventListener('click', () => toggleMapPlace(Number(btn.dataset.placeToggle), btn))
    );
    tbody.querySelectorAll('[data-place-delete]').forEach(btn =>
      btn.addEventListener('click', () => deleteMapPlace(Number(btn.dataset.placeDelete)))
    );
  } catch(err){
    tbody.innerHTML = '<tr><td colspan="5" class="table-state" style="color:#b91c1c">Unable to load map places. Please try again.</td></tr>';
  }
}

async function ensurePlacePicker(){
  if(!mapGraphReady && !mapGraphLoading){
    await loadOSMGraph();
  }

  if(!placePickerMap){
    placePickerMap = L.map('map-place-picker', { zoomControl: true })
      .setView([15.149585, 120.553193], 16);

    L.tileLayer(
      'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      { attribution: '© OpenStreetMap contributors', maxZoom: 19 }
    ).addTo(placePickerMap);

    placePickerMap.on('click', e => setPlacePickerLocation(e.latlng.lat, e.latlng.lng, true));
  }

  if(SGPS_BOUNDARY && !placePickerBoundaryLayer){
    placePickerBoundaryLayer = L.polygon(SGPS_BOUNDARY, {
      color: '#166534',
      weight: 2,
      fillOpacity: 0.04,
      interactive: false
    }).addTo(placePickerMap);
  }

  // Draw the road network so places can be set accurately even when the
  // base map tiles cannot load.
  if(mapGraphReady && !placePickerMap._sgpsRoadsDrawn){
    MAP_EDGES.forEach(([from, to]) => {
      const a = MAP_NODES[from];
      const b = MAP_NODES[to];
      if(!a || !b) return;
      L.polyline([[a[1], a[2]], [b[1], b[2]]], {
        color: '#43a047',
        weight: 2,
        opacity: 0.45,
        interactive: false
      }).addTo(placePickerMap);
    });
    placePickerMap._sgpsRoadsDrawn = true;
  }
}

function setPlacePickerLocation(lat, lng, checkBoundary){
  if(checkBoundary && SGPS_BOUNDARY && !pointInsidePolygon(lat, lng, SGPS_BOUNDARY)){
    showToast('Pick a point inside Savannah Green Plains Subdivision.');
    return;
  }

  placePickerLatLng = { lat, lng };

  if(placePickerMarker){
    placePickerMarker.setLatLng([lat, lng]);
  } else if(placePickerMap){
    placePickerMarker = L.marker([lat, lng], { draggable: true }).addTo(placePickerMap);
    placePickerMarker.on('dragend', () => {
      const pos = placePickerMarker.getLatLng();
      if(SGPS_BOUNDARY && !pointInsidePolygon(pos.lat, pos.lng, SGPS_BOUNDARY)){
        showToast('Pick a point inside Savannah Green Plains Subdivision.');
        if(placePickerLatLng) placePickerMarker.setLatLng([placePickerLatLng.lat, placePickerLatLng.lng]);
        return;
      }
      setPlacePickerLocation(pos.lat, pos.lng, false);
    });
  }

  const coords = document.getElementById('map-place-coords');
  if(coords){
    coords.textContent = `Selected: ${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  }
}

async function openMapPlaceModal(placeId=null){
  const place = placeId
    ? adminMapPlaces.find(p => Number(p.id) === Number(placeId))
    : null;

  document.getElementById('map-place-modal-title').textContent = place ? 'Edit Map Place' : 'Add Map Place';
  document.getElementById('map-place-id').value = place ? place.id : '';
  document.getElementById('map-place-name').value = place ? place.name : '';
  document.getElementById('map-place-category').value = place ? place.category : 'gate';
  document.getElementById('map-place-active').value = place && place.is_active === false ? '0' : '1';
  document.getElementById('map-place-coords').textContent = 'No location selected yet.';

  placePickerLatLng = null;
  if(placePickerMarker && placePickerMap){
    placePickerMap.removeLayer(placePickerMarker);
    placePickerMarker = null;
  }

  openModal('map-place-modal');

  await ensurePlacePicker();

  setTimeout(() => {
    if(!placePickerMap) return;
    placePickerMap.invalidateSize();

    if(place){
      setPlacePickerLocation(Number(place.latitude), Number(place.longitude), false);
      placePickerMap.setView([Number(place.latitude), Number(place.longitude)], 18);
    } else if(placePickerBoundaryLayer){
      placePickerMap.fitBounds(placePickerBoundaryLayer.getBounds(), { padding: [10, 10] });
    }
  }, 180);
}

async function saveMapPlace(){
  const id = Number(document.getElementById('map-place-id').value) || 0;
  const name = document.getElementById('map-place-name').value.trim();
  const category = document.getElementById('map-place-category').value;
  const isActive = document.getElementById('map-place-active').value === '1';

  if(name.length < 2){
    showToast('Enter a place name.');
    return;
  }
  if(!placePickerLatLng){
    showToast('Click the map to set the place location.');
    return;
  }

  try {
    const res = await fetch('api/save_map_place.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id,
        name,
        category,
        latitude: placePickerLatLng.lat,
        longitude: placePickerLatLng.lng,
        is_active: isActive
      })
    });
    const data = await res.json().catch(() => ({}));

    if(!res.ok || !data.success){
      showToast(data.error || UI_MESSAGES.generic);
      return;
    }

    closeModal('modal-map-place-modal');
    showToast(data.message || 'Map place saved.');
    await loadAdminMapPlaces();
    if(sgpsMap && mapGraphReady) refreshMapPlaces();
  } catch(err){
    showToast(UI_MESSAGES.network);
  }
}

async function toggleMapPlace(placeId, button){
  const place = adminMapPlaces.find(p => Number(p.id) === Number(placeId));
  if(!place) return;
  if(button && !setButtonLoading(button, true, '⟳')) return;

  try {
    const res = await fetch('api/save_map_place.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: place.id,
        name: place.name,
        category: place.category,
        latitude: place.latitude,
        longitude: place.longitude,
        is_active: place.is_active === false
      })
    });
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success){
      showToast(data.error || UI_MESSAGES.generic);
      return;
    }
    showToast(place.is_active === false ? 'Place is shown on the map.' : 'Place hidden from the map.');
    await loadAdminMapPlaces();
    if(sgpsMap && mapGraphReady) refreshMapPlaces();
  } catch(err){
    showToast(UI_MESSAGES.network);
  } finally {
    if(button) setButtonLoading(button, false);
  }
}

function deleteMapPlace(placeId){
  const place = adminMapPlaces.find(p => Number(p.id) === Number(placeId));
  showConfirm(
    'Delete Map Place',
    `Delete "${place ? place.name : 'this place'}"? It will be removed from the map and route dropdowns.`,
    async () => {
      try {
        const res = await fetch('api/delete_map_place.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: placeId })
        });
        const data = await res.json().catch(() => ({}));
        if(!res.ok || !data.success){
          showToast(data.error || UI_MESSAGES.generic);
          return;
        }
        showToast('Map place deleted.');
        await loadAdminMapPlaces();
        if(sgpsMap && mapGraphReady) refreshMapPlaces();
      } catch(err){
        showToast(UI_MESSAGES.network);
      }
    }
  );
}

// ── ADMIN: REVIEW MODERATION ──────────────────────────────────────────────
let adminReviews = [];

async function loadAdminReviews(){
  const tbody = document.getElementById('admin-reviews-table');
  if(!tbody) return;

  const filter = document.getElementById('admin-review-filter')?.value || 'all';
  tbody.innerHTML = '<tr><td colspan="6" class="table-state">Loading...</td></tr>';

  try {
    const res = await fetch('api/get_admin_reviews.php?filter=' + encodeURIComponent(filter));
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success) throw new Error(data.error || UI_MESSAGES.load);

    adminReviews = Array.isArray(data.reviews) ? data.reviews : [];

    if(adminReviews.length === 0){
      tbody.innerHTML = emptyRowHTML(6, {icon:'star', title:'No written reviews', text:'Reviews residents write after a completed service will appear here.'});
      return;
    }

    tbody.innerHTML = adminReviews.map(review => {
      const id = Number(review.id);
      const stars = Math.max(1, Math.min(5, Number(review.stars) || 1));
      const hiddenInfo = review.hidden
        ? `<div class="review-hidden-note">Hidden${review.hidden_by_name ? ' by ' + escapeHTML(review.hidden_by_name) : ''}: ${escapeHTML(review.hidden_reason || '')}</div>`
        : '';
      return `<tr>
        <td><strong>${escapeHTML(review.provider_name || '—')}</strong><div style="font-size:11px;color:#999">${escapeHTML(review.service_type || '')}</div></td>
        <td>${escapeHTML(review.reviewer_name || '—')}<div style="font-size:11px;color:#999">${escapeHTML(formatDate(review.created_at, {month:'short', day:'numeric', year:'numeric'}))}</div></td>
        <td style="color:#c28a2c;white-space:nowrap">${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}</td>
        <td style="max-width:320px;font-size:12px;line-height:1.5">${escapeHTML(review.review || '')}${hiddenInfo}</td>
        <td><span class="badge ${review.hidden ? 'badge-red' : 'badge-green'}">${review.hidden ? 'Hidden' : 'Visible'}</span></td>
        <td>${review.hidden
          ? `<button class="btn btn-outline btn-sm" data-review-show="${id}">Show</button>`
          : `<button class="btn btn-danger btn-sm" data-review-hide="${id}">Hide</button>`}</td>
      </tr>`;
    }).join('');

    tbody.querySelectorAll('[data-review-hide]').forEach(btn =>
      btn.addEventListener('click', () => openHideReviewModal(Number(btn.dataset.reviewHide)))
    );
    tbody.querySelectorAll('[data-review-show]').forEach(btn =>
      btn.addEventListener('click', () => setReviewVisibility(Number(btn.dataset.reviewShow), false, '', btn))
    );
  } catch(err){
    tbody.innerHTML = '<tr><td colspan="6" class="table-state" style="color:#b91c1c">Unable to load reviews. Please try again.</td></tr>';
  }
}

function openHideReviewModal(ratingId){
  document.getElementById('hide-review-id').value = ratingId;
  document.getElementById('hide-review-preset').selectedIndex = 0;
  document.getElementById('hide-review-reason').value = '';
  updateHideReviewNote();
  openModal('hide-review-modal');
}

/* "Other" makes the note required, since it becomes the whole reason. */
function updateHideReviewNote(){
  const isOther = document.getElementById('hide-review-preset').value === 'other';
  document.getElementById('hide-review-note-label').innerHTML = isOther
    ? 'TYPE THE REASON'
    : 'ADD A NOTE <span style="font-weight:400;color:var(--mid-gray)">(OPTIONAL)</span>';
  document.getElementById('hide-review-reason').placeholder = isOther
    ? 'Why is this review being hidden?'
    : 'Extra detail for the reviewer';
  if(isOther) setTimeout(() => document.getElementById('hide-review-reason')?.focus(), 50);
}

async function confirmHideReview(button){
  const ratingId = Number(document.getElementById('hide-review-id').value) || 0;
  const preset = document.getElementById('hide-review-preset').value;
  const note = document.getElementById('hide-review-reason').value.trim();

  if(!preset){
    showToast('Please select a reason for hiding this review.');
    return;
  }

  if(preset === 'other' && note.length < 3){
    showToast('Please type the reason for hiding this review.');
    return;
  }

  /* Preset reason, plus the optional note (e.g. "Spam or advertising — posted a shop link"). */
  const reason = preset === 'other'
    ? note
    : (note ? `${preset} — ${note}` : preset);

  const ok = await setReviewVisibility(ratingId, true, reason, button);
  if(ok) closeModal('modal-hide-review-modal');
}

async function setReviewVisibility(ratingId, hidden, reason, button){
  try {
    const res = await fetch('api/update_review_visibility.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rating_id: ratingId, hidden, reason })
    });
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success){
      showToast(data.error || UI_MESSAGES.generic);
      return false;
    }
    showToast(data.message || 'Review updated.');
    loadAdminReviews();
    return true;
  } catch(err){
    showToast(UI_MESSAGES.network);
    return false;
  }
}

// ── ADMIN: LOT CSV IMPORT ─────────────────────────────────────────────────
let lotImportRows = [];

const LOT_IMPORT_HEADERS = {
  block: ['block', 'block no', 'block no.', 'block number', 'blk'],
  lot_number: ['lot', 'lot no', 'lot no.', 'lot number', 'lot_number'],
  owner_name: ['owner', 'owner name', 'owner_name', 'homeowner', 'name'],
  type: ['type', 'property type', 'property_type'],
  status: ['status', 'occupancy', 'occupancy status'],
  area_sqm: ['area', 'area_sqm', 'area (sqm)', 'lot area', 'sqm'],
  record_origin: ['record type', 'record_type', 'record_origin', 'origin'],
  historical_since: ['existing since', 'existing_since', 'historical_since', 'occupancy date', 'since'],
  historical_note: ['note', 'notes', 'historical note', 'historical_note', 'remarks']
};

/* Small RFC 4180 CSV parser: handles quoted fields, commas and line breaks in quotes. */
function parseCSV(text){
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  text = String(text || '').replace(/^﻿/, '');

  for(let i = 0; i < text.length; i++){
    const char = text[i];

    if(inQuotes){
      if(char === '"'){
        if(text[i + 1] === '"'){ field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += char;
      }
      continue;
    }

    if(char === '"') inQuotes = true;
    else if(char === ','){ row.push(field); field = ''; }
    else if(char === '\n' || char === '\r'){
      if(char === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if(row.some(value => value.trim() !== '')) rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }

  row.push(field);
  if(row.some(value => value.trim() !== '')) rows.push(row);

  return rows;
}

function openLotImportModal(){
  lotImportRows = [];
  const file = document.getElementById('lot-import-file');
  if(file) file.value = '';
  document.getElementById('lot-import-summary').innerHTML = '';
  document.getElementById('lot-import-preview').innerHTML = '';
  document.getElementById('lot-import-result').innerHTML = '';
  document.getElementById('lot-import-btn').disabled = true;
  openModal('lot-import-modal');
}

function downloadLotImportTemplate(){
  const csv = [
    'block,lot,owner_name,type,status,area_sqm,record_type,existing_since,historical_note',
    '4,12,Juan Dela Cruz,residential,occupied,120,historical,2009-06-01,Original HOA record',
    '4,13,,lot_only,vacant,100,historical,,',
    '15,2,Maria Santos,residential,occupied,,current,,'
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'sgps-lot-import-template.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function previewLotImport(){
  const input = document.getElementById('lot-import-file');
  const summary = document.getElementById('lot-import-summary');
  const preview = document.getElementById('lot-import-preview');
  const resultBox = document.getElementById('lot-import-result');
  const button = document.getElementById('lot-import-btn');

  lotImportRows = [];
  button.disabled = true;
  summary.innerHTML = '';
  preview.innerHTML = '';
  resultBox.innerHTML = '';

  const file = input?.files?.[0];
  if(!file) return;

  if(file.size > 2 * 1024 * 1024){
    summary.innerHTML = '<div class="alert alert-danger">The file is larger than 2 MB. Split it into smaller files.</div>';
    return;
  }

  let text = '';
  try {
    text = await file.text();
  } catch(err){
    summary.innerHTML = '<div class="alert alert-danger">The file could not be read.</div>';
    return;
  }

  const table = parseCSV(text);
  if(table.length < 2){
    summary.innerHTML = '<div class="alert alert-danger">The file needs a header row and at least one data row.</div>';
    return;
  }

  const headers = table[0].map(h => h.trim().toLowerCase());
  const columnIndex = {};
  Object.entries(LOT_IMPORT_HEADERS).forEach(([field, aliases]) => {
    const index = headers.findIndex(h => aliases.includes(h));
    if(index >= 0) columnIndex[field] = index;
  });

  if(columnIndex.block === undefined || columnIndex.lot_number === undefined){
    summary.innerHTML = '<div class="alert alert-danger">Columns named <strong>block</strong> and <strong>lot</strong> are required. Use the template as a guide.</div>';
    return;
  }

  lotImportRows = table.slice(1).map((cells, i) => {
    const row = { row: i + 2 };
    Object.entries(columnIndex).forEach(([field, index]) => {
      row[field] = String(cells[index] ?? '').trim();
    });
    return row;
  });

  if(lotImportRows.length > 1000){
    summary.innerHTML = `<div class="alert alert-danger">The file has ${lotImportRows.length} rows. Import at most 1,000 at a time.</div>`;
    lotImportRows = [];
    return;
  }

  const missingKey = lotImportRows.filter(r => !r.block || !r.lot_number).length;
  const recognised = Object.keys(columnIndex).length;

  summary.innerHTML = `<div class="lot-import-counts">
    <strong>${lotImportRows.length}</strong> row${lotImportRows.length === 1 ? '' : 's'} found ·
    ${recognised} column${recognised === 1 ? '' : 's'} recognised
    ${missingKey ? ` · <span style="color:#b91c1c">${missingKey} without Block or Lot (will be skipped)</span>` : ''}
  </div>`;

  const shown = lotImportRows.slice(0, 8);
  preview.innerHTML = `<table>
    <thead><tr><th>Row</th><th>Block</th><th>Lot</th><th>Owner</th><th>Type</th><th>Status</th><th>Record</th></tr></thead>
    <tbody>${shown.map(r => `<tr>
      <td>${r.row}</td>
      <td>${escapeHTML(r.block || '—')}</td>
      <td>${escapeHTML(r.lot_number || '—')}</td>
      <td>${escapeHTML(r.owner_name || '—')}</td>
      <td>${escapeHTML(r.type || 'residential')}</td>
      <td>${escapeHTML(r.status || (r.owner_name ? 'occupied' : 'vacant'))}</td>
      <td>${escapeHTML(r.record_origin || 'historical')}</td>
    </tr>`).join('')}</tbody>
  </table>${lotImportRows.length > shown.length ? `<div class="lot-import-more">…and ${lotImportRows.length - shown.length} more</div>` : ''}`;

  button.disabled = lotImportRows.length === 0;
}

async function submitLotImport(button){
  if(lotImportRows.length === 0){
    showToast('Choose a CSV file first.');
    return;
  }

  const resultBox = document.getElementById('lot-import-result');

  try {
    const res = await fetch('api/import_lots.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows: lotImportRows })
    });
    const data = await res.json().catch(() => ({}));

    if(!res.ok || !data.success){
      resultBox.innerHTML = `<div class="alert alert-danger">${escapeHTML(data.error || UI_MESSAGES.generic)}</div>`;
      return;
    }

    const skipped = Array.isArray(data.skipped) ? data.skipped : [];

    resultBox.innerHTML = `
      <div class="alert ${skipped.length ? 'alert-info' : 'alert-success'}" style="margin-top:12px">
        ${escapeHTML(data.message || 'Import finished.')}
      </div>
      ${skipped.length ? `<table class="lot-import-skipped">
        <thead><tr><th>Row</th><th>Lot</th><th>Why it was skipped</th></tr></thead>
        <tbody>${skipped.slice(0, 100).map(item => `<tr>
          <td>${Number(item.row) || '—'}</td>
          <td>${escapeHTML(item.lot || '—')}</td>
          <td>${escapeHTML(item.reason || '')}</td>
        </tr>`).join('')}</tbody>
      </table>` : ''}`;

    lotImportRows = [];
    if(button) button.disabled = true;
    document.getElementById('lot-import-file').value = '';
    showToast(data.message || 'Import finished.');
    loadLots();
  } catch(err){
    resultBox.innerHTML = `<div class="alert alert-danger">${escapeHTML(UI_MESSAGES.network)}</div>`;
  }
}

/* Admin Panel groups: Approvals (daily), Community (checking), Settings (set up once). */
const adminLastTab = {approvals: 'pending', community: 'residents', settings: 'lots'};
let adminCurrentTab = 'pending';

function showAdminGroup(group, tab){
  const subtabs = document.querySelectorAll('#admin-subtabs .tab-btn');
  if(![...subtabs].some(b => b.dataset.group === group)) return;
  document.querySelectorAll('.admin-group-btn').forEach(b => b.classList.toggle('active', b.dataset.group === group));
  subtabs.forEach(b => { b.hidden = b.dataset.group !== group; });
  updateAdminCaughtUp();
  const target = tab || adminLastTab[group];
  const btn = document.querySelector(`#admin-subtabs .tab-btn[data-tab="${target}"]`);
  showAdminTab(target, btn);
}

function showAdminTab(tab, btn){
  btn = btn || document.querySelector(`#admin-subtabs .tab-btn[data-tab="${tab}"]`);
  const group = btn?.dataset.group;
  if(group){
    adminLastTab[group] = tab;
    if(!document.querySelector(`.admin-group-btn.active[data-group="${group}"]`)){
      showAdminGroup(group, tab);   /* keeps group buttons and sub-tabs in step */
      return;
    }
  }
  adminCurrentTab = tab;

  document
    .querySelectorAll('#page-admin .tab-content')
    .forEach(t => t.classList.remove('active'));

  document
    .querySelectorAll('#page-admin .tab-btn')
    .forEach(b => b.classList.remove('active'));

  document
    .getElementById('admin-tab-' + tab)
    .classList.add('active');

  if(btn){
    btn.classList.add('active');
  }

  if(tab === 'pending') renderAdminPending();
  if(tab === 'businesses') loadAdminBusinesses();
  if(tab === 'lots') loadLots();
  if(tab === 'residents') loadResidents();
  if(tab === 'registrations') loadPendingRegistrations();
  if(tab === 'requests') loadAdminRequests();
  if(tab === 'places') loadAdminMapPlaces();
  if(tab === 'reviews') loadAdminReviews();
  if(tab === 'categories') loadAdminCategories();
}

async function renderAdminPending(){

  const tbody =
    document.getElementById(
      'pending-table'
    );


  tbody.innerHTML =
    '<tr><td colspan="6" class="table-state">Loading...</td></tr>';


  try {

    const res =
      await fetch(
        'api/get_admin_services.php'
      );


    const data =
      await res
        .json()
        .catch(() => ({}));


    if(
      !res.ok ||
      !data.success
    ){

      throw new Error(
        data.error ||
        'Unable to load data. Please try again.'
      );

    }


    let services =
      data.services || [];

    const pendingServiceCount =
      services.filter(
        svc => svc.verification_status === 'pending'
      ).length;

    setAdminTabBadge(
      'services',
      pendingServiceCount
    );


    const filter =
      document
        .getElementById(
          'admin-service-status-filter'
        )
        ?.value || 'all';


    if(filter !== 'all'){

      services =
        services.filter(
          svc =>
            svc.verification_status ===
            filter
        );

    }


    document
      .getElementById(
        'pending-count'
      )
      .textContent =
        services.length +
        (services.length === 1
          ? ' listing'
          : ' listings');


    if(services.length === 0){

      tbody.innerHTML =
        emptyRowHTML(6, {icon:'tool', title:'No service listings', text:'New listings waiting for approval will show here.'});

      return;

    }


    tbody.innerHTML =
      services
        .map((svc, i) => {

          const status =
            String(
              svc.verification_status ||
              'pending'
            );


          let badgeClass =
            'badge-gray';


          if(status === 'approved'){

            badgeClass =
              'badge-green';

          } else if(
            status === 'pending'
          ){

            badgeClass =
              'badge-gold';

          } else if(
            status === 'rejected'
          ){

            badgeClass =
              'badge-red';

          }


          let statusText =
            status;


          if(status === 'rejected'){

            statusText =
              'Rejected / Disabled';

          }


          let actions = '';


          /*
            New pending listing
          */

          if(status === 'pending'){

            actions = `
              <button
                class="btn btn-primary btn-sm service-admin-action"
                data-index="${i}"
                data-status="approved">
                ✓ Approve
              </button>

              <button
                class="btn btn-danger btn-sm service-admin-action"
                data-index="${i}"
                data-status="rejected">
                ✕ Reject
              </button>

              <button
                class="btn btn-outline btn-sm btn-danger-outline service-admin-delete"
                data-index="${i}">
                Delete
              </button>
            `;

          }


          /*
            Already approved
            → Admin can disable
          */

          else if(
            status === 'approved'
          ){

            actions = `
              <button
                class="btn btn-danger btn-sm service-admin-action"
                data-index="${i}"
                data-status="rejected">
                Disable
              </button>
            `;

          }


          /*
            Rejected / disabled
            → Admin can re-enable
          */

          else if(
            status === 'rejected'
          ){

            actions = `
              <button
                class="btn btn-primary btn-sm service-admin-action"
                data-index="${i}"
                data-status="approved">
                Re-enable
              </button>

              <button
                class="btn btn-outline btn-sm btn-danger-outline service-admin-delete"
                data-index="${i}">
                Delete
              </button>
            `;

          }


          return `
            <tr>

              <td>
                <strong>
                  ${escapeHTML(
                    svc.full_name
                  )}
                </strong>
              </td>

              <td>
                ${escapeHTML(
                  svc.title
                )}
                <button type="button" class="admin-docs-link ${Number(svc.doc_count) ? '' : 'is-none'}" data-doc-type="service" data-doc-id="${Number(svc.id)}" data-doc-name="${escapeHTML(svc.full_name + ' – ' + svc.title)}">${icon('paperclip')} ${Number(svc.doc_count) ? `${Number(svc.doc_count)} document${Number(svc.doc_count) === 1 ? '' : 's'}` : 'No documents'}</button>
              </td>

              <td>
                ${escapeHTML(
                  svc.category
                )}
              </td>

              <td>
                ${escapeHTML(
                  svc.block || ''
                )}
                ${escapeHTML(
                  svc.lot || ''
                )}
              </td>

              <td>
                <span
                  class="badge ${badgeClass}">
                  ${escapeHTML(
                    statusText
                  )}
                </span>
              </td>

              <td>
                <div class="table-actions">
                  ${actions}
                </div>
              </td>

            </tr>
          `;

        })
        .join('');


    tbody.querySelectorAll('.service-admin-delete').forEach(btn => btn.addEventListener('click', () => {
      const svc = services[Number(btn.dataset.index)];
      if(svc) adminDeleteListing('service', Number(svc.id), `${svc.full_name}'s listing "${svc.title}"`);
    }));


    tbody
      .querySelectorAll(
        '.service-admin-action'
      )
      .forEach(btn => {

        btn.addEventListener(
          'click',
          () => {

            const svc =
              services[
                Number(
                  btn.dataset.index
                )
              ];


            if(!svc) return;


            updateServiceAdminStatus(
              Number(svc.id),
              String(
                svc.full_name ||
                'Provider'
              ),
              String(
                svc.verification_status
              ),
              String(
                btn.dataset.status
              ),
              {
                title: String(svc.title || ''),
                category: String(svc.category || '')
              }
            );

          }
        );

      });


  } catch(err){

    tbody.innerHTML =
      '<tr><td colspan="6" class="table-state table-state-error">Unable to load data. Please try again.</td></tr>';

  }

}

function updateServiceAdminStatus(
  id,
  name,
  previousStatus,
  newStatus,
  expected = null   /* {title, category} shown on the admin's screen */
){

  let title = '';
  let message = '';
  let successMessage = '';


  if(
    previousStatus === 'pending' &&
    newStatus === 'approved'
  ){

    title =
      'Approve Listing';

    message =
      `Approve ${name}'s service listing?`;

    successMessage =
      `${name}'s listing has been approved.`;

  }


  else if(
    previousStatus === 'pending' &&
    newStatus === 'rejected'
  ){

    title =
      'Reject Listing';

    message =
      `Reject ${name}'s service listing?`;

    successMessage =
      `${name}'s listing has been rejected.`;

  }


  else if(
    previousStatus === 'approved' &&
    newStatus === 'rejected'
  ){

    title =
      'Disable Listing';

    message =
      `Disable ${name}'s service listing? It will no longer appear to residents.`;

    successMessage =
      `${name}'s listing is disabled. You can re-enable or delete it now.`;

  }


  else if(
    previousStatus === 'rejected' &&
    newStatus === 'approved'
  ){

    title =
      'Re-enable Listing';

    message =
      `Re-enable ${name}'s service listing?`;

    successMessage =
      `${name}'s service listing has been re-enabled.`;

  }


  if(!title) return;


  showConfirm(
    title,
    message,
    async () => {

      try {

        const res =
          await fetch(
            'api/update_service_status.php',
            {
              method:'POST',

              headers:{
                'Content-Type':
                  'application/json'
              },

              body:
                JSON.stringify(Object.assign(
                  { id, status:newStatus },
                  expected
                    ? { expected_title: expected.title, expected_category: expected.category }
                    : {}
                ))
            }
          );


        const data =
          await res
            .json()
            .catch(() => ({}));


        if(
          res.ok &&
          data.success
        ){

          showToast(
            successMessage
          );

          renderAdminPending();

        } else {

          showToast(
            data.error ||
            UI_MESSAGES.generic
          );

          /* The provider edited the listing meanwhile: show the new version. */
          if(data.stale) renderAdminPending();

        }


      } catch(err){

        showToast(
          UI_MESSAGES.network
        );

      }

    }
  );

}

function toggleHistoricalLotFields(){
  const origin = document.getElementById('lot-origin')?.value || 'current';
  const fields = document.getElementById('lot-historical-fields');
  if(fields) fields.style.display = origin === 'historical' ? 'block' : 'none';
}

async function openLotModal(lotId=null){
  const lot = lotId
    ? adminLotsCache.find(item => Number(item.id) === Number(lotId))
    : null;

  document.getElementById('lot-id').value = lot ? Number(lot.id) : '';
  document.getElementById('lot-modal-title').textContent = lot ? 'Edit Lot Record' : 'Add Lot Record';
  document.getElementById('lot-block').value = lot ? stripAddressPrefix(lot.block, 'Block') : '';
  document.getElementById('lot-num').value = lot ? stripAddressPrefix(lot.lot_number, 'Lot') : '';
  document.getElementById('lot-origin').value = lot?.record_origin || 'current';
  document.getElementById('lot-historical-since').value = lot?.historical_since || '';
  document.getElementById('lot-historical-note').value = lot?.historical_note || '';
  document.getElementById('lot-type').value = lot?.type || 'residential';
  document.getElementById('lot-status').value = lot?.status || 'vacant';
  document.getElementById('lot-notes').value = '';
  document.getElementById('lot-save-btn').textContent = lot ? 'Save Changes' : 'Save Lot';
  toggleHistoricalLotFields();

  document.getElementById('lot-owner').value = lot?.owner_name || '';
  openModal('lot-modal');
}

async function submitLotChange(){
  const id = Number(document.getElementById('lot-id').value || 0);
  const rawBlock = document.getElementById('lot-block').value.trim();
  const rawLot = document.getElementById('lot-num').value.trim();
  const owner_name = document.getElementById('lot-owner').value.trim();
  const record_origin = document.getElementById('lot-origin').value;
  const historical_since = document.getElementById('lot-historical-since').value;
  const historical_note = document.getElementById('lot-historical-note').value.trim();
  const type = document.getElementById('lot-type').value;
  const status = document.getElementById('lot-status').value;
  const notes = document.getElementById('lot-notes').value.trim();

  if(!/^[0-9]{1,4}$/.test(stripAddressPrefix(rawBlock, 'Block')) ||
     !/^[0-9]{1,4}$/.test(stripAddressPrefix(rawLot, 'Lot'))){
    showToast('Please enter a valid Block and Lot number.');
    return;
  }


  if(record_origin === 'historical' && historical_since){
    const today = new Date();
    today.setHours(0,0,0,0);
    const selectedDate = parseLocalDateValue(historical_since);
    if(!selectedDate || selectedDate > today){
      showToast('Historical occupancy date cannot be in the future.');
      return;
    }
  }

  try {
    const res = await fetch(
      id ? 'api/update_lot.php' : 'api/add_lot.php',
      {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          id,
          block:rawBlock,
          lot_number:rawLot,
          owner_name,
          record_origin,
          historical_since: record_origin === 'historical' ? historical_since : '',
          historical_note: record_origin === 'historical' ? historical_note : '',
          type,
          status,
          notes
        })
      }
    );

    const data = await res.json().catch(() => ({}));

    if(!res.ok || !data.success){
      showToast(data.error || UI_MESSAGES.generic);
      return;
    }

    closeModal('modal-lot-modal');
    showToast(data.message || (id ? 'Lot record updated.' : 'Lot record added.'));
    await loadLots();

    if(document.getElementById('page-analytics')?.classList.contains('active')){
      loadAnalytics();
    }
  } catch(err){
    showToast(UI_MESSAGES.network);
  }
}

async function openLotHistory(lotId){
  const lot = adminLotsCache.find(item => Number(item.id) === Number(lotId));
  const list = document.getElementById('lot-history-list');
  document.getElementById('lot-history-title').textContent =
    lot ? `${formatBlockLot(lot.block, lot.lot_number)} History` : 'Lot History';
  list.innerHTML = '<div class="table-state" style="padding:18px">Loading...</div>';
  openModal('lot-history-modal');

  try {
    const res = await fetch(`api/get_lot_history.php?lot_id=${encodeURIComponent(lotId)}`);
    const data = await res.json().catch(() => ({}));

    if(!res.ok || !data.success){
      throw new Error(data.error || UI_MESSAGES.load);
    }

    const history = data.history || [];
    if(history.length === 0){
      list.innerHTML = '<div class="table-state" style="padding:18px">No history recorded for this lot.</div>';
      return;
    }

    list.innerHTML = history.map(h => {
      const isHistoricalDate = Boolean(h.effective_date);
      const displayDate = h.effective_date || h.changed_at;
      const changeLabel = String(h.change_type || 'update')
        .replaceAll('_',' ')
        .replace(/\b\w/g,c=>c.toUpperCase());
      const primaryDate = formatDate(displayDate,{month:'short',day:'numeric',year:'numeric'});
      const recordedDate = formatDate(h.changed_at,{month:'short',day:'numeric',year:'numeric'});
      const detailText = String(h.notes || '—')
        .split(';')
        .filter(part => !/^\s*Area\s*:/i.test(part))
        .join(';')
        .trim();

      return `
        <div style="background:#fff;border:1px solid var(--border);border-radius:10px;padding:14px 16px;box-shadow:0 1px 2px rgba(0,0,0,.03)">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
            <div style="min-width:0;flex:1">
              <div style="font-size:13px;font-weight:700;color:var(--dark-green);line-height:1.35">${escapeHTML(changeLabel)}</div>
              <div style="font-size:11px;color:var(--mid-gray);margin-top:3px">Changed by ${escapeHTML(h.changed_by_name || 'System')}</div>
            </div>
            <div style="text-align:right;flex-shrink:0">
              <div style="font-size:12px;font-weight:600;color:#444">${escapeHTML(primaryDate)}</div>
              ${isHistoricalDate ? '<span class="badge badge-gold" style="margin-top:5px;display:inline-block">Historical date</span>' : ''}
            </div>
          </div>
          <div style="font-size:12px;line-height:1.55;color:#444;margin-top:12px;white-space:normal;overflow-wrap:anywhere">${escapeHTML(detailText || '—')}</div>
          ${isHistoricalDate ? `<div style="font-size:10px;color:var(--mid-gray);margin-top:10px;padding-top:9px;border-top:1px solid var(--border)">Recorded in SGPS on ${escapeHTML(recordedDate)}</div>` : ''}
        </div>
      `;
    }).join('');
  } catch(err){
    list.innerHTML = '<div class="table-state table-state-error" style="padding:18px">Unable to load lot history. Please try again.</div>';
  }
}


/* ── Admin > Categories ──────────────────────────────────────────── */
async function loadAdminCategories(){
  ['service', 'business'].forEach(type => {
    const tbody = document.getElementById('cat-table-' + type);
    if(tbody && !tbody.children.length) tbody.innerHTML = '<tr><td colspan="4" class="table-state">Loading...</td></tr>';
  });
  await loadCategories();
  ['service', 'business'].forEach(renderAdminCategoryTable);
}

function renderAdminCategoryTable(type){
  const tbody = document.getElementById('cat-table-' + type);
  if(!tbody) return;
  const rows = sgpsCategories[type] || [];
  const offered = rows.filter(c => c.active).length;
  const countEl = document.getElementById('cat-count-' + type);
  if(countEl) countEl.textContent = `${offered} offered` + (rows.length > offered ? ` · ${rows.length - offered} hidden` : '');

  if(!rows.length){
    tbody.innerHTML = emptyRowHTML(4, {icon:'list', title:'No categories yet', text:'Add the first category above.'});
    return;
  }

  tbody.innerHTML = rows.map(c => {
    const used = Number(c.listings || 0);
    const usedText = used === 0 ? '<span style="color:var(--mid-gray)">None</span>'
      : `${used}${c.approved ? ` <span style="color:var(--mid-gray);font-size:11px">(${c.approved} live)</span>` : ''}`;
    let actions;
    if(c.protected){
      actions = '<span style="font-size:11.5px;color:var(--mid-gray)">Always offered</span>';
    } else {
      const toggle = `<button class="btn btn-outline btn-sm" data-cat-action="${c.active ? 'hide' : 'show'}" data-cat-id="${c.id}">${c.active ? 'Hide' : 'Show'}</button>`;
      const del = used === 0
        ? `<button class="btn btn-outline btn-sm btn-danger-outline" data-cat-action="delete" data-cat-id="${c.id}">Delete</button>`
        : `<button class="btn btn-outline btn-sm btn-danger-outline" disabled title="Used by ${used} listing${used === 1 ? '' : 's'}. Hide it instead.">Delete</button>`;
      actions = `<div style="display:flex;gap:6px;flex-wrap:nowrap">${toggle}${del}</div>`;
    }
    return `<tr${c.active ? '' : ' class="row-muted"'}>
      <td><strong>${escapeHTML(c.name)}</strong></td>
      <td>${usedText}</td>
      <td><span class="badge ${c.active ? 'badge-green' : 'badge-gray'}">${c.active ? 'Offered' : 'Hidden'}</span></td>
      <td>${actions}</td>
    </tr>`;
  }).join('');

  tbody.querySelectorAll('[data-cat-action]').forEach(btn => btn.addEventListener('click', () => {
    const cat = rows.find(c => c.id === Number(btn.dataset.catId));
    if(cat) changeCategory(btn.dataset.catAction, cat, btn);
  }));
}

async function addCategory(type, button){
  const input = document.getElementById('cat-new-' + type);
  const name = (input?.value || '').trim();
  if(!name){ showToast('Type a category name first.'); input?.focus(); return; }
  if(button && !setButtonLoading(button, true, '⟳ Adding...')) return;
  try {
    const data = await postJSON('api/admin_save_category.php', {action: 'add', type, name});
    input.value = '';
    showToast(data.message || 'Category added.', 'success');
    await loadAdminCategories();
  } catch(err){
    showToast(err.message);
  } finally {
    if(button) setButtonLoading(button, false);
  }
}

function changeCategory(action, cat, button){
  const run = async () => {
    if(button && !setButtonLoading(button, true, '⟳')) return;
    try {
      const data = await postJSON('api/admin_save_category.php', {action, id: cat.id});
      showToast(data.message || 'Saved.', 'success');
      await loadAdminCategories();
    } catch(err){
      showToast(err.message);
      if(button) setButtonLoading(button, false);
    }
  };
  if(action === 'delete'){
    showConfirm('Delete Category', `Delete "${cat.name}"? No listing uses it, so nothing else changes.`, run);
  } else if(action === 'hide'){
    const used = Number(cat.listings || 0);
    showConfirm('Hide Category',
      `Hide "${cat.name}"? New listings won't be able to choose it.` +
      (used ? ` The ${used} listing${used === 1 ? '' : 's'} already using it will stay as they are.` : ''),
      run);
  } else {
    run();
  }
}


/* Approvals badge = everything waiting; "All caught up" once all three are known and zero. */
const adminApprovalCounts = {};
function updateAdminApprovalCount(type, value){
  if(!['services', 'businesses', 'registrations'].includes(type)) return;
  adminApprovalCounts[type] = value;
  const total = ['services', 'businesses', 'registrations'].reduce((n, k) => n + (adminApprovalCounts[k] || 0), 0);
  const badge = document.getElementById('admin-group-badge-approvals');
  if(badge){
    badge.textContent = total > 99 ? '99+' : String(total);
    badge.style.display = total > 0 ? 'inline-flex' : 'none';
  }
  updateAdminCaughtUp();
}
function updateAdminCaughtUp(){
  const el = document.getElementById('admin-caught-up');
  if(!el) return;
  const known = ['services', 'businesses', 'registrations'].every(k => k in adminApprovalCounts);
  const total = ['services', 'businesses', 'registrations'].reduce((n, k) => n + (adminApprovalCounts[k] || 0), 0);
  const onApprovals = !!document.querySelector('.admin-group-btn.active[data-group="approvals"]');
  el.hidden = !(onApprovals && known && total === 0);
}


/* ── Admin action buttons as icons (IT expert feedback, 2026-11-05) ──
   Reject, Delete, Disable, Re-enable, Edit, Hide and Show become icon
   buttons with a label on hover/focus (and for screen readers).
   "Approve" keeps its word because it is the admin's main decision.
   Done in one place, so every admin table follows the same rule. */
const ADMIN_ICON_ACTIONS = [
  { words: ['approve', '✓ approve'], icon: 'check',     label: 'Approve',   kind: 'approve', keepWord: true },
  { words: ['reject', '✕ reject'],   icon: 'x',         label: 'Reject',    kind: 'danger' },
  { words: ['delete'],               icon: 'trash-2',   label: 'Delete',    kind: 'danger' },
  { words: ['disable'],              icon: 'slash',     label: 'Disable',   kind: 'danger', tip: 'Disable (can be undone)' },
  { words: ['re-enable', 'enable'],  icon: 'rotate-ccw',label: 'Re-enable', kind: 'good' },
  { words: ['edit'],                 icon: 'edit-2',    label: 'Edit',      kind: 'neutral' },
  { words: ['hide'],                 icon: 'eye-off',   label: 'Hide',      kind: 'neutral' },
  { words: ['show'],                 icon: 'eye',       label: 'Show',      kind: 'neutral' }
];

function iconizeAdminButton(button){
  if(button.dataset.loading === 'true') return;
  const text = button.textContent.replace(/\s+/g, ' ').trim().toLowerCase();
  if(button.dataset.iconized === text) return;
  const action = ADMIN_ICON_ACTIONS.find(a => a.words.includes(text));
  if(!action) return;

  button.classList.remove('icon-act', 'icon-act-danger', 'icon-act-good', 'icon-act-neutral', 'icon-act-word');
  if(action.keepWord){
    button.innerHTML = `${icon(action.icon)}<span>${action.label}</span>`;
    button.classList.add('icon-act-word');
  } else {
    button.innerHTML = icon(action.icon);
    button.classList.add('icon-act', 'icon-act-' + action.kind);
    button.dataset.tip = button.getAttribute('title') || action.tip || action.label;
    button.removeAttribute('title');           /* our label replaces the browser's */
  }
  button.setAttribute('aria-label', action.label);
  /* textContent is now empty for icon buttons, so remember what it was */
  button.dataset.iconized = (button.textContent.replace(/\s+/g, ' ').trim().toLowerCase());
  button.dataset.actionWord = action.label;
}

function iconizeAdminActions(root){
  (root || document).querySelectorAll('#page-admin button.btn-sm').forEach(iconizeAdminButton);
}

/* One small floating label, shared by every icon button. It lives on the
   page body so table edges can't cut it off. */
let adminIconTip = null;
function showAdminIconTip(button){
  if(!button.dataset.tip) return;
  if(!adminIconTip){
    adminIconTip = document.createElement('div');
    adminIconTip.className = 'icon-act-tip';
    adminIconTip.setAttribute('role', 'tooltip');
    document.body.appendChild(adminIconTip);
  }
  adminIconTip.textContent = button.dataset.tip;
  adminIconTip.style.display = 'block';
  const r = button.getBoundingClientRect();
  const w = adminIconTip.offsetWidth, h = adminIconTip.offsetHeight;
  let left = r.left + r.width / 2 - w / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
  let top = r.top - h - 8;
  if(top < 8) top = r.bottom + 8;
  adminIconTip.style.left = left + 'px';
  adminIconTip.style.top = top + 'px';
}
function hideAdminIconTip(){
  if(adminIconTip) adminIconTip.style.display = 'none';
}

document.addEventListener('DOMContentLoaded', () => {
  const page = document.getElementById('page-admin');
  if(!page) return;
  iconizeAdminActions(page);
  let pending = false;
  new MutationObserver(() => {
    if(pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; iconizeAdminActions(page); });
  }).observe(page, { childList: true, subtree: true });

  page.addEventListener('mouseover', e => {
    const b = e.target.closest('.icon-act');
    if(b) showAdminIconTip(b);
  });
  page.addEventListener('mouseout', e => {
    if(e.target.closest('.icon-act')) hideAdminIconTip();
  });
  page.addEventListener('focusin', e => {
    const b = e.target.closest('.icon-act');
    if(b && b.matches(':focus-visible')) showAdminIconTip(b);
  });
  page.addEventListener('focusout', hideAdminIconTip);
  /* Phones: a long press shows the label (and doesn't trigger the action) */
  let pressTimer = null;
  page.addEventListener('touchstart', e => {
    const b = e.target.closest('.icon-act');
    if(!b) return;
    pressTimer = setTimeout(() => showAdminIconTip(b), 450);
  }, { passive: true });
  ['touchend', 'touchmove', 'touchcancel'].forEach(t => page.addEventListener(t, () => {
    clearTimeout(pressTimer);
    setTimeout(hideAdminIconTip, 1200);
  }, { passive: true }));
  page.addEventListener('contextmenu', e => { if(e.target.closest('.icon-act')) e.preventDefault(); });
  window.addEventListener('scroll', hideAdminIconTip, { passive: true });
});
