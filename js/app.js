/*
  SGPS — Core application
  Session and login, CSRF-aware fetch, navigation, dashboard, services,
  professionals, businesses, messages, notices, profile, requests, ratings,
  notifications, toasts, and modals. Loaded last.
*/

let currentUser=null;
let selectedStar=0;
let activeThread=null;
let clockTimer=null;
let notificationTimer=null;
let messageTimer=null;
let notificationCache=[];
let csrfToken='';
let rateableRequests=[];
let adminLotsCache=[];

const UI_MESSAGES = {
  network: 'Unable to reach the server. Please try again.',
  load: 'Unable to load data. Please try again.',
  generic: 'Something went wrong. Please try again.'
};

function setCsrfToken(token){
  csrfToken = typeof token === 'string' ? token : '';
}

function resolveActionButton(button){
  if(button instanceof HTMLButtonElement) return button;
  return document.activeElement instanceof HTMLButtonElement
    ? document.activeElement
    : null;
}

function setButtonLoading(button, loading, loadingText='⟳ Working...'){
  if(!(button instanceof HTMLButtonElement)) return true;

  if(loading){
    if(button.dataset.loading === 'true') return false;
    button.dataset.loading = 'true';
    button.dataset.originalHtml = button.innerHTML;
    button.disabled = true;
    button.classList.add('is-loading');
    button.textContent = loadingText;
    return true;
  }

  button.disabled = false;
  button.classList.remove('is-loading');
  if(button.dataset.originalHtml !== undefined){
    button.innerHTML = button.dataset.originalHtml;
  }
  delete button.dataset.originalHtml;
  delete button.dataset.loading;
  return true;
}

function stripAddressPrefix(value, label){
  return String(value ?? '')
    .trim()
    .replace(new RegExp('^' + label + '\\s*', 'i'), '')
    .replace(/^#\s*/, '')
    .trim();
}


function formatBlockLot(block, lot){
  const cleanBlock = stripAddressPrefix(block, 'Block');
  const cleanLot = stripAddressPrefix(lot, 'Lot');
  return `Block ${cleanBlock || '—'} Lot ${cleanLot || '—'}`;
}

/* ── EMPTY STATES ────────────────────────────────────────────────────────
   One friendly look for "nothing here yet": icon, title, a helpful line,
   and an optional button. emptyRowHTML() wraps it for tables. */
function emptyStateHTML({icon: iconName='inbox', title='', text='', action=null, compact=false} = {}){
  const btn = action
    ? `<button type="button" class="btn ${action.primary === false ? 'btn-outline' : 'btn-primary'} btn-sm" onclick="${action.onclick}">${escapeHTML(action.label)}</button>`
    : '';
  return `<div class="empty-state${compact ? ' empty-state-compact' : ''}">
    <div class="empty-state-icon">${icon(iconName)}</div>
    ${title ? `<div class="empty-state-title">${escapeHTML(title)}</div>` : ''}
    ${text ? `<div class="empty-state-text">${escapeHTML(text)}</div>` : ''}
    ${btn}
  </div>`;
}

function emptyRowHTML(colspan, options){
  return `<tr class="empty-row"><td colspan="${colspan}" data-label="">${emptyStateHTML(Object.assign({compact: true}, options))}</td></tr>`;
}

/* ── Categories (managed by the HOA in Admin > Categories) ──
   Filters list every category residents may find listings under (offered,
   or hidden but still used by a live listing). Forms list only offered
   ones, plus the value already chosen so an edit never loses it. */
let sgpsCategories = {service: [], business: []};

async function loadCategories(){
  try {
    const res = await fetch('api/get_categories.php');
    const data = await res.json().catch(() => ({}));
    if(res.ok && data.success && data.categories){
      sgpsCategories = {
        service: Array.isArray(data.categories.service) ? data.categories.service : [],
        business: Array.isArray(data.categories.business) ? data.categories.business : []
      };
    }
  } catch(err){ /* keep the last list */ }
  fillCategorySelects();
  return sgpsCategories;
}

function fillCategorySelect(selectId, names, firstLabel){
  const select = document.getElementById(selectId);
  if(!select) return;
  const current = select.value;
  select.innerHTML = '';
  select.add(new Option(firstLabel, ''));
  names.forEach(name => select.add(new Option(name, name)));
  if(current && !names.includes(current)) select.add(new Option(current, current));
  select.value = current;
}

function fillCategorySelects(){
  const offered = type => sgpsCategories[type].filter(c => c.active).map(c => c.name);
  const findable = type => sgpsCategories[type].filter(c => c.active || c.approved > 0).map(c => c.name);
  fillCategorySelect('service-cat', findable('service'), 'All Categories');
  fillCategorySelect('business-category', findable('business'), 'All Categories');
  fillCategorySelect('svc-cat', offered('service'), 'Select category...');
  fillCategorySelect('ls-cat', offered('service'), 'Select category...');
  fillCategorySelect('biz-category', offered('business'), 'Select category...');
}

/* Icon and colour for each business category (Internal Businesses cards). */
function businessCategoryStyle(category){
  const styles = {
    'Sari-Sari Store':        {key:'sari',    icon:'shopping-bag'},
    'Food & Dining':          {key:'food',    icon:'coffee'},
    'Groceries':              {key:'grocery', icon:'shopping-cart'},
    'Laundry':                {key:'laundry', icon:'wind'},
    'Water Refilling':        {key:'water',   icon:'droplet'},
    'Repair':                 {key:'repair',  icon:'tool'},
    'Beauty / Personal Care': {key:'beauty',  icon:'scissors'}
  };
  return styles[String(category || '').trim()] || {key:'other', icon:'briefcase'};
}

/* "HOA Office" for admins, "Block x Lot y" for everyone else, with an icon. */
function profileLocationHTML(isAdmin){
  return isAdmin
    ? icon('home') + ' HOA Office'
    : icon('map-pin') + ' ' + escapeHTML(formatBlockLot(currentUser.block, currentUser.lot));
}

/* "Oct 24 · 9:00 AM" for a request's preferred date and time.
   Older requests have no time and show the date only. */
function formatSchedule(date, time, withYear=false){
  if(!date) return '—';
  const dateText = formatDate(date, withYear ? {month:'short',day:'numeric',year:'numeric'} : {month:'short',day:'numeric'});
  const match = String(time || '').match(/^(\d{1,2}):(\d{2})/);
  if(!match) return dateText;
  let hour = Number(match[1]);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  hour = hour % 12 || 12;
  return `${dateText} · ${hour}:${match[2]} ${suffix}`;
}

function notificationIcon(type){
  const icons = {
    account: 'check',
    service: 'search',
    business: 'shopping-bag',
    request: 'clipboard',
    message: 'message-square',
    notice: 'file-text',
    rating: 'star'
  };

  return icon(icons[type] || 'info');
}

function formatNotificationTime(value){
  if(!value) return '';

  const parsed = new Date(String(value).replace(' ', 'T'));
  if(Number.isNaN(parsed.getTime())) return '';

  const diffMs = Date.now() - parsed.getTime();
  const diffMinutes = Math.max(0, Math.floor(diffMs / 60000));

  if(diffMinutes < 1) return 'Just now';
  if(diffMinutes < 60) return `${diffMinutes}m ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if(diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if(diffDays === 1) return 'Yesterday';
  if(diffDays < 7) return `${diffDays}d ago`;

  return parsed.toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: parsed.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined
  });
}

function updateAdminNotificationBadge(){
  const badge = document.getElementById('admin-badge');
  if(!badge) return;

  const unreadAdminCount = currentUser?.isAdmin
    ? notificationCache.filter(notification => {
        const isRead =
          notification?.is_read === true ||
          Number(notification?.is_read) === 1;

        return (
          !isRead &&
          String(notification?.target_page || '').trim() === 'admin'
        );
      }).length
    : 0;

  badge.textContent = unreadAdminCount > 99 ? '99+' : String(unreadAdminCount);
  badge.style.display = unreadAdminCount > 0 ? 'inline-block' : 'none';
}

function setAdminTabBadge(type, count){
  const badge = document.getElementById(`admin-tab-badge-${type}`);
  if(!badge) return;

  const value = Math.max(0, Number(count) || 0);
  badge.textContent = value > 99 ? '99+' : String(value);
  badge.style.display = value > 0 ? 'inline-flex' : 'none';
  if(typeof updateAdminApprovalCount === 'function') updateAdminApprovalCount(type, value);
}

async function refreshAdminTabBadges(){
  if(!currentUser?.isAdmin) return;

  const tasks = [
    (async () => {
      try {
        const res = await fetch('api/get_admin_businesses.php');
        const data = await res.json().catch(() => ({}));
        if(res.ok && data.success){
          const pending = (data.businesses || [])
            .filter(item => item.status === 'pending').length;
          setAdminTabBadge('businesses', pending);
        }
      } catch(err){}
    })(),

    (async () => {
      try {
        const res = await fetch('api/get_pending_users.php');
        const data = await res.json().catch(() => ({}));
        if(res.ok && data.success){
          setAdminTabBadge('registrations', (data.users || []).length);
        }
      } catch(err){}
    })(),

    (async () => {
      try {
        const res = await fetch('api/get_requests.php?view=admin');
        const data = await res.json().catch(() => ({}));
        if(res.ok && data.success){
          const pending = (data.requests || [])
            .filter(item => item.status === 'pending').length;
          setAdminTabBadge('requests', pending);
        }
      } catch(err){}
    })()
  ];

  await Promise.allSettled(tasks);
}

function resetMessagesUI(){
  activeThread = null;

  const list = document.getElementById('inbox-list');
  const badge = document.getElementById('msg-badge');
  const title = document.getElementById('chat-title');
  const box = document.getElementById('chat-messages');
  const input = document.getElementById('chat-input');
  const sendButton = document.getElementById('chat-send-btn');

  if(list) list.innerHTML = '';

  if(badge){
    badge.textContent = '';
    badge.style.display = 'none';
  }

  if(title) title.textContent = 'Select a conversation';

  if(box){
    box.innerHTML = `
      <div class="chat-empty">
        <div class="chat-empty-icon">${icon('message-square')}</div>
        <strong>No conversation selected</strong>
        <span>Select a conversation from your inbox to view messages.</span>
      </div>`;
  }

  if(input){
    input.value = '';
    input.disabled = true;
  }

  if(sendButton){
    if(sendButton.dataset.loading === 'true') setButtonLoading(sendButton, false);
    sendButton.disabled = true;
  }
}

/* ── Smart polling ──────────────────────────────────────────────────
   A tiny "anything new?" check (api/check_messages.php) instead of reloading
   everything. Every 5 seconds while a conversation is open and on screen,
   every 30 seconds otherwise, paused while the tab is hidden. The inbox and
   open chat are fetched only when the check shows something changed. */
const MESSAGE_POLL_CHAT_MS = 5000;
const MESSAGE_POLL_IDLE_MS = 30000;
let messageLastSeen = {last_id: null, unread: null};

function stopMessagePolling(){
  if(messageTimer){
    clearTimeout(messageTimer);
    messageTimer = null;
  }
}

function messagesChatOpen(){
  return !!activeThread && !!document.getElementById('page-messages')?.classList.contains('active');
}

function setMessageBadge(unread){
  setDashSummary('unread', unread || 0);
  const badge = document.getElementById('msg-badge');
  if(!badge) return;
  badge.textContent = unread ? String(unread > 99 ? '99+' : unread) : '';
  badge.style.display = unread ? '' : 'none';
}

async function checkMessagesNow(){
  if(!currentUser || document.hidden) return;
  try {
    const res = await fetch('api/check_messages.php');
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success) return;
    const changed = data.last_id !== messageLastSeen.last_id || data.unread !== messageLastSeen.unread;
    const first = messageLastSeen.last_id === null;
    messageLastSeen = {last_id: data.last_id, unread: data.unread};
    setMessageBadge(data.unread);
    if(!changed || first) return;
    if(document.getElementById('page-messages')?.classList.contains('active')){
      renderInbox({showLoading:false});
      if(activeThread) appendNewMessages();
    }
  } catch(err){ /* offline for a moment: try again next time */ }
}

function scheduleMessagePoll(){
  stopMessagePolling();
  messageTimer = setTimeout(async () => {
    await checkMessagesNow();
    if(currentUser) scheduleMessagePoll();
  }, messagesChatOpen() ? MESSAGE_POLL_CHAT_MS : MESSAGE_POLL_IDLE_MS);
}

function startMessagePolling(){
  messageLastSeen = {last_id: null, unread: null};
  checkMessagesNow();
  scheduleMessagePoll();
}

/* switch to the fast rhythm right away when a chat opens or the tab comes back */
document.addEventListener('visibilitychange', () => {
  if(!document.hidden && currentUser){ checkMessagesNow(); scheduleMessagePoll(); }
});

function updateNotificationBadge(count){
  const badge = document.getElementById('notification-badge');
  const summary = document.getElementById('notification-summary');
  const markAll = document.getElementById('notification-mark-all');

  updateAdminNotificationBadge();

  if(!badge || !summary || !markAll) return;

  const unread = Math.max(0, Number(count) || 0);

  if(unread > 0){
    badge.style.display = 'inline-flex';
    badge.textContent = unread > 99 ? '99+' : String(unread);
    summary.textContent = `${unread} unread notification${unread === 1 ? '' : 's'}`;
    markAll.disabled = false;
  } else {
    badge.style.display = 'none';
    badge.textContent = '0';
    summary.textContent = "You're all caught up.";
    markAll.disabled = true;
  }
}

function renderNotifications(){
  const list = document.getElementById('notification-list');
  if(!list) return;

  if(notificationCache.length === 0){
    list.innerHTML = emptyStateHTML({icon:'bell', title:"You're all caught up", text:'Updates on your requests, listings, messages and notices will show here.', compact:true});
    return;
  }

  list.innerHTML = notificationCache.map(n => {
    const unreadClass = n.is_read ? '' : ' unread';
    const type = String(n.type || 'info').replace(/[^a-z0-9_-]/gi, '');
    const title = escapeHTML(n.title || 'Notification');
    const message = escapeHTML(n.message || '');
    const time = escapeHTML(formatNotificationTime(n.created_at));
    const id = Number(n.id) || 0;

    return `
      <button
        type="button"
        class="notification-item${unreadClass}"
        data-skip-loading="true"
        onclick="openNotification(${id})"
      >
        <span class="notification-type notification-type-${type}" aria-hidden="true">${notificationIcon(type)}</span>
        <span class="notification-copy">
          <span class="notification-item-topline">
            <strong>${title}</strong>
            <span class="notification-time">${time}</span>
          </span>
          <span class="notification-message">${message}</span>
        </span>
        ${n.is_read ? '' : '<span class="notification-unread-dot" aria-label="Unread"></span>'}
      </button>`;
  }).join('');
}

async function loadNotifications({silent = true} = {}){
  if(!currentUser) return;

  try {
    const res = await fetch('api/get_notifications.php');
    const data = await res.json().catch(() => ({}));

    if(!res.ok || !data.success){
      if(!silent) showToast(data.error || 'Unable to load notifications.');
      return;
    }

    notificationCache = Array.isArray(data.notifications)
      ? data.notifications
      : [];

    updateNotificationBadge(data.unread_count || 0);
    renderNotifications();
  } catch(err){
    if(!silent) showToast(UI_MESSAGES.network);
  }
}

async function toggleNotificationPanel(){
  const panel = document.getElementById('notification-panel');
  const bell = document.getElementById('notification-bell');
  if(!panel || !bell) return;

  const willOpen = panel.style.display === 'none' || panel.style.display === '';

  if(willOpen){
    panel.style.display = 'block';
    bell.setAttribute('aria-expanded', 'true');
    await loadNotifications({silent:false});
  } else {
    closeNotificationPanel();
  }
}

function closeNotificationPanel(){
  const panel = document.getElementById('notification-panel');
  const bell = document.getElementById('notification-bell');

  if(panel) panel.style.display = 'none';
  if(bell) bell.setAttribute('aria-expanded', 'false');
}

async function markNotificationRead(id){
  const notificationId = Number(id) || 0;
  if(!notificationId) return;

  try {
    const res = await fetch('api/mark_notification_read.php', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({id: notificationId})
    });

    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success) return;

    notificationCache = notificationCache.map(n =>
      Number(n.id) === notificationId
        ? {...n, is_read:true}
        : n
    );

    updateNotificationBadge(data.unread_count || 0);
    renderNotifications();
  } catch(err){
    /* Reading a notification should never block navigation. */
  }
}

async function openNotification(id){
  const notificationId = Number(id) || 0;
  const notification = notificationCache.find(n => Number(n.id) === notificationId);

  if(!notification) return;

  if(!notification.is_read){
    await markNotificationRead(notificationId);
  }

  closeNotificationPanel();

  const target = String(notification.target_page || '').trim();

  /* Notifications with no page to open (e.g. "Review Hidden") show their full text. */
  if(!target){
    document.getElementById('notification-detail-title').textContent = notification.title || 'Notification';
    document.getElementById('notification-detail-time').textContent = formatNotificationTime(notification.created_at);
    document.getElementById('notification-detail-message').textContent = notification.message || '';
    openModal('notification-detail-modal');
    return;
  }
  const allowedTargets = [
    'dashboard',
    'services',
    'professionals',
    'businesses',
    'messages',
    'notices',
    'profile',
    'myservices',
    'admin',
    'analytics',
    'map'
  ];

  if(target && allowedTargets.includes(target)){
    showPage(target);

    if(target === 'messages') renderInbox();
    if(target === 'notices') renderNotices('all');
  }
}

async function markAllNotificationsRead(){
  if(!currentUser) return;

  try {
    const res = await fetch('api/mark_notification_read.php', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({all:true})
    });

    const data = await res.json().catch(() => ({}));

    if(!res.ok || !data.success){
      showToast(data.error || 'Unable to update notifications.');
      return;
    }

    notificationCache = notificationCache.map(n => ({...n, is_read:true}));
    updateNotificationBadge(0);
    renderNotifications();
  } catch(err){
    showToast(UI_MESSAGES.network);
  }
}

function startNotificationPolling(){
  if(notificationTimer){
    clearInterval(notificationTimer);
  }

  notificationTimer = setInterval(() => {
    if(currentUser && !document.hidden){
      loadNotifications({silent:true});
    }
  }, 30000);
}

function getRequestTransitions(status){
  const transitions = {
    pending: ['confirmed', 'cancelled'],
    confirmed: ['done', 'cancelled'],
    done: [],
    cancelled: []
  };
  return transitions[status] || [];
}

function requestStatusBadgeClass(status){
  return `badge-status-${['pending','confirmed','done','cancelled'].includes(status) ? status : 'pending'}`;
}

const INFINITYFREE_SECURITY_RELOAD_KEY =
  'sgps_infinityfree_security_reload_at';

function isInfinityFreeSecurityChallengeHTML(html){
  const source = String(html || '');

  return (
    source.includes('/aes.js') &&
    source.includes('__test') &&
    (
      source.includes('slowAES') ||
      source.includes('location.href')
    )
  );
}

function makeHostingSecurityResponse(message){
  return new Response(
    JSON.stringify({
      success: false,
      error: message,
      hosting_security_check: true
    }),
    {
      status: 503,
      statusText: 'Hosting Security Check',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      }
    }
  );
}

function handleInfinityFreeSecurityChallenge(target){
  const now = Date.now();

  let lastReload = 0;

  try {
    lastReload =
      Number(
        sessionStorage.getItem(
          INFINITYFREE_SECURITY_RELOAD_KEY
        )
      ) || 0;
  } catch(err){
    /* sessionStorage may be unavailable in some browser modes. */
  }

  const mayReload =
    !lastReload ||
    (now - lastReload) > 15000;

  if(mayReload){

    try {
      sessionStorage.setItem(
        INFINITYFREE_SECURITY_RELOAD_KEY,
        String(now)
      );
    } catch(err){}

    console.warn(
      'InfinityFree browser security check detected for:',
      target
    );

    setTimeout(() => {
      window.location.reload();
    }, 700);

    return makeHostingSecurityResponse(
      'Hosting security check expired. Refreshing the page automatically...'
    );
  }

  return makeHostingSecurityResponse(
    'Hosting security check is still active. Please refresh the page once and try again.'
  );
}

const sgpsNativeFetch = window.fetch.bind(window);
window.fetch = async (input, init={}) => {
  const target = typeof input === 'string' ? input : (input?.url || '');
  const method = String(init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const isApiMutation = target.startsWith('api/') && !['GET','HEAD','OPTIONS'].includes(method);

  if(isApiMutation && csrfToken){
    const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
    headers.set('X-CSRF-Token', csrfToken);
    init = {...init, headers};
  }

  /*
    Every button-triggered API mutation receives a loading state automatically.
    Functions with a custom loading label (for example Submit Review) can call
    setButtonLoading first; the fetch wrapper will then leave that state alone.
  */
  const activeButton = isApiMutation ? resolveActionButton() : null;
  const autoButtonLoading =
    activeButton &&
    activeButton.dataset.skipLoading !== 'true' &&
    activeButton.dataset.loading !== 'true'
      ? setButtonLoading(
          activeButton,
          true,
          activeButton.dataset.loadingText || '⟳ Working...'
        )
      : false;

  let response;
  try {
    response = await sgpsNativeFetch(input, init);
  } finally {
    if(autoButtonLoading){
      setButtonLoading(activeButton, false);
    }
  }

  /*
    InfinityFree free hosting may occasionally return its HTML/AES browser
    verification page to a background API request instead of the JSON that
    SGPS expects. Detect that response before any caller tries res.json().
    A full-page reload lets the browser complete InfinityFree's cookie check.
  */
  if(target.startsWith('api/')){
    const contentType =
      String(
        response.headers.get('content-type') || ''
      ).toLowerCase();

    if(contentType.includes('text/html')){
      const responseText =
        await response
          .clone()
          .text()
          .catch(() => '');

      if(
        isInfinityFreeSecurityChallengeHTML(
          responseText
        )
      ){
        return handleInfinityFreeSecurityChallenge(
          target
        );
      }
    } else if(
      contentType.includes('application/json')
    ){
      /*
        A successful JSON response means the browser security check is no
        longer blocking API calls, so a previous reload marker can be cleared.
      */
      try {
        const lastReload =
          Number(
            sessionStorage.getItem(
              INFINITYFREE_SECURITY_RELOAD_KEY
            )
          ) || 0;

        if(
          lastReload &&
          (Date.now() - lastReload) > 2000
        ){
          sessionStorage.removeItem(
            INFINITYFREE_SECURITY_RELOAD_KEY
          );
        }
      } catch(err){}
    }
  }

  if(response.status === 401 && currentUser && target.startsWith('api/')){
    currentUser = null;
    setCsrfToken('');
    stopMessagePolling();
    resetMessagesUI();
    if(clockTimer){
      clearInterval(clockTimer);
      clockTimer = null;
    }

    if(notificationTimer){
      clearInterval(notificationTimer);
      notificationTimer = null;
    }
    notificationCache = [];
    updateNotificationBadge(0);
    closeNotificationPanel();

    document.getElementById('app').style.display = 'none';
    document.getElementById('login-screen').style.display = 'flex';
    document.getElementById('admin-nav').style.display = 'none';
    document.getElementById('provider-nav').style.display = 'none';
    document.getElementById('add-notice-btn').style.display = 'none';
    document.getElementById('login-error').style.display = 'block';
    document.getElementById('login-error').textContent = 'Your session has expired. Please sign in again.';
    switchAuthTab('login');
  }

  if(response.status === 419 && currentUser && target.startsWith('api/')){
    showToast('Your security token expired. Refresh the page and try again.');
  }

  return response;
};


// ── LOGIN ────────────────────────────────────────────────────────────────
function toggleLoginPassword(btn){

  const pass =
    document.getElementById('login-pass');

  if(pass.type === 'password'){
    pass.type = 'text';
    btn.textContent = 'Hide';
  } else {
    pass.type = 'password';
    btn.textContent = 'Show';
  }
}

function togglePasswordField(inputId, btn){

  const input =
    document.getElementById(inputId);

  if(!input) return;

  if(input.type === 'password'){
    input.type = 'text';
    btn.textContent = 'Hide';
  } else {
    input.type = 'password';
    btn.textContent = 'Show';
  }

}

function setCurrentUser(user){

  stopMessagePolling();
  resetMessagesUI();

  currentUser = {
    name: user.full_name,
    email: user.email,
    contact: user.contact_number || '',

    role:
      user.role === 'admin'
        ? 'HOA Administrator'
        : user.role === 'provider'
        ? 'Service Provider'
        : 'Resident',

    dbRole: user.role,

    initials:
      user.full_name
        .split(' ')
        .map(n => n[0])
        .join('')
        .toUpperCase(),

    block: user.block || '',
    lot: user.lot || '',

    isAdmin:
      user.role === 'admin',

    id:
      Number(user.id)
  };

}

function initGoogleSignIn(){

  if(
    !window.google ||
    !google.accounts ||
    !google.accounts.id
  ){
    return;
  }


  const container =
    document.getElementById(
      'google-signin-button'
    );


  if(!container){
    return;
  }


  google.accounts.id.initialize({

    client_id:
      '1082416777304-0gmq4oqua1eou304of8oul7d8gs73ltr.apps.googleusercontent.com',

    callback:
      handleGoogleCredential,

    ux_mode: 'popup',

    use_fedcm_for_button: true

  });


  container.innerHTML = '';


  const width =
    Math.min(
      324,
      Math.max(
        200,
        container.clientWidth
      )
    );


  google.accounts.id.renderButton(

    container,

    {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'rectangular',
      logo_alignment: 'left',
      width: width
    }

  );

}


async function handleGoogleCredential(response){

  if(
    !response ||
    !response.credential
  ){

    console.error(
      'No Google credential received.'
    );

    showToast(
      'Google sign-in failed.'
    );

    return;
  }


  try {

    const res =
      await fetch(
        'api/google_login.php',
        {
          method:'POST',

          headers:{
            'Content-Type':
              'application/json'
          },

          body:JSON.stringify({
            credential:
              response.credential
          })
        }
      );


    const data =
      await res
        .json()
        .catch(() => ({}));

    if(
      !res.ok ||
      !data.success
    ){

      showToast(
        data.error ||
        'Google sign-in failed.'
      );

      return;
    }


    /* ==========================
       ALREADY LINKED
    ========================== */

    if(data.action === 'login'){

      setCsrfToken(data.csrf_token || '');
      setCurrentUser(
        data.user
      );


      document
        .getElementById(
          'login-screen'
        )
        .style.display = 'none';


      document
        .getElementById(
          'app'
        )
        .style.display = 'block';


      initApp();

      return;
    }


    /* ==========================
       EXISTING LOCAL ACCOUNT
    ========================== */

    if(
      data.action ===
      'link_required'
    ){

      const emailEl =
        document.getElementById(
          'google-link-email'
        );


      const passwordEl =
        document.getElementById(
          'google-link-password'
        );


      const errorEl =
        document.getElementById(
          'google-link-error'
        );


      if(
        !emailEl ||
        !passwordEl ||
        !errorEl
      ){

        console.error(
          'Google link modal elements missing.',
          {
            emailEl,
            passwordEl,
            errorEl
          }
        );

        showToast(
          'Google linking form is missing.'
        );

        return;
      }


      emailEl.textContent =
        data.email || '';


      passwordEl.value = '';


      errorEl.textContent = '';
      errorEl.style.display =
        'none';


      openModal(
        'google-link-modal'
      );


      setTimeout(() => {

        passwordEl.focus();

      }, 100);


      return;
    }


    /* ==========================
       BRAND NEW GOOGLE USER
    ========================== */

    if(
      data.action ===
      'complete_registration'
    ){

      document
        .getElementById(
          'google-reg-name'
        )
        .value =
          data.profile?.full_name || '';


      document
        .getElementById(
          'google-reg-email'
        )
        .textContent =
          data.profile?.email || '';


      document
        .getElementById(
          'google-reg-block'
        )
        .value = '';


      document
        .getElementById(
          'google-reg-lot'
        )
        .value = '';


      document
        .getElementById(
          'google-reg-contact'
        )
        .value = '';


      const errorEl =
        document.getElementById(
          'google-reg-error'
        );


      errorEl.textContent = '';
      errorEl.style.display = 'none';


      openModal(
        'google-register-modal'
      );


      return;
    }


    console.error(
      'Unknown Google action:',
      data.action
    );


  } catch(err){

    console.error(
      'Google login JavaScript error:',
      err
    );


    showToast(
      UI_MESSAGES.network
    );

  }

}


/*
  Google GIS uses its official
  rendered Sign in with Google button.
*/

window.addEventListener(
  'DOMContentLoaded',
  initGoogleSignIn
);

async function linkGoogleAccount(){

  const password =
    document
      .getElementById(
        'google-link-password'
      )
      .value;


  const errorEl =
    document.getElementById(
      'google-link-error'
    );


  errorEl.style.display =
    'none';


  if(!password){

    errorEl.textContent =
      'Please enter your existing SGPS password.';

    errorEl.style.display =
      'block';

    return;

  }


  try {

    const res =
      await fetch(
        'api/link_google_account.php',
        {
          method:'POST',

          headers:{
            'Content-Type':
              'application/json'
          },

          body:JSON.stringify({
            password
          })
        }
      );


    const data =
      await res
        .json()
        .catch(() => ({}));


    if(
      !res.ok ||
      !data.success
    ){

      errorEl.textContent =
        data.error ||
        'Account linking failed.';

      errorEl.style.display =
        'block';

      return;

    }


    setCsrfToken(data.csrf_token || '');
    setCurrentUser(
      data.user
    );


    closeModal('modal-google-link-modal');


    document
      .getElementById(
        'login-screen'
      )
      .style.display =
        'none';


    document
      .getElementById(
        'app'
      )
      .style.display =
        'block';


    initApp();


  } catch(err){

    errorEl.textContent =
      UI_MESSAGES.network;

    errorEl.style.display =
      'block';

  }

}

async function completeGoogleRegistration(){

  const full_name =
    document
      .getElementById('google-reg-name')
      .value
      .trim()
      .replace(/\s+/g, ' ');

  const block =
    document
      .getElementById(
        'google-reg-block'
      )
      .value
      .trim();


  const lot =
    document
      .getElementById(
        'google-reg-lot'
      )
      .value
      .trim();


  const contact =
    document
      .getElementById(
        'google-reg-contact'
      )
      .value
      .trim()
      .replace(
        /[\s()\-]/g,
        ''
      );


  const errorEl =
    document.getElementById(
      'google-reg-error'
    );


  errorEl.style.display =
    'none';

  errorEl.textContent = '';


  if(full_name.length < 3 || full_name.length > 100){

    errorEl.textContent =
      'Please enter your full name (3 to 100 characters).';

    errorEl.style.display =
      'block';

    return;
  }


  if(
    !/^[0-9]{1,4}$/
      .test(block)
  ){

    errorEl.textContent =
      'Please enter a valid Block number.';

    errorEl.style.display =
      'block';

    return;
  }


  if(
    !/^[0-9]{1,4}$/
      .test(lot)
  ){

    errorEl.textContent =
      'Please enter a valid Lot number.';

    errorEl.style.display =
      'block';

    return;
  }


  if(
    !/^(09\d{9}|\+639\d{9})$/
      .test(contact)
  ){

    errorEl.textContent =
      'Enter a valid Philippine mobile number.';

    errorEl.style.display =
      'block';

    return;
  }


  const privacy_consent =
    document.getElementById('google-reg-consent')?.checked === true;

  if(!privacy_consent){

    errorEl.textContent =
      'Please read and accept the Privacy Notice to register.';

    errorEl.style.display =
      'block';

    return;
  }


  try {

    const res =
      await fetch(
        'api/complete_google_registration.php',
        {
          method:'POST',

          headers:{
            'Content-Type':
              'application/json'
          },

          body:JSON.stringify({
            full_name,
            block,
            lot,
            contact_number:contact,
            privacy_consent
          })
        }
      );


    const data =
      await res
        .json()
        .catch(() => ({}));


    if(
      !res.ok ||
      !data.success
    ){

      errorEl.textContent =
        data.error ||
        'Registration failed.';

      errorEl.style.display =
        'block';

      return;
    }


    closeModal(
      'modal-google-register-modal'
    );


    const loginMessage =
      document.getElementById(
        'login-error'
      );


    loginMessage.style.display =
      'block';

    loginMessage.style.background =
      '#f0fdf4';

    loginMessage.style.color =
      '#166534';

    loginMessage.style.borderLeftColor =
      '#16a34a';

    loginMessage.textContent =
      'Registration submitted. The HOA will review your account. Try signing in again later, or ask the HOA office if it takes a while.';


  } catch(err){

    errorEl.textContent =
      UI_MESSAGES.network;

    errorEl.style.display =
      'block';

  }

}

async function doLogin(){
  const email    = document.getElementById('login-user').value.trim();
  const password = document.getElementById('login-pass').value;
  const errorEl  = document.getElementById('login-error');

  if(!email || !password){
    errorEl.style.display = 'block';
    errorEl.textContent   = 'Please enter your email and password.';
    return;
  }

  try {
    const res  = await fetch('api/login.php', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ email, password })
    });

    const data = await res.json().catch(() => ({}));

    if(!res.ok || !data.success){
      errorEl.style.display = 'block';
      errorEl.textContent   = data.error || 'Login failed.';
      return;
    }

    errorEl.style.display = 'none';
    setCsrfToken(data.csrf_token || '');
    setCurrentUser(data.user);

    document.getElementById('login-screen').style.display = 'none';
    document.getElementById('app').style.display = 'block';
    initApp();

  } catch(err){
    errorEl.style.display = 'block';
    errorEl.textContent   = UI_MESSAGES.network;
  }
}

/* Keeps the fixed sidebar exactly below the top bar, whatever the bar's height. */
(function trackHeaderHeight(){
  const header = document.querySelector('#app > header');
  if(!header || !('ResizeObserver' in window)) return;
  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--sgps-header-h', header.offsetHeight + 'px');
  }).observe(header);
})();

/* Pressing Enter in the email or password box signs in, same as clicking Sign In.
   The button gets focus first so it shows "Signing in..." and can't be pressed twice. */
['login-user', 'login-pass'].forEach(id => {
  document.getElementById(id)?.addEventListener('keydown', async event => {
    if(event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    const button = document.querySelector('#tab-login > .btn-primary');
    if(!button || button.disabled) return;
    button.focus();
    await doLogin();
    if(document.getElementById('login-screen').style.display !== 'none') event.target.focus();
  });
});

function switchAuthTab(tab){
  /* Both tabs stay in the layout (one is only made invisible), so the
     card keeps the same size on Sign In and Register. */
  const login = document.getElementById('tab-login');
  const register = document.getElementById('tab-register');
  login.classList.toggle('auth-hidden', tab !== 'login');
  register.classList.toggle('auth-hidden', tab !== 'register');
  login.setAttribute('aria-hidden', tab !== 'login' ? 'true' : 'false');
  register.setAttribute('aria-hidden', tab !== 'register' ? 'true' : 'false');
  document.getElementById('tab-login-btn').classList.toggle('active',    tab==='login');
  document.getElementById('tab-register-btn').classList.toggle('active', tab==='register');
  document.getElementById('login-error').style.display    = 'none';
  document.getElementById('register-error').style.display = 'none';
  document.getElementById('register-success').style.display = 'none';
  if(tab === 'register'){ regShowStep(1); syncRegConsent(); }
}

/* Submit Registration stays disabled until the Privacy Notice box is checked.
   The line under the button says why, then switches to the review notice. */
function syncRegConsent(){
  const checked = document.getElementById('reg-consent')?.checked === true;
  const button = document.getElementById('reg-submit');
  const hint = document.getElementById('reg-hint');
  if(button && button.dataset.loading !== 'true') button.disabled = !checked;
  if(hint){
    hint.textContent = checked
      ? 'Your account will be reviewed by the HOA admin before activation.'
      : 'Check the box above to submit.';
    hint.classList.toggle('reg-hint-needed', !checked);
  }
}

/* Phones show Register in two steps; on laptops both steps are visible. */
function regShowStep(step){
  const register = document.getElementById('tab-register');
  register.classList.toggle('reg-on-step-2', step === 2);
  const label = document.getElementById('reg-step-label');
  if(label) label.textContent = step === 2 ? 'Step 2 of 2 · Your home' : 'Step 1 of 2 · Your account';
}

function regGoStep(step){
  const errorEl = document.getElementById('register-error');
  errorEl.style.display = 'none';
  document.getElementById('register-success').style.display = 'none';

  if(step === 2){
    const name  = document.getElementById('reg-name').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const pass  = document.getElementById('reg-pass').value;
    const pass2 = document.getElementById('reg-pass2').value;
    let message = '';
    if(!name || !email || !pass || !pass2) message = 'Please fill in your name, email, and password (twice).';
    else if(name.length < 3 || name.length > 100) message = 'Please enter a valid full name.';
    else if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) message = 'Please enter a valid email address.';
    else if(pass.length < 6) message = 'Password must be at least 6 characters.';
    else if(pass !== pass2) message = 'The passwords do not match.';
    if(message){
      errorEl.style.display = 'block';
      errorEl.textContent = message;
      return;
    }
  }

  regShowStep(step);
  const first = document.getElementById(step === 2 ? 'reg-block' : 'reg-name');
  if(first) first.focus({preventScroll:true});
}

/* Admin-only permit details for verifying a business listing. */
function businessPermitHTML(business){
  const permit = String(business.permit_number || '').trim();
  if(!permit && !business.permit_expiry){
    return '<div class="permit-line permit-missing">No permit provided</div>';
  }

  let expiryText = '';
  let stateClass = 'permit-ok';

  if(business.permit_expiry){
    const expiry = new Date(business.permit_expiry + 'T23:59:59');
    const expired = !Number.isNaN(expiry.getTime()) && expiry < new Date();
    stateClass = expired ? 'permit-expired' : 'permit-ok';
    expiryText = ` · ${expired ? 'expired' : 'valid until'} ${escapeHTML(formatDate(business.permit_expiry, {month:'short', day:'numeric', year:'numeric'}))}`;
  }

  const label = permit ? `Permit: ${escapeHTML(permit)}` : 'Permit';
  return `<div class="permit-line ${stateClass}">${label}${expiryText}</div>`;
}

async function loadAdminBusinesses(){

  const tbody =
    document.getElementById(
      'business-list-table'
    );

  if(!tbody) return;


  const filter =
    document.getElementById(
      'admin-business-status-filter'
    )?.value || 'all';


  tbody.innerHTML = `
    <tr>
      <td
        colspan="7"
        style="text-align:center;color:#999;padding:24px">
        Loading...
      </td>
    </tr>
  `;


  try {

    const res = await fetch(
      'api/get_admin_businesses.php'
    );

    const data =
      await res.json();


    if(!res.ok || !data.success){

      tbody.innerHTML = `
        <tr>
          <td
            colspan="7"
            style="text-align:center;color:#b91c1c;padding:24px">
            Unable to load data. Please try again.
          </td>
        </tr>
      `;

      return;
    }


    let businesses =
      data.businesses || [];

    setAdminTabBadge(
      'businesses',
      businesses.filter(
        business => business.status === 'pending'
      ).length
    );


    if(filter !== 'all'){

      businesses =
        businesses.filter(
          b => b.status === filter
        );

    }


    const count =
      document.getElementById(
        'business-list-count'
      );

    if(count){

      count.textContent =
        businesses.length === 1
          ? '1 listing'
          : `${businesses.length} listings`;

    }


    if(businesses.length === 0){

      tbody.innerHTML = `
        <tr>
          <td
            colspan="7"
            data-label="">
            ${emptyStateHTML({icon:'shopping-bag', title:'No business listings', text:'New listings waiting for approval will show here.', compact:true})}
          </td>
        </tr>
      `;

      return;
    }


    tbody.innerHTML =
      businesses.map(b => {

        const name =
          escapeBusinessHTML(
            b.business_name
          );

        const owner =
          escapeBusinessHTML(
            b.owner_name || '—'
          );

        const category =
          escapeBusinessHTML(
            b.category || '—'
          );

        const block = b.block || '';
        const lot = b.lot || '';

        const contact =
          escapeBusinessHTML(
            b.contact_number || '—'
          );

        const docCount = Number(b.doc_count) || 0;
        const permitHtml = businessPermitHTML(b) +
          `<button type="button" class="admin-docs-link ${docCount ? '' : 'is-none'}" data-doc-type="business" data-doc-id="${Number(b.id)}" data-doc-name="${name}">${icon('paperclip')} ${docCount ? `${docCount} document${docCount === 1 ? '' : 's'}` : 'No documents'}</button>`;


        const status = ['approved','pending','rejected'].includes(b.status)
          ? b.status
          : 'unknown';

        let statusClass = 'badge-gray';
        if(status === 'approved') statusClass = 'badge-green';
        if(status === 'pending') statusClass = 'badge-gold';
        if(status === 'rejected') statusClass = 'badge-red';

        let actions = '';


        if(status === 'pending'){

          actions = `
            <button
              class="btn btn-primary btn-sm"
              onclick="updateBusinessStatus(
                ${Number(b.id)},
                'approved'
              )">
              ✓ Approve
            </button>

            <button
              class="btn btn-danger btn-sm"
              onclick="updateBusinessStatus(
                ${Number(b.id)},
                'rejected'
              )">
              ✕ Reject
            </button>

            <button
              class="btn btn-outline btn-sm btn-danger-outline"
              data-delete-business="${Number(b.id)}"
              data-name="${name}">
              Delete
            </button>
          `;

        }


        if(status === 'approved'){

          actions = `
            <button
              class="btn btn-danger btn-sm"
              onclick="updateBusinessStatus(
                ${Number(b.id)},
                'rejected',
                true
              )">
              Disable
            </button>
          `;

        }


        if(status === 'rejected'){

          actions = `
            <button
              class="btn btn-primary btn-sm"
              onclick="updateBusinessStatus(
                ${Number(b.id)},
                'approved'
              )">
              Approve
            </button>

            <button
              class="btn btn-outline btn-sm btn-danger-outline"
              data-delete-business="${Number(b.id)}"
              data-name="${name}">
              Delete
            </button>
          `;

        }


        return `
          <tr>

            <td>
              <strong>${name}</strong>
              ${permitHtml}
            </td>

            <td>${owner}</td>

            <td>${category}</td>

            <td>
              ${escapeHTML(formatBlockLot(block, lot))}
            </td>

            <td>${contact}</td>

            <td>
              <span class="badge ${statusClass}">
                ${escapeHTML(status === 'unknown' ? '—' : capitalize(status))}
              </span>
            </td>

            <td>
              <div
                style="display:flex;gap:6px">
                ${actions}
              </div>
            </td>

          </tr>
        `;

      }).join('');


  } catch(err){

    tbody.innerHTML = `
      <tr>
        <td
          colspan="7"
          style="text-align:center;color:#b91c1c;padding:24px">
          Unable to load data. Please try again.
        </td>
      </tr>
    `;

  }
}

async function loadPendingRegistrations(){
  const tbody = document.getElementById('registrations-table');
  tbody.innerHTML = '<tr><td colspan="6" class="table-state">Loading...</td></tr>';

  try {
    const res = await fetch('api/get_pending_users.php');
    const data = await res.json().catch(() => ({}));

    if(!res.ok || !data.success){
      throw new Error(data.error || UI_MESSAGES.load);
    }

    const users = data.users || [];

    setAdminTabBadge(
      'registrations',
      users.length
    );

    if(users.length === 0){
      tbody.innerHTML = '<tr><td colspan="6" class="table-state">No pending registrations</td></tr>';
      return;
    }

    tbody.innerHTML = users.map(u => {
      const id = Number(u.id);
      return `
        <tr>
          <td><strong>${escapeHTML(u.full_name)}</strong></td>
          <td>${escapeHTML(u.email)}</td>
          <td>${escapeHTML(formatBlockLot(u.block, u.lot))}</td>
          <td>${escapeHTML(u.contact_number || '—')}</td>
          <td>${escapeHTML(formatDate(u.created_at, {month:'short',day:'numeric',year:'numeric'}))}</td>
          <td>
            <div class="table-actions">
              <button class="btn btn-primary btn-sm registration-action" data-id="${id}" data-action="approve">✓ Approve</button>
              <button class="btn btn-danger btn-sm registration-action" data-id="${id}" data-action="reject">✕ Reject</button>
            </div>
          </td>
        </tr>`;
    }).join('');

    tbody.querySelectorAll('.registration-action').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.id);
        const user = users.find(u => Number(u.id) === id);
        if(!user) return;
        if(btn.dataset.action === 'approve') approveRegistration(id, String(user.full_name || 'User'));
        else rejectRegistration(id, String(user.full_name || 'User'));
      });
    });
  } catch(err){
    tbody.innerHTML = '<tr><td colspan="6" class="table-state table-state-error">Unable to load data. Please try again.</td></tr>';
  }
}

async function approveRegistration(id, name){
  showConfirm(
    'Approve Registration',
    `Approve ${name}'s account? They will be able to log in.`,
    async () => {
      try {
        const res = await fetch('api/update_user_status.php', {
          method: 'POST',
          headers: {'Content-Type':'application/json'},
          body: JSON.stringify({id, status:'active'})
        });
        const data = await res.json();

        if(res.ok && data.success){
          showToast(name + ' has been approved.');
          loadPendingRegistrations();
        } else {
          showToast(data.error || UI_MESSAGES.generic);
        }
      } catch(err){
        showToast(UI_MESSAGES.network);
      }
    }
  );
}

async function rejectRegistration(id, name){
  showConfirm(
    'Reject Registration',
    `Reject ${name}'s registration? Their account will be suspended.`,
    async () => {
      try {
        const res = await fetch('api/update_user_status.php', {
          method: 'POST',
          headers: {'Content-Type':'application/json'},
          body: JSON.stringify({id, status:'suspended'})
        });
        const data = await res.json();

        if(res.ok && data.success){
          showToast(name + ' has been rejected.');
          loadPendingRegistrations();
        } else {
          showToast(data.error || UI_MESSAGES.generic);
        }
      } catch(err){
        showToast(UI_MESSAGES.network);
      }
    }
  );
}

async function doRegister(){
  const errorEl   = document.getElementById('register-error');
  const successEl = document.getElementById('register-success');
  errorEl.style.display   = 'none';
  successEl.style.display = 'none';

  const full_name      = document.getElementById('reg-name').value.trim();
  const email          = document.getElementById('reg-email').value.trim().toLowerCase();
  const password       = document.getElementById('reg-pass').value;
  const block          = document.getElementById('reg-block').value.trim();
  const lot            = document.getElementById('reg-lot').value.trim();
  const rawContact     = document.getElementById('reg-contact').value.trim();
  const contact_number = rawContact.replace(/[\s()\-]/g, '');

  const showRegisterError = message => {
    if(/name|email|password/i.test(message)) regShowStep(1);
    errorEl.style.display = 'block';
    errorEl.textContent = message;
  };

  if(!full_name || !email || !password || !document.getElementById('reg-pass2').value || !block || !lot || !contact_number){
    showRegisterError('All fields are required.');
    return;
  }

  if(full_name.length < 3 || full_name.length > 100){
    showRegisterError('Please enter a valid full name.');
    return;
  }

  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
    showRegisterError('Please enter a valid email address.');
    return;
  }

  if(password.length < 6){
    showRegisterError('Password must be at least 6 characters.');
    return;
  }

  if(password !== document.getElementById('reg-pass2').value){
    showRegisterError('The passwords do not match.');
    return;
  }

  if(!/^[0-9]{1,4}$/.test(block) || !/^[0-9]{1,4}$/.test(lot)){
    showRegisterError('Block and Lot must be numbers only.');
    return;
  }

  if(!/^(09\d{9}|\+639\d{9})$/.test(contact_number)){
    showRegisterError('Use a valid Philippine mobile number, e.g. 09171234567.');
    return;
  }

  const privacy_consent = document.getElementById('reg-consent')?.checked === true;

  if(!privacy_consent){
    showRegisterError('Please read and accept the Privacy Notice to register.');
    return;
  }

  try {
    const res = await fetch('api/register.php', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        full_name,
        email,
        password,
        block: 'Block ' + block,
        lot: 'Lot ' + lot,
        contact_number,
        privacy_consent
      })
    });

    const data = await res.json().catch(() => ({}));

    if(!res.ok || !data.success){
      showRegisterError(data.error || 'Registration failed.');
      return;
    }

    successEl.style.display = 'block';
    successEl.textContent = data.message || 'Registration submitted.';
    ['reg-name','reg-email','reg-pass','reg-pass2','reg-block','reg-lot','reg-contact']
      .forEach(id => document.getElementById(id).value = '');
    document.getElementById('reg-consent').checked = false;
    regShowStep(1);
    syncRegConsent();
    ['reg-pass','reg-pass2'].forEach(id => {
      const input = document.getElementById(id);
      input.type = 'password';
      const toggle = input.parentElement.querySelector('.password-toggle');
      if(toggle) toggle.textContent = 'Show';
    });

  } catch(err){
    showRegisterError(UI_MESSAGES.network);
  }
}

function doLogout(){

  showConfirm(
    'Sign Out',
    'Are you sure you want to sign out?',
    async () => {

      /* Stop this account's push notifications on this device. */
      await pushSignOut();

      try {
        await fetch(
          'api/logout.php',
          {
            method:'POST'
          }
        );
      } catch(err){}


      currentUser = null;
      setCsrfToken('');
      stopMessagePolling();
      resetMessagesUI();

      if(clockTimer){
        clearInterval(clockTimer);
        clockTimer = null;
      }

      if(notificationTimer){
        clearInterval(notificationTimer);
        notificationTimer = null;
      }
      notificationCache = [];
      updateNotificationBadge(0);
      closeNotificationPanel();

      /* Reset interface for the next account */
      showPage('dashboard');

      document
        .getElementById('app')
        .style.display = 'none';

      document
        .getElementById('login-screen')
        .style.display = 'flex';

      document.getElementById(
        'login-user'
      ).value = '';

      document.getElementById(
        'login-pass'
      ).value = '';

      const loginPass =
        document.getElementById(
          'login-pass'
        );

      const loginToggle =
        document.getElementById(
          'login-password-toggle'
        );

      loginPass.type = 'password';
      loginToggle.textContent = 'Show';

      document.getElementById(
        'login-error'
      ).style.display = 'none';

      document.getElementById(
        'admin-nav'
      ).style.display = 'none';

      document.getElementById(
        'provider-nav'
      ).style.display = 'none';

      document.getElementById(
        'add-notice-btn'
      ).style.display = 'none';

      switchAuthTab('login');

    }
  );
}
// ── AUTO-LOGIN ON REFRESH ─────────────────────────────────────────────────
(async function restoreSession(){
  try {
    const res =
      await fetch('api/get_session.php');
    if(!res.ok){
      return;
    }
    const data =
      await res.json();
    if(!data.success){
      return;
    }
    setCsrfToken(data.csrf_token || '');
    setCurrentUser(data.user);
    document
      .getElementById('login-screen')
      .style.display = 'none';
    document
      .getElementById('app')
      .style.display = 'block';

    initApp();
  } catch(err){
    // Stay on login screen
  }
})();

function initApp(){
  /* Every account starts on Dashboard */
  showPage('dashboard');
  loadCategories();
  checkPrivacyConsent();
  document.getElementById('header-avatar').textContent=currentUser.initials;
  document.getElementById('header-name').textContent=currentUser.name;
  document.getElementById('header-role').textContent=currentUser.role + (currentUser.lot ? ' · ' + formatBlockLot(currentUser.block, currentUser.lot) : '');
  document.getElementById('sidebar-user-label').textContent='Logged in as '+currentUser.name;
  const hour = new Date().getHours();
const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
document.getElementById('dash-welcome').textContent = greeting + ', ' + currentUser.name.split(' ')[0] + '. Here\'s what\'s happening in SGPS today.';
  document.getElementById('admin-nav').style.display=currentUser.isAdmin?'block':'none';
  document.getElementById('add-notice-btn').style.display=currentUser.isAdmin?'inline-flex':'none';
  function updateClock(){
  const now = new Date();
  const date = now.toLocaleDateString('en-PH',{weekday:'long',year:'numeric',month:'long',day:'numeric'});
  const time = now.toLocaleTimeString('en-PH',{hour:'2-digit',minute:'2-digit'});
  const el = document.getElementById('topbar-date');
  if(el) el.textContent = date + ' · ' + time;
}
updateClock();
  if(clockTimer) clearInterval(clockTimer);
  clockTimer = setInterval(updateClock, 60000);
  const reqLoc=document.getElementById('req-loc');if(reqLoc)reqLoc.textContent=formatBlockLot(currentUser.block, currentUser.lot);
  loadDashboardStats();
  loadNotifications({silent:true});
  startNotificationPolling();
  startMessagePolling();
  renderDashRequests();
  renderDashNotices();
  renderCategories('dash-categories');
  renderServices();
  renderInbox(); renderNotices('all');
  // analytics loaded on page visit
  if(currentUser.isAdmin){
    renderAdminPending();
  }
  const providerNav = document.getElementById('provider-nav');
  if(providerNav) providerNav.style.display = currentUser.dbRole === 'provider' ? 'flex' : 'none';
  const dangerZone = document.getElementById('danger-zone');
  if(dangerZone) dangerZone.hidden = !!currentUser.isAdmin;
  myListings = [];
  /* Shows My Services for applicants too, and syncs the role if the HOA
     approved the listing since the last sign-in. */
  refreshMyListingStatus().then(() => {
    if(currentUser.dbRole === 'provider') loadIncomingRequests();
  });
  /* Push notifications on this device, and a notification tapped while
     SGPS was closed (js/push.js). */
  initPushNotifications();
  handlePushLaunch();
}

// ── DASHBOARD ────────────────────────────────────────────────────────────

/* ── Dashboard summary ──────────────────────────────────────────────
   Four numbers chosen for the person signed in:
   residents and providers see their own activity, the HOA admin sees the
   subdivision. Each card has a key; values arrive from different places. */
let dashboardShownBefore = false;
const DASH_SUMMARY_CARDS = {
  resident: [
    {key:'available',   icon:'tool',           label:'Available providers', sub:'Ready to take requests now'},
    {key:'myPending',   icon:'clipboard',      label:'My pending requests', sub:'Waiting for a provider to confirm'},
    {key:'unread',      icon:'message-square', label:'Unread messages',     sub:'Messages you haven\'t opened'},
    {key:'newNotices',  icon:'file-text',      label:'New notices',         sub:'Posted in the last 7 days'}
  ],
  provider: [
    {key:'incoming',    icon:'inbox',          label:'New requests for me', sub:'Waiting for you to accept'},
    {key:'myPending',   icon:'clipboard',      label:'My pending requests', sub:'Services you requested'},
    {key:'unread',      icon:'message-square', label:'Unread messages',     sub:'Messages you haven\'t opened'},
    {key:'newNotices',  icon:'file-text',      label:'New notices',         sub:'Posted in the last 7 days'}
  ],
  admin: [
    {key:'approvals',   icon:'check-circle',   label:'Waiting for approval', sub:'Listings and registrations'},
    {key:'residents',   icon:'users',          label:'Registered users',     sub:'Accounts in the system'},
    {key:'lots',        icon:'home',           label:'Total lots',           sub:'In the lot records'},
    {key:'openRequests',icon:'clipboard',      label:'Open service requests',sub:'Pending across the subdivision'}
  ]
};

function dashSummaryRole(){
  if(currentUser?.isAdmin) return 'admin';
  return currentUser?.dbRole === 'provider' ? 'provider' : 'resident';
}

function setDashSummary(key, value){
  const card = document.querySelector(`#dash-summary [data-sum="${key}"] .stat-value`);
  if(card) card.textContent = value > 999 ? '999+' : String(value);
}

function renderDashboardSummary(){
  const cards = DASH_SUMMARY_CARDS[dashSummaryRole()];
  cards.forEach((c, i) => {
    const el = document.getElementById(`dash-sum-${i + 1}`);
    if(!el) return;
    el.dataset.sum = c.key;
    el.querySelector('.stat-icon').innerHTML = icon(c.icon);
    el.querySelector('.stat-label').textContent = c.label;
    el.querySelector('.stat-value').textContent = '—';
    el.querySelector('.stat-sub').textContent = c.sub;
  });
}

async function fetchJSON(url){
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if(!res.ok || !data.success) throw new Error(data.error || UI_MESSAGES.load);
  return data;
}

async function loadDashboardStats(){
  renderDashboardSummary();
  const role = dashSummaryRole();
  const tasks = [];

  if(role === 'admin'){
    tasks.push(fetchJSON('api/get_analytics.php').then(d => {
      setDashSummary('residents', d.stats?.total_users ?? 0);
      setDashSummary('lots', d.stats?.total_lots ?? 0);
    }));
    tasks.push(Promise.all([
      fetchJSON('api/get_pending_services.php').then(d => (d.services || []).length),
      fetchJSON('api/get_admin_businesses.php').then(d => (d.businesses || []).filter(b => b.status === 'pending').length),
      fetchJSON('api/get_pending_users.php').then(d => (d.users || []).length)
    ]).then(n => setDashSummary('approvals', n[0] + n[1] + n[2])));
    tasks.push(fetchJSON('api/get_requests.php?view=admin').then(d =>
      setDashSummary('openRequests', (d.requests || []).filter(r => r.status === 'pending').length)));
  } else {
    if(role === 'resident'){
      tasks.push(fetchJSON('api/get_services.php').then(d =>
        setDashSummary('available', (d.services || d.providers || []).filter(p => String(p.availability).toLowerCase() === 'available').length)));
    } else {
      tasks.push(fetchJSON('api/get_requests.php?view=provider').then(d =>
        setDashSummary('incoming', (d.requests || []).filter(r => r.status === 'pending').length)));
    }
    tasks.push(fetchJSON('api/get_notices.php').then(d => {
      const weekAgo = Date.now() - 7 * 86400000;
      setDashSummary('newNotices', (d.notices || []).filter(n => (parseLocalDateValue(n.posted_at)?.getTime() || 0) >= weekAgo).length);
    }));
    /* "My pending requests" is filled by renderDashRequests; "Unread messages" by the message check. */
    if(messageLastSeen.unread !== null) setDashSummary('unread', messageLastSeen.unread);
  }
  await Promise.allSettled(tasks);
}

async function renderDashRequests(){
  const el = document.getElementById('dash-requests-body');
  if(!el) return;

  try {
    const res = await fetch('api/get_requests.php?view=requester');
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success) throw new Error(data.error || 'Unable to load data. Please try again.');

    const allRequests = data.requests || [];
    const openRequests = allRequests.filter(r => r.status === 'pending').length;
    setDashSummary('myPending', openRequests);

    const requests = allRequests.slice(0, 5);
    if(requests.length === 0){
      el.innerHTML = emptyRowHTML(5, {icon:'clipboard', title:'No service requests yet', text:'Need a plumber, electrician or tutor? Find a verified provider in the subdivision.', action:{label:'Find a Service Provider', onclick:"showPage('services')"}});
      return;
    }

    const validStatuses = ['pending','confirmed','done','cancelled'];
    el.innerHTML = requests.map(r => {
      const status = validStatuses.includes(r.status) ? r.status : 'pending';
      const badgeClass = requestStatusBadgeClass(status);
      return `
        <tr>
          <td>${escapeHTML(r.service_type)}</td>
          <td>${escapeHTML(r.provider_name || '—')}</td>
          <td>${escapeHTML(formatSchedule(r.preferred_date, r.preferred_time))}</td>
          <td><span class="badge ${badgeClass}">${escapeHTML(capitalize(status))}</span></td>
          <td>${status === 'pending'
            ? `<button class="btn btn-danger btn-sm" onclick="cancelRequest(${Number(r.id)})">Cancel</button>`
            : status === 'done' && r.provider_id
              ? `<button class="btn btn-outline btn-sm" onclick="openRateModal('${String(r.provider_name || 'Provider').replace(/'/g,"\'")}', ${Number(r.provider_id)}, ${Number(r.id)})">${Number(r.rated) ? 'Edit Review' : '★ Rate'}</button>`
              : '—'}</td>
        </tr>`;
    }).join('');
  } catch(err){
    el.innerHTML = '<tr><td colspan="5" class="table-state table-state-error">Unable to load data. Please try again.</td></tr>';
  }
}

async function cancelRequest(id){
  showConfirm('Cancel Request', 'Are you sure you want to cancel this request?', async () => {
    try {
      const res  = await fetch('api/update_request_status.php', {
        method:  'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({
          id,
          status: 'cancelled'
        })
      });
      const data = await res.json();
      if(res.ok && data.success){
        showToast('Request cancelled.');
        renderDashRequests();
      } else {
        showToast(data.error || UI_MESSAGES.generic);
      }
    } catch(err){
      showToast(UI_MESSAGES.network);
    }
  });
}

async function renderDashNotices(){

  const el =
    document.getElementById(
      'dash-notices'
    );

  if(!el) return;


  el.innerHTML =
    '<p class="text-muted" style="padding:8px">Loading...</p>';


  try {

    const res =
      await fetch(
        'api/get_notices.php'
      );

    const data =
      await res.json();


    if(
      !res.ok ||
      !data.success
    ){

      throw new Error(
        data.error ||
        'Unable to load data. Please try again.'
      );

    }


    const notices =
      (data.notices || [])
        .slice(0, 3);


    if(notices.length === 0){

      el.innerHTML = emptyStateHTML({icon:'file-text', title:'No notices yet', text:'Announcements from the HOA will appear here.', compact:true});

      return;
    }


    el.innerHTML =
      notices.map(n => {

        const type =
          ['urgent', 'info', 'normal']
            .includes(n.type)
              ? n.type
              : 'normal';


        const body =
          String(n.body || '');


        const preview =
          body.length > 110
            ? body.substring(
                0,
                110
              ) + '...'
            : body;


        return `
          <div class="notice-item ${type}">

            <div class="notice-title">
              ${escapeHTML(n.title)}
            </div>

            <div class="notice-date">

              ${escapeHTML(formatDate(n.posted_at,{month:'long',day:'numeric',year:'numeric'}))}

              ·

              ${escapeHTML(
                n.full_name
              )}

            </div>

            ${noticeScheduleHTML(n.event_date)}

            <div class="notice-body">
              ${escapeHTML(preview)}
            </div>

          </div>
        `;

      }).join('');


  } catch(err){

    el.innerHTML =
      '<p class="text-muted">Unable to load data. Please try again.</p>';

  }

}

async function renderCategories(sel){
  const el = document.getElementById(sel);
  if(!el) return;
  el.innerHTML = '<p class="text-muted">Loading...</p>';

  try {
    const res = await fetch('api/get_analytics.php');
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success) throw new Error(data.error || 'Unable to load data. Please try again.');

    const categories = data.categories || [];
    if(categories.length === 0){
      el.innerHTML = '<p class="text-muted">No service request data yet.</p>';
      return;
    }

    const max = Math.max(...categories.map(c => parseInt(c.count) || 0), 1);
    el.innerHTML = categories.map(c => {
      const count = parseInt(c.count) || 0;
      const width = Math.round((count / max) * 100);
      return `
        <div class="analytics-item">
          <span class="analytics-label">${escapeHTML(c.category)}</span>
          <div class="analytics-bar-wrap"><div class="analytics-bar" style="width:0%" data-w="${width}%"></div></div>
          <span class="analytics-count">${count}</span>
        </div>`;
    }).join('');
    setTimeout(animateBars, 300);
  } catch(err){
    el.innerHTML = '<p class="text-muted">Unable to load data. Please try again.</p>';
  }
}

function animateBars(){document.querySelectorAll('.analytics-bar[data-w]').forEach(b=>b.style.width=b.dataset.w);}
// ── SERVICES ─────────────────────────────────────────────────────────────
async function renderServices(options = {}){
  const search = document.getElementById('service-search').value.trim();
  const cat    = document.getElementById('service-cat').value;
  const avail  = document.getElementById('service-avail').value;
  const grid   = document.getElementById('services-grid');
  grid.innerHTML = '<p style="color:#999;padding:20px">Loading...</p>';

  try {
    const params = new URLSearchParams();
    if(cat && cat !== 'All') params.append('category', cat);
    if(search) params.append('search', search);
    /* Only finished searches count as unmet demand (see logUnmetSearch). */
    if(options.log) params.append('log', '1');

    const res = await fetch('api/get_services.php?' + params.toString());
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success) throw new Error(data.error || 'Unable to load data. Please try again.');

    if((!data.services || data.services.length === 0) && (search || (cat && cat !== 'All') || avail)){
      /* A search or filter found nothing: show "No services found" + Clear filters */
      cachedProviders = [];
      renderServiceCards([]);
      return;
    }
    if(!data.services || data.services.length === 0){
      grid.innerHTML = `<div style="grid-column:1/-1">${emptyStateHTML({icon:'tool', title:'No services listed yet', text:'Offer a service to your neighbours and it will appear here once the HOA approves it.', action:{label:'+ List My Service', onclick:"openListMyService()"}})}</div>`;
      cachedProviders = [];
      return;
    }

    let filtered = data.services;
    if(avail && avail !== 'All') filtered = filtered.filter(s => s.availability === avail.toLowerCase());

    cachedProviders = filtered;
    buildTrie(filtered);
    renderServiceCards(mergeSort([...cachedProviders], currentSortKey));
  } catch(err){
    grid.innerHTML = '<p style="color:#b91c1c;padding:20px">Unable to load data. Please try again.</p>';
  }
}

function avatarColor(name){
  const colors = [
    {bg:'#dcfce7',tc:'#166534'},
    {bg:'#fff8e1',tc:'#b45309'},
    {bg:'#e8f4f8',tc:'#1565c0'},
    {bg:'#f3e5f5',tc:'#6a1b9a'},
    {bg:'#fce4ec',tc:'#ad1457'},
    {bg:'#f0fdf4',tc:'#166534'},
    {bg:'#fff3e0',tc:'#e65100'},
    {bg:'#f0f4c3',tc:'#558b2f'},
  ];
  let hash = 0;
  for(const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) % colors.length;
  return colors[Math.abs(hash)];
}

function availDot(avail){
  const map = { available: '#16a34a', busy: '#d97706', offline: '#94a3b8' };
  return map[avail] || '#94a3b8';
}

/* ── CARDS / LIST VIEW (Find Services) ───────────────────────────────────
   Both views show the same providers: the same Trie search, filters and
   Merge Sort. List view is the former Professionals Directory table. */
let serviceView = 'cards';
try { if(localStorage.getItem('sgps_service_view') === 'list') serviceView = 'list'; } catch(e){}

function setServiceView(view, rerender = true, remember = true){
  serviceView = view === 'list' ? 'list' : 'cards';
  if(remember){ try { localStorage.setItem('sgps_service_view', serviceView); } catch(e){} }
  ['cards', 'list'].forEach(v => {
    const btn = document.getElementById('view-' + v);
    if(btn){
      btn.setAttribute('aria-pressed', String(v === serviceView));
      btn.classList.toggle('active', v === serviceView);
    }
  });
  if(!rerender) return;
  if(cachedProviders.length) renderServiceCards(mergeSort([...cachedProviders], currentSortKey));
  else renderServices();
}

/* Show the remembered view on the switch as soon as the page loads. */
document.addEventListener('DOMContentLoaded', () => setServiceView(serviceView, false));
if(document.readyState !== 'loading') setServiceView(serviceView, false);

function renderServiceList(providers){
  const grid = document.getElementById('services-grid');
  const validAvailability = ['available','busy','offline'];
  const rows = providers.map((p, i) => {
    const name = String(p.full_name || 'Provider');
    const initials = name.split(/\s+/).filter(Boolean).map(n => n[0]).join('').slice(0, 2).toUpperCase();
    const availability = validAvailability.includes(p.availability) ? p.availability : 'offline';
    const rating = Number(p.rating) || 0;
    const jobs = Number(p.total_jobs) || 0;
    const hasPin = Number(p.map_lat) && Number(p.map_lng);
    return `
      <tr class="professional-row">
        <td><button type="button" class="professional-person list-detail" data-index="${i}" title="View details">
          <span class="profile-avatar professional-avatar">${escapeHTML(initials)}</span>
          <span><span class="professional-name">${escapeHTML(name)}</span><span class="professional-location">${escapeHTML(formatBlockLot(p.block, p.lot))}</span></span>
        </button></td>
        <td><div class="professional-service">${escapeHTML(p.title)}</div><span class="professional-category">${escapeHTML(p.category)}</span></td>
        <td><span class="list-rating">★ ${rating ? rating.toFixed(1) : '—'}</span><span class="list-jobs">${jobs} job${jobs === 1 ? '' : 's'}</span></td>
        <td><span class="professional-contact">${escapeHTML(p.contact_number || 'Not provided')}</span></td>
        <td><span class="professional-availability ${availability}"><span class="professional-status-dot"></span>${escapeHTML(capitalize(availability))}</span></td>
        <td><div class="professional-actions">
          <button class="btn btn-outline btn-sm list-message" data-index="${i}">Message</button>
          <button class="btn btn-primary btn-sm list-request" data-index="${i}">Request</button>
          <button class="btn btn-gold btn-sm list-rate" data-index="${i}">★ Rate</button>
          ${hasPin ? `<button class="btn btn-outline btn-sm list-directions" data-index="${i}">${icon('map-pin')} Directions</button>` : ''}
        </div></td>
      </tr>`;
  }).join('');

  grid.innerHTML = `<div class="service-list-wrap"><div class="panel"><div class="panel-body" style="padding:0">
    <table class="service-list-table">
      <thead><tr><th>Provider</th><th>Service</th><th>Rating</th><th>Contact</th><th>Availability</th><th>Actions</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div></div></div>`;

  const pick = btn => providers[Number(btn.dataset.index)];
  grid.querySelectorAll('.list-detail').forEach(btn => btn.addEventListener('click', () => { const p = pick(btn); if(p) openProviderDetail(p); }));
  grid.querySelectorAll('.list-message').forEach(btn => btn.addEventListener('click', () => { const p = pick(btn); if(p) openMessageTo(Number(p.user_id), String(p.full_name || 'User')); }));
  grid.querySelectorAll('.list-request').forEach(btn => btn.addEventListener('click', () => { const p = pick(btn); if(p) openRequestFor(Number(p.user_id), String(p.full_name || 'Provider'), String(p.title || 'Service'), Number(p.id)); }));
  grid.querySelectorAll('.list-rate').forEach(btn => btn.addEventListener('click', () => { const p = pick(btn); if(p) openRateModal(String(p.full_name || 'Provider'), Number(p.user_id), null, Number(p.id)); }));
  grid.querySelectorAll('.list-directions').forEach(btn => btn.addEventListener('click', () => { const p = pick(btn); if(p) openDirectionsTo(p.map_lat, p.map_lng, `${p.full_name} — ${p.title}`); }));
}

function renderServiceCards(providers){
  if(serviceView === 'list' && providers && providers.length) return renderServiceList(providers);
  const grid = document.getElementById('services-grid');
  if(!providers || providers.length === 0){
    grid.innerHTML = `<div style="grid-column:1/-1">${emptyStateHTML({icon:'search', title:'No services found', text:'Try another word, category or availability. Your search is noted (without your name) so the HOA knows which services residents need.', action:{label:'Clear filters', primary:false, onclick:"document.getElementById('service-search').value='';document.getElementById('service-cat').value='';document.getElementById('service-avail').value='';filterServices()"}})}</div>`;
    return;
  }

  const safeProviders = providers.map(p => ({...p}));
  const validAvailability = ['available','busy','offline'];

  grid.innerHTML = safeProviders.map((p, i) => {
    const name = String(p.full_name || 'Provider');
    const color = avatarColor(name);
    const initials = name.split(/\s+/).filter(Boolean).map(n=>n[0]).join('').slice(0,2).toUpperCase();
    const rating = Math.max(0, Math.min(5, Number(p.rating) || 0));
    const stars = '★'.repeat(Math.round(rating)) + '☆'.repeat(5 - Math.round(rating));
    const availability = validAvailability.includes(p.availability) ? p.availability : 'offline';
    const dot = availDot(availability);
    const availLabel = capitalize(availability);
    const jobs = Math.max(0, Number(p.total_jobs) || 0);

    return `
      <div class="profile-card service-card" data-provider-index="${i}" style="animation:cardFadeIn .3s ease backwards;animation-delay:${i * 0.06}s">
        <div class="service-card-header">
          <div class="service-avatar-wrap">
            <div class="profile-avatar service-avatar" style="background:${color.bg};color:${color.tc}">${escapeHTML(initials)}</div>
            <span class="service-availability-dot ${availability === 'available' ? 'avail-dot-available' : ''}" style="background:${dot}"></span>
          </div>
          <div class="service-provider-info">
            <div class="profile-name">${escapeHTML(name)}</div>
            <div class="profile-service">${escapeHTML(p.title)}</div>
            <div class="profile-loc">${escapeHTML(formatBlockLot(p.block, p.lot))}</div>
          </div>
          <span class="service-status" style="color:${dot};background:${dot}12;border-color:${dot}35">${escapeHTML(availLabel)}</span>
        </div>
        <div class="service-card-middle"><span class="service-category" style="background:${color.bg};color:${color.tc}">${escapeHTML(p.category)}</span></div>
        <div class="service-rating-row">
          <div class="service-rating"><span class="service-stars">${stars}</span><strong>${rating.toFixed(1)}</strong></div>
          <span class="service-jobs">${jobs} job${jobs !== 1 ? 's' : ''} completed</span>
        </div>
        <div class="service-card-actions">
          <button class="btn btn-outline btn-sm service-message-btn" data-index="${i}">Message</button>
          <button class="btn btn-primary btn-sm service-request-btn" data-index="${i}">Request Service</button>
        </div>
      </div>`;
  }).join('');

  grid.querySelectorAll('.service-card').forEach(card => {
    card.addEventListener('click', () => {
      const p = safeProviders[Number(card.dataset.providerIndex)];
      if(p) openProviderDetail(p);
    });
  });

  grid.querySelectorAll('.service-message-btn').forEach(btn => btn.addEventListener('click', e => {
    e.stopPropagation();
    const p = safeProviders[Number(btn.dataset.index)];
    if(p) openMessageTo(Number(p.user_id), String(p.full_name || 'User'));
  }));

  grid.querySelectorAll('.service-request-btn').forEach(btn => btn.addEventListener('click', e => {
    e.stopPropagation();
    const p = safeProviders[Number(btn.dataset.index)];
    if(p) openRequestFor(Number(p.user_id), String(p.full_name || 'Provider'), String(p.title || 'Service'), Number(p.id));
  }));
}

function filterServices(){renderServices();}

/*
  If the typed words match nothing in the Trie, run the search anyway after
  a short pause so the resident sees "No services found". The server then
  records the words as unmet demand (without any user ID).
*/
let serviceSearchTimer = null;
let serviceSearchLogTimer = null;

/*
  Typing pauses show results quickly but are NOT recorded, so half-typed
  words ("sea" while typing "sean") never reach Analytics. A search is
  recorded only when it is finished: the resident presses Enter, or leaves
  the same words in the box for 5 seconds.
*/
function scheduleServiceSearch(value){
  clearTimeout(serviceSearchTimer);
  clearTimeout(serviceSearchLogTimer);
  const query = String(value || '').trim();
  if(query.length < 3) return;
  if(serviceTrie.search(query).length > 0) return;
  serviceSearchTimer = setTimeout(() => renderServices(), 900);
  serviceSearchLogTimer = setTimeout(() => logUnmetSearch(query), 5000);
}

function runServiceSearchNow(){
  clearTimeout(serviceSearchTimer);
  clearTimeout(serviceSearchLogTimer);
  const box = document.getElementById('trie-suggestions');
  if(box) box.style.display = 'none';
  renderServices({ log: true });
}

/* Records the words if they still find nothing (server checks again). */
function logUnmetSearch(query){
  const box = document.getElementById('service-search');
  if(!box || box.value.trim() !== query) return;
  const params = new URLSearchParams({ search: query, log: '1' });
  const cat = document.getElementById('service-cat').value;
  if(cat && cat !== 'All') params.append('category', cat);
  fetch('api/get_services.php?' + params.toString()).catch(() => {});
}

let cachedBusinesses = [];

async function loadBusinesses(){

  const grid =
    document.getElementById('businesses-grid');

  if(!grid) return;

  grid.innerHTML =
    '<p style="color:#999;padding:20px">Loading...</p>';

  try {

    const res =
      await fetch('api/get_businesses.php');

    const data =
      await res.json();

    if(!res.ok || !data.success){

      grid.innerHTML =
        '<p style="color:#b91c1c;padding:20px">Unable to load data. Please try again.</p>';

      return;
    }

    cachedBusinesses =
      data.businesses || [];

    renderBusinesses();

  } catch(err){

    grid.innerHTML =
      '<p style="color:#b91c1c;padding:20px">Unable to load data. Please try again.</p>';

  }
}

function renderBusinesses(){

  const grid =
    document.getElementById('businesses-grid');

  const search =
    document.getElementById('business-search')
      .value.trim()
      .toLowerCase();

  const category =
    document.getElementById('business-category')
      .value;

  let businesses =
    [...cachedBusinesses];


  if(search){

    businesses =
      businesses.filter(b =>

        b.business_name
          .toLowerCase()
          .includes(search)

        ||

        b.category
          .toLowerCase()
          .includes(search)

        ||

        (b.description || '')
          .toLowerCase()
          .includes(search)

      );

  }


  if(category){

    businesses =
      businesses.filter(
        b => b.category === category
      );

  }


  if(businesses.length === 0){

    const filtered = cachedBusinesses.length > 0;
    grid.innerHTML = `<div style="grid-column:1/-1">${filtered
      ? emptyStateHTML({icon:'search', title:'No businesses match', text:'Try another word or category.', action:{label:'Clear search', primary:false, onclick:"document.getElementById('business-search').value='';document.getElementById('business-category').value='';renderBusinesses()"}})
      : emptyStateHTML({icon:'shopping-bag', title:'No businesses listed yet', text:'Run a store or service from home? List it so residents can find you.', action:{label:'+ List My Business', onclick:"openModal('list-business-modal')"}})}</div>`;

    return;
  }


  grid.innerHTML =
    businesses.map(b => {

      const name =
        escapeBusinessHTML(
          b.business_name
        );

      const cat =
        escapeBusinessHTML(
          b.category
        );

      const desc =
        escapeBusinessHTML(
          b.description || 'No description provided.'
        );

      const block = b.block || '';
      const lot = b.lot || '';

      const contact =
        escapeBusinessHTML(
          b.contact_number || 'Not provided'
        );

      const hours =
        escapeBusinessHTML(
          b.operating_hours || 'Not provided'
        );


      return `
        <div class="profile-card business-card">

          <div class="business-card-head">

            <div class="business-icon business-icon-${businessCategoryStyle(b.category).key}">
              ${icon(businessCategoryStyle(b.category).icon)}
            </div>

            <div>
              <div class="profile-name">
                ${name}
              </div>

              <div class="profile-service">
                ${cat}
              </div>
            </div>

          </div>


          <div class="profile-loc">
            ${icon('map-pin')} ${escapeBusinessHTML(formatBlockLot(block, lot))}
          </div>


          <div class="business-description">
            ${desc}
          </div>


          <div class="business-details">

            <div>
              <strong>Contact</strong>
              <span>${contact}</span>
            </div>

            <div>
              <strong>Hours</strong>
              <span>${hours}</span>
            </div>

          </div>


          <div class="business-card-actions">
          ${
            b.owner_user_id
              ? `
                <button
                  class="btn btn-outline"
                  onclick="messageBusiness(${Number(b.owner_user_id)})">
                  Message
                </button>
              `
              : ''
          }
          ${
            Number(b.owner_user_id) === Number(currentUser.id)
              ? `<button class="btn btn-outline business-docs-btn" data-id="${Number(b.id)}" data-name="${escapeBusinessHTML(b.business_name)}">${icon('paperclip')} Documents</button>
                 <button class="btn btn-outline btn-danger-outline business-remove-btn" data-id="${Number(b.id)}" data-name="${escapeBusinessHTML(b.business_name)}">Remove</button>`
              : ''
          }
          ${
            Number(b.map_lat) && Number(b.map_lng)
              ? `<button class="btn btn-outline business-directions-btn"
                   data-lat="${Number(b.map_lat)}" data-lng="${Number(b.map_lng)}" data-label="${escapeBusinessHTML(b.business_name)}">
                   ${icon('map-pin')} Directions
                 </button>`
              : ''
          }
          </div>

        </div>
      `;

    }).join('');

  grid.querySelectorAll('.business-directions-btn').forEach(btn => btn.addEventListener('click', () =>
    openDirectionsTo(btn.dataset.lat, btn.dataset.lng, btn.dataset.label)
  ));
  grid.querySelectorAll('.business-remove-btn').forEach(btn => btn.addEventListener('click', () =>
    removeMyBusiness(Number(btn.dataset.id), btn.dataset.name)
  ));
  grid.querySelectorAll('.business-docs-btn').forEach(btn => btn.addEventListener('click', () =>
    openDocumentsModal('business', Number(btn.dataset.id), btn.dataset.name)
  ));
}

function escapeHTML(value){
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function escapeBusinessHTML(value){
  return escapeHTML(value);
}

function capitalize(value){
  const text = String(value || '');
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

function getLocalDateInputValue(date = new Date()){
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseLocalDateValue(value){
  if(!value) return null;
  const text = String(value);
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T00:00:00` : text.replace(' ', 'T');
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value, options = {}){
  const date = parseLocalDateValue(value);
  return date ? date.toLocaleDateString('en-PH', options) : '—';
}

function formatTime(value, options = {hour:'2-digit', minute:'2-digit'}){
  const date = parseLocalDateValue(value);
  return date ? date.toLocaleTimeString('en-PH', options) : '';
}

/* Message timestamps always say which day it was:
   "Today, 2:15 PM" · "Yesterday, 2:15 PM" · "Oct 21, 2:15 PM" · "Dec 5, 2025, 2:15 PM" */
function formatMessageStamp(value){
  const date = parseLocalDateValue(value);
  if(!date) return '';
  const time = date.toLocaleTimeString('en-PH', {hour:'numeric', minute:'2-digit'});
  const today = new Date(); today.setHours(0,0,0,0);
  const day = new Date(date); day.setHours(0,0,0,0);
  const daysAgo = Math.round((today - day) / 86400000);
  if(daysAgo === 0) return `Today, ${time}`;
  if(daysAgo === 1) return `Yesterday, ${time}`;
  const options = {month:'short', day:'numeric'};
  if(date.getFullYear() !== today.getFullYear()) options.year = 'numeric';
  return `${date.toLocaleDateString('en-PH', options)}, ${time}`;
}

async function messageBusiness(userId){

  await openNewMessageModal();

  const select =
    document.getElementById('msg-to');

  if(!select) return;

  select.value =
    String(userId);

  if(!select.value){

    showToast(
      'Business owner is not available for messaging.'
    );

  }
}

// ── PROFESSIONALS ─────────────────────────────────────────────────────────

// ── MESSAGES

// ── MESSAGES ─────────────────────────────────────────────────────────────
async function renderInbox({showLoading = true} = {}){

  const list =
    document.getElementById('inbox-list');

  if(!list || !currentUser) return;

  const userIdAtStart = Number(currentUser.id);

  if(showLoading){
    list.innerHTML =
      '<div style="padding:16px;color:#999;font-size:13px">Loading...</div>';
  }


  try {

    const res =
      await fetch(
        'api/get_conversations.php'
      );

    const data =
      await res.json();

    if(!currentUser || Number(currentUser.id) !== userIdAtStart){
      return;
    }


    if(
      !res.ok ||
      !data.success
    ){

      throw new Error(
        data.error || UI_MESSAGES.load
      );

    }


    const conversations =
      data.conversations || [];


    if(conversations.length === 0){

      list.innerHTML = emptyStateHTML({icon:'message-square', title:'No conversations yet', text:'Message the HOA Office, a provider or a business owner.', action:{label:'+ New Message', onclick:'openNewMessageModal()'}, compact:true});

      const badge =
        document.getElementById(
          'msg-badge'
        );

      badge.textContent = '';
      badge.style.display = 'none';

      return;
    }


    const totalUnread =
      conversations.reduce(
        (sum, c) =>
          sum +
          (parseInt(c.unread_count) || 0),
        0
      );


    const badge =
      document.getElementById(
        'msg-badge'
      );

    badge.textContent =
      totalUnread || '';

    badge.style.display =
      totalUnread ? '' : 'none';


    list.innerHTML =
      conversations.map(c => {

        const id =
          Number(c.other_id);

        const unread =
          parseInt(c.unread_count) || 0;

        const name =
          String(
            c.other_name || 'Unknown User'
          );

        const initials =
          name
            .split(/\s+/)
            .filter(Boolean)
            .map(n => n[0])
            .join('')
            .substring(0, 2)
            .toUpperCase();

        const preview =
          c.last_message || '—';

        const time = formatMessageStamp(c.last_time);


        return `
          <div
            class="msg-item ${unread > 0 ? 'unread' : ''}"
            id="thread-${id}"
            data-thread-id="${id}"
          >

            <div class="msg-avatar">
              ${escapeHTML(initials)}
            </div>

            <div class="msg-content">

              <div class="msg-from">
                ${escapeHTML(name)}
              </div>

              <div class="msg-preview">
                ${escapeHTML(preview)}
              </div>

              <div class="msg-time">
                ${escapeHTML(time)}
              </div>

            </div>

          </div>
        `;

      }).join('');


    list
      .querySelectorAll('.msg-item')
      .forEach(item => {

        item.addEventListener(
          'click',
          () => {

            const id =
              Number(
                item.dataset.threadId
              );

            const conversation =
              conversations.find(
                c =>
                  Number(c.other_id)
                    === id
              );


            if(!conversation){
              return;
            }


            openThread(
              id,
              String(
                conversation.other_name ||
                'Unknown User'
              )
            );

          }
        );

      });

    if(activeThread){
      document.getElementById('thread-' + Number(activeThread))?.classList.add('active-thread');
    }


  } catch(err){

    if(showLoading){
      list.innerHTML =
        '<div style="padding:16px;color:#b91c1c;font-size:13px">Unable to load data. Please try again.</div>';
    }

  }

}
async function openThread(other_id, other_name){
  activeThread = other_id;
  chatState.otherId = null;   /* until this conversation has loaded */
  document.getElementById('chat-title').textContent = other_name;
  document.getElementById('chat-input').disabled = false;
  document.getElementById('chat-send-btn').disabled = false;
  document.getElementById('chat-input').focus();
  document.querySelectorAll('.msg-item').forEach(el => el.classList.remove('active-thread'));
  document.getElementById('thread-' + other_id)?.classList.add('active-thread');
  await renderChatMessages(
    other_id,
    other_name
  );

  // refresh inbox first
  await renderInbox();

  // then restore selected conversation
  document
    .getElementById('thread-' + other_id)
    ?.classList.add('active-thread');
  scheduleMessagePoll();
}

/* ── Open conversation ─────────────────────────────────────────────
   Shows the latest 200 messages. "Show earlier messages" loads the 200
   before those. New messages are added to the end (never a full redraw),
   so loaded history and your scroll position are kept. */
const chatState = {otherId: null, otherName: '', firstId: 0, lastId: 0, hasMore: false, loadingEarlier: false};

function chatBubbleHTML(m, otherName){
  const isMe = Number(m.sender_id) === Number(currentUser.id);
  const sender = isMe ? 'You' : String(m.sender_name || otherName || 'User');
  const safeBody = escapeHTML(m.body || '').replace(/\n/g, '<br>');
  return `<div class="chat-row" data-msg-id="${Number(m.id)}">
      <div class="chat-meta ${isMe ? 'mine' : ''}">${escapeHTML(sender)} · ${escapeHTML(formatMessageStamp(m.sent_at))}</div>
      <div class="chat-bubble ${isMe ? 'mine' : 'theirs'}">${safeBody}</div>
    </div>`;
}

function chatEarlierButtonHTML(){
  return chatState.hasMore
    ? '<div class="chat-earlier"><button type="button" class="btn btn-outline btn-sm" id="chat-earlier-btn" onclick="loadEarlierMessages(this)">Show earlier messages</button></div>'
    : '';
}

async function renderChatMessages(other_id, other_name, {showLoading = true} = {}){
  const box = document.getElementById('chat-messages');
  if(!box || !currentUser) return;

  const userIdAtStart = Number(currentUser.id);
  const threadIdAtStart = Number(other_id);
  if(showLoading){
    box.innerHTML = '<div style="padding:16px;color:#999;font-size:13px">Loading...</div>';
  }

  try {
    const res = await fetch(`api/get_messages.php?other_id=${Number(other_id)}`);
    const data = await res.json();
    if(!currentUser || Number(currentUser.id) !== userIdAtStart || Number(activeThread) !== threadIdAtStart) return;
    if(!res.ok || !data.success) throw new Error(data.error || UI_MESSAGES.load);

    const messages = data.messages || [];
    Object.assign(chatState, {
      otherId: threadIdAtStart,
      otherName: other_name,
      firstId: messages.length ? Number(messages[0].id) : 0,
      lastId: messages.length ? Number(messages[messages.length - 1].id) : 0,
      hasMore: !!data.has_more
    });

    if(messages.length === 0){
      box.innerHTML = emptyStateHTML({icon:'message-square', title:'No messages yet', text:'Say hello! Your conversation will appear here.', compact:true});
      return;
    }
    box.innerHTML = chatEarlierButtonHTML() + messages.map(m => chatBubbleHTML(m, other_name)).join('');
    box.scrollTop = box.scrollHeight;
  } catch(err){
    if(showLoading){
      box.innerHTML = '<div style="padding:16px;color:#b91c1c;font-size:13px">Unable to load data. Please try again.</div>';
    }
  }
}

/* Adds the 200 messages before the oldest one shown, keeping the view in place. */
async function loadEarlierMessages(button){
  const box = document.getElementById('chat-messages');
  if(!box || !chatState.otherId || !chatState.firstId || chatState.loadingEarlier) return;
  const threadId = chatState.otherId;
  chatState.loadingEarlier = true;
  if(button) setButtonLoading(button, true, '⟳ Loading...');
  try {
    const res = await fetch(`api/get_messages.php?other_id=${threadId}&before_id=${chatState.firstId}`);
    const data = await res.json();
    if(Number(activeThread) !== threadId) return;
    if(!res.ok || !data.success) throw new Error(data.error || UI_MESSAGES.load);
    const older = data.messages || [];
    const heightBefore = box.scrollHeight, topBefore = box.scrollTop;
    box.querySelector('.chat-earlier')?.remove();
    chatState.hasMore = !!data.has_more;
    if(older.length) chatState.firstId = Number(older[0].id);
    box.insertAdjacentHTML('afterbegin', chatEarlierButtonHTML() + older.map(m => chatBubbleHTML(m, chatState.otherName)).join(''));
    box.scrollTop = topBefore + (box.scrollHeight - heightBefore);   /* stay on the same message */
  } catch(err){
    showToast(err.message || UI_MESSAGES.load);
    if(button) setButtonLoading(button, false);
  } finally {
    chatState.loadingEarlier = false;
  }
}

/* Adds messages newer than the last one shown (after sending, or from polling). */
async function appendNewMessages(){
  const box = document.getElementById('chat-messages');
  if(!box || !activeThread || Number(chatState.otherId) !== Number(activeThread)) return;
  if(!chatState.lastId){
    return renderChatMessages(activeThread, chatState.otherName, {showLoading: false});
  }
  const threadId = Number(activeThread);
  try {
    const res = await fetch(`api/get_messages.php?other_id=${threadId}&after_id=${chatState.lastId}`);
    const data = await res.json();
    if(Number(activeThread) !== threadId || !res.ok || !data.success) return;
    const fresh = (data.messages || []).filter(m => Number(m.id) > chatState.lastId);
    if(!fresh.length) return;
    const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    const mineSent = fresh.some(m => Number(m.sender_id) === Number(currentUser.id));
    box.insertAdjacentHTML('beforeend', fresh.map(m => chatBubbleHTML(m, chatState.otherName)).join(''));
    chatState.lastId = Number(fresh[fresh.length - 1].id);
    if(nearBottom || mineSent) box.scrollTop = box.scrollHeight;
  } catch(err){ /* try again on the next check */ }
}

async function sendMessage(){
  if(!activeThread) return;
  const inp  = document.getElementById('chat-input');
  const button = document.getElementById('chat-send-btn');
  const body = inp.value.trim();
  if(!body) return;
  if(!setButtonLoading(button, true, '⟳ Sending...')) return;
  inp.disabled = true;

  try {
    const res  = await fetch('api/send_message.php', {
      method:  'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        receiver_id: activeThread,
        body
      })
    });
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success){
      showToast(data.error || UI_MESSAGES.generic);
      return;
    }
    inp.value = '';
    await appendNewMessages();
    renderInbox({showLoading:false});
  } catch(err){
    showToast(UI_MESSAGES.network);
  } finally {
    setButtonLoading(button, false);
    inp.disabled = false;
    inp.focus();
  }
}
function openMessageTo(user_id, name){
  showPage('messages');
  setTimeout(() => openThread(user_id, name || 'User'), 100);
}

/* ── NEW MESSAGE: recipient picker ──────────────────────────────────────
   The server decides who can be messaged (config/messaging.php, RA 10173).
   Searching uses the same Trie data structure as Find Services. */

const RECIPIENT_GROUPS = [
  { key: 'hoa',      label: 'HOA Office' },
  { key: 'recent',   label: 'Recent' },
  { key: 'provider', label: 'Service Providers' },
  { key: 'business', label: 'Businesses' },
  { key: 'resident', label: 'Residents' }
];

/* Trie variant for the picker: keeps every match (no 6-result cap). */
class RecipientTrie extends Trie {
  _collect(node, prefix, results){
    if(node.isEnd) results.push({word: prefix, data: node.data});
    for(const char in node.children){
      this._collect(node.children[char], prefix + char, results);
    }
  }
}

let messageRecipients = [];
let recipientTrie = new RecipientTrie();
let recipientMatches = [];

function buildRecipientTrie(people){
  recipientTrie = new RecipientTrie();
  people.forEach(person => {
    const words = new Set([
      person.full_name,
      person.detail,
      ...String(person.full_name).split(/\s+/),
      ...String(person.detail).split(/\s+/)
    ].map(w => String(w || '').trim()).filter(w => w.length > 1));
    /* "\u0001" + id keeps two people with the same word as separate entries */
    words.forEach(w => recipientTrie.insert(w + '\u0001' + person.id, person));
  });
}

async function openNewMessageModal(){
  const list = document.getElementById('msg-to-list');
  document.getElementById('msg-body').value = '';
  clearRecipient(false);
  list.innerHTML = '<div class="recipient-empty">Loading…</div>';
  openModal('new-message-modal');

  try {
    const res = await fetch('api/get_message_recipients.php');
    const data = await res.json();
    if(!res.ok || !data.success){
      list.innerHTML = '<div class="recipient-empty">Unable to load recipients.</div>';
      return;
    }
    messageRecipients = data.recipients || [];
    buildRecipientTrie(messageRecipients);
    document.getElementById('msg-to-hint').textContent = currentUser.isAdmin
      ? 'As HOA admin you can message any active account.'
      : 'You can message the HOA Office, service providers, business owners, and people you have talked to before.';
    renderRecipientList();
    setTimeout(() => document.getElementById('msg-to-search').focus(), 50);
  } catch(err){
    list.innerHTML = '<div class="recipient-empty">Unable to load recipients.</div>';
  }
}

function renderRecipientList(){
  const list = document.getElementById('msg-to-list');
  const query = document.getElementById('msg-to-search').value.trim();

  let people;
  if(query){
    const seen = new Set();
    people = recipientTrie.search(query)
      .map(r => r.data)
      .filter(p => !seen.has(p.id) && seen.add(p.id));
  } else {
    people = messageRecipients;
  }

  recipientMatches = [];
  const html = RECIPIENT_GROUPS.map(g => {
    const inGroup = people
      .filter(p => p.grp === g.key)
      .sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));
    if(!inGroup.length) return '';
    const rows = inGroup.map(p => {
      const idx = recipientMatches.push(p) - 1;
      const initials = String(p.full_name).split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase();
      return `<button type="button" class="recipient-item" role="option" data-idx="${idx}" onclick="chooseRecipient(${idx})">
        <span class="recipient-avatar recipient-avatar-${g.key}">${g.key === 'hoa' ? icon('home') : escapeHTML(initials)}</span>
        <span class="recipient-text">
          <strong>${escapeHTML(p.grp === 'hoa' ? 'HOA Office' : p.full_name)}</strong>
          <small>${escapeHTML(p.grp === 'hoa' ? p.full_name : p.detail)}</small>
        </span>
      </button>`;
    }).join('');
    return `<div class="recipient-group"><div class="recipient-group-label">${g.label}</div>${rows}</div>`;
  }).join('');

  list.innerHTML = html || `<div class="recipient-empty">${query
    ? 'No match. Residents who are not providers or business owners can only be messaged after you have a conversation or request with them.'
    : 'No recipients available.'}</div>`;
  highlightRecipient(query ? 0 : -1);
}

let recipientActive = -1;
function highlightRecipient(idx){
  recipientActive = idx;
  document.querySelectorAll('#msg-to-list .recipient-item').forEach(el => {
    el.classList.toggle('active', Number(el.dataset.idx) === idx);
    if(Number(el.dataset.idx) === idx) el.scrollIntoView({block: 'nearest'});
  });
}

function recipientSearchKey(e){
  if(e.key === 'ArrowDown'){ e.preventDefault(); highlightRecipient(Math.min(recipientActive + 1, recipientMatches.length - 1)); }
  else if(e.key === 'ArrowUp'){ e.preventDefault(); highlightRecipient(Math.max(recipientActive - 1, 0)); }
  else if(e.key === 'Enter'){ e.preventDefault(); if(recipientMatches[recipientActive]) chooseRecipient(recipientActive); }
}

function chooseRecipient(idx){
  const p = recipientMatches[idx];
  if(!p) return;
  const name = p.grp === 'hoa' ? 'HOA Office' : p.full_name;
  const hidden = document.getElementById('msg-to');
  hidden.value = p.id;
  hidden.dataset.name = p.full_name;
  const chosen = document.getElementById('msg-to-chosen');
  chosen.innerHTML = `<span class="recipient-chosen-name">${escapeHTML(name)}</span>
    <span class="recipient-chosen-detail">${escapeHTML(p.grp === 'hoa' ? p.full_name : p.detail)}</span>
    <button type="button" class="recipient-change" onclick="clearRecipient(true)">Change</button>`;
  chosen.hidden = false;
  document.getElementById('msg-to-search-wrap').hidden = true;
  document.getElementById('msg-to-list').hidden = true;
  document.getElementById('msg-to-hint').hidden = true;
  document.getElementById('msg-body').focus();
}

function clearRecipient(focus){
  const hidden = document.getElementById('msg-to');
  hidden.value = '';
  hidden.dataset.name = '';
  document.getElementById('msg-to-chosen').hidden = true;
  document.getElementById('msg-to-search-wrap').hidden = false;
  document.getElementById('msg-to-list').hidden = false;
  document.getElementById('msg-to-hint').hidden = false;
  document.getElementById('msg-to-search').value = '';
  if(focus){ renderRecipientList(); document.getElementById('msg-to-search').focus(); }
}

async function sendNewMessage(){

  const select =
    document.getElementById('msg-to');

  const bodyInput =
    document.getElementById('msg-body');

  const receiverId =
    select.value;

  const body =
    bodyInput.value.trim();


  if(!receiverId){
    showToast('Please select a recipient.');
    return;
  }


  if(!body){
    showToast('Please type a message.');
    return;
  }


  try {

    const res =
      await fetch(
        'api/send_message.php',
        {
          method: 'POST',

          headers: {
            'Content-Type': 'application/json'
          },

          body: JSON.stringify({
            receiver_id: receiverId,
            body: body
          })
        }
      );


    const data =
      await res.json();


    if(!res.ok || !data.success){

      showToast(
        data.error || UI_MESSAGES.generic
      );

      return;
    }


    const recipientName =
      select.dataset.name || 'User';


    bodyInput.value = '';

    closeModal(
      'modal-new-message-modal'
    );


    showToast(
      'Message sent successfully.'
    );


    // Open the conversation immediately
    showPage('messages');

    setTimeout(() => {

      openThread(
        receiverId,
        recipientName
      );

    }, 100);


  } catch(err){


    showToast(
      UI_MESSAGES.generic
    );

  }

}

// ── NOTICES ──────────────────────────────────────────────────────────────
async function renderNotices(filter){

  const list =
    document.getElementById(
      'notices-list'
    );

  list.innerHTML =
    '<p class="text-muted" style="padding:16px">Loading...</p>';


  try {

    const res =
      await fetch(
        'api/get_notices.php'
      );

    const data =
      await res.json();


    if(
      !res.ok ||
      !data.success
    ){

      throw new Error(
        data.error ||
        'Unable to load data. Please try again.'
      );

    }


    let items =
      data.notices || [];


    if(filter !== 'all'){

      items =
        items.filter(
          n => n.type === filter
        );

    }


    if(items.length === 0){

      list.innerHTML =
        '<p class="text-muted" style="padding:16px">No notices in this category.</p>';

      return;
    }


    list.innerHTML =
      items.map(n => {

        const id =
          Number(n.id);

        const type =
          ['urgent', 'info', 'normal']
            .includes(n.type)
              ? n.type
              : 'normal';


        const typeLabel =
          type === 'urgent'
            ? 'Urgent'
            : type === 'info'
            ? 'Event'
            : 'Maintenance';


        const safeBody =
          escapeHTML(
            n.body || ''
          ).replace(
            /\n/g,
            '<br>'
          );


        return `
          <div class="notice-item ${type}">

            <div class="notice-top">

              <div>

                <div class="notice-title">
                  ${escapeHTML(n.title)}
                </div>

                <div class="notice-date">

                  ${escapeHTML(formatDate(n.posted_at,{month:'long',day:'numeric',year:'numeric'}))}

                  ·

                  ${escapeHTML(
                    n.full_name
                  )}

                </div>

              </div>


              <span class="notice-type ${type}">
                ${typeLabel}
              </span>

            </div>

            ${noticeScheduleHTML(n.event_date)}

            <div class="notice-body">
              ${safeBody}
            </div>


            <div class="notice-footer">

              <button
                class="like-btn ${n.user_liked ? 'liked' : ''}"
                id="like-${id}"
                data-like-notice="${id}"
              >
                ${icon('thumbs-up')} ${Number(n.likes) || 0}
              </button>


              ${currentUser.isAdmin
                ? `
                  <div class="notice-admin-actions">

                    <button
                      class="btn btn-outline btn-sm edit-notice-btn"
                      data-notice-id="${id}"
                    >
                      Edit
                    </button>

                    <button
                      class="btn btn-danger btn-sm delete-notice-btn"
                      data-notice-id="${id}"
                    >
                      Delete
                    </button>

                  </div>
                `
                : ''
              }

            </div>

          </div>
        `;

      }).join('');


    list
      .querySelectorAll(
        '[data-like-notice]'
      )
      .forEach(button => {

        button.addEventListener(
          'click',
          () => {

            toggleLike(
              Number(
                button.dataset.likeNotice
              ),
              filter
            );

          }
        );

      });


    if(currentUser.isAdmin){

      list
        .querySelectorAll(
          '.edit-notice-btn'
        )
        .forEach(button => {

          button.addEventListener(
            'click',
            () => {

              const id =
                Number(
                  button.dataset.noticeId
                );


              const notice =
                items.find(
                  n =>
                    Number(n.id) === id
                );


              if(!notice){
                return;
              }


              const type =
                ['urgent', 'info', 'normal']
                  .includes(notice.type)
                    ? notice.type
                    : 'normal';


              editNotice(
                id,
                String(
                  notice.title || ''
                ),
                String(
                  notice.body || ''
                ),
                type,
                String(
                  notice.event_date || ''
                )
              );

            }
          );

        });


      list
        .querySelectorAll(
          '.delete-notice-btn'
        )
        .forEach(button => {

          button.addEventListener(
            'click',
            () => {

              deleteNotice(
                Number(
                  button.dataset.noticeId
                )
              );

            }
          );

        });

    }


  } catch(err){

    list.innerHTML =
      '<p class="text-muted" style="padding:16px">Unable to load data. Please try again.</p>';

  }

}

async function toggleLike(notice_id, filter){
  try {
    const res  = await fetch('api/like_notice.php', {
      method:  'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        notice_id
      })
    });
    const data = await res.json().catch(() => ({}));
    if(res.ok && data.success){
      renderNotices(filter);
    } else {
      showToast(data.error || UI_MESSAGES.generic);
    }
  } catch(err){
    showToast(UI_MESSAGES.network);
  }
}
function filterNotices(type,btn){
  document.querySelectorAll('#page-notices .tab-btn').forEach(b=>b.classList.remove('active'));btn.classList.add('active');renderNotices(type);
}
async function postNotice(){
  const editId = document.getElementById('ntc-edit-id').value;
  const title  = document.getElementById('ntc-title').value.trim();
  const body   = document.getElementById('ntc-body').value.trim();
  const type   = document.getElementById('ntc-type').value;
  const event_date = document.getElementById('ntc-date').value || '';

  if(!title || !body){ showToast('Please fill in all fields.'); return; }

  const isEdit = !!editId;
  const url    = isEdit ? 'update_notice.php' : 'post_notice.php';
  const payload = isEdit
    ? {
        notice_id: parseInt(editId),
        title,
        body,
        type,
        event_date
      }
    : {
        title,
        body,
        type,
        event_date
      };

  try {
    const res  = await fetch('api/' + url, {
      method:  'POST',
      headers: {'Content-Type':'application/json'},
      body:    JSON.stringify(payload)
    });
    const data = await res.json();
    if(!res.ok){ showToast(data.error || UI_MESSAGES.generic); return; }

    document.getElementById('ntc-title').value   = '';
    document.getElementById('ntc-body').value    = '';
    document.getElementById('ntc-date').value    = '';
    document.getElementById('ntc-edit-id').value = '';
    closeModal('modal-notice-modal');
    showToast(isEdit ? 'Notice updated!' : 'Notice posted!');
    renderNotices('all');
    renderDashNotices();
  } catch(err){
    showToast(UI_MESSAGES.network);
  }
}

// ── PROFILE ──────────────────────────────────────────────────────────────
function renderProfile(){

  if(!currentUser) return;

  const nameParts =
    currentUser.name.split(' ');

  const first =
    nameParts[0] || '';

  const last =
    nameParts.slice(1).join(' ') || '';

  const isAdmin =
    currentUser.isAdmin;


  document.getElementById(
    'prof-big-avatar'
  ).textContent =
    currentUser.initials;


  document.getElementById(
    'prof-display-name'
  ).textContent =
    currentUser.name;


  document.getElementById(
    'prof-display-email'
  ).textContent =
    currentUser.email || '';


  document.getElementById(
    'profile-info-title'
  ).textContent =
    isAdmin
      ? 'Administrator Information'
      : 'Resident Information';


  document.getElementById(
    'prof-display-loc'
  ).innerHTML = profileLocationHTML(isAdmin);


  document.getElementById(
    'prof-first'
  ).value = first;


  document.getElementById(
    'prof-last'
  ).value = last;


  document.getElementById(
    'prof-email'
  ).value =
    currentUser.email || '';


  document.getElementById(
    'prof-contact'
  ).value =
    currentUser.contact || '';


  const blockInput =
    document.getElementById(
      'prof-block'
    );

  const lotInput =
    document.getElementById(
      'prof-lot'
    );


  if(isAdmin){

    blockInput.value = '';
    lotInput.value = '';

    blockInput.readOnly = false;
    lotInput.readOnly = false;

    blockInput
      .closest('.form-group')
      .style.display = 'none';
    const blockLotHelp = document.getElementById('prof-blocklot-help');
    if(blockLotHelp) blockLotHelp.style.display = 'none';

    lotInput
      .closest('.form-group')
      .style.display = 'none';

  } else {

    blockInput
      .closest('.form-group')
      .style.display = '';
    const blockLotHelpShown = document.getElementById('prof-blocklot-help');
    if(blockLotHelpShown) blockLotHelpShown.style.display = '';

    lotInput
      .closest('.form-group')
      .style.display = '';

    blockInput.value =
      stripAddressPrefix(currentUser.block, 'Block');

    lotInput.value =
      stripAddressPrefix(currentUser.lot, 'Lot');

    blockInput.readOnly = true;
    lotInput.readOnly = true;
    blockInput.title = 'Block is managed by the HOA after account approval.';
    lotInput.title = 'Lot is managed by the HOA after account approval.';
    /* Shown as plain text (not a box) because it can't be edited here. */
    /* Shown in a summary box (not as boxes to type in) because it can't be edited here. */
    const blockLotText = document.getElementById('prof-blocklot-text');
    if(blockLotText) blockLotText.textContent = formatBlockLot(currentUser.block, currentUser.lot);

  }

}

async function saveProfile(){

  const first =
    document
      .getElementById('prof-first')
      .value
      .trim();

  const last =
    document
      .getElementById('prof-last')
      .value
      .trim();

  const email =
    document
      .getElementById('prof-email')
      .value
      .trim()
      .toLowerCase();

  const contact =
    document
      .getElementById('prof-contact')
      .value
      .trim()
      .replace(/[\s()\-]/g, '');

  const isAdmin = currentUser.isAdmin;

  if(!first || !last){
    showToast('Please fill in your full name.');
    return;
  }

  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
    showToast('Please enter a valid email address.');
    return;
  }

  if(contact && !/^(09\d{9}|\+639\d{9})$/.test(contact)){
    showToast('Use a valid Philippine mobile number.');
    return;
  }

  const full = `${first} ${last}`.replace(/\s+/g, ' ').trim();

  try {
    const res = await fetch(
      'api/update_profile.php',
      {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          full_name:full,
          email,
          contact_number:contact
        })
      }
    );

    const data = await res.json().catch(() => ({}));

    if(!res.ok || !data.success){
      showToast(data.error || UI_MESSAGES.generic);
      return;
    }

    currentUser.name = full;
    currentUser.email = email;
    currentUser.contact = contact;
    currentUser.initials = `${first[0] || ''}${last[0] || ''}`.toUpperCase();

    document.getElementById('prof-display-name').textContent = full;
    document.getElementById('prof-display-email').textContent = email;
    document.getElementById('prof-display-loc').innerHTML = profileLocationHTML(isAdmin);

    document.getElementById('prof-big-avatar').textContent = currentUser.initials;
    document.getElementById('header-name').textContent = full;
    document.getElementById('header-avatar').textContent = currentUser.initials;
    document.getElementById('header-role').textContent =
      isAdmin
        ? 'HOA Administrator · HOA Office'
        : `${currentUser.role} · ${formatBlockLot(currentUser.block, currentUser.lot)}`;

    document.getElementById('sidebar-user-label').textContent = 'Logged in as ' + full;

    const a = document.getElementById('profile-alert');
    a.textContent = '';
    const message = document.createElement('div');
    message.className = 'alert alert-success';
    message.textContent = 'Profile updated successfully! Block and Lot remain HOA-managed.';
    a.appendChild(message);
    setTimeout(() => { a.textContent = ''; }, 3000);

  } catch(err){
    showToast(UI_MESSAGES.network);
  }
}

async function changePassword(){
  const cur = document.getElementById('pw-current').value;
  const nw  = document.getElementById('pw-new').value;
  const cf  = document.getElementById('pw-confirm').value;

  if(!cur || !nw || !cf){ showToast('Please fill in all password fields.'); return; }
  if(nw !== cf){ showToast('New passwords do not match.'); return; }
  if(nw.length < 6 || nw.length > 255){ showToast('Password must be between 6 and 255 characters.'); return; }

  try {
    const res  = await fetch('api/change_password.php', {
      method:  'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        current:      cur,
        new_password: nw,
        confirm:      cf
      })
    });
    const data = await res.json();
    if(!res.ok){ showToast(data.error || UI_MESSAGES.generic); return; }

    ['pw-current','pw-new','pw-confirm'].forEach(id => document.getElementById(id).value = '');
    showToast('Password changed successfully!');

  } catch(err){
    showToast(UI_MESSAGES.network);
  }
}
/* ── MY LISTINGS ─────────────────────────────────────────────────────────
   "Your listing first, edit second". One account can list several
   services (up to maxServices); each is reviewed by the HOA on its own and
   has its own rating and jobs done. The account becomes a provider when the
   HOA approves a service; until then My Services shows only the
   My Listings tab with the application status. */

let myListings = [];
let maxServices = 5;
let editingListingId = null;

/* Re-reads the role and listings from the server and updates the sidebar and header. */
async function refreshMyListingStatus(){
  try {
    const res = await fetch('api/get_my_service.php');
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success) return null;

    myListings = Array.isArray(data.listings) ? data.listings : [];
    maxServices = Number(data.max_services) || 5;

    if(data.role && data.role !== currentUser.dbRole){
      currentUser.dbRole = data.role;
      currentUser.role = data.role === 'admin' ? 'HOA Administrator' : data.role === 'provider' ? 'Service Provider' : 'Resident';
      const headerRole = document.getElementById('header-role');
      if(headerRole) headerRole.textContent = currentUser.role + (currentUser.lot ? ' · ' + formatBlockLot(currentUser.block, currentUser.lot) : '');
    }

    const providerNav = document.getElementById('provider-nav');
    if(providerNav){
      providerNav.style.display = (!currentUser.isAdmin && (currentUser.dbRole === 'provider' || myListings.length)) ? 'flex' : 'none';
    }
    return data;
  } catch(err){
    return null;
  }
}

/* "+ List My Service" / "+ Add another service": one account can list
   several services, up to maxServices. */
function openListMyService(){
  if(myListings.length >= maxServices){
    showPage('myservices');
    setTimeout(() => switchMyServicesTab('listing'), 50);
    showToast(`You can list up to ${maxServices} services. Remove one to add another.`);
    return;
  }
  /* Availability is one status for the person: only asked for the first service. */
  if(!document.getElementById('modal-list-service-modal').classList.contains('open') && !getDocPickerFiles('ls').length) renderDocPicker('ls');
  const availField = document.getElementById('ls-avail')?.closest('.form-group');
  if(availField) availField.hidden = myListings.length > 0;
  openModal('list-service-modal');
}

async function loadMyServicesPage(){
  await refreshMyListingStatus();
  const isProvider = currentUser.dbRole === 'provider';

  document.getElementById('ms-status-card').hidden = !isProvider;
  document.getElementById('ms-tabs').hidden = !isProvider;
  document.getElementById('ms-subtitle').textContent = isProvider
    ? 'Manage your services and incoming requests.'
    : 'Follow your service application. Incoming requests appear here once the HOA approves a service.';

  if(isProvider){
    if(myListings.length) updateAvailabilityUI(myListings[0].availability);
    if(document.getElementById('ms-tab-requests').classList.contains('active')) loadIncomingRequests();
  } else {
    switchMyServicesTab('listing');
  }
  cancelEditListing();
  renderMyListing();
}

/* One compact row per service, so several services fit without much scrolling. */
const LISTING_BADGE = {
  approved: { cls:'approved', icon:'check-circle', label:'Approved' },
  pending:  { cls:'pending',  icon:'clock',        label:'Waiting for HOA' },
  rejected: { cls:'rejected', icon:'x-circle',     label:'Not approved' }
};

function myListingCardHTML(L){
  const st = LISTING_BADGE[L.verification_status] || LISTING_BADGE.pending;
  const rating = Number(L.rating) || 0;
  const ratingCount = Number(L.rating_count) || 0;
  const jobs = Number(L.total_jobs) || 0;
  const id = Number(L.id);
  const editing = editingListingId === id;
  const hasPin = !!Number(L.map_lat);
  const docs = Number(L.doc_count) || 0;
  const note = L.verification_status === 'rejected'
    ? 'The HOA did not approve this service, or it was disabled. Edit it and save to send it for review again.'
    : L.verification_status === 'pending'
      ? 'Not shown to residents yet. You can still edit it while you wait.'
      : '';

  return `
    <div class="panel my-listing-card my-listing-row" data-listing-id="${id}">
      <div class="my-listing-row-main">
        <div class="my-listing-row-top">
          <span class="my-listing-row-title">${escapeHTML(L.title || '')}</span>
          <span class="my-listing-category">${escapeHTML(L.category || 'Other')}</span>
          <span class="my-listing-badge my-listing-badge-${st.cls}">${icon(st.icon)} ${escapeHTML(st.label)}</span>
        </div>
        <div class="my-listing-row-desc">${L.description ? escapeHTML(L.description) : '<em>No description yet.</em>'}</div>
        <div class="my-listing-row-meta">
          <span><span class="my-listing-stars">★</span> ${rating ? `${rating.toFixed(1)}${ratingCount ? ` (${ratingCount})` : ''}` : 'No ratings yet'}</span>
          <span>${jobs} job${jobs === 1 ? '' : 's'} completed</span>
          <span class="my-listing-row-pin ${hasPin ? 'is-set' : 'is-missing'}">${icon('map-pin')} ${hasPin ? 'Location pinned' : 'No location pin – click Edit'}</span>
          <button type="button" class="my-listing-row-docs" onclick="openMyListingDocuments(${id})">${icon('paperclip')} ${docs ? `${docs} document${docs === 1 ? '' : 's'}` : 'Add documents'}</button>
        </div>
        ${note ? `<div class="my-listing-row-note my-listing-row-note-${st.cls}">${escapeHTML(note)}</div>` : ''}
      </div>
      <div class="my-listing-row-actions">
        <button class="btn btn-primary btn-sm my-listing-edit-btn" onclick="editMyListing(${id})" ${editing ? 'hidden' : ''}>${L.verification_status === 'rejected' ? 'Edit and resubmit' : 'Edit'}</button>
        <button class="btn btn-outline btn-sm my-listing-remove" onclick="removeMyListing(${id})">Remove</button>
      </div>
    </div>`;
}

function renderMyListing(){
  const view = document.getElementById('my-listing-view');
  if(!view) return;

  if(!myListings.length){
    view.innerHTML = `<div class="panel"><div class="panel-body">${emptyStateHTML({
      icon:'tool', title:"You haven't listed a service yet",
      text:'Offer a service to your neighbours. It appears in Find Services once the HOA approves it.',
      action:{label:'+ List My Service', onclick:"openListMyService()"}
    })}</div></div>`;
    return;
  }

  const full = myListings.length >= maxServices;
  view.innerHTML = `
    <div class="my-listings-head">
      <div>
        <strong>Your services</strong>
        <span>${myListings.length} of ${maxServices}. Each service is reviewed by the HOA on its own and has its own rating.</span>
      </div>
      <button class="btn btn-primary btn-sm" onclick="openListMyService()" ${full ? 'disabled title="You reached the limit. Remove a service to add another."' : ''}>+ Add another service</button>
    </div>
    <div class="my-listings-list">${myListings.map(myListingCardHTML).join('')}</div>`;
}

function editMyListing(id){
  const L = myListings.find(x => Number(x.id) === Number(id));
  if(!L) return;
  editingListingId = Number(L.id);
  const cat = document.getElementById('svc-cat');
  if(L.category && ![...cat.options].some(o => o.value === L.category)){
    cat.add(new Option(L.category, L.category));
  }
  document.getElementById('svc-title').value = L.title || '';
  cat.value = L.category || '';
  document.getElementById('svc-desc').value = L.description || '';
  document.getElementById('svc-consent').checked = false;
  document.getElementById('svc-consent-wrap').hidden = !!L.display_consent_at;
  closeRoadPinPicker('svc');
  setRoadPinValue('svc', L.map_lat, L.map_lng);
  waitForRoadGraph().then(() => { if(editingListingId === Number(L.id)) setRoadPinValue('svc', L.map_lat, L.map_lng); });
  updateMyListingDocsSummary(L);

  const notes = {
    pending:  'Saving keeps this service in line for HOA approval.',
    approved: 'Changes to the title, category or description go to the HOA for approval. This service is hidden from residents until it is approved again.',
    rejected: 'Saving sends this service to the HOA for review again.'
  };
  document.getElementById('my-listing-note').textContent = notes[L.verification_status] || notes.pending;
  document.getElementById('my-listing-form-title').textContent =
    (L.verification_status === 'rejected' ? 'Edit and Resubmit: ' : 'Edit: ') + (L.title || 'Service');

  /* Show the form right under the service being edited. */
  const form = document.getElementById('my-listing-form');
  const card = document.querySelector(`.my-listing-card[data-listing-id="${editingListingId}"]`);
  if(card) card.after(form);
  form.hidden = false;
  document.querySelectorAll('.my-listing-edit-btn').forEach(btn => {
    btn.hidden = btn.closest('.my-listing-card')?.dataset.listingId === String(editingListingId);
  });
  form.scrollIntoView({behavior:'smooth', block:'start'});
  setTimeout(() => document.getElementById('svc-title').focus(), 300);
}

/* Supporting documents of the service being edited (js/documents.js). */
function updateMyListingDocsSummary(L){
  const el = document.getElementById('svc-docs-summary');
  if(!el || !L) return;
  const n = Number(L.doc_count) || 0;
  el.textContent = n ? `${n} document${n === 1 ? '' : 's'} uploaded.` : 'No documents yet.';
}

function openMyListingDocuments(id = editingListingId){
  const L = myListings.find(x => Number(x.id) === Number(id));
  if(!L) return;
  openDocumentsModal('service', L.id, L.title, async () => {
    await refreshMyListingStatus();
    const keep = editingListingId;
    renderMyListing();
    if(keep){
      const card = document.querySelector(`.my-listing-card[data-listing-id="${keep}"]`);
      const form = document.getElementById('my-listing-form');
      if(card && form && !form.hidden) card.after(form);
      document.querySelectorAll('.my-listing-edit-btn').forEach(btn => { btn.hidden = btn.closest('.my-listing-card')?.dataset.listingId === String(keep); });
      updateMyListingDocsSummary(myListings.find(x => Number(x.id) === keep));
    }
  });
}

function cancelEditListing(){
  editingListingId = null;
  const form = document.getElementById('my-listing-form');
  if(form){
    form.hidden = true;
    /* Park the form back below the list so a redraw does not remove it. */
    const view = document.getElementById('my-listing-view');
    if(view && form.previousElementSibling !== view) view.after(form);
  }
  document.querySelectorAll('.my-listing-edit-btn').forEach(btn => { btn.hidden = false; });
}

async function submitServiceListing(){
  if(!editingListingId){ showToast('Choose a service to edit first.'); return; }
  const title = document.getElementById('svc-title').value.trim();
  const cat   = document.getElementById('svc-cat').value;
  const desc  = document.getElementById('svc-desc').value.trim();

  if(!title){ showToast('Please enter a service title.'); return; }
  if(!cat){ showToast('Please select a category.'); return; }

  const consentNeeded = !document.getElementById('svc-consent-wrap').hidden;
  const display_consent = document.getElementById('svc-consent').checked === true;
  if(consentNeeded && !display_consent){ showToast('Please agree to show your listing details to residents.'); return; }
  if(!requireRoadPin('svc')) return;

  try {
    const res = await fetch('api/submit_service.php', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        service_id: editingListingId,
        title, category: cat, description: desc, display_consent,
        map_lat: getRoadPin('svc')?.lat ?? null, map_lng: getRoadPin('svc')?.lng ?? null
      })
    });
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success){
      showToast(data.error || 'Submission failed.');
      return;
    }
    showToast(data.message);
    if(data.unchanged) return;
    await loadMyServicesPage();
  } catch(err){
    showToast(UI_MESSAGES.network);
  }
}

// ── RATINGS ──────────────────────────────────────────────────────────────
async function openRateModal(providerName, providerId, preferredRequestId=null, serviceId=0){
  const nameEl = document.getElementById('rate-name');
  const requestSelect = document.getElementById('rate-request');
  const help = document.getElementById('rate-request-help');
  const submitBtn = document.getElementById('rating-submit-btn');

  nameEl.textContent = providerName;
  nameEl.dataset.providerId = providerId;
  document.getElementById('rate-review').value = '';
  selectedStar = 0;
  rateableRequests = [];
  document.querySelectorAll('.star-btn').forEach(b => b.classList.remove('lit'));

  requestSelect.innerHTML = '<option value="">Loading completed services...</option>';
  requestSelect.disabled = true;
  help.textContent = 'Checking your completed service requests...';
  submitBtn.textContent = 'Submit Review';
  submitBtn.disabled = true;

  openModal('rate-modal');

  try {
    /* From a service card, only that service's completed jobs are listed. */
    const res = await fetch(`api/get_rateable_requests.php?provider_id=${encodeURIComponent(providerId)}&service_id=${encodeURIComponent(Number(serviceId) || 0)}`);
    const data = await res.json().catch(() => ({}));

    if(!res.ok || !data.success){
      throw new Error(data.error || 'Unable to load completed services.');
    }

    rateableRequests = Array.isArray(data.requests) ? data.requests : [];

    if(rateableRequests.length === 0){
      closeModal('modal-rate-modal');
      showToast('You can review this provider after one of your service requests is completed.');
      return;
    }

    requestSelect.innerHTML = rateableRequests.map(request => {
      const dateSource = request.completed_at || request.preferred_date || request.requested_at;
      const dateLabel = dateSource
        ? formatDate(dateSource, {month:'short', day:'numeric', year:'numeric'})
        : 'Completed job';
      const state = request.rated ? ' • Rated' : ' • Not rated';
      return `<option value="${Number(request.request_id)}">${escapeHTML(request.service_type || 'Service')} • ${escapeHTML(dateLabel)}${state}</option>`;
    }).join('');

    const preferred = rateableRequests.find(r => Number(r.request_id) === Number(preferredRequestId));
    const firstUnrated = rateableRequests.find(r => !r.rated);
    const selected = preferred || firstUnrated || rateableRequests[0];

    requestSelect.value = String(selected.request_id);
    requestSelect.disabled = false;
    submitBtn.disabled = false;
    loadRatingForRequest(selected.request_id);

  } catch(err){
    closeModal('modal-rate-modal');
    showToast(err.message || UI_MESSAGES.load);
  }
}

function loadRatingForRequest(requestId){
  const request = rateableRequests.find(r => Number(r.request_id) === Number(requestId));
  const help = document.getElementById('rate-request-help');
  const submitBtn = document.getElementById('rating-submit-btn');

  selectedStar = request?.rated ? Number(request.stars) || 0 : 0;
  document.getElementById('rate-review').value = request?.rated ? (request.review || '') : '';

  document.querySelectorAll('.star-btn').forEach((button, index) => {
    button.classList.toggle('lit', index < selectedStar);
  });

  if(request?.rated){
    help.textContent = 'You already reviewed this completed job. You can update that review.';
    submitBtn.textContent = 'Update Review';
  } else {
    help.textContent = 'This review will be attached to this completed service request.';
    submitBtn.textContent = 'Submit Review';
  }
}

function setStar(n){
  selectedStar = n;
  document.querySelectorAll('.star-btn').forEach((b,i) => b.classList.toggle('lit', i < n));
}

async function submitRating(triggerBtn){
  const providerId = Number(document.getElementById('rate-name').dataset.providerId || 0);
  const requestId = Number(document.getElementById('rate-request').value || 0);
  const review = document.getElementById('rate-review').value.trim();
  const button = resolveActionButton(triggerBtn) || document.getElementById('rating-submit-btn');

  if(!requestId){ showToast('Please select a completed service request.'); return; }
  if(!selectedStar){ showToast('Please select a star rating.'); return; }
  if(!providerId){ showToast('Provider not found.'); return; }
  if(review.length > 1000){ showToast('Review must be 1,000 characters or fewer.'); return; }

  if(!setButtonLoading(button, true, '⟳ Submitting...')) return;

  try {
    const res = await fetch('api/submit_rating.php', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        request_id: requestId,
        provider_id: providerId,
        stars: selectedStar,
        review
      })
    });
    const data = await res.json().catch(() => ({}));

    if(!res.ok || !data.success){
      showToast(data.error || 'Unable to submit the review. Please try again.');
      return;
    }

    closeModal('modal-rate-modal');
    showToast(data.message || 'Review submitted successfully.');
    await Promise.allSettled([
      renderServices(),
      renderDashRequests()
    ]);

  } catch(err){
    showToast(UI_MESSAGES.network);
  } finally {
    setButtonLoading(button, false);
  }
}

// ── SERVICE REQUEST ───────────────────────────────────────────────────────
async function submitRequest(){

  const provider_id =
    document.getElementById('req-provider-display')
      .dataset.providerId;

  const service_type =
    document.getElementById('req-type')
      .textContent.trim();

  const preferred_date =
    document.getElementById('req-date')
      .value;

  const preferred_time =
    document.getElementById('req-time')
      .value;

  const notes =
    document.getElementById('req-desc')
      .value.trim();

  if(!provider_id || !service_type){
    showToast('Please select a provider first.');
    return;
  }

  if(!preferred_date){
    showToast('Please pick a date on the calendar.');
    return;
  }

  if(!preferred_time){
    showToast('Please choose a time on the wheel.');
    return;
  }

  if(new Date(`${preferred_date}T${preferred_time}`) <= new Date()){
    showToast('Please pick a time later than now.');
    return;
  }

  try {

    const res = await fetch(
      'api/submit_request.php',
      {
        method:'POST',
        headers:{
          'Content-Type':'application/json'
        },
        body:JSON.stringify({
          provider_id,
          service_id: Number(document.getElementById('req-provider-display').dataset.serviceId) || 0,
          service_type,
          preferred_date,
          preferred_time,
          notes
        })
      }
    );

    const data = await res.json();

    if(!res.ok){
      showToast(
        data.error || UI_MESSAGES.generic
      );
      refreshRequestCalendar();
      return;
    }

    closeModal('modal-request-modal');

    showToast(
      data.message || 'Service request submitted.'
    );

    renderDashRequests();

  } catch(err){

    showToast(
      UI_MESSAGES.network
    );

  }
}

async function submitBusiness(){

  const business_name =
    document.getElementById('biz-name')
      .value.trim();

  const category =
    document.getElementById('biz-category')
      .value;

  const contact_number =
    document.getElementById('biz-contact')
      .value.trim();

  const block =
    document.getElementById('biz-block')
      .value.trim();

  const lot =
    document.getElementById('biz-lot')
      .value.trim();

  const operating_hours =
    document.getElementById('biz-hours')
      .value.trim();

  const description =
    document.getElementById('biz-description')
      .value.trim();


  if(!business_name){
    showToast('Please enter the business name.');
    return;
  }

  if(!category){
    showToast('Please select a category.');
    return;
  }

  if(!block || !lot){
    showToast('Please enter the business Block and Lot.');
    return;
  }
  if(contact_number && !/^(09\d{9}|\+639\d{9})$/.test(contact_number)){
    showToast('Enter a valid Philippine mobile number, e.g. 09171234567.');
    return;
  }
  /* The permit number field was removed; the admin reads it from the photo. */
  const permit_number =
    (document.getElementById('biz-permit-number')?.value || '')
      .trim();
  const permit_expiry =
    document.getElementById('biz-permit-expiry')
      .value;
  const disclosure_consent =
    document.getElementById('biz-consent')
      .checked === true;
  if(!disclosure_consent){
    showToast('Please agree to show the listed business details publicly.');
    return;
  }
  if(!requireRoadPin('biz')) return;
  if(!requireDocPicker('biz')) return;


  try {

    /* FormData keeps the request format the server already accepts. */
    const form = new FormData();
    form.append('business_name', business_name);
    form.append('category', category);
    form.append('description', description);
    form.append('block', block);
    form.append('lot', lot);
    form.append('contact_number', contact_number);
    form.append('operating_hours', operating_hours);
    form.append('permit_number', permit_number);
    form.append('permit_expiry', permit_expiry);
    form.append('disclosure_consent', disclosure_consent ? '1' : '0');
    const bizPin = getRoadPin('biz');
    if(bizPin){
      form.append('map_lat', bizPin.lat);
      form.append('map_lng', bizPin.lng);
    }
    /* Business permit and other supporting documents (js/documents.js). */
    getDocPickerFiles('biz').forEach(f => form.append('documents[]', f, f.name));
    const res = await fetch(
      'api/submit_business.php',
      {
        method:'POST',
        body: form
      }
    );
    const data = await res.json().catch(() => ({}));


    if(!res.ok || !data.success){

      showToast(
        data.error ||
        UI_MESSAGES.generic
      );

      return;
    }


    closeModal(
      'modal-list-business-modal'
    );


    document.getElementById('biz-name').value = '';
    document.getElementById('biz-category').value = '';
    document.getElementById('biz-contact').value = '';
    document.getElementById('biz-block').value = '';
    document.getElementById('biz-lot').value = '';
    document.getElementById('biz-hours').value = '';
    document.getElementById('biz-description').value = '';
    document.getElementById('biz-permit-expiry').value = '';
    document.getElementById('biz-consent').checked = false;
    document.getElementById('biz-permit-number').value = '';
    clearRoadPin('biz');
    closeRoadPinPicker('biz');
    clearDocPicker('biz');


    showToast(
      data.message ||
      'Business submitted for admin review.'
    );

  } catch(err){

    showToast(
      UI_MESSAGES.network
    );

  }
}

async function submitListService(){

  const title =
    document.getElementById('ls-title')
      .value.trim();

  const cat =
    document.getElementById('ls-cat')
      .value;

  const desc =
    document.getElementById('ls-desc')
      .value.trim();

  const avail =
    document.getElementById('ls-avail')
      .value;

  if(!title){
    showToast('Please enter a service title.');
    return;
  }

  if(!cat){
    showToast('Please choose a category.');
    return;
  }

  if(!desc){
    showToast('Please enter a service description.');
    return;
  }

  const display_consent =
    document.getElementById('ls-consent')
      ?.checked === true;

  if(!display_consent){
    showToast('Please agree to show your listing details to residents.');
    return;
  }

  if(!requireRoadPin('ls')) return;

  try {

    const res = await fetch(
      'api/submit_service.php',
      {
        method:'POST',

        headers:{
          'Content-Type':'application/json'
        },

        body:JSON.stringify({
          title,
          category:cat,
          description:desc,
          availability:avail,
          display_consent,
          map_lat: getRoadPin('ls')?.lat ?? null,
          map_lng: getRoadPin('ls')?.lng ?? null
        })
      }
    );

    const data = await res.json();

    if(!res.ok || !data.success){

      showToast(
        data.error ||
        UI_MESSAGES.generic
      );

      return;
    }

    closeModal(
      'modal-list-service-modal'
    );

    /* Supporting documents are sent right after the listing is created. */
    let docUploadProblem = '';
    const lsFiles = getDocPickerFiles('ls');
    if(lsFiles.length && data.service_id){
      try {
        await uploadListingDocuments('service', data.service_id, lsFiles);
      } catch(err){
        docUploadProblem = 'Your listing was submitted, but the documents were not uploaded: ' + err.message + ' You can add them in My Services.';
      }
    }
    clearDocPicker('ls');

    document.getElementById('ls-title').value = '';
    document.getElementById('ls-desc').value = '';
    clearRoadPin('ls');
    closeRoadPinPicker('ls');

    document.getElementById(
      'ls-avail'
    ).value = 'available';

    showToast(
      docUploadProblem ||
      data.message ||
      'Service listing submitted for review.'
    );

    /* Show My Services so the applicant can follow the review. */
    if(document.getElementById('page-myservices')?.classList.contains('active')) loadMyServicesPage();
    else refreshMyListingStatus();

  } catch(err){

    showToast(
      UI_MESSAGES.network
    );

  }
}

// ── MODALS / CONFIRM ──────────────────────────────────────────────────────
function openModal(id){document.getElementById('modal-'+id).classList.add('open');}
function openPrivacyNotice(event){
  if(event) event.preventDefault();
  openModal('privacy-modal');
}

/*
  Accounts created before the Privacy Notice existed (or that accepted an
  older version) are asked once to accept it after signing in.
*/
async function checkPrivacyConsent(){
  try {
    const res = await fetch('api/privacy_consent.php');
    const data = await res.json().catch(() => ({}));
    if(res.ok && data.success && data.required){
      const box = document.getElementById('privacy-consent-check');
      if(box) box.checked = false;
      openModal('privacy-consent-modal');
    }
  } catch(err){
    /* Network problems should not block the app; the check runs again next sign-in. */
  }
}

async function acceptPrivacyConsent(button){
  if(document.getElementById('privacy-consent-check')?.checked !== true){
    showToast('Please tick the box to accept the Privacy Notice.');
    return;
  }

  try {
    const res = await fetch('api/privacy_consent.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accept: true })
    });
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success){
      showToast(data.error || UI_MESSAGES.generic);
      return;
    }
    closeModal('modal-privacy-consent-modal');
    showToast(data.message || 'Thank you. Your consent has been recorded.');
  } catch(err){
    showToast(UI_MESSAGES.network);
  }
}

async function doLogoutNow(){
  try {
    await pushSignOut();
    await fetch('api/logout.php', { method: 'POST' });
  } catch(err){
    /* Reload below clears the screen either way. */
  }
  window.location.reload();
}
function closeModal(id){document.getElementById(id).classList.remove('open');}
let confirmCallback=null;
let confirmCancelCallback=null;
function showConfirm(title,msg,cb,onCancel=null){
  document.getElementById('confirm-title').textContent=title;document.getElementById('confirm-msg').textContent=msg;
  confirmCallback=cb;confirmCancelCallback=onCancel;document.getElementById('confirm-dialog').classList.add('open');
}
/* onCancel runs only when the user backs out (e.g. to reset a dropdown). */
function closeConfirm(){
  document.getElementById('confirm-dialog').classList.remove('open');
  confirmCallback=null;
  const onCancel=confirmCancelCallback;
  confirmCancelCallback=null;
  if(typeof onCancel==='function') onCancel();
}
document.getElementById('confirm-ok-btn').onclick=async function(){
  if(!confirmCallback) return;
  const callback = confirmCallback;
  confirmCancelCallback = null; // confirmed, so closing afterwards is not a cancel
  if(!setButtonLoading(this, true, '⟳ Processing...')) return;
  try {
    await callback();
  } finally {
    setButtonLoading(this, false);
    closeConfirm();
  }
};
document.querySelectorAll('.modal-overlay').forEach(o=>o.addEventListener('click',e=>{if(e.target===o && !o.dataset.locked)o.classList.remove('open');}));

// ── NAVIGATION ───────────────────────────────────────────────────────────
function showPage(id){
  /* The Professionals page was merged into Find Services (List view).
     Old links and notifications that point to it open the list instead. */
  if(id === 'professionals'){
    setServiceView('list', false, false);   // show the list, but keep the saved preference
    id = 'services';
  }

  /*
    Residents/providers must never
    remain on an Admin-only page.
  */
  if(
    (id === 'admin' || id === 'analytics') &&
    !currentUser?.isAdmin
  ){
    id = 'dashboard';
  }


  const page =
    document.getElementById(
      'page-' + id
    );

  if(!page) return;

  /* Opening a different page starts at its top, not where the last page was scrolled. */
  if(!page.classList.contains('active')){
    window.scrollTo({top: 0, left: 0, behavior: 'instant'});
  }


  /*
    Completely hide every main page.
    Do not rely only on the active class.
  */
  document
    .querySelectorAll('.page')
    .forEach(p => {

      p.classList.remove('active');
      p.style.display = 'none';

    });


  document
    .querySelectorAll('.nav-item')
    .forEach(n => {

      n.classList.remove('active');

    });


  /*
    Show only the requested page.
  */
  page.classList.add('active');
  page.style.display = 'block';


  document
    .querySelectorAll('.nav-item')
    .forEach(n => {

      if(
        n
          .getAttribute('onclick')
          ?.includes("'" + id + "'")
      ){

        n.classList.add('active');

      }

    });


  if(
    id === 'analytics' ||
    id === 'dashboard'
  ){

    setTimeout(
      animateBars,
      200
    );

  }


  if(id === 'profile'){
    renderProfile();
  }


  if(id === 'map'){

    if(!sgpsMap){
      initMap();
    } else {
      sgpsMap.invalidateSize();
    }

  }


  if(id === 'services'){
    renderServices();
  }


  if(id === 'businesses'){
    loadBusinesses();
  }


  /* the dashboard numbers stay current each time you come back to it */
  if(id === 'dashboard' && currentUser && dashboardShownBefore){
    loadDashboardStats();
    renderDashRequests();
  }
  if(id === 'dashboard') dashboardShownBefore = true;

  if(id === 'messages'){
    renderInbox();
    if(activeThread) appendNewMessages();
  }
  if(currentUser) scheduleMessagePoll();   /* fast rhythm only while a chat is open */


  if(id === 'admin'){
    showAdminTab(adminCurrentTab);
    if(adminCurrentTab !== 'pending') renderAdminPending();   /* keeps the service-listings badge current */
    refreshAdminTabBadges();
  }


  if(id === 'myservices'){

    loadMyServicesPage();

  }


  if(id === 'analytics'){
    loadAnalytics();
  }

}

async function loadLots(){
  const tbody = document.getElementById('lots-table');
  tbody.innerHTML = '<tr><td colspan="6" class="table-state">Loading...</td></tr>';

  try {
    const res = await fetch('api/get_lots.php');
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success) throw new Error(data.error || UI_MESSAGES.load);

    adminLotsCache = data.lots || [];

    if(adminLotsCache.length === 0){
      tbody.innerHTML = emptyRowHTML(6, {icon:'home', title:'No lot records yet', text:'Add lots one at a time, or import the HOA list from a CSV file.'});
      return;
    }

    tbody.innerHTML = adminLotsCache.map(l => {
      const status = ['occupied','vacant'].includes(l.status) ? l.status : 'unknown';
      const badgeClass = status === 'occupied' ? 'badge-green' : status === 'vacant' ? 'badge-gold' : 'badge-gray';
      const typeLabel = String(l.type || '—').replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());

      const historicalMeta = l.record_origin === 'historical'
        ? `<div style="font-size:10px;color:var(--mid-gray);margin-top:4px">Existing record${l.historical_since ? ` · since ${escapeHTML(formatDate(l.historical_since,{month:'short',day:'numeric',year:'numeric'}))}` : ''}</div>`
        : '';

      return `<tr>
        <td><strong>${escapeHTML(formatBlockLot(l.block, l.lot_number))}</strong>${historicalMeta}</td>
        <td>${escapeHTML(l.owner_name || '—')}</td>
        <td>${escapeHTML(typeLabel)}</td>
        <td><span class="badge ${badgeClass}">${escapeHTML(capitalize(status))}</span></td>
        <td>${escapeHTML(formatDate(l.updated_at,{month:'short',day:'numeric',year:'numeric'}))}</td>
        <td>
          ${manageButtonHTML('lot', Number(l.id))}
        </td>
      </tr>`;
    }).join('');
  } catch(err){
    adminLotsCache = [];
    tbody.innerHTML = '<tr><td colspan="6" class="table-state table-state-error">Unable to load data. Please try again.</td></tr>';
  }
}

async function loadAdminRequests(){
  const tbody = document.getElementById('requests-table');
  tbody.innerHTML = '<tr><td colspan="6" class="table-state">Loading...</td></tr>';

  try {
    const res = await fetch('api/get_requests.php?view=admin');
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success) throw new Error(data.error || 'Unable to load data. Please try again.');
    const requests = data.requests || [];

    setAdminTabBadge(
      'requests',
      requests.filter(
        request => request.status === 'pending'
      ).length
    );

    if(requests.length === 0){
      tbody.innerHTML = emptyRowHTML(6, {icon:'clipboard', title:'No service requests yet', text:'Requests between residents and providers will be listed here.'});
      return;
    }

    const validStatuses = ['pending','confirmed','done','cancelled'];
    tbody.innerHTML = requests.map(r => {
      const status = validStatuses.includes(r.status) ? r.status : 'pending';
      const badgeClass = requestStatusBadgeClass(status);
      const transitions = getRequestTransitions(status);
      const allowedOptions = [status, ...transitions];
      return `<tr>
        <td><strong>${escapeHTML(r.requester_name)}</strong><br><small>${escapeHTML(formatBlockLot(r.requester_block, r.requester_lot))}</small></td>
        <td>${escapeHTML(r.service_type)}</td>
        <td>${escapeHTML(r.provider_name || '—')}</td>
        <td>${escapeHTML(formatSchedule(r.preferred_date, r.preferred_time, true))}<br><small class="muted-inline">Requested ${escapeHTML(formatDate(r.requested_at,{month:'short',day:'numeric'}))}</small></td>
        <td><span class="badge ${badgeClass}">${escapeHTML(capitalize(status))}</span></td>
        <td>
          <div class="request-status-wrap">
            <select
              class="request-status-select"
              data-id="${Number(r.id)}"
              data-current-status="${status}"
              aria-label="Change request status"
              ${transitions.length === 0 ? 'disabled' : ''}>
              ${allowedOptions.map(option => `<option value="${option}" ${status===option?'selected':''}>${capitalize(option)}${status===option?' (Current)':''}</option>`).join('')}
            </select>
            <span class="request-status-loading">
              <span class="notice-spinner"></span>
              Updating...
            </span>
          </div>
        </td>
      </tr>`;
    }).join('');

    tbody.querySelectorAll('.request-status-select').forEach(select => {
      select.addEventListener('change', () => {
        const previousStatus = select.dataset.currentStatus;
        updateRequestStatus(
          Number(select.dataset.id),
          select.value,
          select,
          previousStatus
        );
      });
    });
  } catch(err){
    tbody.innerHTML = '<tr><td colspan="6" class="table-state table-state-error">Unable to load data. Please try again.</td></tr>';
  }
}

function updateBusinessStatus(
  id,
  status,
  disabling = false
){

  const action =
    disabling
      ? 'Disable'
      : status === 'approved'
        ? 'Approve'
        : 'Reject';


  showConfirm(

    action + ' Business',

    disabling
      ? 'Disable this business listing? It will no longer appear to residents.'
      : `${action} this business listing?`,

    async () => {

      try {

        const res =
          await fetch(
            'api/update_business_status.php',
            {
              method:'POST',

              headers:{
                'Content-Type':'application/json'
              },

              body:JSON.stringify({
                id,
                status
              })
            }
          );


        const data =
          await res.json();


        if(!res.ok || !data.success){

          showToast(
            data.error ||
            UI_MESSAGES.generic
          );

          return;
        }


        showToast(
          disabling
            ? 'Business listing disabled. You can approve it again or delete it now.'
            : status === 'approved'
              ? 'Business listing approved.'
              : 'Business listing rejected.'
        );


        loadAdminBusinesses();
        if(
          document
            .getElementById('page-businesses')
            ?.classList.contains('active')
        ){
          loadBusinesses();
        }


      } catch(err){

        showToast(
          UI_MESSAGES.network
        );

      }

    }

  );
}

/* Confirmation wording for request status changes (providers and admins). */
function requestStatusConfirmText(status, forAdmin=false){
  const notify = forAdmin
    ? 'The resident and provider will be notified.'
    : 'The resident will be notified.';
  if(status === 'confirmed'){
    return { title: 'Confirm Request', message: `Accept this service request? ${notify}` };
  }
  if(status === 'done'){
    return { title: 'Mark as Done', message: `Mark this request as done? The resident will be able to rate the service. This can't be undone. ${notify}` };
  }
  return { title: 'Cancel Request', message: `Cancel this request? This can't be undone. ${forAdmin ? notify : 'The resident will be notified.'}` };
}

async function updateRequestStatus(
  id,
  status,
  select,
  previousStatus
){

  // Frontend guard mirrors the backend state machine. Even if a dropdown is
  // manipulated in DevTools, the UI will not intentionally send an invalid jump.
  if(!getRequestTransitions(previousStatus).includes(status)){
    if(select) select.value = previousStatus;
    showToast(`Cannot change a request from ${capitalize(previousStatus)} to ${capitalize(status)}.`);
    return;
  }

  const { title, message } = requestStatusConfirmText(status, true);
  showConfirm(
    title,
    message,
    () => applyAdminRequestStatus(id, status, select, previousStatus),
    () => { if(select) select.value = previousStatus; }  // backed out: restore the dropdown
  );
}

async function applyAdminRequestStatus(id, status, select, previousStatus){

  const wrapper =
    select?.closest('.request-status-wrap');

  const loading =
    wrapper?.querySelector('.request-status-loading');

  if(select){
    select.disabled = true;
  }

  if(loading){
    loading.style.display = 'inline-flex';
  }

  try {

    const res = await fetch(
      'api/update_request_status.php',
      {
        method: 'POST',
        headers: {
          'Content-Type':'application/json'
        },
        body: JSON.stringify({
          id,
          status
        })
      }
    );

    const data = await res
      .json()
      .catch(() => ({}));

    if(res.ok && data.success){

      if(select){
        select.dataset.currentStatus = status;
      }

      showToast('Request status updated.');
      await loadAdminRequests();

    } else {

      if(select){
        select.value = previousStatus;
      }

      showToast(
        data.error || UI_MESSAGES.generic
      );

    }

  } catch(err){

    if(select){
      select.value = previousStatus;
    }

    showToast(UI_MESSAGES.network);

  } finally {

    if(
      select &&
      document.body.contains(select)
    ){
      select.disabled = false;
    }

    if(
      loading &&
      document.body.contains(loading)
    ){
      loading.style.display = 'none';
    }

  }
}
async function loadIncomingRequests(){
  const tbody = document.getElementById('incoming-requests-body');
  if(!tbody) return;
  tbody.innerHTML = '<tr><td colspan="6" class="table-state">Loading...</td></tr>';

  try {
    const res = await fetch('api/get_requests.php?view=provider');
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success) throw new Error(data.error || 'Unable to load data. Please try again.');
    const requests = data.requests || [];

    if(requests.length === 0){
      tbody.innerHTML = emptyRowHTML(6, {icon:'inbox', title:'No incoming requests yet', text:'When a resident books your service, the request shows here so you can confirm it.'});
      return;
    }

    const validStatuses = ['pending','confirmed','done','cancelled'];
    tbody.innerHTML = requests.map(r => {
      const name = String(r.requester_name || 'Resident');
      const initials = name.split(/\s+/).filter(Boolean).map(n=>n[0]).join('').slice(0,2).toUpperCase();
      const status = validStatuses.includes(r.status) ? r.status : 'pending';
      return `<tr class="incoming-request-row">
        <td><div class="request-resident"><div class="request-avatar">${escapeHTML(initials)}</div><div><strong>${escapeHTML(name)}</strong><span>${escapeHTML(formatBlockLot(r.requester_block, r.requester_lot))}</span></div></div></td>
        <td><span class="request-service">${escapeHTML(r.service_type)}</span></td>
        <td><span class="request-notes">${escapeHTML(r.notes || '—')}</span></td>
        <td><span class="request-date">${escapeHTML(formatSchedule(r.preferred_date, r.preferred_time))}</span></td>
        <td><span class="request-status ${status}"><span class="request-status-dot"></span>${escapeHTML(capitalize(status))}</span></td>
        <td><div class="request-actions">
          ${status === 'pending' ? `<button class="btn btn-primary btn-sm" onclick="updateIncomingRequest(${Number(r.id)},'confirmed',this)">Confirm</button>` : ''}
          ${status === 'confirmed' ? `<button class="btn btn-primary btn-sm" onclick="updateIncomingRequest(${Number(r.id)},'done',this)">Done</button>` : ''}
          ${status !== 'done' && status !== 'cancelled' ? `<button class="btn btn-sm request-cancel-btn" onclick="updateIncomingRequest(${Number(r.id)},'cancelled',this)">Cancel</button>` : '<span class="request-no-action">—</span>'}
        </div></td>
      </tr>`;
    }).join('');

    const pending = requests.filter(r => r.status === 'pending').length;
    const badge = document.getElementById('provider-badge');
    if(badge){ badge.textContent = pending; badge.style.display = pending > 0 ? 'inline-block' : 'none'; }
  } catch(err){
    tbody.innerHTML = '<tr><td colspan="6" class="table-state table-state-error">Unable to load data. Please try again.</td></tr>';
  }
}

async function updateIncomingRequest(id, status, triggerBtn){
  const { title, message } = requestStatusConfirmText(status, false);
  showConfirm(title, message, () => applyIncomingRequest(id, status, triggerBtn));
}

async function applyIncomingRequest(id, status, triggerBtn){
  const button = resolveActionButton(triggerBtn);
  const label = status === 'confirmed' ? '⟳ Confirming...' : status === 'done' ? '⟳ Completing...' : '⟳ Cancelling...';
  if(!setButtonLoading(button, true, label)) return;

  try {
    const res  = await fetch('api/update_request_status.php', {
      method:  'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        id,
        status
      })
    });
    const data = await res.json();
    if(res.ok && data.success){
      showToast('Request updated.');
      loadIncomingRequests();
    } else {
      showToast(data.error || UI_MESSAGES.generic);
    }
  } catch(err){
    showToast(UI_MESSAGES.network);
  } finally {
    setButtonLoading(button, false);
  }
}

/* Admin → Residents. Loaded once, then filtered in the browser by the search box. */
let allResidents = [];

async function loadResidents(){
  const tbody = document.getElementById('residents-table');
  tbody.innerHTML = '<tr><td colspan="6" class="table-state">Loading...</td></tr>';

  try {
    const res = await fetch('api/get_residents.php');
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success) throw new Error(data.error || 'Unable to load data. Please try again.');
    allResidents = data.residents || [];
    renderResidents();
  } catch(err){
    tbody.innerHTML = '<tr><td colspan="6" class="table-state table-state-error">Unable to load data. Please try again.</td></tr>';
  }
}

let residentsShown = [];

function renderResidents(){
  const tbody = document.getElementById('residents-table');
  if(!tbody) return;

  if(allResidents.length === 0){
    tbody.innerHTML = emptyRowHTML(6, {icon:'users', title:'No residents found', text:'Approved accounts will appear here.'});
    return;
  }

  /* Every word typed must appear in the name, email, block/lot or phone number. */
  const words = String(document.getElementById('residents-search')?.value || '').toLowerCase().split(/\s+/).filter(Boolean);
  const residents = words.length
    ? allResidents.filter(r => {
        const text = [r.full_name, r.email, formatBlockLot(r.block, r.lot), r.block, r.lot, r.contact_number].join(' ').toLowerCase();
        return words.every(w => text.includes(w));
      })
    : allResidents;

  if(residents.length === 0){
    tbody.innerHTML = emptyRowHTML(6, {icon:'search', title:'No residents match', text:'Try a name, email, block/lot or phone number.', action:{label:'Clear search', primary:false, onclick:"document.getElementById('residents-search').value='';renderResidents()"}});
    return;
  }

  tbody.innerHTML = residents.map((r, i) => {
    const role = ['resident','provider'].includes(r.role) ? r.role : 'resident';
    const status = ['active','pending','suspended'].includes(r.status) ? r.status : 'suspended';
    return `<tr>
      <td><div style="font-weight:600">${escapeHTML(r.full_name)}</div><div style="font-size:11px;color:#999">${escapeHTML(r.email)}</div></td>
      <td>${escapeHTML(formatBlockLot(r.block, r.lot))}</td>
      <td>${escapeHTML(r.contact_number || '—')}</td>
      <td><span class="badge ${role==='provider'?'badge-gold':'badge-green'}">${escapeHTML(capitalize(role))}</span></td>
      <td><span class="badge ${status==='active'?'badge-green':status==='pending'?'badge-gold':'badge-red'}">${escapeHTML(capitalize(status))}</span></td>
      <td><div class="manage-cell">${manageButtonHTML('resident', i)}</div></td>
    </tr>`;
  }).join('');

  residentsShown = residents;
}

/* Admin > Residents > Edit Block/Lot: for a resident who moved within the
   subdivision or registered the wrong lot. Residents can't change it themselves. */
let residentLotTarget = null;

function openResidentLotEdit(resident){
  residentLotTarget = resident;
  document.getElementById('rl-name').textContent = resident.full_name || 'Resident';
  document.getElementById('rl-current').textContent = formatBlockLot(resident.block, resident.lot) || '—';
  document.getElementById('rl-block').value = String(resident.block || '').replace(/^Block\s+/i, '');
  document.getElementById('rl-lot').value = String(resident.lot || '').replace(/^Lot\s+/i, '');
  openModal('resident-lot-modal');
  setTimeout(() => document.getElementById('rl-block').select(), 100);
}

async function saveResidentLot(button){
  if(!residentLotTarget) return;
  const block = document.getElementById('rl-block').value.trim();
  const lot = document.getElementById('rl-lot').value.trim();
  if(!block || !lot){ showToast('Enter both the new Block and Lot.'); return; }
  if(button && !setButtonLoading(button, true, '⟳ Saving...')) return;
  try {
    const data = await postJSON('api/admin_update_resident_lot.php', {user_id: Number(residentLotTarget.id), block, lot});
    const target = allResidents.find(r => Number(r.id) === Number(residentLotTarget.id));
    if(target){ target.block = data.block; target.lot = data.lot; }
    closeModal('modal-resident-lot-modal');
    renderResidents();
    showToast(data.message || 'Address updated.', 'success');
  } catch(err){
    showToast(err.message);
  } finally {
    if(button) setButtonLoading(button, false);
  }
}

async function toggleResidentStatus(id, status, name){
  const actionText = status === 'suspended' ? 'suspend' : 'activate';

  showConfirm(
    status === 'suspended' ? 'Suspend Resident' : 'Activate Resident',
    `Are you sure you want to ${actionText} ${name}'s account?`,
    async () => {
      try {
        const res = await fetch('api/update_user_status.php', {
          method: 'POST',
          headers: {'Content-Type':'application/json'},
          body: JSON.stringify({id, status})
        });
        const data = await res.json();

        if(res.ok && data.success){
          showToast(`${name} has been ${status === 'suspended' ? 'suspended' : 'activated'}.`);
          loadResidents();
        } else {
          showToast(data.error || UI_MESSAGES.generic);
        }
      } catch(err){
        showToast(UI_MESSAGES.network);
      }
    }
  );
}

function editNotice(id, title, body, type, eventDate=''){
  document.getElementById('ntc-edit-id').value = id;
  document.getElementById('ntc-title').value   = title;
  document.getElementById('ntc-body').value    = body;
  document.getElementById('ntc-type').value    = type;
  document.getElementById('ntc-date').value    = eventDate || '';
  openModal('notice-modal');
}

/* Schedule chip for notices with an event date (e.g. garbage collection). */
function noticeScheduleHTML(eventDate){
  if(!eventDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(eventDate))) return '';

  const today = new Date();
  const todayKey = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0')
  ].join('-');

  let state = 'upcoming';
  let stateLabel = 'Upcoming';
  if(eventDate === todayKey){ state = 'today'; stateLabel = 'Today'; }
  else if(eventDate < todayKey){ state = 'past'; stateLabel = 'Done'; }

  const dateText = formatDate(eventDate, {weekday:'short', month:'long', day:'numeric', year:'numeric'});

  return `<div class="notice-schedule ${state}">
    <span class="notice-schedule-icon" aria-hidden="true">${icon('calendar')}</span>
    <span>Scheduled: <strong>${escapeHTML(dateText)}</strong></span>
    <span class="notice-schedule-state">${stateLabel}</span>
  </div>`;
}

async function deleteNotice(notice_id){
  showConfirm('Delete Notice', 'Are you sure you want to delete this notice? This cannot be undone.', async () => {
    try {
      const res  = await fetch('api/delete_notice.php', {
        method:  'POST',
        headers: {'Content-Type':'application/json'},
        body:    JSON.stringify({notice_id})
      });
      const data = await res.json().catch(() => ({}));
      if(res.ok && data.success){
        showToast('Notice deleted.');
        renderNotices('all');
        renderDashNotices();
      } else {
        showToast(data.error || UI_MESSAGES.generic);
      }
    } catch(err){
      showToast(UI_MESSAGES.network);
    }
  });
}

// ── TOAST ─────────────────────────────────────────────────────────────────
let toastTimer=null;
document.addEventListener('click', event => {
  const center = document.querySelector('.notification-center');
  if(center && !center.contains(event.target)){
    closeNotificationPanel();
  }
});

document.addEventListener('keydown', event => {
  if(event.key === 'Escape'){
    closeNotificationPanel();
  }
});

document.addEventListener('visibilitychange', () => {
  if(!document.hidden && currentUser){
    loadNotifications({silent:true});
  }
});

function showToast(msg, type='auto'){
  const t=document.getElementById('toast');
  const text=String(msg || UI_MESSAGES.generic);
  const looksLikeError=/^(unable|cannot|could not|failed|invalid|error|please|your security token|session expired)/i.test(text);
  const looksLikeSuccess=/(success|updated|submitted|approved|confirmed|completed|saved|posted|sent|linked)/i.test(text);
  const resolvedType=type === 'auto' ? (looksLikeError ? 'error' : looksLikeSuccess ? 'success' : 'info') : type;

  t.textContent=text;
  t.classList.remove('error','success','info');
  t.classList.add(resolvedType,'show');

  if(toastTimer) clearTimeout(toastTimer);
  toastTimer=setTimeout(() => t.classList.remove('show'), 3000);
}

function switchMyServicesTab(tab){
  document.querySelectorAll('#page-myservices .tab-content').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('#page-myservices .tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('ms-tab-' + tab).classList.add('active');
  document.getElementById('ms-tab-btn-' + tab).classList.add('active');
  if(tab === 'requests') loadIncomingRequests();
  if(tab === 'schedule') loadMySchedule();
  if(tab === 'demand') loadServiceDemand();
}

/* My Services → In Demand: a bar chart of services residents searched for
   in the last 90 days but couldn't find (only search words, never who). */
async function loadServiceDemand(){
  const box = document.getElementById('demand-chart');
  if(!box) return;
  box.innerHTML = '<div class="sched-note">Loading…</div>';
  try {
    const res = await fetch('api/get_service_demand.php');
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success) throw new Error(data.error || UI_MESSAGES.load);
    const items = Array.isArray(data.searches) ? data.searches : [];
    if(!items.length){
      box.innerHTML = '<div class="demand-empty">No unmet searches right now. When residents search for a service that nobody offers yet, it will show here.</div>';
      return;
    }
    const max = Math.max(...items.map(i => Number(i.times) || 0), 1);
    box.innerHTML = items.map((item, i) => {
      const times = Number(item.times) || 0;
      const last = item.last_searched ? formatDate(item.last_searched, {month:'short', day:'numeric'}) : '';
      return `
        <div class="demand-row ${i === 0 ? 'is-top' : ''}" title="${escapeHTML(item.term)}: ${times} searches">
          <span class="demand-label">${escapeHTML(item.term)}</span>
          <div class="demand-track"><div class="demand-bar" style="width:${Math.max(6, Math.round(times / max * 100))}%"></div></div>
          <span class="demand-value">${times} search${times === 1 ? '' : 'es'}${last ? `<small>last ${escapeHTML(last)}</small>` : ''}</span>
        </div>`;
    }).join('');
  } catch(err){
    box.innerHTML = `<div class="demand-empty">${escapeHTML(err.message || UI_MESSAGES.load)}</div>`;
  }
}

function openRequestFor(user_id, provider_name, service_title, service_id = 0){
  document.getElementById('req-provider-display').textContent = provider_name;
  document.getElementById('req-type').textContent        = service_title;
  document.getElementById('req-loc').textContent         = formatBlockLot(currentUser.block, currentUser.lot);
  document.getElementById('req-desc').value = '';
  // Store provider and service ids for submission (a provider can list several services)
  document.getElementById('req-provider-display').dataset.providerId = user_id;
  document.getElementById('req-provider-display').dataset.serviceId = Number(service_id) || 0;
  openModal('request-modal');
  /* Calendar and scroll-wheel time picker (js/schedule.js): past days,
     times that have passed today and times near another booking can't be picked. */
  loadRequestCalendar(user_id);
}

async function setAvailability(status){
  try {
    const res = await fetch('api/update_availability.php', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ availability: status })
    });

    const data = await res.json();

    if(res.ok && data.success){
      currentUser.availability = status;
      updateAvailabilityUI(status);
      if(myListings.length){ myListings.forEach(L => { L.availability = status; }); renderMyListing(); }
      showToast('Status updated to ' + status);
    } else {
      showToast(data.error || UI_MESSAGES.generic);
    }

  } catch(err){
    showToast(UI_MESSAGES.network);
  }
}

function updateAvailabilityUI(status){

  document.querySelectorAll('.avail-btn').forEach(btn => {
    btn.classList.toggle(
      'active',
      btn.dataset.val === status
    );
  });

  const labels = {
    available: 'Currently available',
    busy: 'Currently busy',
    offline: 'Currently offline'
  };

  const el = document.getElementById('avail-current');

  if(el){
    el.textContent = labels[status] || '';
  }
}

async function loadProviderReviews(providerId, serviceId = 0){
  const summary = document.getElementById('pd-review-summary');
  const list = document.getElementById('pd-reviews');

  if(!summary || !list) return;

  const providerKey = String(providerId || '') + ':' + String(serviceId || 0);
  list.dataset.providerId = providerKey;

  summary.textContent = 'Loading ratings...';
  list.innerHTML = '<div class="review-empty">Loading reviews...</div>';

  try {
    const res = await fetch(
      `api/get_provider_reviews.php?provider_id=${encodeURIComponent(providerId)}&service_id=${encodeURIComponent(Number(serviceId) || 0)}`
    );

    const data = await res.json().catch(() => ({}));

    if(!res.ok || !data.success){
      throw new Error(data.error || UI_MESSAGES.load);
    }

    // Ignore a late response if another provider was opened meanwhile.
    if(list.dataset.providerId !== providerKey) return;

    const reviews = Array.isArray(data.reviews) ? data.reviews : [];
    const totalRatings = Math.max(0, Number(data.total_ratings) || 0);
    const reviewCount = Math.max(0, Number(data.review_count) || 0);

    summary.textContent = totalRatings === 0
      ? 'No completed-job ratings yet'
      : `${totalRatings} completed-job rating${totalRatings !== 1 ? 's' : ''} • ${reviewCount} written review${reviewCount !== 1 ? 's' : ''}`;

    if(reviews.length === 0){
      list.innerHTML = '<div class="review-empty">No written reviews yet.</div>';
      return;
    }

    list.innerHTML = reviews.map(review => {
      const stars = Math.max(1, Math.min(5, Number(review.stars) || 1));
      const reviewer = escapeHTML(review.reviewer_name || 'Resident');
      const reviewText = escapeHTML(review.review || '');
      const serviceType = escapeHTML(review.service_type || 'Completed service');
      const dateSource = review.completed_at || review.created_at;
      const dateText = dateSource
        ? escapeHTML(formatDate(dateSource, {month:'short', day:'numeric', year:'numeric'}))
        : '';

      return `
        <article class="provider-review-card">
          <div class="provider-review-head">
            <div>
              <div class="provider-reviewer">${reviewer}</div>
              <div class="provider-review-stars" aria-label="${stars} out of 5 stars">${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}</div>
            </div>
            <time class="provider-review-date">${dateText}</time>
          </div>
          <div class="provider-review-service">${serviceType}</div>
          <div class="provider-review-text">${reviewText}</div>
        </article>
      `;
    }).join('');

  } catch(err){
    if(list.dataset.providerId !== providerKey) return;

    summary.textContent = 'Reviews unavailable';
    list.innerHTML = '<div class="review-empty review-empty-error">Unable to load reviews. Please try again.</div>';
  }
}

function openProviderDetail(p){
  const color = avatarColor(p.full_name);
  document.getElementById('pd-avatar').textContent       = p.full_name.split(' ').map(n=>n[0]).join('').toUpperCase();
  document.getElementById('pd-avatar').style.background  = color.bg;
  document.getElementById('pd-avatar').style.color       = color.tc;
  document.getElementById('pd-name').textContent         = p.full_name;
  document.getElementById('pd-title').textContent        = p.title;
  document.getElementById('pd-loc').innerHTML            = icon('map-pin') + ' ' + escapeHTML(formatBlockLot(p.block, p.lot));
  document.getElementById('pd-category').textContent     = p.category;
  document.getElementById('pd-avail').textContent        = p.availability.charAt(0).toUpperCase() + p.availability.slice(1);
  document.getElementById('pd-avail').style.color        = p.availability === 'available' ? '#16a34a' : p.availability === 'busy' ? '#d97706' : '#94a3b8';
  document.getElementById('pd-rating').textContent       = parseFloat(p.rating).toFixed(1) + ' / 5.0 ' + '★'.repeat(Math.round(p.rating)) + '☆'.repeat(5 - Math.round(p.rating));
  document.getElementById('pd-jobs').textContent         = p.total_jobs + ' job' + (p.total_jobs != 1 ? 's' : '');
  document.getElementById('pd-desc').textContent         = p.description || 'No description provided.';
  document.getElementById('pd-contact').textContent      = p.contact_number || '—';

  document.getElementById('pd-msg-btn').onclick  = () => { closeModal('modal-provider-detail'); openMessageTo(p.user_id, p.full_name); };
  document.getElementById('pd-req-btn').onclick  = () => { closeModal('modal-provider-detail'); openRequestFor(p.user_id, p.full_name, p.title, Number(p.id)); };
  document.getElementById('pd-rate-btn').onclick = () => { closeModal('modal-provider-detail'); openRateModal(p.full_name, p.user_id, null, Number(p.id)); };
  const dirBtn = document.getElementById('pd-dir-btn');
  const hasPin = Number(p.map_lat) && Number(p.map_lng);
  dirBtn.hidden = !hasPin;
  dirBtn.onclick = () => { closeModal('modal-provider-detail'); openDirectionsTo(p.map_lat, p.map_lng, `${p.full_name} — ${p.title}`); };

  openModal('provider-detail');
  loadProviderReviews(Number(p.user_id), Number(p.id));
}

/* ── PHONE TABLES ─────────────────────────────────────────────────────────
   On small screens (see css: "PHONE TABLES") each table row is shown as a
   card. This copies each column's header text onto its cells as
   data-label, so every card line says what it is. It runs again whenever
   a table is redrawn. */
function labelTableCells(root=document){
  root.querySelectorAll('.page table').forEach(table => {
    const heads = [...table.querySelectorAll('thead th')].map(th => th.textContent.replace(/\s+/g, ' ').trim());
    if(!heads.length) return;
    table.classList.add('stack-table');
    table.querySelectorAll('tbody tr').forEach(tr => {
      let col = 0;
      [...tr.children].forEach(cell => {
        if(!cell.hasAttribute('data-label')) cell.setAttribute('data-label', heads[col] || '');
        col += Number(cell.getAttribute('colspan')) || 1;
      });
    });
  });
}

/* ── PAGE ARROWS FOR LONG TABLES ──────────────────────────────────────────
   Any table in a page with more than TABLE_PAGE_SIZE rows shows one page at
   a time with « ‹ Page 2 of 5 › » under it, instead of a very long list.
   Works on every table automatically, including ones redrawn later. */
const TABLE_PAGE_SIZE = 10;

function paginateTables(root=document){
  root.querySelectorAll('.page table').forEach(table => {
    const tbody = table.tBodies[0];
    if(!tbody) return;
    const rows = [...tbody.rows].filter(r => !r.classList.contains('empty-row') && !r.querySelector('td[colspan]'));

    let pager = table.nextElementSibling && table.nextElementSibling.classList.contains('table-pager')
      ? table.nextElementSibling : null;

    if(rows.length <= TABLE_PAGE_SIZE){
      rows.forEach(r => r.classList.remove('row-paged-out'));
      if(pager) pager.remove();
      delete table.dataset.page;
      return;
    }

    const pages = Math.ceil(rows.length / TABLE_PAGE_SIZE);
    // A different number of rows (new filter or search) starts again at page 1.
    if(table.dataset.rowCount !== String(rows.length)) table.dataset.page = '1';
    table.dataset.rowCount = String(rows.length);
    const page = Math.min(Math.max(Number(table.dataset.page) || 1, 1), pages);
    table.dataset.page = String(page);

    rows.forEach((r, i) => {
      const out = Math.floor(i / TABLE_PAGE_SIZE) + 1 !== page;
      if(r.classList.contains('row-paged-out') !== out) r.classList.toggle('row-paged-out', out);
    });

    const first = (page - 1) * TABLE_PAGE_SIZE + 1;
    const last = Math.min(page * TABLE_PAGE_SIZE, rows.length);
    const html = `
      <button type="button" class="pager-btn" data-pager="1" ${page === 1 ? 'disabled' : ''} aria-label="First page">«</button>
      <button type="button" class="pager-btn" data-pager="${page - 1}" ${page === 1 ? 'disabled' : ''} aria-label="Previous page">‹</button>
      <span class="pager-info">Page <strong>${page}</strong> of ${pages} <span class="pager-range">· ${first}–${last} of ${rows.length}</span></span>
      <button type="button" class="pager-btn" data-pager="${page + 1}" ${page === pages ? 'disabled' : ''} aria-label="Next page">›</button>
      <button type="button" class="pager-btn" data-pager="${pages}" ${page === pages ? 'disabled' : ''} aria-label="Last page">»</button>`;

    if(!pager){
      pager = document.createElement('div');
      pager.className = 'table-pager';
      table.after(pager);
    }
    if(pager.dataset.state !== `${page}/${pages}/${rows.length}`){
      pager.innerHTML = html;
      pager.dataset.state = `${page}/${pages}/${rows.length}`;
    }
  });
}

document.addEventListener('click', e => {
  const btn = e.target.closest('.table-pager .pager-btn');
  if(!btn || btn.disabled) return;
  const table = btn.closest('.table-pager').previousElementSibling;
  if(!table) return;
  table.dataset.page = btn.dataset.pager;
  paginateTables(table.parentElement);
  const top = table.closest('.panel') || table;
  if(top.getBoundingClientRect().top < 0) top.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

(function watchTables(){
  let queued = false;
  const run = () => { queued = false; labelTableCells(); paginateTables(); };
  new MutationObserver(() => {
    if(!queued){ queued = true; requestAnimationFrame(run); }
  }).observe(document.body, { childList: true, subtree: true });
  run();
})();


/* ── DELETING AND REMOVING ───────────────────────────────────────────────
   Accounts are anonymised, not erased row by row (see config/account_delete.php):
   the person's details are erased, while past requests, star ratings and
   messages stay linked to "Deleted user" so other people's records,
   provider ratings and analytics don't change. */

async function postJSON(url, body){
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  });
  const data = await res.json().catch(() => ({}));
  if(!res.ok || !data.success) throw new Error(data.error || UI_MESSAGES.generic);
  return data;
}

function openDeleteAccount(){
  document.getElementById('delete-account-password').value = '';
  openModal('delete-account-modal');
  setTimeout(() => document.getElementById('delete-account-password').focus(), 100);
}

async function confirmDeleteAccount(){
  const value = document.getElementById('delete-account-password').value;
  if(!value){
    showToast('Enter your password, or type DELETE if you only sign in with Google.');
    return;
  }
  try {
    const data = await postJSON('api/delete_account.php', { password: value, confirm_text: value });
    closeModal('modal-delete-account-modal');
    showToast(data.message || 'Your account has been deleted.');
    setTimeout(() => window.location.reload(), 1600);
  } catch(err){
    showToast(err.message);
  }
}

function adminDeleteUser(id, name){
  showConfirm(
    'Delete Account',
    `Delete ${name}'s account? Their name, email, phone number and block/lot will be erased and their listings removed. Past requests and star ratings stay as "Deleted user". This cannot be undone.`,
    async () => {
      try {
        const data = await postJSON('api/admin_delete_user.php', { user_id: id });
        showToast(data.message);
        loadResidents();
      } catch(err){
        showToast(err.message);
      }
    }
  );
}

function removeMyListing(id){
  const L = myListings.find(x => Number(x.id) === Number(id));
  if(!L) return;
  const open = Number(L.open_requests) || 0;
  if(open > 0){
    showToast(`"${L.title}" still has ${open} open request${open === 1 ? '' : 's'}. Finish or cancel ${open === 1 ? 'it' : 'them'} in Incoming Requests first.`);
    return;
  }
  showConfirm(
    'Remove Service',
    `Remove "${L.title}"? Residents will no longer find this service in Find Services. Your other services stay. You can list it again later.`,
    async () => {
      try {
        const data = await postJSON('api/remove_my_service.php', { service_id: Number(L.id) });
        showToast(data.message);
        await loadMyServicesPage();
        if(!myListings.length && currentUser.dbRole !== 'provider') showPage('dashboard');
      } catch(err){
        showToast(err.message);
      }
    }
  );
}

function removeMyBusiness(id, name){
  showConfirm(
    'Remove Business',
    `Remove "${name}" from Internal Businesses? You can list it again later.`,
    async () => {
      try {
        const data = await postJSON('api/remove_my_business.php', { id });
        showToast(data.message);
        loadBusinesses();
      } catch(err){
        showToast(err.message);
      }
    }
  );
}

function adminDeleteListing(type, id, label){
  showConfirm(
    'Delete Listing',
    `Delete ${label}? The owner is notified and can submit a new one. This cannot be undone.`,
    async () => {
      try {
        const data = await postJSON('api/admin_delete_listing.php', { type, id });
        showToast(data.message);
        if(type === 'service') renderAdminPending(); else loadAdminBusinesses();
        if(typeof refreshAdminTabBadges === 'function') refreshAdminTabBadges();
      } catch(err){
        showToast(err.message);
      }
    }
  );
}

function adminDeleteLot(id, label){
  showConfirm(
    'Delete Lot Record',
    `Delete the record for ${label}, including its history? Use this only for lots added by mistake. This cannot be undone.`,
    async () => {
      try {
        const data = await postJSON('api/delete_lot.php', { id });
        showToast(data.message);
        loadLots();
      } catch(err){
        showToast(err.message);
      }
    }
  );
}

/* Buttons drawn inside admin tables */
document.addEventListener('click', e => {
  const lotBtn = e.target.closest('[data-delete-lot]');
  if(lotBtn){ adminDeleteLot(Number(lotBtn.dataset.deleteLot), lotBtn.dataset.name || 'this lot'); return; }
  const bizBtn = e.target.closest('[data-delete-business]');
  if(bizBtn){ adminDeleteListing('business', Number(bizBtn.dataset.deleteBusiness), `the business listing "${bizBtn.dataset.name || ''}"`); }
});


/* ── "Manage ▾" menus (Admin > Residents and Lot Records) ─────────────
   One button per row opens a small menu with that record's actions, so the
   tables stay tidy. Delete sits apart at the bottom, in red. The menu floats
   above the page (not inside the table), so table edges never cut it off. */
function manageButtonHTML(type, key){
  return `<button type="button" class="btn btn-outline btn-sm manage-btn" data-manage="${type}" data-key="${escapeHTML(String(key))}" aria-haspopup="menu" aria-expanded="false">Manage <span class="manage-caret" aria-hidden="true">▾</span></button>`;
}

function manageMenuItems(type, key){
  if(type === 'resident'){
    const r = residentsShown[Number(key)];
    if(!r) return [];
    const name = String(r.full_name || 'Resident');
    const items = [{label: 'Edit Block/Lot', icon: 'map-pin', run: () => openResidentLotEdit(r)}];
    if(r.status === 'active') items.push({label: 'Suspend account', icon: 'x-circle', run: () => toggleResidentStatus(Number(r.id), 'suspended', name)});
    if(r.status === 'suspended') items.push({label: 'Activate account', icon: 'check-circle', run: () => toggleResidentStatus(Number(r.id), 'active', name)});
    items.push({divider: true});
    items.push({label: 'Delete account', icon: 'alert-circle', danger: true, run: () => adminDeleteUser(Number(r.id), name)});
    return items;
  }
  if(type === 'lot'){
    const l = (adminLotsCache || []).find(x => Number(x.id) === Number(key));
    if(!l) return [];
    return [
      {label: 'Edit lot', icon: 'file-text', run: () => openLotModal(Number(l.id))},
      {label: 'View history', icon: 'clock', run: () => openLotHistory(Number(l.id))},
      {divider: true},
      {label: 'Delete lot', icon: 'alert-circle', danger: true, run: () => adminDeleteLot(Number(l.id), formatBlockLot(l.block, l.lot_number))}
    ];
  }
  return [];
}

let manageMenuButton = null;

function closeManageMenu(returnFocus){
  const menu = document.getElementById('manage-menu');
  if(menu) menu.hidden = true;
  if(manageMenuButton){
    manageMenuButton.setAttribute('aria-expanded', 'false');
    manageMenuButton.classList.remove('is-open');
    if(returnFocus) manageMenuButton.focus();
  }
  manageMenuButton = null;
}

function openManageMenu(button){
  if(manageMenuButton === button){ closeManageMenu(); return; }   /* second click closes */
  closeManageMenu();
  const items = manageMenuItems(button.dataset.manage, button.dataset.key);
  if(!items.length) return;

  let menu = document.getElementById('manage-menu');
  if(!menu){
    menu = document.createElement('div');
    menu.id = 'manage-menu';
    menu.className = 'manage-menu';
    menu.setAttribute('role', 'menu');
    document.body.appendChild(menu);
  }
  menu.innerHTML = items.map((item, i) => item.divider
    ? '<div class="manage-divider" role="separator"></div>'
    : `<button type="button" role="menuitem" class="manage-item${item.danger ? ' danger' : ''}" data-i="${i}">${icon(item.icon)}<span>${escapeHTML(item.label)}</span></button>`
  ).join('');
  menu.querySelectorAll('.manage-item').forEach(el => el.addEventListener('click', () => {
    const item = items[Number(el.dataset.i)];
    closeManageMenu();
    item.run();
  }));

  menu.hidden = false;
  manageMenuButton = button;
  button.setAttribute('aria-expanded', 'true');
  button.classList.add('is-open');

  positionManageMenu();
  menu.querySelector('.manage-item')?.focus({preventScroll: true});
}

/* Below the button, right-aligned; above it if there is no room below.
   Follows the button when the page scrolls; closes once it leaves the screen. */
function positionManageMenu(){
  const menu = document.getElementById('manage-menu');
  if(!manageMenuButton || !menu || menu.hidden) return;
  const b = manageMenuButton.getBoundingClientRect();
  if(b.bottom < 0 || b.top > window.innerHeight || !b.width){ closeManageMenu(); return; }
  const m = menu.getBoundingClientRect();
  const top = (b.bottom + 6 + m.height > window.innerHeight && b.top - 6 - m.height > 0) ? b.top - 6 - m.height : b.bottom + 6;
  const left = Math.min(Math.max(8, b.right - m.width), window.innerWidth - m.width - 8);
  menu.style.top = top + 'px';
  menu.style.left = left + 'px';
}

document.addEventListener('click', e => {
  const btn = e.target.closest('.manage-btn');
  if(btn){ e.preventDefault(); openManageMenu(btn); return; }
  if(manageMenuButton && !e.target.closest('#manage-menu')) closeManageMenu();
});
document.addEventListener('keydown', e => {
  const menu = document.getElementById('manage-menu');
  if(!manageMenuButton || !menu || menu.hidden) return;
  const items = [...menu.querySelectorAll('.manage-item')];
  const i = items.indexOf(document.activeElement);
  if(e.key === 'Escape'){ e.preventDefault(); closeManageMenu(true); }
  else if(e.key === 'ArrowDown'){ e.preventDefault(); items[(i + 1) % items.length].focus(); }
  else if(e.key === 'ArrowUp'){ e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
  else if(e.key === 'Tab'){ closeManageMenu(); }
});
window.addEventListener('scroll', () => positionManageMenu(), true);
window.addEventListener('resize', () => closeManageMenu());
