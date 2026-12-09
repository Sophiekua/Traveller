/* Traveller as an installed app: registers the service worker, offers "New version, Refresh", the install button or
   Add to Home Screen hint, and turning push alerts on or off for this device (Profile > App and alerts). */
(function (root) {
  const isIOS = (ua, touch) => /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1);
  function alertState({ supported, ios, installed, permission, on, live = true }) {
    if (ios && !installed) return { text: 'On iPhone and iPad, alerts work from the installed app: tap Share, then Add to Home Screen, then open Traveller from your Home Screen.', button: null, pressed: false };
    if (!supported) return { text: 'This browser doesn’t support alerts.', button: null, pressed: false };
    if (!live) return { text: 'Sign in to turn on alerts.', button: null, pressed: false };
    if (permission === 'denied') return { text: 'Alerts are blocked for this site. You can allow them in your browser or phone settings.', button: null, pressed: false };
    if (on && permission === 'granted') return { text: 'Alerts are on for this device.', button: 'Turn off alerts', pressed: true };
    return { text: 'Get an alert when friends vote, invite you or your itinerary is ready.', button: 'Turn on alerts', pressed: false };
  }
  const installText = ({ ios, installed, canPrompt }) => installed ? 'You’re using the Traveller app.' : canPrompt ? 'Install Traveller to open it from your home screen like any other app.'
    : ios ? 'To install, tap Share, then Add to Home Screen.' : 'Some browsers let you install Traveller from their menu.';
  // base64url VAPID key to the bytes pushManager.subscribe() wants.
  function keyBytes(s) { const b = String(s).replace(/-/g, '+').replace(/_/g, '/'), bin = atob(b + '='.repeat((4 - b.length % 4) % 4)); return Uint8Array.from(bin, c => c.charCodeAt(0)); }
  const isAndroid = ua => /Android/.test(ua);
  // The notice on the sign-in screen: the install step for this device, or nothing inside the installed app.
  function loginNotice({ ios, android, installed, canPrompt }) {
    if (installed) return null;
    if (canPrompt) return { text: 'Get the Traveller app for quick access and alerts.', button: 'Install Traveller' };
    return { button: null, text: ios ? 'Get the Traveller app: tap Share, then Add to Home Screen.' : android ? 'Get the Traveller app: open your browser menu, then tap Install app.'
      : 'Get the Traveller app: look for the install icon in your browser’s address bar, or its menu.' }; }
  const P = { isIOS, isAndroid, loginNotice, alertState, installText, keyBytes };
  if (typeof module !== 'undefined') { module.exports = P; return; }
  root.PWA = P;

  const cfg = root.TRAVELLER_CONFIG || {}, nav = root.navigator, $ = id => document.getElementById(id);
  const canSW = 'serviceWorker' in nav && root.isSecureContext && !cfg.local;
  const ios = isIOS(nav.userAgent, nav.maxTouchPoints || 0);
  const installed = () => root.matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
  let reg = null, prompt = null, busy = false;

  // New version: the waiting worker takes over only when the traveller taps Refresh, so nothing reloads mid-edit.
  function offerUpdate(w) {
    const bar = $('updBar'); if (!bar) return;
    bar.hidden = false;
    $('updGo').onclick = () => { let done = false; nav.serviceWorker.addEventListener('controllerchange', () => { if (!done) { done = true; location.reload(); } }); w.postMessage('skip-waiting'); };
    $('updX').onclick = () => { bar.hidden = true; };
    const news = $('updNews'), box = $('newsBox');
    if (news) { news.hidden = !box; news.onclick = e => { e.preventDefault(); bar.hidden = true; location.hash = 'home';
      setTimeout(() => { const b = $('newsBox'), h = b && b.querySelector('h2'); if (!b || b.hidden || !h) return; h.tabIndex = -1; b.scrollIntoView({ block: 'center' }); h.focus(); }, 150); }; }
  }

  async function paint() {
    const ln = $('authApp'); if (ln) { const n = loginNotice({ ios, android: isAndroid(nav.userAgent), installed: installed(), canPrompt: !!prompt }); ln.hidden = !n;
      if (n) { $('authAppTxt').textContent = n.text; $('authAppBtn').hidden = !n.button; } }
    const panel = $('prApp'); if (!panel) return;
    const it = $('appInstall'), live = !!(root.DB && root.DB.pushSave && root.DB.user);
    $('appInstallTxt').textContent = installText({ ios, installed: installed(), canPrompt: !!prompt });
    it.hidden = !prompt || installed();
    const supported = !!(reg && 'PushManager' in root && 'Notification' in root);
    let on = false; try { on = supported && !!(await reg.pushManager.getSubscription()); } catch (e) { on = false; }
    const s = alertState({ supported, ios, installed: installed(), permission: supported ? Notification.permission : 'default', on, live });
    $('pushTxt').textContent = s.text;
    const b = $('pushBtn'); b.hidden = !s.button; if (s.button) { b.textContent = s.button; b.setAttribute('aria-pressed', String(s.pressed)); }
  }

  async function toggleAlerts() {
    if (busy || !reg) return; busy = true; const b = $('pushBtn'), txt = $('pushTxt'); b.disabled = true;
    try {
      const sub = await reg.pushManager.getSubscription();
      if (sub && Notification.permission === 'granted') { await root.DB.pushRemove(sub.endpoint); await sub.unsubscribe(); }
      else {
        txt.textContent = 'Turning on alerts…';
        if (await Notification.requestPermission() === 'granted') {
          const key = await root.DB.pushKey();
          const s = sub || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
          await root.DB.pushSave(s.toJSON());
        }
      }
      await paint();
    } catch (e) { txt.textContent = 'Couldn’t change alerts just now. Check your connection and try again.'; }
    finally { busy = false; b.disabled = false; }
  }

  document.addEventListener('click', e => {
    if (e.target.closest('#pushBtn')) toggleAlerts();
    else if (e.target.closest('#appInstall, #authAppBtn')) P.install();
  });
  root.addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; paint(); });
  root.addEventListener('appinstalled', () => { prompt = null; paint(); });
  root.addEventListener('hashchange', () => { if (/^#profile/.test(location.hash)) paint(); });
  P.paint = paint;
  // For the "Traveller is now an app" pop-up: what this device can do, and the install prompt itself.
  P.installState = () => ({ ios, installed: installed(), canPrompt: !!prompt });
  P.install = () => { if (!prompt) return Promise.resolve(); const p = prompt; prompt = null; p.prompt(); return p.userChoice.finally(paint); };

  if (!canSW) { root.addEventListener('load', paint); return; }
  root.addEventListener('load', () => {
    nav.serviceWorker.register('/sw.js').then(r => {
      reg = r;
      if (r.waiting && nav.serviceWorker.controller) offerUpdate(r.waiting);
      r.addEventListener('updatefound', () => { const w = r.installing; w && w.addEventListener('statechange', () => { if (w.state === 'installed' && nav.serviceWorker.controller) offerUpdate(w); }); });
      // Installed apps stay open for days: look for a new version when the app comes back to the front.
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); });
      paint();
    }).catch(() => paint());
  });
})(typeof window !== 'undefined' ? window : globalThis);
