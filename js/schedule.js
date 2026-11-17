/* ── REQUEST A SERVICE: CALENDAR + SCROLL-WHEEL TIME PICKER ───────────────
   The resident picks a date on a month calendar (today up to about 3 months
   ahead) and a time on three scroll wheels: hour, minutes (5-minute steps)
   and AM/PM.

   When the date is today, times that have already passed are grayed out
   (struck through) and can't be picked. Days the provider marked as a day
   off (My Services → My Schedule) are faded and crossed out on the
   calendar. The server checks both again (api/submit_request.php). */

const SCHED_DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SCHED_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WHEEL_ITEM = 36;                        // px height of one wheel row
const WHEEL_HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

function schedPad(n){ return String(n).padStart(2, '0'); }
function schedDateStr(y, m, d){ return `${y}-${schedPad(m + 1)}-${schedPad(d)}`; }
function schedToday(){ const t = new Date(); return schedDateStr(t.getFullYear(), t.getMonth(), t.getDate()); }
function schedMinutes(hhmm){ const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); }
function schedHHMM(min){ return `${schedPad(Math.floor(min / 60))}:${schedPad(min % 60)}`; }
function sched12(min){ const h = Math.floor(min / 60), m = min % 60; return `${h % 12 || 12}:${schedPad(m)} ${h >= 12 ? 'PM' : 'AM'}`; }
function schedLongDate(ds){
  const [y, m, d] = ds.split('-').map(Number);
  return `${SCHED_DOW[new Date(y, m - 1, d).getDay()]}, ${SCHED_MONTHS[m - 1].slice(0, 3)} ${d}`;
}

/* State of the open Request a Service window. */
const reqPicker = { data: null, providerKey: '', cal: null, date: '', time: null };

const SCHED_DAYS_AHEAD = 92;                   // same as SGPS_DAYS_AHEAD on the server
const SCHED_MINUTE_STEP = 5;

function loadRequestCalendar(providerId){
  document.getElementById('req-date').value = '';
  document.getElementById('req-time').value = '';
  const t = new Date();
  const until = new Date(t.getFullYear(), t.getMonth(), t.getDate() + SCHED_DAYS_AHEAD);
  reqPicker.data = { until: schedDateStr(until.getFullYear(), until.getMonth(), until.getDate()) };
  reqPicker.date = ''; reqPicker.time = null;
  reqPicker.providerKey = String(providerId);
  reqPicker.cal = { year: t.getFullYear(), month: t.getMonth() };
  reqPicker.daysOff = new Set();
  renderRequestCalendar();
  document.getElementById('req-wheel').innerHTML = '<div class="sched-note">Pick a date first, then scroll to choose a time.</div>';
  loadRequestDaysOff(providerId);
}

/* The provider's days off (dates only) are faded on the calendar. */
async function loadRequestDaysOff(providerId){
  const key = String(providerId);
  try {
    const res = await fetch(`api/get_days_off.php?provider_id=${encodeURIComponent(providerId)}`);
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success || reqPicker.providerKey !== key) return;
    reqPicker.daysOff = new Set((data.days_off || []).map(d => d.date));
    if(reqPicker.date && reqPicker.daysOff.has(reqPicker.date)){
      reqPicker.date = ''; reqPicker.time = null;
      document.getElementById('req-date').value = '';
      document.getElementById('req-time').value = '';
      document.getElementById('req-wheel').innerHTML = '<div class="sched-note">The provider is not available on that day. Please pick another date.</div>';
    }
    renderRequestCalendar();
  } catch(err){ /* the server still checks days off */ }
}

/* After a failed request, redraw so a time that has just passed is grayed out. */
function refreshRequestCalendar(){
  if(!reqPicker.data) return;
  const providerId = document.getElementById('req-provider-display')?.dataset.providerId;
  if(providerId) loadRequestDaysOff(providerId);
  renderRequestCalendar();
  if(reqPicker.date) renderTimeWheel(true);
}

/* ── Times ─────────────────────────────────────────────────────────── */
/* Is minute-of-day `t` blocked on date `ds`? Only times that have passed today are. */
function timeBlocked(ds, t){
  if(ds !== schedToday()) return '';
  const now = new Date();
  return t <= now.getHours() * 60 + now.getMinutes() ? 'passed' : '';
}

function dayHasFreeTime(ds){
  const step = SCHED_MINUTE_STEP;
  for(let t = 0; t < 1440; t += step) if(!timeBlocked(ds, t)) return true;
  return false;
}

/* The closest free time at or after `t` (or before, if none after). */
function nearestFreeTime(ds, t){
  const step = SCHED_MINUTE_STEP;
  t = Math.max(0, Math.min(1440 - step, Math.round(t / step) * step));
  for(let x = t; x < 1440; x += step) if(!timeBlocked(ds, x)) return x;
  for(let x = t - step; x >= 0; x -= step) if(!timeBlocked(ds, x)) return x;
  return null;
}

/* ── Calendar ──────────────────────────────────────────────────────── */
function renderRequestCalendar(){
  const box = document.getElementById('req-cal');
  const cal = reqPicker.cal;
  const today = schedToday();
  const until = reqPicker.data.until || today;
  const [ty, tm] = today.split('-').map(Number);
  const [uy, um] = until.split('-').map(Number);
  const cur = cal.year * 12 + cal.month;
  const min = ty * 12 + (tm - 1);
  const max = uy * 12 + (um - 1);

  const first = new Date(cal.year, cal.month, 1).getDay();
  const daysIn = new Date(cal.year, cal.month + 1, 0).getDate();
  let cells = SCHED_DOW.map(d => `<div class="cal-dow">${d.toUpperCase()}</div>`).join('');
  for(let i = 0; i < first; i++) cells += '<div></div>';
  for(let d = 1; d <= daysIn; d++){
    const ds = schedDateStr(cal.year, cal.month, d);
    const out = ds < today || ds > until;
    const off = !out && reqPicker.daysOff && reqPicker.daysOff.has(ds);
    const full = !out && !off && !dayHasFreeTime(ds);
    let cls = out || full ? 'past' : off ? 'past off' : '';
    if(ds === today) cls += ' today';
    if(ds === reqPicker.date) cls += ' sel';
    const label = out ? 'Not available' : off ? 'Provider’s day off' : full ? 'No free times left' : 'Available';
    cells += `<button type="button" class="cal-d ${cls}" data-date="${ds}" ${out || off || full ? 'disabled' : ''} title="${escapeHTML(label)}" aria-label="${escapeHTML(schedLongDate(ds) + ', ' + label)}">${d}</button>`;
  }

  box.innerHTML = `
    <div class="cal">
      <div class="cal-head">
        <strong>${SCHED_MONTHS[cal.month]} ${cal.year}</strong>
        <div class="cal-nav">
          <button type="button" data-nav="-1" aria-label="Previous month" ${cur <= min ? 'disabled' : ''}>‹</button>
          <button type="button" data-nav="1" aria-label="Next month" ${cur >= max ? 'disabled' : ''}>›</button>
        </div>
      </div>
      <div class="cal-grid">${cells}</div>
    </div>`;

  box.querySelectorAll('[data-nav]').forEach(btn => btn.addEventListener('click', () => {
    const idx = cur + Number(btn.dataset.nav);
    cal.year = Math.floor(idx / 12); cal.month = idx % 12;
    renderRequestCalendar();
  }));
  box.querySelectorAll('.cal-d[data-date]').forEach(btn => btn.addEventListener('click', () => selectRequestDate(btn.dataset.date)));
}

function selectRequestDate(ds){
  reqPicker.date = ds;
  document.getElementById('req-date').value = ds;
  renderRequestCalendar();
  renderTimeWheel(false);
}

/* ── Scroll wheel ──────────────────────────────────────────────────── */
function renderTimeWheel(keepTime){
  const box = document.getElementById('req-wheel');
  const ds = reqPicker.date;
  const step = SCHED_MINUTE_STEP;
  let start = keepTime && reqPicker.time !== null ? reqPicker.time : 9 * 60;
  if(ds === schedToday() && !keepTime){
    const now = new Date();
    start = now.getHours() * 60 + now.getMinutes() + step;
  }
  const t = nearestFreeTime(ds, start);
  if(t === null){
    reqPicker.time = null;
    document.getElementById('req-time').value = '';
    box.innerHTML = '<div class="sched-note">No free times left on this day. Please pick another date.</div>';
    return;
  }

  const col = (name, items) => `
    <div class="wheel-col" data-col="${name}" tabindex="0" role="listbox" aria-label="${name === 'h' ? 'Hour' : name === 'm' ? 'Minutes' : 'AM or PM'}">
      <div class="wheel-pad"></div>
      ${items.map(([v, label]) => `<div class="wheel-item" data-v="${v}" role="option">${label}</div>`).join('')}
      <div class="wheel-pad"></div>
    </div>`;
  const minutes = [];
  for(let m = 0; m < 60; m += step) minutes.push([m, schedPad(m)]);

  box.innerHTML = `
    <div class="time-wheel">
      <div class="time-wheel-top"><span>${escapeHTML(schedLongDate(ds))}${ds === schedToday() ? ' (today)' : ''} · scroll to choose a time</span><b id="req-wheel-value"></b></div>
      <div class="time-wheel-body">
        <div class="time-wheel-band"></div>
        ${col('h', WHEEL_HOURS.map(h => [h, String(h)]))}
        <div class="wheel-colon">:</div>
        ${col('m', minutes)}
        ${col('ap', [['AM', 'AM'], ['PM', 'PM']])}
      </div>
    </div>`;

  box.querySelectorAll('.wheel-col').forEach(colEl => {
    let timer = null;
    colEl.addEventListener('scroll', () => {
      clearTimeout(timer);
      timer = setTimeout(() => onWheelSettled(colEl), 140);
    }, { passive: true });
    colEl.addEventListener('click', e => {
      const item = e.target.closest('.wheel-item');
      if(!item || item.classList.contains('is-off')) return;
      scrollWheelTo(colEl, item, true);
    });
    colEl.addEventListener('keydown', e => {
      if(e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      const items = [...colEl.querySelectorAll('.wheel-item')];
      let i = Math.round(colEl.scrollTop / WHEEL_ITEM);
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      for(i += dir; i >= 0 && i < items.length; i += dir){
        if(!items[i].classList.contains('is-off')){ scrollWheelTo(colEl, items[i], true); break; }
      }
    });
  });

  setWheelTime(t, false);
}

function wheelParts(t){
  const h24 = Math.floor(t / 60);
  return { h: h24 % 12 || 12, m: t % 60, ap: h24 >= 12 ? 'PM' : 'AM' };
}
function partsToMinutes(h, m, ap){
  let h24 = Number(h) % 12;
  if(ap === 'PM') h24 += 12;
  return h24 * 60 + Number(m);
}

/* Moves all three wheels to time `t` and grays out what can't be picked. */
function setWheelTime(t, smooth){
  const box = document.getElementById('req-wheel');
  const ds = reqPicker.date;
  reqPicker.time = t;
  document.getElementById('req-time').value = schedHHMM(t);
  const value = document.getElementById('req-wheel-value');
  if(value) value.textContent = sched12(t);

  const p = wheelParts(t);
  const step = SCHED_MINUTE_STEP;
  const free = x => !timeBlocked(ds, x);
  const anyIn = (from, to) => { for(let x = from; x < to; x += step) if(free(x)) return true; return false; };

  box.querySelectorAll('[data-col="h"] .wheel-item').forEach(el => {
    const start = partsToMinutes(el.dataset.v, 0, p.ap);
    el.classList.toggle('is-off', !anyIn(start, start + 60));
  });
  box.querySelectorAll('[data-col="m"] .wheel-item').forEach(el => {
    el.classList.toggle('is-off', !free(partsToMinutes(p.h, el.dataset.v, p.ap)));
  });
  box.querySelectorAll('[data-col="ap"] .wheel-item').forEach(el => {
    el.classList.toggle('is-off', el.dataset.v === 'AM' ? !anyIn(0, 720) : !anyIn(720, 1440));
  });

  const pick = (col, v) => box.querySelector(`[data-col="${col}"] .wheel-item[data-v="${v}"]`);
  box.querySelectorAll('.wheel-item.is-picked').forEach(el => el.classList.remove('is-picked'));
  for(const [col, v] of [['h', p.h], ['m', p.m], ['ap', p.ap]]){
    const el = pick(col, v);
    if(!el) continue;
    el.classList.add('is-picked');
    const colEl = el.closest('.wheel-col');
    colEl.dataset.settling = '1';
    colEl.scrollTo({ top: el.offsetTop - WHEEL_ITEM * 2, behavior: smooth ? 'smooth' : 'auto' });
    setTimeout(() => { delete colEl.dataset.settling; }, smooth ? 450 : 60);
  }
}

function scrollWheelTo(colEl, item, smooth){
  colEl.scrollTo({ top: item.offsetTop - WHEEL_ITEM * 2, behavior: smooth ? 'smooth' : 'auto' });
}

/* A wheel stopped: read all three wheels and snap to the nearest free time. */
function onWheelSettled(colEl){
  if(colEl.dataset.settling) return;
  const box = document.getElementById('req-wheel');
  const read = col => {
    const c = box.querySelector(`[data-col="${col}"]`);
    const items = c.querySelectorAll('.wheel-item');
    const i = Math.max(0, Math.min(items.length - 1, Math.round(c.scrollTop / WHEEL_ITEM)));
    return items[i].dataset.v;
  };
  const wanted = partsToMinutes(read('h'), read('m'), read('ap'));
  const t = nearestFreeTime(reqPicker.date, wanted);
  if(t === null) return;
  if(t === reqPicker.time && t === wanted) return;
  setWheelTime(t, true);
}

/* ── PROVIDER: My Services → My Schedule ─────────────────────────────
   A month calendar of the provider's upcoming jobs (pending or confirmed
   requests) and days off. Tapping a date shows that day's jobs and lets
   the provider mark it as a day off (with an optional private reason) or
   remove the day off. */
const mySched = { data: null, year: 0, month: 0, selected: '' };

async function loadMySchedule(){
  const calBox = document.getElementById('my-schedule-cal');
  if(!calBox) return;
  if(!mySched.data) calBox.innerHTML = '<div class="sched-note">Loading…</div>';
  try {
    const res = await fetch('api/get_my_schedule.php');
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success) throw new Error(data.error || 'Unable to load your schedule.');
    mySched.data = data;
    if(!mySched.year){ const t = new Date(); mySched.year = t.getFullYear(); mySched.month = t.getMonth(); }
    renderMyScheduleCalendar();
    renderDaysOffList();
  } catch(err){
    calBox.innerHTML = `<div class="sched-note">${escapeHTML(err.message)}</div>`;
  }
}

function renderMyScheduleCalendar(){
  const box = document.getElementById('my-schedule-cal');
  const data = mySched.data;
  const today = data.today || schedToday();
  const until = data.until || today;
  const [ty, tm] = today.split('-').map(Number);
  const [uy, um] = until.split('-').map(Number);
  const cur = mySched.year * 12 + mySched.month;
  const min = ty * 12 + (tm - 1);
  const max = uy * 12 + (um - 1);
  const offSet = new Set((data.days_off || []).map(o => o.date));
  const jobsOn = ds => (data.jobs || []).filter(j => j.date === ds);

  const first = new Date(mySched.year, mySched.month, 1).getDay();
  const daysIn = new Date(mySched.year, mySched.month + 1, 0).getDate();
  let cells = SCHED_DOW.map(d => `<div class="cal-dow">${d.toUpperCase()}</div>`).join('');
  for(let i = 0; i < first; i++) cells += '<div></div>';
  for(let d = 1; d <= daysIn; d++){
    const ds = schedDateStr(mySched.year, mySched.month, d);
    const out = ds < today || ds > until;
    const off = offSet.has(ds);
    const jobs = jobsOn(ds).length;
    let cls = out ? 'past' : off ? 'off' : jobs ? 'booked' : '';
    if(ds === today) cls += ' today';
    if(ds === mySched.selected) cls += ' sel';
    const label = out ? '' : off ? 'Day off' : jobs ? `${jobs} job${jobs === 1 ? '' : 's'}` : 'No jobs';
    cells += `<button type="button" class="cal-d ${cls}" data-date="${ds}" ${out ? 'disabled' : ''} title="${escapeHTML(label)}" aria-label="${escapeHTML(schedLongDate(ds) + (label ? ', ' + label : ''))}">${d}${jobs && !off && !out ? '<span class="cal-dot"></span>' : ''}</button>`;
  }

  box.innerHTML = `
    <div class="cal">
      <div class="cal-head">
        <strong>${SCHED_MONTHS[mySched.month]} ${mySched.year}</strong>
        <div class="cal-nav">
          <button type="button" data-nav="-1" aria-label="Previous month" ${cur <= min ? 'disabled' : ''}>‹</button>
          <button type="button" data-nav="1" aria-label="Next month" ${cur >= max ? 'disabled' : ''}>›</button>
        </div>
      </div>
      <div class="cal-grid">${cells}</div>
      <div class="cal-legend">
        <span><i class="lg-booked"></i>Has jobs</span>
        <span><i class="lg-off"></i>Day off</span>
      </div>
      <div class="cal-day-info" ${mySched.selected ? '' : 'hidden'}></div>
    </div>`;

  box.querySelectorAll('[data-nav]').forEach(btn => btn.addEventListener('click', () => {
    const idx = cur + Number(btn.dataset.nav);
    mySched.year = Math.floor(idx / 12); mySched.month = idx % 12;
    renderMyScheduleCalendar();
  }));
  box.querySelectorAll('.cal-d[data-date]').forEach(btn => btn.addEventListener('click', () => {
    mySched.selected = btn.dataset.date;
    renderMyScheduleCalendar();
  }));
  if(mySched.selected) renderMyDayInfo(offSet, jobsOn(mySched.selected));
}

function renderMyDayInfo(offSet, jobs){
  const box = document.querySelector('#my-schedule-cal .cal-day-info');
  const ds = mySched.selected;
  if(!box || !ds) return;
  const off = (mySched.data.days_off || []).find(o => o.date === ds);
  let html = `<strong>${escapeHTML(schedLongDate(ds))}</strong>${off ? ' · <span class="cal-off-label">Day off</span>' : ''}`;
  if(jobs.length){
    html += '<ul class="cal-jobs">' + jobs.map(j =>
      `<li><strong>${j.time ? escapeHTML(sched12(schedMinutes(j.time))) : 'No time'}</strong> ${escapeHTML(j.resident || 'Resident')} · ${escapeHTML(j.service || '')} <span class="cal-job-status cal-job-${escapeHTML(j.status || '')}">${escapeHTML(capitalize(j.status || ''))}</span></li>`
    ).join('') + '</ul>';
  } else {
    html += '<div class="cal-jobs-none">No jobs on this day.</div>';
  }
  if(off){
    html += `${off.reason ? `<div class="cal-off-reason">Reason: ${escapeHTML(off.reason)}</div>` : ''}
      <button type="button" class="btn btn-outline btn-sm cal-off-btn" data-off-action="remove">Remove day off</button>`;
  } else {
    html += `<div class="cal-off-form">
      <input type="text" maxlength="100" placeholder="Reason (optional, only you see it)" aria-label="Reason for the day off">
      <button type="button" class="btn btn-outline btn-sm" data-off-action="add">Mark as day off</button>
    </div>`;
    if(jobs.length) html += '<div class="cal-off-warn">You have jobs on this day. Marking it as a day off does not cancel them; confirm or cancel them in Incoming Requests.</div>';
  }
  box.innerHTML = html;
  box.hidden = false;
  box.querySelectorAll('[data-off-action]').forEach(btn => btn.addEventListener('click', () => {
    updateDayOff(btn.dataset.offAction, ds, box.querySelector('.cal-off-form input')?.value || '', btn);
  }));
}

async function updateDayOff(action, date, reason, btn){
  if(!setButtonLoading(btn, true, '⟳ Saving...')) return;
  try {
    const data = await postJSON('api/update_day_off.php', { action, date, reason });
    showToast(data.message);
    await loadMySchedule();
  } catch(err){
    showToast(err.message);
  } finally {
    setButtonLoading(btn, false);
  }
}

function renderDaysOffList(){
  const box = document.getElementById('my-days-off');
  if(!box) return;
  const list = mySched.data.days_off || [];
  if(!list.length){
    box.innerHTML = '<div class="sched-note">No days off yet. Tap a date on the calendar to mark it as a day off.</div>';
    return;
  }
  box.innerHTML = list.map(o => `
    <div class="offlist-item">
      <span>${escapeHTML(schedLongDate(o.date))}${o.reason ? ` · <em>${escapeHTML(o.reason)}</em>` : ''}</span>
      <button type="button" class="offlist-remove" data-date="${escapeHTML(o.date)}">Remove</button>
    </div>`).join('');
  box.querySelectorAll('.offlist-remove').forEach(btn => btn.addEventListener('click', () => updateDayOff('remove', btn.dataset.date, '', btn)));
}
