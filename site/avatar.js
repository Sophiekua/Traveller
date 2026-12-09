// Traveller avatar, coins and shop. Each level is a little traveller on a trip somewhere new, by a new way of travelling.
// Drawings are plain SVG shapes in the site's own colours: thin ink lines, soft pastel washes and one orange accent, like a quiet ink-wash painting.
// Coins are awarded and spent only by the database (see 20261209010000_coins_and_shop.sql); this file draws and explains.
(function (root) {
  const K = '#1e2b2f', T = '#d4efe9', Y = '#fbefc6', L = '#e9e4fb', P = '#ffe4cc', S = '#f2994a', W = '#ffffff', SKY = '#e2f2ef', TINT = '#f1f6f5', ACT = '#0b7a7c';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // Coins per contribution, once per place (or per trip day for check-ins), up to DAILY_CAP a day. The database decides.
  const COIN_RULES = {
    place: { coins: 10, label: 'Add a new place to Traveller' },
    photo: { coins: 5, label: 'Share a photo of a place with everyone' },
    list: { coins: 3, label: 'Share a place from your list that’s new to Traveller' },
    checkin: { coins: 3, label: 'Check in on a day of your trip' },
    rating: { coins: 2, label: 'Rate a place' },
  };
  const DAILY_CAP = 100;

  // Trips, one per level. Scene is 320 x 200 with the ground at y 165; the avatar stands in the middle.
  const win = (x, y) => `<rect x="${x}" y="${y}" width="6" height="8" rx="1" fill="${W}"/>`;
  const wheel = (x, y, r = 8) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#56676c"/><circle cx="${x}" cy="${y}" r="${r / 2.6}" fill="${Y}"/>`;
  const SCENES = [
    { place: 'the Lake District', mode: 'on foot', 
      land: `<path d="M0 170c30-40 70-52 112-30 34-34 92-46 128-12 30-22 60-20 80-6" fill="#d6ecd0"/><path d="M196 150c12-8 30-8 42 0" stroke="#7fb3c9"/><path d="M262 165v-22l14-12 14 12v22z" fill="${W}"/><path d="M270 165v-10h12v10M276 131v-8" />`,
      ride: `<path d="M64 165V104"/><path d="M64 108h42l8 7-8 7H64z" fill="${Y}"/><path d="M64 128H28l-8 7 8 7h36z" fill="${P}"/><path d="M76 115h22M32 135h20" stroke-width="1.4"/><path d="M110 165c4-8 14-8 18 0" fill="#9ccf8f"/>` },
    { place: 'Amsterdam', mode: 'bicycle', 
      land: `<path d="M236 165V96l12-14 12 14v69z" fill="${P}"/><path d="M260 165V88l14-16 14 16v77z" fill="#f6c9b8"/><path d="M288 165v-62l11-12 11 12v62z" fill="${Y}"/>${win(242, 104)}${win(242, 124)}${win(267, 98)}${win(277, 98)}${win(267, 120)}${win(277, 120)}${win(293, 112)}<path d="M244 165v-14h8v14M270 165v-16h8v16" fill="#8a6a52"/><path d="M226 172c14-4 28 4 42 0s28 4 42 0" stroke="#7fb3c9"/>`,
      ride: `<circle cx="48" cy="146" r="18" fill="none"/><circle cx="116" cy="146" r="18" fill="none"/><path d="M48 146l22-30h34l12 30M70 116l14 30 20-30M66 108h12M104 116l-4-14h10" stroke-width="2"/><path d="M98 102h18v10h-18z" fill="${Y}"/><path d="M102 102v-6M108 102v-8M112 102v-5" stroke="#2a9d8f"/><circle cx="102" cy="95" r="2.5" fill="#e86a7a" stroke="none"/><circle cx="108" cy="93" r="2.5" fill="${S}" stroke="none"/><circle cx="112" cy="96" r="2.5" fill="#e86a7a" stroke="none"/>` },
    { place: 'Edinburgh', mode: 'bus', 
      land: `<path d="M220 165c6-26 24-40 50-42 22 2 40 18 46 42z" fill="#b9c4bf"/><path d="M236 124v-26h10v6h6v-6h10v6h6v-6h10v26z" fill="${L}"/><path d="M276 124V88h8v-6h4v6h8v36" fill="${L}"/><path d="M246 124v-10h8v10M286 102h4" /><path d="M292 82l4-10 4 10" fill="${S}"/>`,
      ride: `<path d="M14 150V114c0-11 8-20 20-20h82c10 0 18 8 20 22l4 34z" fill="${Y}"/><path d="M14 134h128l2 16H14z" fill="${S}"/><path d="M30 94v-5h76v5M44 89v5M70 89v5M96 89v5"/><rect x="40" y="80" width="18" height="10" rx="2" fill="${P}"/><rect x="62" y="82" width="14" height="8" rx="2" fill="${L}"/>${[24, 46, 68, 90].map(x => `<rect x="${x}" y="102" width="16" height="14" rx="3" fill="${T}"/>`).join('')}<path d="M114 102h8c6 2 12 8 14 16h-22z" fill="${T}"/><path d="M110 118v16" /><path d="M28 156a12 12 0 0 1 24 0M100 156a12 12 0 0 1 24 0" fill="none"/>${wheel(40, 156)}${wheel(112, 156)}<path d="M136 138h6" stroke="${W}"/>` },
    { place: 'Lisbon', mode: 'tram', 
      land: `<path d="M212 165l100-40v40z" fill="#e3cfae"/><path d="M226 165v-30h22v30z" fill="${W}"/><path d="M222 135l15-10 15 10z" fill="#e07a5f"/><path d="M254 165v-38h24v38z" fill="#bde0f5"/><path d="M250 127l16-11 16 11z" fill="#e07a5f"/><path d="M284 165v-44h24v44z" fill="${Y}"/><path d="M280 121l16-12 16 12z" fill="#e07a5f"/>${win(234, 142)}${win(262, 136)}${win(292, 130)}<path d="M296 109v-8l8 2" />`,
      ride: `<path d="M78 92l-16-24M20 70h120" stroke-width="1.4"/><rect x="22" y="96" width="112" height="58" rx="10" fill="#f7d154"/><path d="M22 112h112M22 140h112" />${[30, 54, 78, 102].map(x => `<rect x="${x}" y="116" width="18" height="18" rx="3" fill="${W}"/>`).join('')}<path d="M18 154h120" stroke-width="3"/>${wheel(44, 158, 6)}${wheel(112, 158, 6)}<rect x="66" y="99" width="24" height="9" rx="2" fill="${W}"/>` },
    { place: 'the Swiss Alps', mode: 'train', 
      land: `<path d="M180 165l50-80 30 42 22-30 38 68z" fill="#c9d6e3"/><path d="M218 104l12-19 12 18-8-4-6 6z M273 106l9-9 10 14-6-3-6 4z" fill="${W}"/><path d="M290 165v-16M284 156l6-14 6 14z" fill="#7fb38c"/>`,
      ride: `<path d="M6 160h146" stroke-width="3"/><rect x="12" y="110" width="58" height="42" rx="8" fill="${P}"/><rect x="76" y="104" width="70" height="48" rx="10" fill="${P}"/><path d="M70 136h6"/>${win(20, 120).replace('width="6" height="8"', 'width="16" height="12"')}${win(42, 120).replace('width="6" height="8"', 'width="16" height="12"')}<rect x="84" y="114" width="20" height="16" rx="3" fill="${Y}"/><rect x="112" y="114" width="26" height="16" rx="3" fill="${W}"/>${wheel(28, 154, 6)}${wheel(54, 154, 6)}${wheel(94, 154, 6)}${wheel(130, 154, 6)}<path d="M130 104V94h10v10" fill="#56676c"/>` },
    { place: 'Santorini', mode: 'ferry', 
      land: `<path d="M214 165v-26h26v26zM248 165v-36h30v36zM284 165v-22h26v22z" fill="${W}"/><path d="M254 129a9 9 0 0 1 18 0z" fill="#3f7fbf"/><path d="M220 139a7 7 0 0 1 14 0z" fill="#3f7fbf"/><path d="M262 120v-6M259 116h6"/>${win(222, 148)}${win(258, 142)}${win(292, 150)}`,
      ride: `<path d="M10 148h140c-6 14-16 24-34 24H40c-14 0-26-10-30-24z" fill="${W}"/><path d="M16 160h128" stroke="#3f7fbf" stroke-width="3"/><path d="M22 154h18M120 154h18" stroke-width="1.2"/><rect x="42" y="122" width="42" height="28" rx="7" fill="${T}"/>${[50, 62, 74].map(x => `<circle cx="${x}" cy="136" r="3.6" fill="${W}"/>`).join('')}<path d="M108 148V82"/><path d="M110 88l28 56h-28z" fill="${W}"/><path d="M106 96l-12 48h12z" fill="${Y}"/><path d="M108 82l11 3-11 4" fill="${S}"/><path d="M110 118l22 26" stroke-width="1"/>` },
    { place: 'Bangkok', mode: 'tuk-tuk', 
      land: `<path d="M262 165v-34h36v34z" fill="${W}"/><path d="M256 131l24-14 24 14z" fill="#e07a5f"/><path d="M262 117l18-12 18 12z" fill="#2a9d8f"/><path d="M270 105l10-8 10 8z" fill="#e07a5f"/><path d="M280 97V80" stroke-width="2.2"/><path d="M226 165v-24h18v24z" fill="${Y}"/><path d="M222 141l13-10 13 10z" fill="#2a9d8f"/><path d="M235 131v-10"/><path d="M274 165v-16h12v16" fill="#8a6a52"/>`,
      ride: `<path d="M24 150v-38c0-12 8-20 22-20h62l14 22v36z" fill="#2a9d8f"/><path d="M30 96h76" stroke="${Y}" stroke-width="5"/><path d="M60 100v50M100 100l12 22H60" /><rect x="34" y="120" width="22" height="20" rx="3" fill="${Y}"/><path d="M122 150h16l-6-14h-10" fill="#56676c"/>${wheel(42, 154)}${wheel(108, 154)}${wheel(136, 156, 6)}` },
    { place: 'Iceland', mode: 'camper van', 
      land: `<path d="M0 46c60-22 110 10 170-10s110-6 150-24" stroke="#7fd1a6" stroke-width="6" opacity=".55"/><path d="M196 165l26-56h40l24 34 20-16 14 38z" fill="#a9b4b8"/><path d="M226 109h36l-8 10h-20z" fill="${W}"/><path d="M262 143c-4 8-4 16 0 22" stroke="#9fd3ea" stroke-width="5"/><path d="M262 143v22" stroke="${W}" stroke-width="1.4"/>`,
      ride: `<path d="M14 154v-40c0-12 8-20 20-20h70c14 0 22 10 26 26l4 34z" fill="${W}"/><path d="M14 134h126l4 20H14z" fill="${S}"/><path d="M24 94h88" /><path d="M30 90v4M104 90v4"/><ellipse cx="66" cy="87" rx="32" ry="3.6" fill="${Y}"/><rect x="26" y="104" width="26" height="18" rx="4" fill="${T}"/><rect x="60" y="104" width="26" height="18" rx="4" fill="${T}"/><path d="M98 104h16c6 0 10 6 12 18H98z" fill="${T}"/><circle cx="138" cy="130" r="4" fill="${Y}"/><path d="M14 148h-4M144 150h6"/><path d="M28 156a12 12 0 0 1 28 0M100 156a12 12 0 0 1 28 0" fill="none"/>${wheel(42, 156)}${wheel(114, 156)}` },
    { place: 'Cappadocia', mode: 'hot-air balloon', 
      land: `<path d="M206 165c2-30 8-46 16-50 8 4 12 22 14 50z" fill="#e7c9a2"/><path d="M216 117c-2-8 14-8 12 0z" fill="#a77b5a"/><path d="M242 165c2-38 8-58 18-62 10 4 14 26 16 62z" fill="#e7c9a2"/><path d="M254 105c-2-8 14-8 12 0z" fill="#a77b5a"/><path d="M282 165c1-24 6-36 12-38 6 2 10 14 12 38z" fill="#e7c9a2"/>${win(256, 130)}${win(222, 140)}<circle cx="270" cy="40" r="10" fill="#9d8df1"/><path d="M265 50l3 8h4l3-8" />`,
      ride: `<path d="M80 92c-30 0-44-24-44-44a44 44 0 0 1 88 0c0 20-14 44-44 44z" fill="#fbefc6"/><path d="M80 4c-14 12-18 60 0 88M80 4c14 12 18 60 0 88" fill="${Y}"/><path d="M38 40h84" stroke="${W}" stroke-width="2"/><path d="M68 92l2 20M92 92l-2 20"/><rect x="66" y="112" width="28" height="18" rx="3" fill="#b07c50"/><path d="M66 120h28"/>` },
    { place: 'Mount Fuji', mode: 'plane', 
      land: `<path d="M176 165l52-70h28l52 70z" fill="#a9b8d6"/><path d="M228 95h28l12 16-9-4-7 6-8-6-7 6-8-6-9 4z" fill="${W}"/><path d="M286 165v-46" /><path d="M276 127h20l-4-6h-12zM276 143h20l-4-6h-12zM278 157h16l-3-6h-10z" fill="#e07a5f"/><circle cx="210" cy="152" r="6" fill="#f4b6c2" stroke="none"/><circle cx="200" cy="156" r="5" fill="#f4b6c2" stroke="none"/>`,
      ride: `<path d="M20 70c0-6 4-10 12-10h98c10 0 16 4 18 10-2 6-8 10-18 10H32c-8 0-12-4-12-10z" fill="${W}"/><path d="M70 64l-22-28h14l34 28M70 76l-16 24h14l28-24M28 62l-8-18h10l12 16" fill="${T}"/><circle cx="112" cy="68" r="6.5" fill="${W}"/><path d="M132 64h10c4 0 6 2 6 6" />` },
  ];
  const sceneFor = lv => SCENES[Math.min(SCENES.length, Math.max(1, Math.floor(lv) || 1)) - 1];

  // How each trip is staged. The traveller either walks the trail (walk) or sits in the vehicle (seat): seen through a
  // window ('win', clipped to it) or behind the vehicle's rim ('behind'). rideAt is where the vehicle goes: x, y, scale.
  const ON_ROAD = [78, 58, 0.62];
  const STAGE = [
    { route: 'trail', walk: { x: 130, y: 144, s: 0.34 }, rideAt: [65, 51, 0.55], hills: 0, ground: Y },
    { route: 'road', seat: { m: 'behind', x: 84, y: 100, s: 0.5 }, rideAt: ON_ROAD, hills: 0, ground: SKY },
    { route: 'road', seat: { m: 'win', x: 54, y: 114, s: 0.3, clip: [46, 102, 16, 14] }, rideAt: ON_ROAD, hills: 1, ground: TINT },
    { route: 'road', seat: { m: 'win', x: 63, y: 133, s: 0.4, clip: [54, 116, 18, 18] }, rideAt: ON_ROAD, hills: 0, ground: Y },
    { route: 'rail', seat: { m: 'win', x: 94, y: 129, s: 0.35, clip: [84, 114, 20, 16] }, rideAt: ON_ROAD, hills: 2, ground: TINT },
    { route: 'water', seat: { m: 'behind', x: 64, y: 128, s: 0.55 }, rideAt: [58, 56, 0.6], anchor: [84, 168], hills: 0, ground: T },
    { route: 'road', seat: { m: 'win', x: 45, y: 138, s: 0.42, clip: [34, 120, 22, 20] }, rideAt: ON_ROAD, hills: 0, ground: Y },
    { route: 'road', seat: { m: 'win', x: 112, y: 121, s: 0.4, clip: [98, 104, 28, 18] }, rideAt: ON_ROAD, hills: 2, ground: TINT },
    { route: 'air', seat: { m: 'behind', x: 80, y: 106, s: 0.36 }, rideAt: [118, 14, 0.42], track: [[22, 78], [110, 62], [200, 84], [300, 66]], anchor: [80, 130], hills: 1, ground: P },
    { route: 'air', seat: { m: 'win', x: 112, y: 72, s: 0.25, clip: [106, 62, 12, 12], round: true }, rideAt: [40, 8, 0.6], track: [[22, 56], [110, 40], [200, 62], [300, 46]], anchor: [84, 70], hills: 2, ground: TINT },
  ];
  SCENES.forEach((sc, i) => Object.assign(sc, STAGE[i]));
  // Small buildings and structures of each place, standing on the horizon behind the route (scene coordinates, base y 121).
  const EXTRA = [
    `<path d="M146 121v-9h14v9z" fill="${W}"/><path d="M144 112l9-6 9 6z" fill="${L}"/><path d="M30 121q20-4 50 0M40 120v-3M55 119v-3M70 120v-3"/><ellipse cx="98" cy="119" rx="3.4" ry="2.2" fill="${W}"/><path d="M178 121v-8M178 112c-5 0-5-6 0-8 5 2 5 8 0 8z" fill="${T}"/>`,
    `<path d="M116 121l3-16h6l3 16z" fill="${W}"/><path d="M122 105l-9-9M122 105l9 9M122 105l9-9M122 105l-9 9"/><path d="M150 121v-12l5-4 5 4v12zM162 121v-14l5-5 5 5v14zM174 121v-11l5-4 5 4v11z" fill="${P}"/><path d="M188 121q6-6 12 0"/>`,
    `<path d="M118 121v-14l3-9 3 9v14z" fill="${L}"/><path d="M121 98v-6"/><path d="M140 121v-12h10v12zM152 121v-14h10v14zM164 121v-11h10v11z" fill="${W}"/><path d="M142 106v3M154 104v3M166 107v3"/>`,
    `<path d="M118 121v-26h6v26z" fill="${Y}"/><path d="M118 108h6M118 101h6M118 115h6"/><path d="M124 100h14v-2h-14z" fill="${S}"/><path d="M150 121v-10h14v10zM150 111l3-5 3 5zM158 111l3-5 3 5z" fill="${P}"/><path d="M174 121v-8h12v8z" fill="${T}"/><path d="M172 113l8-5 8 5z" fill="${S}"/>`,
    `<path d="M126 121v-8h14v8z" fill="#8a6a52"/><path d="M122 113l11-8 11 8z" fill="${W}"/><path d="M150 121v-3M146 118l4-10 4 10zM160 121v-3M156 118l4-12 4 12z" fill="${T}"/><path d="M60 121v-18M54 121l6-18 6 18M60 104L130 96"/><rect x="94" y="97" width="5" height="4" fill="${S}"/>`,
    `<path d="M116 121v-9h12v9z" fill="${W}"/><path d="M117 112a5 5 0 0 1 10 0z" fill="#3f7fbf"/><path d="M150 121l2-10h6l2 10z" fill="${W}"/><path d="M155 111l-7-6M155 111l7 6M155 111l7-6M155 111l-7 6"/><path d="M176 121h20M178 118h16M180 115h12"/><path d="M30 121v-7h10v7zM44 121v-9h10v9z" fill="${W}"/>`,
    `<path d="M115 121h10M117 121v-4h6v4M118 117l2-14 2 14" fill="${Y}"/><path d="M120 103v-6"/><path d="M150 121v-6M162 121v-6M146 115h20l-4-7h-12z" fill="#8a6a52"/><path d="M184 121v-8h10v8zM182 113l7-6 7 6z" fill="${S}"/>`,
    `<path d="M126 121v-6q8-6 16 0v6z" fill="${T}"/><path d="M134 121v-4h3v4"/><path d="M150 121v-8h8v8zM148 113l6-6 6 6z" fill="${S}"/><path d="M154 107v-4"/><path d="M184 108v13M187 108v13" stroke="#9fd3ea"/>`,
    `<path d="M120 121c1-10 3-14 6-15 3 1 4 6 5 15z" fill="${P}"/><path d="M146 121c1-8 3-12 5-12 3 0 4 5 5 12z" fill="${P}"/><path d="M176 121c1-12 3-17 7-18 3 1 5 8 6 18z" fill="${P}"/><path d="M60 70a5 6 0 1 1 10 0c0 4-3 7-5 8-2-1-5-4-5-8z" fill="${L}"/><path d="M110 56a4 5 0 1 1 8 0c0 3-2 6-4 7-2-1-4-4-4-7z" fill="${Y}"/>`,
    `<path d="M118 121v-14M130 121v-14M114 109h20M116 113h16"/><path d="M114 107h20" stroke="${S}" stroke-width="1.6"/><path d="M152 121v-12h8v12zM150 109h12M149 105h14M152 105l4-6 4 6z" fill="${L}"/><path d="M178 121v-8"/><circle cx="178" cy="109" r="5" fill="#f4b6c2" stroke="none"/><circle cx="186" cy="112" r="4" fill="#f4b6c2" stroke="none"/>`,
  ];
  SCENES.forEach((sc, i) => { sc.extra = EXTRA[i]; });
  const tripDots = lv => { const n = Math.min(SCENES.length, Math.max(1, Math.floor(lv) || 1)); return SCENES.map((_, i) => i + 1 < n ? 'done' : i + 1 === n ? 'here' : 'next'); };

  // The shop. Every item here is also a row in shop_items (same id, slot, price and rarity); a test checks they match.
  const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
  const RARITY_NAME = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' };
  const SLOTS = ['outfit', 'head', 'face', 'neck', 'hand', 'pet', 'pose'];
  const CATS = [['accessories', 'Accessories'], ['clothes', 'Clothes'], ['pets', 'Pets'], ['tools', 'Tools'], ['weapons', 'Weapons'], ['poses', 'Poses']];
  // Hand items are drawn with the hand at 0,0. Pets stand at 0,0. Outfits give the top a colour and details.
  const I = (id, name, cat, slot, price, rarity, art) => ({ id, name, cat, slot, price, rarity, art });
  const ITEMS = [
    I('sunnies', 'Round sunglasses', 'accessories', 'face', 10, 'common', `<circle cx="43" cy="50" r="5.5" fill="${W}"/><circle cx="57" cy="50" r="5.5" fill="${W}"/><path d="M48.5 50h3M37.5 49l-4-2M62.5 49l4-2"/>`),
    I('bucket', 'Canvas bucket hat', 'accessories', 'head', 20, 'common', `<path d="M33 38c2-12 32-12 34 0z" fill="${Y}"/><path d="M26 41c10-5 38-5 48 0l-3 4c-10-3-32-3-42 0z" fill="${Y}"/><path d="M34 36h32" stroke="#c9a96a"/>`),
    I('beret', 'Wool beret', 'accessories', 'head', 45, 'uncommon', `<path d="M28 38c-2-10 10-16 22-16s26 4 24 14c-6 4-40 6-46 2z" fill="#c8536b"/><path d="M50 22v-4"/><path d="M34 34c8 2 24 2 34-1" stroke="#a03f56"/>`),
    I('scarf', 'Silk neck scarf', 'accessories', 'neck', 75, 'rare', `<path d="M37 66c8 6 18 6 26 0l1 6c-8 6-20 6-28 0z" fill="#9d8df1"/><path d="M56 71l6 14-7-2-3 4-2-14z" fill="#9d8df1"/><circle cx="44" cy="69" r="1" fill="${W}" stroke="none"/><circle cx="54" cy="70" r="1" fill="${W}" stroke="none"/>`),
    I('crown', 'Flower crown', 'accessories', 'head', 160, 'epic', `<path d="M31 38c8-6 30-6 38 0" stroke="#5f9e6e" stroke-width="2.4"/>${[[33, 37, '#f4b6c2'], [41, 33, '#fbefc6'], [50, 31, '#e86a7a'], [59, 33, '#fbefc6'], [67, 37, '#f4b6c2']].map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="4" fill="${c}"/><circle cx="${x}" cy="${y}" r="1.2" fill="${S}" stroke="none"/>`).join('')}`),
    I('stripes', 'Breton striped top', 'clothes', 'outfit', 15, 'common', { fill: W, extra: `<path d="M33 79h34M32 87h36M31 95h38" stroke="#2f4b7c" stroke-width="2.4"/>` }),
    I('raincoat', 'Yellow raincoat', 'clothes', 'outfit', 40, 'uncommon', { fill: '#f7d154', extra: `<path d="M50 71v33"/><circle cx="46" cy="80" r="1.4" fill="${K}"/><circle cx="46" cy="90" r="1.4" fill="${K}"/><path d="M36 92h8M56 92h8" stroke="#c9a12a"/>` }),
    I('linen', 'Linen explorer shirt', 'clothes', 'outfit', 85, 'rare', { fill: '#e8dcc4', extra: `<path d="M44 70l6 8 6-8"/><rect x="37" y="80" width="9" height="8" rx="1.5" fill="#d8c8a6"/><rect x="54" y="80" width="9" height="8" rx="1.5" fill="#d8c8a6"/><path d="M50 78v26M30 100h40" stroke="#a88f62"/>` }),
    I('sequin', 'Sequin party jacket', 'clothes', 'outfit', 220, 'epic', { fill: '#b9a6f5', extra: `<path d="M44 70l6 14 6-14"/>${[[38, 80], [62, 82], [36, 92], [64, 95], [44, 98], [57, 90]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="1.6" fill="${i % 2 ? S : W}" stroke="none"/>`).join('')}` }),
    I('pug', 'Little pug', 'pets', 'pet', 50, 'uncommon', `<path d="M-14 0v-10c0-6 4-9 10-9h10c6 0 8 4 8 9V0" fill="#e8c9a0"/><circle cx="12" cy="-18" r="8" fill="#e8c9a0"/><path d="M8 -16a5 4 0 0 0 9 0z" fill="#4a3a30"/><path d="M6 -24l-2-4 5 1M18 -24l2-4-5 1" fill="#4a3a30"/><circle cx="10" cy="-19" r="1" fill="${K}"/><circle cx="15" cy="-19" r="1" fill="${K}"/><path d="M-14 -12c-4-2-4-6 0-6" /><path d="M-10 0v-4M4 0v-4"/>`),
    I('cat', 'Ginger cat', 'pets', 'pet', 60, 'uncommon', `<path d="M-12 0c-2-10 2-18 12-18s12 8 10 18z" fill="#f2b277"/><circle cx="8" cy="-20" r="7" fill="#f2b277"/><path d="M3 -25l1-6 4 4M13 -25l-1-6-4 4" fill="#f2b277"/><circle cx="6" cy="-20" r="1" fill="${K}"/><circle cx="11" cy="-20" r="1" fill="${K}"/><path d="M-12 -4c-8 0-10-8-6-12" /><path d="M-4 -12l4 2M-4 -7l4 2" stroke="#c97b3a"/>`),
    I('parrot', 'Rainbow parrot', 'pets', 'pet', 140, 'rare', `<path d="M-6 0h14" stroke="#8a6a52" stroke-width="2.4"/><path d="M0 -2c-6-4-6-16 2-22 6-2 10 4 8 10-1 6-4 10-10 12z" fill="#e86a7a"/><path d="M2 -10c-4 4-4 10-2 14l4-6z" fill="#3f7fbf"/><path d="M0 -6c-2 6-2 10 0 14" stroke="#f7d154" stroke-width="2.4"/><path d="M10 -18l5 2-5 3z" fill="${Y}"/><circle cx="6" cy="-18" r="1.2" fill="${K}"/>`),
    I('fox', 'Red fox', 'pets', 'pet', 400, 'legendary', `<path d="M-16 0c-2-10 4-16 14-16h8c6 0 8 6 8 16" fill="#e2733d"/><path d="M-16 -6c-10 0-14-10-8-16 2 8 6 10 10 10" fill="#e2733d"/><path d="M-22 -18c2 2 4 3 6 3" stroke="${W}" stroke-width="2"/><path d="M6 -16l6-12 4 10 6 2-8 8z" fill="#e2733d"/><path d="M16 -8l6 2-4 2z" fill="${W}"/><circle cx="12" cy="-14" r="1" fill="${K}"/><path d="M-10 0v-4M6 0v-4"/>`),
    I('map', 'Paper map', 'tools', 'hand', 10, 'common', `<path d="M-6 -10l8 3 8-3 8 3v18l-8-3-8 3-8-3z" fill="${Y}"/><path d="M2 -7v18M10 -10v18"/><path d="M-3 0l4 2 6-4 6 3" stroke="#e86a7a" stroke-width="1.2" stroke-dasharray="2 2"/>`),
    I('camera', 'Film camera', 'tools', 'hand', 35, 'uncommon', `<rect x="-6" y="-12" width="22" height="15" rx="3" fill="#56676c"/><rect x="-6" y="-8" width="22" height="7" fill="#8a6a52"/><circle cx="5" cy="-4.5" r="5" fill="${T}"/><circle cx="5" cy="-4.5" r="2" fill="${K}"/><rect x="10" y="-15" width="4" height="3" fill="#56676c"/>`),
    I('lantern', 'Brass lantern', 'tools', 'hand', 90, 'rare', `<path d="M0 -2v-6"/><path d="M-6 -8h12l-2 4H-4z" fill="#c9a12a"/><rect x="-5" y="-4" width="10" height="14" rx="2" fill="#fbefc6"/><circle cx="0" cy="3" r="3" fill="${S}" stroke="none"/><path d="M-6 10h12" stroke="#c9a12a" stroke-width="3"/>`),
    I('woodsword', 'Wooden practice sword', 'weapons', 'hand', 25, 'common', `<path d="M-2 -6v-30l2-5 2 5v30z" fill="#d9b382"/><path d="M-7 -6h14" stroke="#8a6a52" stroke-width="3"/><path d="M0 -2v6"/>`),
    I('foil', 'Fencing foil', 'weapons', 'hand', 110, 'rare', `<path d="M0 -8V-46" stroke="#b6c2c6" stroke-width="1.8"/><path d="M-6 -6c2-5 10-5 12 0z" fill="#d7dde0"/><path d="M0 -6v8" stroke-width="2.4"/><circle cx="0" cy="-47" r="1.3" fill="${K}"/>`),
    I('cutlass', 'Golden cutlass', 'weapons', 'hand', 450, 'legendary', `<path d="M-2 -6c-4-12-2-24 8-34 0 10-2 22 2 34z" fill="#f3d27a"/><path d="M1 -38c-2 8-2 20 0 30" stroke="${W}" stroke-width="1"/><path d="M-8 -6h16" stroke="#c9a12a" stroke-width="3"/><path d="M-6 -4c0 6 12 6 12 0" /><circle cx="0" cy="-6" r="1.8" fill="#e86a7a" stroke="none"/>`),
    I('wave', 'Friendly wave', 'poses', 'pose', 30, 'common', null),
    I('hop', 'Happy hop', 'poses', 'pose', 60, 'uncommon', null),
    I('twirl', 'Twirl', 'poses', 'pose', 130, 'rare', null),
    I('stardust', 'Stardust trail', 'poses', 'pose', 260, 'epic', null),
  ];
  const ITEM = Object.freeze(Object.assign(Object.create(null), Object.fromEntries(ITEMS.map(i => [i.id, i]))));
  const itemIn = (slot, id) => { const i = typeof id === 'string' && Object.prototype.hasOwnProperty.call(ITEM, id) && ITEM[id]; return i && i.slot === slot ? i : null; };

  // What you can wear: only items you own, each in its own slot.
  function cleanLook(look, owned) {
    const have = new Set(Array.isArray(owned) ? owned : []), out = {};
    if (!look || typeof look !== 'object') return out;
    SLOTS.forEach(s => { const i = itemIn(s, look[s]); if (i && have.has(i.id)) out[s] = i.id; });
    return out;
  }
  // Put an item on (swapping out whatever was in its slot), or take it off if it's already on.
  function wear(look, id) {
    const i = itemIn(ITEM[id] ? ITEM[id].slot : '', id), out = { ...look };
    if (!i) return out;
    if (out[i.slot] === id) delete out[i.slot]; else out[i.slot] = id;
    return out;
  }

  // Shop shelf: cheapest first, each marked worn, owned, buy (you can afford it) or short (with how many more coins).
  function shopView({ coins = 0, owned = [], look = {}, cat } = {}) {
    const have = new Set(owned), on = new Set(Object.values(look || {}));
    return ITEMS.filter(i => !cat || i.cat === cat).slice().sort((a, b) => a.price - b.price || a.name.localeCompare(b.name))
      .map(i => ({ ...i, state: on.has(i.id) && have.has(i.id) ? 'worn' : have.has(i.id) ? 'owned' : coins >= i.price ? 'buy' : 'short', need: Math.max(0, i.price - coins) }));
  }

  const coinGain = (before, after) => { const d = typeof before === 'number' && typeof after === 'number' ? after - before : 0; return d > 0 ? `+${d} coin${d === 1 ? '' : 's'}` : ''; };

  // Everything is drawn in the site's colours: dark parts turn to ink, soft colours to the nearest pastel wash, a few warm
  // ones to the orange accent; coloured lines go light grey. Strokes stay thin.
  const INK = K, ACCENT = S, MIST = '#b8c2c4';
  const PALETTE = [K, T, Y, L, P, S, W, SKY, TINT, ACT, MIST];
  const hsl = hex => { const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255, hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2;
    return [d ? 60 * (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) : 0, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]; };
  const fillTone = c => { c = c.toLowerCase(); if (PALETTE.includes(c)) return c;
    const [h, s, l] = hsl(c);
    if (l < 0.4 && s < 0.55) return K; if (l > 0.92) return W; if (s < 0.28) return l < 0.8 ? MIST : TINT;
    if (h < 45 || h >= 330) return l < 0.72 ? S : P; if (h < 75) return Y; if (h < 200) return T; return L; };
  const lineTone = c => { c = c.toLowerCase(); return PALETTE.includes(c) ? c : hsl(c)[2] < 0.45 ? K : MIST; };
  const tone = svg => svg
    .replace(/fill="(#[0-9a-fA-F]{6})"/g, (m, c) => `fill="${fillTone(c)}"`)
    .replace(/stroke="(#[0-9a-fA-F]{6})"/g, (m, c) => `stroke="${lineTone(c)}"`)
    .replace(/stroke-width="([\d.]+)"/g, (m, w) => `stroke-width="${Math.min(2.2, Math.max(0.8, Math.round(w * 80) / 100))}"`);
  const sparkle = (x, y) => `<path d="M${x} ${y - 5}l1.4 3.6 3.6 1.4-3.6 1.4-1.4 3.6-1.4-3.6-3.6-1.4 3.6-1.4z" fill="${Y}"/>`;

  // The traveller: a small faceless wanderer in a long cloak and a wide bamboo hat, with a walking staff. About 100 x 140
  // (hat tip y 22, shoulders y 62, hem y 134). Head items are drawn for a bigger head, so they are scaled to fit.
  const HEADFIT = 'translate(50 44) scale(.5) translate(-50 -48)';
  function body(look) {
    const top = itemIn('outfit', look.outfit), hand = itemIn('hand', look.hand), hat = itemIn('head', look.head);
    const cloak = top ? top.art.fill : ACT;
    return (hand ? '' : `<path d="M76 56l4 80"/><circle cx="76" cy="55" r="2.2" fill="${S}" stroke="none"/>`) +
      `<path d="M50 50c-9 1-15 8-18 26-3 20-7 44-12 58 22 6 38 6 60 0-5-14-9-38-12-58-3-18-9-25-18-26z" fill="${cloak}"/>` +
      (top ? `<g data-item="${top.id}">${top.art.extra}</g>` : `<path d="M45 72c-2 22-5 42-9 60M56 72c2 20 4 38 6 58" stroke="${W}" stroke-width="1" opacity=".5"/>`) +
      `<path d="M41 61c5 6 13 6 18 0"/>` +
      `<g class="armL"><path d="M34 62c-6 10-10 22-10 32l6 1c1-9 5-20 11-28z" fill="${cloak}"/></g>` +
      `<circle cx="75" cy="97" r="2.6" fill="${W}"/>` +
      `<circle cx="50" cy="44" r="7.5" fill="${W}"/>` +
      (hat ? '' : `<path d="M24 46c9-3 17-12 26-24 9 12 17 21 26 24-16-4-36-4-52 0z" fill="${Y}"/><path d="M34 40c11-2 21-2 32 0" stroke-width="1"/><circle cx="50" cy="22" r="2" fill="${S}" stroke="none"/>`) +
      ['neck', 'head', 'face'].map(sl => { const i = itemIn(sl, look[sl]); return i ? `<g transform="${HEADFIT}" data-item="${i.id}">${i.art}</g>` : ''; }).join('') +
      (hand ? `<g transform="translate(75 97)" data-item="${hand.id}">${hand.art}</g>` : '');
  }

  // Scene pieces. Horizon at y 121 in a 320 x 190 picture.
  const RIDGES = [['M-10 124C14 104 34 74 58 70C78 68 92 98 118 92C142 70 160 62 184 84C204 100 224 104 262 96C288 90 304 98 330 124Z', 'M-10 124C40 106 80 116 130 108C190 100 240 114 330 124Z'],
    ['M-10 124C10 96 30 84 46 56C60 40 74 78 96 98C118 86 132 62 152 54C170 72 180 96 204 104C236 108 262 100 330 124Z', 'M-10 124C50 104 100 118 160 104C220 96 270 112 330 124Z'],
    ['M-10 124C16 90 34 62 58 40C74 62 84 96 110 92C130 60 150 50 168 30C184 56 196 92 220 108C260 112 290 104 330 124Z', 'M-10 124C60 98 120 116 180 100C240 92 290 108 330 124Z']];
  // Dry brush strokes down the hillsides, in the manner of ink landscape painting.
  const TEX = 'M70 112l6 8M78 110l5 9M86 113l4 7M120 112l5 8M170 104l6 9M179 103l5 8M240 108l6 8M248 109l5 8M290 106l5 8';
  const GROUND_TRACK = [[22, 158], [100, 150], [190, 161], [300, 152]];
  const bez = (c, t) => { const u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [0, 1].map(j => c.reduce((a, q, i) => a + w[i] * q[j], 0)); };
  const clamp01 = p => (typeof p === 'number' && p > 0 ? Math.min(1, p) : 0);
  const r2 = n => Math.round(n * 100) / 100;
  // Where the traveller is along the path for points progress p (0 to 1): the path runs level across the picture, left to right.
  function trackPoint(sc, p) {
    const t = 0.1 + 0.78 * clamp01(p), [x, y] = bez(sc.track || GROUND_TRACK, t);
    return { x: r2(x), y: r2(y), k: 1, t: r2(t) };
  }
  // The CSS that places the traveller's vehicle for progress p, and how much of the trail is drawn as travelled.
  function move(level, p) {
    const sc = sceneFor(level), q = trackPoint(sc, p), s = (sc.walk ? sc.walk.s : sc.rideAt[2]) * q.k, [ax, ay] = sc.walk ? [50, 134] : sc.anchor || [78, 163];
    return { x: r2(q.x - ax * s), y: r2(q.y - ay * s), s: r2(s), css: `translate(${r2(q.x - ax * s)}px,${r2(q.y - ay * s)}px) scale(${r2(s)})`, dash: r2(q.t * 100) };
  }
  // A band of half-width h along a curve, and marks spaced along it, so every route runs flat across the picture.
  const band = (c, h) => `M${c[0][0]} ${c[0][1] - h}C${c[1][0]} ${c[1][1] - h} ${c[2][0]} ${c[2][1] - h} ${c[3][0]} ${c[3][1] - h}A${h} ${h} 0 0 1 ${c[3][0]} ${c[3][1] + h}C${c[2][0]} ${c[2][1] + h} ${c[1][0]} ${c[1][1] + h} ${c[0][0]} ${c[0][1] + h}A${h} ${h} 0 0 1 ${c[0][0]} ${c[0][1] - h}Z`;
  const along = (c, n, f) => Array.from({ length: n }, (_, i) => { const [x, y] = bez(c, (i + 0.5) / n); return f(r2(x), r2(y)); }).join('');
  const routeArt = (r, c, centre, dash, n, reach) => (r === 'road' ? `<path d="${band(c, 5.5)}" fill="${W}" stroke="${MIST}" stroke-width="1"/><clipPath id="prog${n}"><rect class="roadclip" x="0" y="90" height="110" style="width:${reach}px"/></clipPath><path class="roadfill" d="${band(c, 5.5)}" fill="${S}" opacity=".32" stroke="none" clip-path="url(#prog${n})"/>`
    : r === 'rail' ? `<path d="${curve(c.map(([x, y]) => [x, y - 3]))}" stroke-width="1.4"/><path d="${curve(c.map(([x, y]) => [x, y + 3]))}" stroke-width="1.4"/><path d="${along(c, 24, (x, y) => `M${x} ${y - 4.5}l-1.2 9`)}" stroke="${MIST}"/>`
    : r === 'water' ? `<path d="${band(c, 5)}" fill="${W}" stroke="none" opacity=".6"/><path d="${along(c, 9, (x, y) => `M${x - 6} ${y + 7}q3-3 6 0t6 0`)}" stroke="${ACT}"/>`
    : r === 'trail' ? `<path d="${band(c, 2.5)}" fill="${P}" stroke="none"/>` : '') +
    `<path d="${centre}" stroke="${MIST}" stroke-dasharray="1.5 5"/>` + (r === 'road' ? '' : `<path class="trail" d="${centre}" pathLength="100" stroke="${S}" stroke-width="2" style="stroke-dasharray:${dash} 200"/>`);
  const curve = c => `M${c[0][0]} ${c[0][1]}C${c[1][0]} ${c[1][1]} ${c[2][0]} ${c[2][1]} ${c[3][0]} ${c[3][1]}`;
  // Hand-drawn look for the vehicles: a loose colour wash laid slightly off the lines, then two wobbly ink passes.
  const hand = (art, n) => `<g class="wash" stroke="none" transform="translate(1.4 1)" filter="url(#hand${n})">${art.replace(/ stroke(?:-width|-dasharray)?="[^"]*"/g, '')}</g>` +
    `<g class="ink" fill="none" stroke-width="1.7" filter="url(#hand${n})">${art.replace(/ fill="[^"]*"/g, ' fill="none"')}</g>` +
    `<g class="ink dry" fill="none" opacity=".6" stroke-width="1" stroke-dasharray="16 3 7 2 22 4" transform="translate(-.7 -.5)" filter="url(#handb${n})">${art.replace(/ fill="[^"]*"/g, ' fill="none"')}</g>`;
  let uid = 0;
  const phaseOf = h => { const x = typeof h === 'number' && h >= 0 && h < 24 ? Math.floor(h) : 12; return x < 6 || x >= 20 ? 'night' : x >= 17 ? 'dusk' : 'day'; };

  // A trip scene with the traveller in it, as one picture with a text description for screen readers.
  // hour (0 to 23) picks the time of day; progress (0 to 1) is how far along towards the next level, shown as the traveller's way along the trail.
  function avatarSvg({ level = 1, look = {}, name = '', hour, progress } = {}) {
    const lv = Math.max(1, Math.floor(level) || 1), sc = sceneFor(lv), l = look && typeof look === 'object' ? look : {}, ph = phaseOf(hour), n = ++uid;
    const worn = SLOTS.map(s => itemIn(s, l[s])).filter(Boolean), pet = itemIn('pet', l.pet), pose = itemIn('pose', l.pose), has = typeof progress === 'number';
    const desc = `${name ? name + ', ' : ''}level ${lv} traveller on a trip to ${sc.place} by ${sc.mode}${worn.length ? ', with ' + worn.map(i => i.name.toLowerCase()).join(', ') : ''}${has ? `, ${Math.round(clamp01(progress) * 100)}% of the way to level ${lv + 1}` : ''}`;
    const far = L, mid = T, [ridge, ridge2] = RIDGES[sc.hills];
    const fig = `<g class="av${pose ? ' pose-' + pose.id : ''}"${pose ? ` data-item="${pose.id}"` : ''}>${body(l)}</g>`;
    const place = (x, y, s) => `<g transform="translate(${x - 50 * s} ${y - 62 * s}) scale(${s})" stroke-width="2.4">${fig}</g>`;
    const mv = move(lv, progress), centre = curve(sc.track || GROUND_TRACK);
    let ride;
    if (sc.seat) { const st = sc.seat, [cx, cy, cw, ch] = st.clip || [0, 0, 0, 0], who = place(st.x, st.y, st.s), [ax, ay] = sc.anchor || [78, 163];
      ride = `<g class="mover" style="transform:${mv.css}"><ellipse cx="${ax}" cy="${ay}" rx="62" ry="5" fill="${K}" stroke="none" opacity=".14"/>` + (st.m === 'behind' ? who + hand(sc.ride, n)
        : hand(sc.ride, n) + `<clipPath id="clip${n}"><rect x="${cx}" y="${cy}" width="${cw}" height="${ch}"/></clipPath><g clip-path="url(#clip${n})">${who}</g>` + (st.round ? '' : `<rect x="${cx}" y="${cy}" width="${cw}" height="${ch}" rx="2"/>`)) + '</g>'; }
    else ride = `<g transform="translate(${sc.rideAt[0]} ${sc.rideAt[1]}) scale(${sc.rideAt[2]})">${hand(sc.ride, n)}</g><g class="mover" style="transform:${mv.css}" stroke-width="2.4"><ellipse cx="50" cy="134" rx="30" ry="4" fill="${K}" stroke="none" opacity=".16"/>${fig}</g>`;
    const sun = ph === 'night' ? `<g class="moon"><circle cx="262" cy="34" r="7" fill="${Y}"/><circle cx="265.5" cy="31.5" r="6" fill="${W}" stroke="none"/></g><path d="M40 30h.01M96 52h.01M180 26h.01M300 70h.01M220 58h.01" stroke-width="1.6"/>`
      : `<circle cx="262" cy="${ph === 'dusk' ? 98 : 34}" r="17" fill="${S}" stroke="none" opacity=".2" filter="url(#soft${n})"/><circle class="sun" cx="262" cy="${ph === 'dusk' ? 98 : 34}" r="${ph === 'dusk' ? 9 : 6.5}" fill="${S}" stroke="none"/>`;
    const needles = [[18, 20, 60], [40, 22, 40], [62, 26, 30], [80, 30, 20]].map(([x, y, a]) => [-50, -15, 20, 55].map(d => `M${x} ${y}l${r2(9 * Math.cos((a + d) * Math.PI / 180))} ${r2(9 * Math.sin((a + d) * Math.PI / 180))}`).join('')).join('');
    const defs = `<defs><filter id="hand${n}" x="-6%" y="-6%" width="112%" height="112%"><feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="2" seed="${n % 7 + 2}" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="4"/></filter><filter id="handb${n}" x="-6%" y="-6%" width="112%" height="112%"><feTurbulence type="fractalNoise" baseFrequency=".06" numOctaves="2" seed="${n % 7 + 9}" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="4.4"/></filter><filter id="rough${n}" x="-3%" y="-3%" width="106%" height="106%"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="${n % 9}" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="2.6"/></filter>` +
      `<filter id="soft${n}" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="2.6"/></filter>` +
      `<filter id="paper${n}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="3"/><feColorMatrix type="matrix" values="0 0 0 0 .12 0 0 0 0 .17 0 0 0 0 .18 0 0 0 .1 -.02"/></filter>` +
      `<linearGradient id="gr${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sc.ground}"/><stop offset="1" stop-color="${TINT}"/></linearGradient></defs>`;
    return tone(`<svg viewBox="0 0 320 190" role="img" aria-label="${esc(desc)}" class="avscene" data-phase="${ph}" data-route="${sc.route}" xmlns="http://www.w3.org/2000/svg"><title>${esc(desc)}</title>${defs}` +
      `<g fill="none" stroke="${K}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">` +
      `<rect width="320" height="190" fill="${W}" stroke="none"/>${sun}` +
      `<path class="cloud" d="M36 56c6-9 18-8 20 0c5-5 14-3 14 4c6-1 10 3 8 7M196 46c6-8 16-7 18 0c5-4 13-2 13 4c5-1 8 3 6 6" stroke="${MIST}"/>` +
      `<g class="peaks" filter="url(#soft${n})" opacity=".8"><path d="${ridge}" fill="${far}" stroke="none"/></g>` +
      `<ellipse class="mist" cx="90" cy="106" rx="90" ry="5" fill="${W}" stroke="none" opacity=".7" filter="url(#soft${n})"/>` +
      `<g filter="url(#rough${n})"><path d="${ridge2}" fill="${mid}" stroke="none"/><path d="${ridge2.replace(/Z$/, '')}" stroke="${K}" stroke-width="1" stroke-dasharray="30 4 12 6 40 5" opacity=".5"/><path d="${TEX}" stroke="${K}" opacity=".28"/>` +
      `<g transform="translate(106 36.5) scale(.5)">${sc.land}</g><g class="extra" stroke-width="1">${sc.extra}</g>` +
      `<ellipse cx="236" cy="121" rx="26" ry="3" fill="${K}" stroke="none" opacity=".12"/>` +
      `<path d="M-10 124C80 117 240 119 330 124V190H-10Z" fill="url(#gr${n})" stroke="none"/>` + routeArt(sc.route, sc.track || GROUND_TRACK, centre, mv.dash, n, trackPoint(sc, progress).x) + `</g>` +
      `<ellipse class="mist" cx="170" cy="123" rx="170" ry="6" fill="${W}" stroke="none" opacity=".8" filter="url(#soft${n})"/>` + ride +
      (pet ? `<g transform="translate(214 176) scale(.5)" data-item="${pet.id}"><g class="pet">${pet.art}</g></g>` : '') +
      (pose && pose.id === 'stardust' ? `<g class="stars">${sparkle(70, 46)}${sparkle(140, 60)}${sparkle(196, 40)}${sparkle(112, 30)}</g>` : '') +
      `<g stroke="none" fill="${K}" opacity=".85"><path d="M-8 15C20 19 50 11 92 26L91 28.5C50 18 20 22-8 20.5Z"/></g><path d="M34 17C38 26 44 31 50 34M60 21C62 28 68 32 74 34" stroke="${K}" opacity=".8"/><path d="${needles}" stroke="${K}" stroke-width="1" opacity=".7"/>` +
      `<path d="M-10 190C-8 176 2 168 14 160M2 190C4 178 14 170 22 166M14 190C14 180 22 174 28 172" stroke="${K}" opacity=".4"/>` +
      `<rect width="320" height="190" fill="${W}" fill-opacity=".01" stroke="none" filter="url(#paper${n})"/>` +
      `<g transform="translate(298 168)"><rect width="12" height="12" rx="2" fill="${S}" stroke="none"/><path d="M3.5 3.5h5M6 3.5v5.5M3.5 9h5" stroke="${W}" stroke-width="1.1"/></g>` +
      `</g></svg>`);
  }

  // A shop card's picture: the part of the traveller the item goes on, wearing it (pets on their own).
  const CROP = { head: '14 14 72 72', face: '14 14 72 72', neck: '14 14 72 72', outfit: '8 14 84 124', pose: '8 14 84 124' };
  const G = inner => `<g fill="none" stroke="${K}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;
  function itemThumb(id) {
    const i = Object.prototype.hasOwnProperty.call(ITEM, id) && ITEM[id]; if (!i) return '';
    const open = vb => `<svg viewBox="${vb}" class="thumb" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">`;
    return tone(thumbOf(i, open));
  }
  function thumbOf(i, open) {
    if (i.slot === 'pet') return open('-30 -36 60 40') + G(`<g data-item="${i.id}">${i.art}</g>`) + '</svg>';
    if (i.slot === 'hand') return open(i.cat === 'weapons' ? '-30 -54 60 60' : '-16 -22 44 44') + G(`<g data-item="${i.id}">${i.art}</g><circle cx="0" cy="0" r="3.6" fill="#f6d3b3"/>`) + '</svg>';
    if (i.slot === 'pose') return open(CROP.pose) + G(`<g class="av pose-${i.id}" data-item="${i.id}">${body({})}</g>${i.id === 'stardust' ? `<g class="stars">${sparkle(16, 40)}${sparkle(84, 60)}${sparkle(20, 110)}</g>` : ''}`) + '</svg>';
    return open(CROP[i.slot]) + G(body({ [i.slot]: i.id })) + '</svg>';
  }

  const api = { INK, ACCENT, PALETTE, tripDots, trackPoint, move, itemThumb, COIN_RULES, DAILY_CAP, SCENES, sceneFor, RARITIES, RARITY_NAME, SLOTS, CATS, ITEMS, ITEM, cleanLook, wear, shopView, coinGain, avatarSvg };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AV = api;
})(this);
