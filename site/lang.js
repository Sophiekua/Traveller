/* Languages for the app's own words. Add a language by adding one block to STRINGS and one line to LANGS; lang.test.js checks it has every key.
   Words people wrote (places, trips, notes) are never translated. Pure functions, tested in lang.test.js. */
(function (root) {
  const STRINGS = {
    en: { 'skip': 'Skip to content', 'nav.trips': 'My trips', 'nav.tripsShort': 'Trips', 'nav.friends': 'My friends', 'nav.friendsShort': 'Friends', 'nav.new': 'New trip',
      'pr.places': 'Places visited', 'pr.saved': 'Saved itineraries', 'pr.photos': 'Photos and ratings', 'pr.style': 'Travel style', 'pr.app': 'App and alerts', 'pr.problem': 'Spotted a problem?',
      'lang.label': 'Language', 'lang.hint': 'Changes the app’s menus and headings. Places and trips stay as written.' },
    es: { 'skip': 'Saltar al contenido', 'nav.trips': 'Mis viajes', 'nav.tripsShort': 'Viajes', 'nav.friends': 'Mis amigos', 'nav.friendsShort': 'Amigos', 'nav.new': 'Nuevo viaje',
      'pr.places': 'Lugares visitados', 'pr.saved': 'Itinerarios guardados', 'pr.photos': 'Fotos y valoraciones', 'pr.style': 'Estilo de viaje', 'pr.app': 'App y alertas', 'pr.problem': '¿Has visto un problema?',
      'lang.label': 'Idioma', 'lang.hint': 'Cambia los menús y títulos de la app. Los lugares y viajes se quedan como están escritos.' },
    fr: { 'skip': 'Aller au contenu', 'nav.trips': 'Mes voyages', 'nav.tripsShort': 'Voyages', 'nav.friends': 'Mes amis', 'nav.friendsShort': 'Amis', 'nav.new': 'Nouveau voyage',
      'pr.places': 'Lieux visités', 'pr.saved': 'Itinéraires enregistrés', 'pr.photos': 'Photos et notes', 'pr.style': 'Style de voyage', 'pr.app': 'Appli et alertes', 'pr.problem': 'Un problème ?',
      'lang.label': 'Langue', 'lang.hint': 'Change les menus et titres de l’appli. Les lieux et voyages restent tels qu’écrits.' },
    de: { 'skip': 'Zum Inhalt springen', 'nav.trips': 'Meine Reisen', 'nav.tripsShort': 'Reisen', 'nav.friends': 'Meine Freunde', 'nav.friendsShort': 'Freunde', 'nav.new': 'Neue Reise',
      'pr.places': 'Besuchte Orte', 'pr.saved': 'Gespeicherte Reisepläne', 'pr.photos': 'Fotos und Bewertungen', 'pr.style': 'Reisestil', 'pr.app': 'App und Hinweise', 'pr.problem': 'Problem entdeckt?',
      'lang.label': 'Sprache', 'lang.hint': 'Ändert Menüs und Überschriften der App. Orte und Reisen bleiben, wie sie geschrieben wurden.' },
    ja: { 'skip': 'コンテンツへスキップ', 'nav.trips': 'マイ旅行', 'nav.tripsShort': '旅行', 'nav.friends': 'マイフレンド', 'nav.friendsShort': 'フレンド', 'nav.new': '新しい旅行',
      'pr.places': '訪れた場所', 'pr.saved': '保存した旅程', 'pr.photos': '写真と評価', 'pr.style': '旅のスタイル', 'pr.app': 'アプリと通知', 'pr.problem': '問題を見つけましたか？',
      'lang.label': '言語', 'lang.hint': 'アプリのメニューと見出しが変わります。場所や旅行は書いたままです。' },
    ar: { 'skip': 'انتقل إلى المحتوى', 'nav.trips': 'رحلاتي', 'nav.tripsShort': 'الرحلات', 'nav.friends': 'أصدقائي', 'nav.friendsShort': 'الأصدقاء', 'nav.new': 'رحلة جديدة',
      'pr.places': 'الأماكن التي زرتها', 'pr.saved': 'البرامج المحفوظة', 'pr.photos': 'الصور والتقييمات', 'pr.style': 'أسلوب السفر', 'pr.app': 'التطبيق والتنبيهات', 'pr.problem': 'لاحظت مشكلة؟',
      'lang.label': 'اللغة', 'lang.hint': 'يغيّر قوائم التطبيق وعناوينه. تبقى الأماكن والرحلات كما كُتبت.' },
  };
  // Each language in its own name, so people can find theirs whatever language the page is in.
  const LANGS = [['en', 'English'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['ja', '日本語'], ['ar', 'العربية']].map(([code, name]) => ({ code, name }));
  const RTL = ['ar', 'he', 'fa', 'ur'];
  const known = c => Object.prototype.hasOwnProperty.call(STRINGS, c);
  const t = (lang, key) => (known(lang) && STRINGS[lang][key]) || STRINGS.en[key] || key;
  const dirOf = lang => (RTL.includes(lang) ? 'rtl' : 'ltr');
  // A saved choice wins; otherwise the first browser language we have words for; otherwise English.
  function pickLang(saved, browser) {
    if (known(saved)) return saved;
    for (const b of browser || []) { const c = String(b).slice(0, 2).toLowerCase(); if (known(c)) return c; }
    return 'en'; }
  // Fill every data-i18n (text) and data-i18n-aria (aria-label) in the page, and set lang and dir so screen readers, hyphenation and layout follow.
  function apply(doc, lang) {
    doc.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(lang, el.getAttribute('data-i18n')); });
    doc.querySelectorAll('[data-i18n-aria]').forEach(el => el.setAttribute('aria-label', t(lang, el.getAttribute('data-i18n-aria'))));
    doc.documentElement.setAttribute('lang', lang); doc.documentElement.setAttribute('dir', dirOf(lang)); }
  const api = { STRINGS, LANGS, t, dirOf, pickLang, apply };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TLang = api;
})(this);
