// Traveller avatar, coins and shop. Each level is a little traveller on a trip somewhere new, by a new way of travelling.
// Drawings are plain SVG shapes in the same line-and-pastel look as the city postcards, with a little more detail.
// Coins are awarded and spent only by the database (see 20261209010000_coins_and_shop.sql); this file draws and explains.
(function (root) {
  const K = '#1e2b2f', T = '#d4efe9', Y = '#fbefc6', L = '#e9e4fb', P = '#ffe4cc', S = '#f2994a', W = '#ffffff';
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
    { place: 'the Lake District', mode: 'on foot', sky: '#e2f2ef', ground: '#bfe0b5',
      land: `<path d="M0 170c30-40 70-52 112-30 34-34 92-46 128-12 30-22 60-20 80-6" fill="#d6ecd0"/><path d="M196 150c12-8 30-8 42 0" stroke="#7fb3c9"/><path d="M262 165v-22l14-12 14 12v22z" fill="${W}"/><path d="M270 165v-10h12v10M276 131v-8" />`,
      ride: `<path d="M64 165V104"/><path d="M64 108h42l8 7-8 7H64z" fill="${Y}"/><path d="M64 128H28l-8 7 8 7h36z" fill="${P}"/><path d="M76 115h22M32 135h20" stroke-width="1.4"/><path d="M110 165c4-8 14-8 18 0" fill="#9ccf8f"/>` },
    { place: 'Amsterdam', mode: 'bicycle', sky: '#dfeefa', ground: '#cfd9dc',
      land: `<path d="M236 165V96l12-14 12 14v69z" fill="${P}"/><path d="M260 165V88l14-16 14 16v77z" fill="#f6c9b8"/><path d="M288 165v-62l11-12 11 12v62z" fill="${Y}"/>${win(242, 104)}${win(242, 124)}${win(267, 98)}${win(277, 98)}${win(267, 120)}${win(277, 120)}${win(293, 112)}<path d="M244 165v-14h8v14M270 165v-16h8v16" fill="#8a6a52"/><path d="M226 172c14-4 28 4 42 0s28 4 42 0" stroke="#7fb3c9"/>`,
      ride: `<circle cx="48" cy="146" r="18" fill="none"/><circle cx="116" cy="146" r="18" fill="none"/><path d="M48 146l22-30h34l12 30M70 116l14 30 20-30M66 108h12M104 116l-4-14h10" stroke-width="2"/><path d="M98 102h18v10h-18z" fill="${Y}"/><path d="M102 102v-6M108 102v-8M112 102v-5" stroke="#2a9d8f"/><circle cx="102" cy="95" r="2.5" fill="#e86a7a" stroke="none"/><circle cx="108" cy="93" r="2.5" fill="${S}" stroke="none"/><circle cx="112" cy="96" r="2.5" fill="#e86a7a" stroke="none"/>` },
    { place: 'Edinburgh', mode: 'bus', sky: '#e6e9f5', ground: '#c8dcc4',
      land: `<path d="M220 165c6-26 24-40 50-42 22 2 40 18 46 42z" fill="#b9c4bf"/><path d="M236 124v-26h10v6h6v-6h10v6h6v-6h10v26z" fill="${L}"/><path d="M276 124V88h8v-6h4v6h8v36" fill="${L}"/><path d="M246 124v-10h8v10M286 102h4" /><path d="M292 82l4-10 4 10" fill="${S}"/>`,
      ride: `<rect x="14" y="94" width="124" height="60" rx="12" fill="#e86a7a"/><path d="M14 124h124"/>${[24, 46, 68, 90].map(x => `<rect x="${x}" y="102" width="16" height="14" rx="3" fill="${T}"/>`).join('')}<rect x="112" y="102" width="18" height="40" rx="3" fill="${T}"/><path d="M121 102v40"/>${wheel(40, 156)}${wheel(112, 156)}<path d="M22 134h18" stroke="${W}"/>` },
    { place: 'Lisbon', mode: 'tram', sky: '#fdf1dc', ground: '#e8d9c1',
      land: `<path d="M212 165l100-40v40z" fill="#e3cfae"/><path d="M226 165v-30h22v30z" fill="${W}"/><path d="M222 135l15-10 15 10z" fill="#e07a5f"/><path d="M254 165v-38h24v38z" fill="#bde0f5"/><path d="M250 127l16-11 16 11z" fill="#e07a5f"/><path d="M284 165v-44h24v44z" fill="${Y}"/><path d="M280 121l16-12 16 12z" fill="#e07a5f"/>${win(234, 142)}${win(262, 136)}${win(292, 130)}<path d="M296 109v-8l8 2" />`,
      ride: `<path d="M78 92l-16-24M20 70h120" stroke-width="1.4"/><rect x="22" y="96" width="112" height="58" rx="10" fill="#f7d154"/><path d="M22 112h112M22 140h112" />${[30, 54, 78, 102].map(x => `<rect x="${x}" y="116" width="18" height="18" rx="3" fill="${W}"/>`).join('')}<path d="M18 154h120" stroke-width="3"/>${wheel(44, 158, 6)}${wheel(112, 158, 6)}<rect x="66" y="99" width="24" height="9" rx="2" fill="${W}"/>` },
    { place: 'the Swiss Alps', mode: 'train', sky: '#dcecf8', ground: '#c6e2bb',
      land: `<path d="M180 165l50-80 30 42 22-30 38 68z" fill="#c9d6e3"/><path d="M218 104l12-19 12 18-8-4-6 6z M273 106l9-9 10 14-6-3-6 4z" fill="${W}"/><path d="M290 165v-16M284 156l6-14 6 14z" fill="#7fb38c"/>`,
      ride: `<path d="M6 160h146" stroke-width="3"/><rect x="12" y="110" width="58" height="42" rx="8" fill="#d9534f"/><rect x="76" y="104" width="70" height="48" rx="10" fill="#d9534f"/><path d="M70 136h6"/>${win(20, 120).replace('width="6" height="8"', 'width="16" height="12"')}${win(42, 120).replace('width="6" height="8"', 'width="16" height="12"')}<rect x="84" y="114" width="20" height="16" rx="3" fill="${Y}"/><rect x="112" y="114" width="26" height="16" rx="3" fill="${W}"/>${wheel(28, 154, 6)}${wheel(54, 154, 6)}${wheel(94, 154, 6)}${wheel(130, 154, 6)}<path d="M130 104V94h10v10" fill="#56676c"/>` },
    { place: 'Santorini', mode: 'ferry', sky: '#dff1fb', ground: '#efe4cc',
      land: `<path d="M214 165v-26h26v26zM248 165v-36h30v36zM284 165v-22h26v22z" fill="${W}"/><path d="M254 129a9 9 0 0 1 18 0z" fill="#3f7fbf"/><path d="M220 139a7 7 0 0 1 14 0z" fill="#3f7fbf"/><path d="M262 120v-6M259 116h6"/>${win(222, 148)}${win(258, 142)}${win(292, 150)}`,
      ride: `<path d="M0 165h204v35H0z" fill="#a9d6ec" stroke="none"/><path d="M8 186c10-4 20 4 30 0s20 4 30 0M120 192c10-4 20 4 30 0" stroke="${W}"/><path d="M18 150h132l-14 22H34z" fill="${W}"/><path d="M26 162h112" stroke="#3f7fbf" stroke-width="3"/><rect x="44" y="124" width="70" height="26" rx="6" fill="${T}"/>${[52, 68, 84, 100].map(x => `<circle cx="${x + 4}" cy="137" r="4" fill="${W}"/>`).join('')}<path d="M88 124v-18h12v18" fill="${S}"/><path d="M92 100c4-6 10-6 14-12" stroke="#b6c2c6"/>` },
    { place: 'Bangkok', mode: 'tuk-tuk', sky: '#fde9d4', ground: '#e5d3c0',
      land: `<path d="M262 165v-34h36v34z" fill="${W}"/><path d="M256 131l24-14 24 14z" fill="#e07a5f"/><path d="M262 117l18-12 18 12z" fill="#2a9d8f"/><path d="M270 105l10-8 10 8z" fill="#e07a5f"/><path d="M280 97V80" stroke-width="2.2"/><path d="M226 165v-24h18v24z" fill="${Y}"/><path d="M222 141l13-10 13 10z" fill="#2a9d8f"/><path d="M235 131v-10"/><path d="M274 165v-16h12v16" fill="#8a6a52"/>`,
      ride: `<path d="M24 150v-38c0-12 8-20 22-20h62l14 22v36z" fill="#2a9d8f"/><path d="M30 96h76" stroke="${Y}" stroke-width="5"/><path d="M60 100v50M100 100l12 22H60" /><rect x="34" y="120" width="22" height="20" rx="3" fill="${Y}"/><path d="M122 150h16l-6-14h-10" fill="#56676c"/>${wheel(42, 154)}${wheel(108, 154)}${wheel(136, 156, 6)}` },
    { place: 'Iceland', mode: 'camper van', sky: '#dde7f4', ground: '#c2d6b6',
      land: `<path d="M0 46c60-22 110 10 170-10s110-6 150-24" stroke="#7fd1a6" stroke-width="6" opacity=".55"/><path d="M196 165l26-56h40l24 34 20-16 14 38z" fill="#a9b4b8"/><path d="M226 109h36l-8 10h-20z" fill="${W}"/><path d="M262 143c-4 8-4 16 0 22" stroke="#9fd3ea" stroke-width="5"/><path d="M262 143v22" stroke="${W}" stroke-width="1.4"/>`,
      ride: `<path d="M14 154v-44c0-10 6-16 16-16h76c14 0 22 12 26 28l4 32z" fill="${W}"/><path d="M14 132h122" stroke="#e07a5f" stroke-width="4"/><rect x="28" y="104" width="26" height="18" rx="3" fill="${T}"/><rect x="62" y="104" width="26" height="18" rx="3" fill="${T}"/><path d="M98 104h16c6 0 10 6 12 18H98z" fill="${T}"/><path d="M30 94l6-10h52l6 10" fill="${Y}"/>${wheel(42, 156)}${wheel(114, 156)}` },
    { place: 'Cappadocia', mode: 'hot-air balloon', sky: '#fbe6d6', ground: '#ecd4b4',
      land: `<path d="M206 165c2-30 8-46 16-50 8 4 12 22 14 50z" fill="#e7c9a2"/><path d="M216 117c-2-8 14-8 12 0z" fill="#a77b5a"/><path d="M242 165c2-38 8-58 18-62 10 4 14 26 16 62z" fill="#e7c9a2"/><path d="M254 105c-2-8 14-8 12 0z" fill="#a77b5a"/><path d="M282 165c1-24 6-36 12-38 6 2 10 14 12 38z" fill="#e7c9a2"/>${win(256, 130)}${win(222, 140)}<circle cx="270" cy="40" r="10" fill="#9d8df1"/><path d="M265 50l3 8h4l3-8" />`,
      ride: `<path d="M80 92c-30 0-44-24-44-44a44 44 0 0 1 88 0c0 20-14 44-44 44z" fill="#fbefc6"/><path d="M80 4c-14 12-18 60 0 88M80 4c14 12 18 60 0 88" fill="${Y}"/><path d="M38 40h84" stroke="${W}" stroke-width="2"/><path d="M68 92l2 20M92 92l-2 20"/><rect x="66" y="112" width="28" height="18" rx="3" fill="#b07c50"/><path d="M66 120h28"/>` },
    { place: 'Mount Fuji', mode: 'plane', sky: '#e5ecfb', ground: '#cfe3c6',
      land: `<path d="M176 165l52-70h28l52 70z" fill="#a9b8d6"/><path d="M228 95h28l12 16-9-4-7 6-8-6-7 6-8-6-9 4z" fill="${W}"/><path d="M286 165v-46" /><path d="M276 127h20l-4-6h-12zM276 143h20l-4-6h-12zM278 157h16l-3-6h-10z" fill="#e07a5f"/><circle cx="210" cy="152" r="6" fill="#f4b6c2" stroke="none"/><circle cx="200" cy="156" r="5" fill="#f4b6c2" stroke="none"/>`,
      ride: `<path d="M20 70c0-6 4-10 12-10h98c10 0 16 4 18 10-2 6-8 10-18 10H32c-8 0-12-4-12-10z" fill="${W}"/><path d="M70 64l-22-28h14l34 28M70 76l-16 24h14l28-24M28 62l-8-18h10l12 16" fill="${T}"/>${[90, 104, 118].map(x => `<circle cx="${x}" cy="68" r="3" fill="#7fb3c9"/>`).join('')}<path d="M132 64h10c4 0 6 2 6 6" /><rect x="60" y="134" width="30" height="30" rx="5" fill="#e07a5f"/><path d="M68 134v-8h14v8M60 148h30"/>${wheel(66, 166, 3)}${wheel(84, 166, 3)}` },
  ];
  const sceneFor = lv => SCENES[Math.min(SCENES.length, Math.max(1, Math.floor(lv) || 1)) - 1];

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

  // Minimal line style: every drawing is turned into thin black lines on white, with one accent colour.
  // Strong colours become the accent, dark ones ink, pastels white; coloured lines go light grey.
  const INK = '#1e2b2f', ACCENT = '#e8735a', MIST = '#b8c2c4';
  const TO_ACCENT = new Set(['#f2994a', '#c8536b', '#e07a5f', '#e2733d', '#f2c48d', '#9d8df1']);
  const TO_INK = new Set(['#1e2b2f', '#2f3e44', '#4a3a30', '#6b4a3a', '#56676c', '#2f4b7c']);
  const tone = svg => svg
    .replace(/fill="(#[0-9a-fA-F]{6})"/g, (m, c) => `fill="${TO_INK.has(c.toLowerCase()) ? INK : TO_ACCENT.has(c.toLowerCase()) ? ACCENT : '#ffffff'}"`)
    .replace(/stroke="(#[0-9a-fA-F]{6})"/g, (m, c) => `stroke="${TO_INK.has(c.toLowerCase()) ? INK : c.toLowerCase() === '#ffffff' ? '#ffffff' : MIST}"`)
    .replace(/stroke-width="([\d.]+)"/g, (m, w) => /^(6\.8|5\.2)$/.test(w) ? m : `stroke-width="${Math.min(1.6, Math.round(w * 0.67 * 100) / 100)}"`)
    .replace(/ opacity="\.\d+"/g, '');
  const sparkle = (x, y) => `<path d="M${x} ${y - 5}l1.4 3.6 3.6 1.4-3.6 1.4-1.4 3.6-1.4-3.6-3.6-1.4 3.6-1.4z" fill="${Y}"/>`;

  // The traveller: a small faceless figure in ink-brush strokes, cloaked and hatted, with a walking staff. About 100 x 140,
  // feet at y 134. Brush strokes are filled, tapered shapes. Head items are drawn for a larger head and scaled to fit.
  const HEADFIT = 'translate(50 41) scale(.6) translate(-50 -48)';
  function body(look) {
    const top = itemIn('outfit', look.outfit), hand = itemIn('hand', look.hand), hat = itemIn('head', look.head);
    const robe = top ? `fill="${top.art.fill}" stroke="${K}"` : `fill="${K}" stroke="none"`;
    return `<path d="M20 136c18-3 44-3 62 0" stroke="#b8c2c4"/>` +
      `<path d="M25 54l-6 80" stroke-width="1.2"/><path d="M25 52c1 3 1 6 0 9" stroke="#e8735a" stroke-width="1.6"/>` +
      `<path d="M50 50c-9 5-16 26-19 50-2 15-4 25-7 33h46c-2-14-3-40-9-70-2-8-6-12-11-13z" ${robe}/>` +
      (top ? `<g data-item="${top.id}">${top.art.extra}</g>` : `<path d="M44 62c-4 18-6 40-9 66M56 64c3 20 4 44 5 64" stroke="#ffffff" stroke-width="1"/>`) +
      `<path d="M66 82c6 12 12 22 20 30-9-5-15-12-21-22z" fill="${K}" stroke="none"/>` +
      `<g class="armL"><path d="M45 58c-8 8-14 18-19 30l2 1c5-10 11-19 19-27z" fill="${K}" stroke="none"/><circle cx="26.5" cy="90" r="2.2" fill="${K}" stroke="none"/></g>` +
      `<path d="M56 58c8 10 14 24 18 39l-2 1c-5-14-11-26-19-36z" fill="${K}" stroke="none"/>` +
      `<path d="M41 133l-2 3M58 133l2 3" stroke-width="2"/>` +
      `<circle cx="50" cy="44" r="7.5" fill="${K}" stroke="none"/>` +
      (hat ? '' : `<path d="M29 44c8-12 16-18 21-20 5 2 13 8 21 20-14-3-28-3-42 0z" fill="${K}" stroke="none"/><path d="M27 45c15-4 31-4 46 0" stroke-width="1.4"/>`) +
      ['neck', 'head', 'face'].map(sl => { const i = itemIn(sl, look[sl]); return i ? `<g transform="${HEADFIT}" data-item="${i.id}">${i.art}</g>` : ''; }).join('') +
      (hand ? `<g transform="translate(74 98)" data-item="${hand.id}">${hand.art}</g>` : '') + `<circle cx="74" cy="98" r="2.2" fill="${K}" stroke="none"/>`;
  }


  // A trip scene with the traveller in it, as one picture with a text description for screen readers.
  function avatarSvg({ level = 1, look = {}, name = '' } = {}) {
    const lv = Math.max(1, Math.floor(level) || 1), sc = sceneFor(lv), l = look && typeof look === 'object' ? look : {};
    const worn = SLOTS.map(s => itemIn(s, l[s])).filter(Boolean), pet = itemIn('pet', l.pet), pose = itemIn('pose', l.pose);
    const desc = `${name ? name + ', ' : ''}level ${lv} traveller on a trip to ${sc.place} by ${sc.mode}${worn.length ? ', with ' + worn.map(i => i.name.toLowerCase()).join(', ') : ''}`;
    return tone(`<svg viewBox="-40 -12 400 230" role="img" aria-label="${esc(desc)}" class="avscene" xmlns="http://www.w3.org/2000/svg"><title>${esc(desc)}</title>` +
      `<g fill="none" stroke="${K}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">` +
      `<rect x="-40" y="-24" width="400" height="250" fill="${sc.sky}" stroke="none"/><circle cx="292" cy="30" r="7" fill="${S}" stroke="none"/>` +
      `<path class="cloud" d="M150 40c0-8 12-10 16-4 4-8 18-6 18 2 8 0 8 10 0 10h-30c-6 0-8-8-4-8z" fill="${W}" stroke="#b8c2c4"/>` +
      sc.land + `<rect x="-40" y="165" width="400" height="61" fill="${sc.ground}" stroke="none"/><path d="M-40 165h400"/>` + sc.ride +
      `<g transform="translate(166 83) scale(.6)"><g class="av${pose ? ' pose-' + pose.id : ''}"${pose ? ` data-item="${pose.id}"` : ''}>${body(l)}</g></g>` +
      (pet ? `<g transform="translate(222 165) scale(.7)" data-item="${pet.id}"><g class="pet">${pet.art}</g></g>` : '') +
      (pose && pose.id === 'stardust' ? `<g class="stars">${sparkle(160, 96)}${sparkle(214, 110)}${sparkle(164, 140)}${sparkle(206, 84)}</g>` : '') +
      `</g></svg>`);
  }

  // A shop card's picture: the part of the traveller the item goes on, wearing it (pets on their own).
  const CROP = { head: '26 18 48 42', face: '30 24 40 36', neck: '28 26 44 44', outfit: '16 44 72 96', pose: '8 12 84 126' };
  const G = inner => `<g fill="none" stroke="${K}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;
  function itemThumb(id) {
    const i = Object.prototype.hasOwnProperty.call(ITEM, id) && ITEM[id]; if (!i) return '';
    const open = vb => `<svg viewBox="${vb}" class="thumb" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">`;
    return tone(thumbOf(i, open));
  }
  function thumbOf(i, open) {
    if (i.slot === 'pet') return open('-30 -36 60 40') + G(`<g data-item="${i.id}">${i.art}</g>`) + '</svg>';
    if (i.slot === 'hand') return open('-24 -50 48 64') + G(`<g data-item="${i.id}">${i.art}</g><circle cx="0" cy="0" r="3.6" fill="#f6d3b3"/>`) + '</svg>';
    if (i.slot === 'pose') return open(CROP.pose) + G(`<g class="av pose-${i.id}" data-item="${i.id}">${body({})}</g>${i.id === 'stardust' ? `<g class="stars">${sparkle(16, 40)}${sparkle(84, 60)}${sparkle(20, 110)}</g>` : ''}`) + '</svg>';
    return open(CROP[i.slot]) + G(body({ [i.slot]: i.id })) + '</svg>';
  }

  const api = { INK, ACCENT, itemThumb, COIN_RULES, DAILY_CAP, SCENES, sceneFor, RARITIES, RARITY_NAME, SLOTS, CATS, ITEMS, ITEM, cleanLook, wear, shopView, coinGain, avatarSvg };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AV = api;
})(this);
