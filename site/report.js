/* "Report a problem": travellers tell admins about wrong place info or anything broken on the site.
   Any button with data-problem="place" or data-problem="site" opens the form (#repDlg in index.html); a place button
   inside a dialog takes the place's name from that dialog's heading. Reports are saved to problem_reports, which only
   lets travellers add reports and read their own, and caps how many they can send (see its migration).
   Pure helpers first, tested in report.test.js; admin.html loads this file for the category names too. */
(function (root) {
  'use strict';
  const CATEGORIES = {
    place: [
      { id: 'wrong_details', label: 'Wrong name or description' },
      { id: 'wrong_location', label: 'Wrong location on the map' },
      { id: 'closed', label: 'Closed or doesn’t exist' },
      { id: 'wrong_price', label: 'Wrong price or opening hours' },
      { id: 'offensive', label: 'Offensive or inappropriate' },
      { id: 'other', label: 'Other' },
    ],
    site: [
      { id: 'bug', label: 'Something isn’t working' },
      { id: 'display', label: 'Something looks wrong' },
      { id: 'access', label: 'Hard to use with my device or assistive tech' },
      { id: 'idea', label: 'An idea or suggestion' },
      { id: 'other', label: 'Other' },
    ],
  };
  const MAX = 1000, cut = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
  const label = (kind, cat) => ((CATEGORIES[kind] || []).find(c => c.id === cat) || { label: 'Other' }).label;

  // The first problem with the form, or null when it can be sent.
  function check({ kind, category, details }) {
    if (!(CATEGORIES[kind] || []).some(c => c.id === category)) return { field: 'category', msg: 'Choose what kind of problem it is.' };
    const d = String(details || '').trim();
    if (d.length < 5) return { field: 'details', msg: 'Tell us what’s wrong in a few words.' };
    if (d.length > MAX) return { field: 'details', msg: 'Keep it under 1,000 characters.' };
    return null;
  }

  // What gets saved. Only the #part of the address is kept, so nothing private in the query string is sent.
  function row({ kind, category, details, place, href, ua }) {
    const place_ = kind === 'place' && place ? place : {};
    const hash = String(href || '').split('#')[1];
    return { kind, category, details: cut(details, MAX), place_id: cut(place_.id, 80) || null, place_name: cut(place_.name, 120) || null,
      page: ('#' + (hash || 'home')).slice(0, 200), ua: cut(ua, 300) || null };
  }

  function friendly(e) {
    const code = e && e.code, msg = String((e && e.message) || '');
    if (code === 'P0001' && /too many/i.test(msg)) return 'You’ve sent a lot of reports today. Thank you! Try again in a little while.';
    if (code === 'P0001' && /already sent/i.test(msg)) return 'You’ve already sent this one. We have it.';
    if (code === '42501') return 'Sign in to send a report.';
    if (code === '23514') return 'Check your report and try again.';
    return 'Couldn’t send it just now. Check your connection and try again.';
  }

  const RP = { CATEGORIES, MAX, label, check, row, friendly };
  if (typeof module !== 'undefined' && module.exports) { module.exports = RP; return; }
  root.RP = RP;
  if (document.getElementById('repDlg')) wire(RP);
})(typeof window !== 'undefined' ? window : globalThis);

function wire(RP) {
  const $ = id => document.getElementById(id);
  const dlg = $('repDlg'), form = $('repForm'), cat = $('repCat'), text = $('repText'), msg = $('repMsg'), send = $('repSend');
  let kind = 'site', place = null, from = null;

  const say = (t, field) => { msg.textContent = t || '';
    for (const el of [cat, text]) { if (el === field) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); } if (field) field.focus(); };
  const count = () => { $('repCount').textContent = `${text.value.length} / ${RP.MAX}`; };
  const signedIn = () => !!(window.DB && window.DB.user && window.DB.report);

  function open(btn) {
    from = btn; kind = btn.dataset.problem === 'place' ? 'place' : 'site';
    const host = btn.closest('dialog'), h = host && host.querySelector('h2');
    // optDlgId is the open place's id in app.js; optional, it only helps admins find the place.
    place = kind === 'place' ? { id: btn.dataset.placeId || (typeof optDlgId !== 'undefined' ? optDlgId : ''), name: btn.dataset.placeName || (h ? h.textContent : '') } : null;
    $('repTitle').textContent = kind === 'place' ? 'Report wrong info' : 'Report a problem';
    $('repSub').textContent = kind === 'place' ? `About ${place.name || 'this place'}. Thanks for helping keep it right for everyone.` : 'Tell us what isn’t working or doesn’t look right.';
    cat.innerHTML = '<option value="">Choose one…</option>' + RP.CATEGORIES[kind].map(c => `<option value="${c.id}">${c.label}</option>`).join('');
    form.reset(); say(''); count();
    text.placeholder = kind === 'place' ? 'e.g. It closed down last year' : 'e.g. The vote button does nothing on my phone';
    const ok = signedIn();
    form.hidden = !ok; $('repDone').hidden = true; $('repOut').hidden = ok;
    dlg.showModal();
    (ok ? cat : $('repOutClose')).focus();
  }

  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-problem]'); if (b) { e.preventDefault(); open(b); } });
  text.addEventListener('input', count);
  dlg.addEventListener('close', () => { if (from && from.isConnected) from.focus(); from = null; });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const v = { kind, category: cat.value, details: text.value }, bad = RP.check(v);
    if (bad) { say(bad.msg, bad.field === 'category' ? cat : text); return; }
    send.disabled = true; say('Sending…');
    try {
      await window.DB.report(RP.row({ ...v, place, href: location.href, ua: navigator.userAgent }));
      form.hidden = true; $('repDone').hidden = false; $('repTitle').textContent = 'Thanks for telling us!'; $('repSub').textContent = '';
      $('repDoneClose').focus();
    } catch (x) { say(RP.friendly(x)); } finally { send.disabled = false; }
  });
}
