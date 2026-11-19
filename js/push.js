/* ── PUSH NOTIFICATIONS (this device) ───────────────────────────────────────
   - After sign-in, a small banner offers to turn on push notifications.
   - My Profile → "Push notifications" has the on/off switch for this device.
   - When on, every bell notification also arrives as a pop-up, even when
     SGPS is closed (sw.js shows it; config/push.php sends it). Community
     notices only when Urgent.
   - Signing out turns push off for this device, so the next person who
     signs in on a shared computer does not get your notifications.
   - iPhone/iPad: works only after "Add to Home Screen" (Apple's rule). */

const PUSH_BANNER_KEY = 'sgps_push_banner_dismissed';
let pushState = { supported: false, enabled: false, publicKey: '', registration: null };

function pushSupported(){
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
}
function isIOSDevice(){
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function isStandaloneApp(){
  return window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
}
function urlB64ToUint8Array(b64){
  const pad = '='.repeat((4 - b64.length % 4) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

async function getPushRegistration(){
  if(pushState.registration) return pushState.registration;
  pushState.registration = await navigator.serviceWorker.register('sw.js', { scope: './' });
  return pushState.registration;
}

/* Called once after sign-in. */
async function initPushNotifications(){
  pushState.supported = pushSupported();
  if(pushState.supported){
    try {
      const reg = await getPushRegistration();
      const sub = await reg.pushManager.getSubscription();
      const res = await fetch('api/get_push_config.php' + (sub ? '?endpoint=' + encodeURIComponent(sub.endpoint) : ''));
      const data = await res.json().catch(() => ({}));
      pushState.enabled = !!(res.ok && data.success && data.enabled);
      pushState.publicKey = data.public_key || '';
      pushState.subscribedHere = !!(sub && data.subscribed);
    } catch(err){
      pushState.enabled = false;
    }
  }
  renderPushSettings();
  maybeShowPushBanner();
}

async function enablePushNotifications(btn){
  if(!pushState.supported || !pushState.enabled){ renderPushSettings(); return; }
  if(isIOSDevice() && !isStandaloneApp()){
    showToast('On iPhone, first add SGPS to your Home Screen (Share → Add to Home Screen), then open it from there.');
    return;
  }
  if(!setButtonLoading(btn, true, '⟳ Turning on...')) return;
  try {
    const permission = await Notification.requestPermission();
    if(permission !== 'granted'){
      showToast(permission === 'denied'
        ? 'Notifications are blocked for this site. Allow them in your browser settings to turn this on.'
        : 'Push notifications were not turned on.');
      return;
    }
    const reg = await getPushRegistration();
    let sub = await reg.pushManager.getSubscription();
    if(!sub){
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(pushState.publicKey) });
    }
    const data = await postJSON('api/push_subscribe.php', { subscription: sub.toJSON() });
    pushState.subscribedHere = true;
    hidePushBanner(true);
    showToast(data.message || 'Push notifications are on for this device.');
  } catch(err){
    showToast(err.message && !/^Failed|Registration failed/i.test(err.message) ? err.message : 'Unable to turn on push notifications on this device.');
  } finally {
    setButtonLoading(btn, false);
    renderPushSettings();
  }
}

async function disablePushNotifications(btn, quiet = false){
  if(btn && !setButtonLoading(btn, true, '⟳ Turning off...')) return;
  try {
    const reg = pushSupported() ? await navigator.serviceWorker.getRegistration('./') : null;
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if(sub){
      await postJSON('api/push_unsubscribe.php', { endpoint: sub.endpoint }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
    pushState.subscribedHere = false;
    if(!quiet) showToast('Push notifications are off for this device.');
  } catch(err){
    if(!quiet) showToast('Unable to turn off push notifications. Please try again.');
  } finally {
    if(btn) setButtonLoading(btn, false);
    renderPushSettings();
  }
}

/* Signing out: stop sending this account's notifications to this device. */
async function pushSignOut(){
  if(!pushSupported()) return;
  try { await disablePushNotifications(null, true); } catch(err){ /* sign out anyway */ }
}

/* My Profile → Push notifications */
function renderPushSettings(){
  const status = document.getElementById('push-status');
  const btn = document.getElementById('push-toggle-btn');
  if(!status || !btn) return;
  let text = '', label = '', action = null;
  if(!pushSupported()){
    text = isIOSDevice()
      ? 'On iPhone or iPad, add SGPS to your Home Screen first (Safari → Share → Add to Home Screen), then open SGPS from the Home Screen and turn this on.'
      : 'This browser does not support push notifications. You will still see them under the bell.';
  } else if(!pushState.enabled){
    text = 'Push notifications are not set up on this site yet. You will still see your notifications under the bell.';
  } else if(Notification.permission === 'denied'){
    text = 'Notifications are blocked for this site in your browser settings. Allow them there, then come back to turn this on.';
  } else if(pushState.subscribedHere && Notification.permission === 'granted'){
    text = 'On for this device. You get a pop-up for new requests, request updates, messages, approvals and urgent notices, even when SGPS is closed.';
    label = 'Turn off'; action = 'off';
  } else {
    text = 'Off for this device. Turn it on to get a pop-up even when SGPS is closed.';
    label = 'Turn on'; action = 'on';
  }
  status.textContent = text;
  btn.hidden = !action;
  btn.textContent = label;
  btn.className = action === 'off' ? 'btn btn-outline btn-sm' : 'btn btn-primary btn-sm';
  btn.onclick = action === 'on' ? () => enablePushNotifications(btn) : () => disablePushNotifications(btn);
  document.getElementById('push-panel')?.classList.toggle('is-on', action === 'off');
}

/* "Get notified even when SGPS is closed?" banner after sign-in. */
function maybeShowPushBanner(){
  const banner = document.getElementById('push-banner');
  if(!banner) return;
  let dismissed = 0;
  try { dismissed = Number(localStorage.getItem(PUSH_BANNER_KEY)) || 0; } catch(e){}
  const recentlyDismissed = Date.now() - dismissed < 30 * 864e5;
  const canAsk = pushSupported() && pushState.enabled && Notification.permission !== 'denied' && !pushState.subscribedHere;
  const iosHint = !pushSupported() && isIOSDevice() && !isStandaloneApp();
  banner.hidden = recentlyDismissed || !(canAsk || iosHint);
  if(banner.hidden) return;
  document.getElementById('push-banner-text').textContent = iosHint
    ? 'Want notifications on your iPhone? Add SGPS to your Home Screen (Share → Add to Home Screen), then turn them on in My Profile.'
    : 'Get a pop-up for new requests, messages and approvals, even when SGPS is closed.';
  document.getElementById('push-banner-on').hidden = iosHint;
}

function hidePushBanner(remember){
  const banner = document.getElementById('push-banner');
  if(banner) banner.hidden = true;
  if(remember){ try { localStorage.setItem(PUSH_BANNER_KEY, String(Date.now())); } catch(e){} }
}

/* Opening SGPS from a push notification: "#n=<notification id>&p=<page>". */
function readPushTarget(url){
  const hash = String(url || '').split('#')[1] || '';
  const params = new URLSearchParams(hash);
  const id = Number(params.get('n')) || 0;
  const page = params.get('p') || '';
  return id || page ? { id, page } : null;
}

async function openPushTarget(target){
  if(!target || !currentUser) return;
  try { await loadNotifications({ silent: true }); } catch(e){}
  const known = typeof notificationCache !== 'undefined' && notificationCache.some(n => Number(n.id) === target.id);
  if(known) await openNotification(target.id);
  else if(target.page) try { showPage(target.page); } catch(e){}
}

/* Called after sign-in: handle a notification tapped while SGPS was closed. */
function handlePushLaunch(){
  const target = readPushTarget(location.href);
  if(!target) return;
  history.replaceState(null, '', location.pathname + location.search);
  openPushTarget(target);
}

if('serviceWorker' in navigator){
  navigator.serviceWorker.addEventListener('message', event => {
    if(event.data?.type === 'sgps-open-notification') openPushTarget(readPushTarget(event.data.url));
  });
}

/* The same link opened in a tab that is already signed in. */
window.addEventListener('hashchange', () => { if(currentUser) handlePushLaunch(); });
