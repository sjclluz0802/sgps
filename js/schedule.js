/* ── PROVIDER SCHEDULE CALENDAR ────────────────────────────────────────────
   Providers set weekly working hours and days off (My Services → My
   Schedule). Residents see the working hours as one line in the provider
   details, and a calendar to pick a free day and time when they request
   a service.

   - Green: working day. Yellow: some times already booked.
     Gray, crossed out: day off. Faded: not working, past, or full.
   - Times are offered every 30 minutes within the working hours. Times
     already booked (pending or confirmed requests) are skipped, and for
     today, times that have already passed are skipped too.
   - Residents never see who booked a time.
   - The server checks the same rules again (config/schedule.php). */

const SCHED_DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SCHED_DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SCHED_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function schedPad(n){ return String(n).padStart(2, '0'); }
function schedDateStr(y, m, d){ return `${y}-${schedPad(m + 1)}-${schedPad(d)}`; }
function schedToday(){ const t = new Date(); return schedDateStr(t.getFullYear(), t.getMonth(), t.getDate()); }
function schedMinutes(hhmm){ const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); }
function schedHHMM(min){ return `${schedPad(Math.floor(min / 60))}:${schedPad(min % 60)}`; }
function sched12(hhmm){
  const [h, m] = String(hhmm).split(':').map(Number);
  return `${h % 12 || 12}:${schedPad(m || 0)} ${h >= 12 ? 'PM' : 'AM'}`;
}
function schedLongDate(ds){
  const [y, m, d] = ds.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${SCHED_DOW[dt.getDay()]}, ${SCHED_MONTHS[m - 1].slice(0, 3)} ${d}`;
}

async function fetchProviderSchedule(providerId){
  const res = await fetch(`api/get_provider_schedule.php?provider_id=${encodeURIComponent(providerId)}`);
  const data = await res.json().catch(() => ({}));
  if(!res.ok || !data.success) throw new Error(data.error || 'Unable to load the schedule.');
  return data;
}

/* Everything the calendar needs to know about one day. */
function schedDayInfo(sched, ds){
  const today = schedToday();
  const [y, m, d] = ds.split('-').map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  const weekly = sched.weekly || {};
  const hasWeekly = Object.keys(weekly).length > 0;
  const off = (sched.days_off || []).find(x => x.date === ds) || null;
  const hours = hasWeekly ? (weekly[dow] || weekly[String(dow)] || null) : (sched.default_hours || { start: '06:00', end: '21:00' });
  const booked = (sched.booked || []).filter(b => b.date === ds);
  const past = ds < today;
  const beyond = sched.until && ds > sched.until;
  const step = Number(sched.slot_minutes) || 30;

  let slots = [];
  if(hours && !off && !past && !beyond){
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    for(let t = schedMinutes(hours.start); t + step <= schedMinutes(hours.end); t += step){
      if(ds === today && t <= nowMin) continue;                     // lapsed time today
      const taken = booked.some(b => { const bm = schedMinutes(b.time); return bm >= t && bm < t + step; });
      if(!taken) slots.push(schedHHMM(t));
    }
  }
  return { ds, dow, hours, off, booked, past, beyond, slots, working: !!hours && !off };
}

/*
  Draws a month calendar into `el`.
  cal = { el, sched, year, month, selected, mode: 'view' | 'pick' | 'own', onSelect(ds) }
*/
function renderScheduleCalendar(cal){
  const { el, sched } = cal;
  const today = schedToday();
  const [ty, tm] = today.split('-').map(Number);
  const minIndex = ty * 12 + (tm - 1);
  const untilParts = String(sched.until || today).split('-').map(Number);
  const maxIndex = untilParts[0] * 12 + (untilParts[1] - 1);
  const curIndex = cal.year * 12 + cal.month;

  const first = new Date(cal.year, cal.month, 1).getDay();
  const daysIn = new Date(cal.year, cal.month + 1, 0).getDate();
  let cells = SCHED_DOW.map(d => `<div class="cal-dow">${d.toUpperCase()}</div>`).join('');
  for(let i = 0; i < first; i++) cells += '<div></div>';

  for(let d = 1; d <= daysIn; d++){
    const ds = schedDateStr(cal.year, cal.month, d);
    const info = schedDayInfo(sched, ds);
    let cls = 'none';
    let label = 'Not working';
    if(info.off){ cls = 'off'; label = 'Day off'; }
    else if(info.hours){
      if(info.past || info.beyond){ cls = 'none'; label = 'Past'; }
      else if(info.slots.length === 0){ cls = 'full'; label = ds === today ? 'No more times today' : 'Fully booked'; }
      else if(info.booked.length){ cls = 'booked'; label = 'Some times booked'; }
      else { cls = 'work'; label = 'Working day'; }
    }
    if(info.past) cls += ' past';
    if(ds === today) cls += ' today';
    if(cal.selected === ds) cls += ' sel';
    const clickable = cal.mode === 'pick' ? info.slots.length > 0 : (!info.past && !info.beyond);
    cells += `<button type="button" class="cal-d ${cls}" data-date="${ds}" ${clickable ? '' : 'disabled'} title="${escapeHTML(schedLongDate(ds) + ' · ' + label)}" aria-label="${escapeHTML(schedLongDate(ds) + ', ' + label)}">${d}</button>`;
  }

  el.innerHTML = `
    <div class="cal">
      <div class="cal-head">
        <strong>${SCHED_MONTHS[cal.month]} ${cal.year}</strong>
        <div class="cal-nav">
          <button type="button" data-nav="-1" aria-label="Previous month" ${curIndex <= minIndex ? 'disabled' : ''}>‹</button>
          <button type="button" data-nav="1" aria-label="Next month" ${curIndex >= maxIndex ? 'disabled' : ''}>›</button>
        </div>
      </div>
      <div class="cal-grid">${cells}</div>
      <div class="cal-legend">
        <span><i class="lg-work"></i>Working day</span>
        <span><i class="lg-booked"></i>Some times booked</span>
        <span><i class="lg-off"></i>Day off / not working</span>
      </div>
      <div class="cal-day-info" ${cal.selected ? '' : 'hidden'}></div>
    </div>`;

  el.querySelectorAll('[data-nav]').forEach(btn => btn.addEventListener('click', () => {
    const idx = curIndex + Number(btn.dataset.nav);
    cal.year = Math.floor(idx / 12);
    cal.month = idx % 12;
    renderScheduleCalendar(cal);
  }));
  el.querySelectorAll('.cal-d[data-date]').forEach(btn => btn.addEventListener('click', () => {
    cal.selected = btn.dataset.date;
    renderScheduleCalendar(cal);
    if(cal.onSelect) cal.onSelect(cal.selected);
  }));

  if(cal.selected) showCalendarDayInfo(cal);
}

function showCalendarDayInfo(cal){
  const box = cal.el.querySelector('.cal-day-info');
  if(!box || !cal.selected) return;
  const info = schedDayInfo(cal.sched, cal.selected);
  let html = `<strong>${escapeHTML(schedLongDate(cal.selected))}</strong> · `;
  if(info.off) html += 'Day off';
  else if(!info.hours) html += 'Not working';
  else {
    html += `Working ${escapeHTML(sched12(info.hours.start))} – ${escapeHTML(sched12(info.hours.end))}`;
    if(cal.mode !== 'own'){
      if(info.booked.length) html += ` · <span class="cal-booked-text">${info.booked.map(b => escapeHTML(sched12(b.time))).join(', ')} booked</span>`;
      else if(!info.past) html += ' · All times open';
    }
  }
  if(cal.mode === 'own') html += ownDayExtrasHTML(cal, info);
  box.innerHTML = html;
  box.hidden = false;
  if(cal.mode === 'own') wireOwnDayExtras(cal, info);
}

/* ── RESIDENT: Service Provider Details ──────────────────────────────
   Only a short working-hours line here; the calendar is shown when the
   resident requests the service. */
const SCHED_LINE_ORDER = [1, 2, 3, 4, 5, 6, 0];   // Monday first

/* "Mon–Fri 8:00 AM – 5:00 PM · Sat 8:00 AM – 12:00 PM" */
function weeklyHoursLine(weekly){
  const groups = [];
  for(const dow of SCHED_LINE_ORDER){
    const h = weekly[dow] || weekly[String(dow)];
    const last = groups[groups.length - 1];
    if(h && last && last.end === h.end && last.start === h.start && last.lastIdx === SCHED_LINE_ORDER.indexOf(dow) - 1){
      last.to = dow; last.lastIdx++;
    } else if(h){
      groups.push({ from: dow, to: dow, start: h.start, end: h.end, lastIdx: SCHED_LINE_ORDER.indexOf(dow) });
    }
  }
  return groups.map(g => {
    const days = g.from === g.to ? SCHED_DOW[g.from] : `${SCHED_DOW[g.from]}–${SCHED_DOW[g.to]}`;
    return `<span class="pd-hours-item"><strong>${days}</strong> ${escapeHTML(sched12(g.start))} – ${escapeHTML(sched12(g.end))}</span>`;
  }).join('<span class="pd-hours-sep">·</span>');
}

async function loadProviderScheduleSection(providerId){
  const box = document.getElementById('pd-schedule');
  if(!box) return;
  const key = String(providerId);
  box.dataset.providerId = key;
  box.innerHTML = '<span class="pd-hours-muted">Loading…</span>';
  try {
    const sched = await fetchProviderSchedule(providerId);
    if(box.dataset.providerId !== key) return;
    const weekly = sched.weekly || {};
    box.innerHTML = Object.keys(weekly).length
      ? weeklyHoursLine(weekly)
      : '<span class="pd-hours-muted">No working hours set yet. The provider confirms each request.</span>';
  } catch(err){
    if(box.dataset.providerId === key) box.innerHTML = '<span class="pd-hours-muted">Unable to load the working hours.</span>';
  }
}

/* ── RESIDENT: Request a Service ─────────────────────────────────────── */
let requestCalendar = null;

async function loadRequestCalendar(providerId){
  const box = document.getElementById('req-cal');
  const dateInput = document.getElementById('req-date');
  const timeSelect = document.getElementById('req-time');
  const help = document.getElementById('req-schedule-help');
  dateInput.value = '';
  setRequestTimes([]);
  requestCalendar = null;
  box.innerHTML = '<div class="sched-note">Loading the provider’s schedule…</div>';
  const key = String(providerId);
  box.dataset.providerId = key;
  try {
    const sched = await fetchProviderSchedule(providerId);
    if(box.dataset.providerId !== key) return;
    const t = new Date();
    requestCalendar = {
      el: box, sched, year: t.getFullYear(), month: t.getMonth(), selected: null, mode: 'pick',
      onSelect(ds){
        dateInput.value = ds;
        setRequestTimes(schedDayInfo(sched, ds).slots);
      }
    };
    renderScheduleCalendar(requestCalendar);
    help.textContent = sched.has_schedule
      ? 'Only the provider’s working days and free times can be picked. The provider confirms the request.'
      : 'This provider has no schedule yet, so any day can be picked. The provider confirms if they can make it.';
  } catch(err){
    if(box.dataset.providerId === key) box.innerHTML = '<div class="sched-note">Unable to load the schedule. Please close this window and try again.</div>';
  }
  timeSelect.disabled = true;
}

function setRequestTimes(slots){
  const sel = document.getElementById('req-time');
  if(!sel) return;
  if(!slots.length){
    sel.innerHTML = `<option value="">${document.getElementById('req-date').value ? 'No free times on this day' : 'Pick a date first'}</option>`;
    sel.disabled = true;
    return;
  }
  sel.innerHTML = '<option value="">Choose a time…</option>' + slots.map(s => `<option value="${s}">${sched12(s)}</option>`).join('');
  sel.disabled = false;
}

/* After a failed request (e.g. the time was just booked), reload the times. */
async function refreshRequestCalendar(){
  const providerId = document.getElementById('req-provider-display')?.dataset.providerId;
  if(!requestCalendar || !providerId) return;
  try {
    const sched = await fetchProviderSchedule(providerId);
    requestCalendar.sched = sched;
    const ds = requestCalendar.selected;
    renderScheduleCalendar(requestCalendar);
    if(ds) setRequestTimes(schedDayInfo(sched, ds).slots);
  } catch(err){ /* keep the current view */ }
}

/* ── PROVIDER: My Services → My Schedule ─────────────────────────────── */
let ownCalendar = null;
const SCHED_EDIT_ORDER = [1, 2, 3, 4, 5, 6, 0];   // Monday first

function schedTimeOptions(selected){
  let html = '';
  for(let t = 5 * 60; t <= 22 * 60; t += 30){
    const v = schedHHMM(t);
    html += `<option value="${v}" ${v === selected ? 'selected' : ''}>${sched12(v)}</option>`;
  }
  return html;
}

async function loadMySchedule(){
  const weeklyBox = document.getElementById('my-weekly-hours');
  const calBox = document.getElementById('my-schedule-cal');
  if(!weeklyBox || !calBox) return;
  weeklyBox.innerHTML = '<div class="sched-note">Loading…</div>';
  try {
    const sched = await fetchProviderSchedule(currentUser.id);
    renderWeeklyHoursForm(sched);
    const keep = ownCalendar && ownCalendar.el === calBox ? ownCalendar : null;
    const t = new Date();
    ownCalendar = {
      el: calBox, sched, mode: 'own',
      year: keep ? keep.year : t.getFullYear(), month: keep ? keep.month : t.getMonth(),
      selected: keep ? keep.selected : null
    };
    renderScheduleCalendar(ownCalendar);
    renderDaysOffList(sched);
  } catch(err){
    weeklyBox.innerHTML = `<div class="sched-note">${escapeHTML(err.message)}</div>`;
  }
}

function renderWeeklyHoursForm(sched){
  const weekly = sched.weekly || {};
  const box = document.getElementById('my-weekly-hours');
  box.innerHTML = SCHED_EDIT_ORDER.map(dow => {
    const h = weekly[dow] || weekly[String(dow)] || null;
    const start = h ? h.start : '08:00';
    const end = h ? h.end : '17:00';
    return `
      <div class="sched-row ${h ? '' : 'is-off'}" data-dow="${dow}">
        <label><input type="checkbox" ${h ? 'checked' : ''} onchange="this.closest('.sched-row').classList.toggle('is-off', !this.checked)"> ${SCHED_DAY_NAMES[dow]}</label>
        <div class="sched-times">
          <select aria-label="${SCHED_DAY_NAMES[dow]} start">${schedTimeOptions(start)}</select>
          <span>to</span>
          <select aria-label="${SCHED_DAY_NAMES[dow]} end">${schedTimeOptions(end)}</select>
        </div>
        <div class="sched-off-text">Not working</div>
      </div>`;
  }).join('');
}

async function saveMySchedule(btn){
  const days = [];
  for(const row of document.querySelectorAll('#my-weekly-hours .sched-row')){
    if(!row.querySelector('input[type=checkbox]').checked) continue;
    const [s, e] = row.querySelectorAll('select');
    if(schedMinutes(e.value) <= schedMinutes(s.value)){
      showToast(`${SCHED_DAY_NAMES[Number(row.dataset.dow)]}: the end time must be later than the start time.`);
      return;
    }
    days.push({ day: Number(row.dataset.dow), start: s.value, end: e.value });
  }
  if(!setButtonLoading(btn, true, '⟳ Saving...')) return;
  try {
    const data = await postJSON('api/save_my_schedule.php', { days });
    showToast(data.message);
    await loadMySchedule();
  } catch(err){
    showToast(err.message);
  } finally {
    setButtonLoading(btn, false);
  }
}

function ownDayExtrasHTML(cal, info){
  let html = '';
  if(info.booked.length){
    html += '<ul class="cal-jobs">' + info.booked.map(b =>
      `<li><strong>${escapeHTML(sched12(b.time))}</strong> ${escapeHTML(b.resident || 'Resident')} · ${escapeHTML(b.service || '')} <span class="cal-job-status cal-job-${escapeHTML(b.status || '')}">${escapeHTML(capitalize(b.status || ''))}</span></li>`
    ).join('') + '</ul>';
  } else if(info.working){
    html += '<div class="cal-jobs-none">No jobs yet.</div>';
  }
  if(info.past || info.beyond) return html;
  if(info.off){
    html += `<div class="cal-off-reason">${info.off.reason ? 'Reason: ' + escapeHTML(info.off.reason) : ''}</div>
      <button type="button" class="btn btn-outline btn-sm cal-off-btn" data-off-action="remove">Remove day off</button>`;
  } else {
    html += `<div class="cal-off-form">
      <input type="text" maxlength="100" placeholder="Reason (optional, only you see it)" aria-label="Reason for the day off">
      <button type="button" class="btn btn-outline btn-sm" data-off-action="add">Mark as day off</button>
    </div>`;
  }
  return html;
}

function wireOwnDayExtras(cal, info){
  cal.el.querySelectorAll('[data-off-action]').forEach(btn => btn.addEventListener('click', async () => {
    const action = btn.dataset.offAction;
    const reason = cal.el.querySelector('.cal-off-form input')?.value || '';
    try {
      const data = await postJSON('api/update_day_off.php', { action, date: info.ds, reason });
      showToast(data.message);
      await loadMySchedule();
    } catch(err){
      showToast(err.message);
    }
  }));
}

function renderDaysOffList(sched){
  const box = document.getElementById('my-days-off');
  if(!box) return;
  const list = sched.days_off || [];
  if(!list.length){
    box.innerHTML = '<div class="sched-note">No days off yet. Tap a date on the calendar to mark it as a day off.</div>';
    return;
  }
  box.innerHTML = list.map(o => `
    <div class="offlist-item">
      <span>${escapeHTML(schedLongDate(o.date))}${o.reason ? ` · <em>${escapeHTML(o.reason)}</em>` : ''}</span>
      <button type="button" class="offlist-remove" data-date="${escapeHTML(o.date)}">Remove</button>
    </div>`).join('');
  box.querySelectorAll('.offlist-remove').forEach(btn => btn.addEventListener('click', async () => {
    try {
      const data = await postJSON('api/update_day_off.php', { action: 'remove', date: btn.dataset.date });
      showToast(data.message);
      await loadMySchedule();
    } catch(err){
      showToast(err.message);
    }
  }));
}
