// Traveller avatar, coins and shop. Each level is a little traveller on a trip somewhere new, by a new way of travelling.
// Drawings are plain SVG shapes in the site's own colours: tinted shapes with a thin ink outline, like the app's icons, and one orange accent.
// Coins are awarded and spent only by the database (see 20261209010000_coins_and_shop.sql); this file draws and explains.
(function (root) {
  const K = '#1e2b2f', T = '#d4efe9', Y = '#fbefc6', L = '#e9e4fb', P = '#ffe4cc', S = '#f2994a', W = '#ffffff', SKY = '#e2f2ef', TINT = '#f1f6f5', ACT = '#0b7a7c', MIST = '#b8c2c4';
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
  const win = (x, y) => `<rect x="${x}" y="${y}" width="6" height="8" rx="1" fill="${Y}"/>`;
  const wheel = (x, y, r = 8) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#56676c"/><circle cx="${x}" cy="${y}" r="${r / 2.6}" fill="${Y}"/>`;
  // Helpers for the landmarks: base at y 0, centred on x 0.
  const row = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
  const shell = (x, h, w, f, c) => `<path d="M${x} -8Q${x + f * 2} ${-h * 0.6} ${x + f * w * 0.35} ${-h}Q${x + f * w * 0.95} ${-h * 0.5} ${x + f * w} -8z" fill="${c}"/><path d="M${x + f * w * 0.35} ${-h}Q${x + f * w * 0.3} ${-h * 0.5} ${x + f * w * 0.12} -8M${x + f * w * 0.35} ${-h}Q${x + f * w * 0.55} ${-h * 0.5} ${x + f * w * 0.5} -8" stroke-width=".8"/>`;
  const SCENES = [
    { place: 'London', country: 'England', landmark: 'Big Ben',
      land: `<rect x="-70" y="-24" width="44" height="24" fill="${P}"/>${row(5, i => `<path d="M${-66 + i * 8.5} 0v-12a3 3 0 0 1 6 0v12z" fill="${Y}"/>`)}<path d="M-70 -24h44M-62 -24v-10l3 -6 3 6v10M-44 -24v-12l3 -8 3 8v12" fill="${P}"/><path d="M-59 -40v-6M-41 -44v-6" stroke-width="1"/><rect x="-14" y="-72" width="28" height="72" fill="${Y}"/><path d="M-9 -72V0M0 -72V0M9 -72V0" stroke-width=".7"/><rect x="-17" y="-96" width="34" height="26" fill="${Y}"/><path d="M-14 -70v-14a4 4 0 0 1 8 0v14zM-4 -70v-14a4 4 0 0 1 8 0v14zM6 -70v-14a4 4 0 0 1 8 0v14z" fill="${K}" opacity=".5"/><circle cx="0" cy="-58" r="10" fill="${W}"/><path d="M0 -58v-7M0 -58l5 3" stroke-width="1.2"/><path d="M-19 -96L0 -134 19 -96z" fill="${L}"/><path d="M-10 -100L0 -122M10 -100L0 -122" stroke-width=".8"/><path d="M0 -134v-10M-3 -141h6" stroke="${S}" stroke-width="1.4"/><rect x="34" y="-22" width="12" height="22" fill="${S}"/><rect x="36" y="-19" width="8" height="10" fill="${Y}"/><path d="M33 -22h14l-7 -5z" fill="${S}"/><path d="M52 0v-8M48 -8h8" stroke-width="1"/>`,
    },
    { place: 'Paris', country: 'France', landmark: 'the Eiffel Tower',
      land: `<path d="M-42 0C-28 -34 -14 -66 -6 -120L-2 -132H2L6 -120C14 -66 28 -34 42 0H32C24 -14 14 -30 10 -36H-10C-14 -30 -24 -14 -32 0z" fill="${MIST}"/><path d="M-26 -22c4 -22 48 -22 52 0" fill="none"/><path d="M-24 -50h48v5h-48zM-12 -92h24v4h-24z" fill="${K}" opacity=".75"/><path d="M-30 -22l56 -26M30 -22l-56 -26M-18 -50l30 -36M18 -50l-30 -36M-9 -92l12 -28M9 -92l-12 -28" stroke-width=".8"/><path d="M-10 -36h20M-14 -66h28" stroke-width=".8"/><path d="M0 -132v-14" stroke-width="1.4"/><circle cx="0" cy="-48" r="0" fill="${P}"/><path d="M-70 0v-8M-76 -8c0-9 12-9 12 0z" fill="${T}"/><path d="M66 0v-8M60 -8c0-9 12-9 12 0z" fill="${T}"/><path d="M-60 0h14M46 0h14" stroke-width="1"/>`,
    },
    { place: 'Rome', country: 'Italy', landmark: 'the Colosseum',
      land: `<path d="M-66 0V-48L8 -52 24 -44 32 -46 48 -36 66 -30V0z" fill="${Y}"/>${row(9, i => `<path d="M${-62 + i * 13.4} 0v-9a4.2 4.2 0 0 1 8.4 0v9z" fill="${K}" opacity=".55"/>`)}${row(9, i => `<path d="M${-62 + i * 13.4} -14v-9a4.2 4.2 0 0 1 8.4 0v9z" fill="${K}" opacity=".5"/>`)}${row(7, i => `<path d="M${-62 + i * 13.4} -28v-9a4.2 4.2 0 0 1 8.4 0v9z" fill="${K}" opacity=".45"/>`)}<path d="M-66 -12h132M-66 -26h132M-66 -40h74" stroke-width=".8"/>${row(6, i => `<rect x="${-60 + i * 13.4}" y="-48" width="3.4" height="5" fill="${K}" opacity=".4"/>`)}<path d="M8 -52L24 -44 32 -46" fill="none" stroke-width="1.4"/><path d="M-76 0v-10M-82 -10l6 -16 6 16z" fill="${ACT}" opacity=".5"/><path d="M72 0v-10M66 -10l6 -16 6 16z" fill="${ACT}" opacity=".5"/>`,
    },
    { place: 'Athens', country: 'Greece', landmark: 'the Parthenon',
      land: `<rect x="-68" y="-5" width="136" height="5" fill="${Y}"/><rect x="-64" y="-10" width="128" height="5" fill="${Y}"/>${row(8, i => `<rect x="${-56 + i * 15.8}" y="-58" width="8.4" height="48" fill="${W}"/><path d="M${-53 + i * 15.8} -58v48M${-50 + i * 15.8} -58v48" stroke-width=".6"/><rect x="${-57.5 + i * 15.8}" y="-60" width="11.4" height="3" fill="${Y}"/>`)}<rect x="-64" y="-68" width="128" height="8" fill="${Y}"/>${row(11, i => `<path d="M${-58 + i * 11.6} -68v8" stroke-width=".8"/>`)}<path d="M-68 -68L0 -98 68 -68z" fill="${P}"/><path d="M-50 -71L0 -92 50 -71z" fill="${Y}"/><path d="M0 -98v-8M-5 -104l5 -6 5 6" fill="${S}" stroke-width="1"/><path d="M-72 0v-8M-78 -8c0-9 12-9 12 0z" fill="${T}"/>`,
    },
    { place: 'Giza', country: 'Egypt', landmark: 'the Great Pyramids',
      land: `<path d="M-70 0L-14 -92 42 0z" fill="${Y}"/><path d="M-14 -92L42 0H10z" fill="${P}"/><path d="M-62 -14h96M-52 -30h84M-40 -48h60M-28 -66h38M-20 -78h24" stroke-width=".7"/><path d="M26 0L58 -52 78 -20 82 0z" fill="${Y}"/><path d="M58 -52L82 0H58z" fill="${P}"/><path d="M34 -12h46M42 -26h34" stroke-width=".7"/><path d="M-70 0v-14c0-6 6-8 12-8h6c4 -6 12 -6 14 2l4 4v16z" fill="${P}"/><circle cx="-52" cy="-22" r="0" fill="${Y}"/><path d="M-54 -22c0-8 6-12 10-10 4 2 4 8 0 10z" fill="${Y}"/><path d="M-76 0q2-24 -2 -38M-78 -38l-10 6M-78 -38l8 -8M-78 -38l12 2" stroke-width="1.2"/>`,
    },
    { place: 'Agra', country: 'India', landmark: 'the Taj Mahal',
      land: `<rect x="-68" y="-8" width="136" height="8" fill="${Y}"/><rect x="-66" y="-12" width="132" height="4" fill="${W}"/><rect x="-26" y="-56" width="52" height="44" fill="${W}"/><path d="M-10 -12v-24l10 -14 10 14v24z" fill="${K}" opacity=".5"/><path d="M-22 -22v-14l5 -8 5 8v14zM17 -22v-14l5 -8 5 8v14z" fill="${K}" opacity=".35"/><path d="M-24 -56a24 28 0 0 1 48 0z" fill="${W}"/><path d="M-14 -56c2 -16 8 -26 14 -34 6 8 12 18 14 34" fill="none" stroke-width=".8"/><path d="M0 -88v-14" stroke="${S}" stroke-width="1.6"/><circle cx="0" cy="-104" r="2" fill="${S}"/><path d="M-38 -56a9 11 0 0 1 18 0zM20 -56a9 11 0 0 1 18 0z" fill="${W}"/><rect x="-38" y="-56" width="18" height="44" fill="${W}"/><rect x="20" y="-56" width="18" height="44" fill="${W}"/><path d="M-38 -56a9 11 0 0 1 18 0zM20 -56a9 11 0 0 1 18 0z" fill="${W}"/><rect x="-66" y="-70" width="8" height="58" fill="${W}"/><path d="M-68 -70a6 6 0 0 1 12 0z" fill="${W}"/><rect x="-66" y="-46" width="8" height="3" fill="${Y}"/><rect x="58" y="-70" width="8" height="58" fill="${W}"/><path d="M56 -70a6 6 0 0 1 12 0z" fill="${W}"/><rect x="58" y="-46" width="8" height="3" fill="${Y}"/>`,
    },
    { place: 'Beijing', country: 'China', landmark: 'the Great Wall',
      land: `<path d="M-72 0V-18H72V0z" fill="${MIST}"/>${row(12, i => `<rect x="${-72 + i * 12}" y="-23" width="7" height="6" fill="${MIST}"/>`)}<path d="M-72 -8h144M-60 -18v10M-40 -18v10M-20 -18v10M20 -18v10M40 -18v10M60 -18v10" stroke-width=".7"/><rect x="-26" y="-62" width="52" height="44" fill="${MIST}"/><path d="M-26 -36h52M-26 -50h52M-14 -62v44M0 -62v44M14 -62v44" stroke-width=".6"/><path d="M-20 -26v-10a5 5 0 0 1 10 0v10zM-5 -26v-10a5 5 0 0 1 10 0v10zM10 -26v-10a5 5 0 0 1 10 0v10z" fill="${K}" opacity=".55"/><rect x="-24" y="-74" width="48" height="12" fill="${P}"/><path d="M-36 -74q10 -2 14 -8h44q4 6 14 8z" fill="${S}"/><path d="M-30 -82L0 -98 30 -82z" fill="${S}"/><path d="M0 -98v-8" stroke-width="1.2"/><rect x="-18" y="-72" width="6" height="8" fill="${Y}"/><rect x="-3" y="-72" width="6" height="8" fill="${Y}"/><rect x="12" y="-72" width="6" height="8" fill="${Y}"/><rect x="42" y="-42" width="22" height="24" fill="${MIST}"/><path d="M38 -42h30l-3 -8H41z" fill="${S}"/><rect x="48" y="-34" width="10" height="10" fill="${K}" opacity=".5"/>`,
    },
    { place: 'Sydney', country: 'Australia', landmark: 'the Opera House',
      land: `<rect x="-72" y="-8" width="144" height="8" fill="${MIST}"/>${shell(-62, 50, 34, 1, Y)}${shell(-24, 78, 36, 1, W)}${shell(-6, 66, 34, 1, Y)}${shell(8, 92, 34, 1, W)}${shell(64, 52, 30, -1, Y)}${shell(30, 70, 32, -1, W)}<path d="M-72 0h144" stroke-width="1"/><path d="M-60 -3h120" stroke="${T}" stroke-width="1.6"/>`,
    },
    { place: 'Rio de Janeiro', country: 'Brazil', landmark: 'Christ the Redeemer',
      land: `<path d="M-72 0L-34 -44 -14 -50H14L34 -44 72 0z" fill="${T}"/><path d="M-50 -18l10 -8M-20 -30l8 -6M20 -34l10 6M44 -14l10 6" stroke-width=".8"/><rect x="-13" y="-62" width="26" height="14" fill="${MIST}"/><rect x="-9" y="-66" width="18" height="4" fill="${MIST}"/><path d="M-7 -66L-9 -104H9L7 -66z" fill="${W}"/><path d="M-4 -104V-70M4 -104V-70" stroke-width=".6"/><path d="M-8 -100L-60 -94 -62 -88 -8 -90zM8 -100L60 -94 62 -88 8 -90z" fill="${W}"/><circle cx="0" cy="-113" r="6.5" fill="${W}"/><path d="M-2 -118h4M0 -110v-3" stroke-width=".8"/><path d="M-66 0v-8M-72 -8c0-9 12-9 12 0z" fill="${ACT}" opacity=".5"/><path d="M62 0v-8M56 -8c0-9 12-9 12 0z" fill="${ACT}" opacity=".5"/>`,
    },
    { place: 'New York', country: 'USA', landmark: 'the Statue of Liberty',
      land: `<path d="M-34 0H34L28 -30H-28z" fill="${MIST}"/><path d="M-34 -10h68M-30 -20h60" stroke-width=".7"/><rect x="-22" y="-52" width="44" height="22" fill="${Y}"/><path d="M-22 -42h44M-14 -52v22M0 -52v22M14 -52v22" stroke-width=".7"/><path d="M-13 -52L-16 -88 -7 -100H9L16 -88 13 -52z" fill="${T}"/><path d="M-8 -56l4 -28M4 -56l4 -24" stroke-width=".8"/><circle cx="1" cy="-107" r="7" fill="${T}"/><path d="M-6 -111L-14 -121M-3 -113L-6 -124M1 -114V-127M5 -113L8 -124M8 -111L16 -121" stroke-width="1.4"/><path d="M9 -96L22 -120 27 -117 15 -92z" fill="${T}"/><path d="M22 -120c-3 -8 6 -11 5 -20 7 8 5 15 0 20z" fill="${S}"/><rect x="-21" y="-86" width="9" height="15" rx="1" fill="${Y}"/><path d="M-62 0q8 -6 16 0t16 0M30 0q8 -6 16 0t16 0" stroke="#7fb3c9" stroke-width="1.2"/>`,
    },
    { place: 'Barcelona', country: 'Spain', landmark: 'the Sagrada Família',
      land: `<rect x="-64" y="-34" width="128" height="34" fill="${Y}"/>${[-48, -30, -12, 12, 30, 48].map((x, i) => `<rect x="${x - 6}" y="${-(92 + (i % 3 === 1 ? 14 : 0))}" width="12" height="${92 + (i % 3 === 1 ? 14 : 0) - 34}" fill="${Y}"/><path d="M${x - 6} ${-(92 + (i % 3 === 1 ? 14 : 0))}q6 -24 12 0z" fill="${P}"/><circle cx="${x}" cy="${-(92 + (i % 3 === 1 ? 14 : 0)) - 15}" r="3" fill="${S}"/><rect x="${x - 2}" y="${-(80 + (i % 3 === 1 ? 14 : 0))}" width="4" height="10" rx="2" fill="${K}" opacity=".5"/><rect x="${x - 2}" y="${-(62 + (i % 3 === 1 ? 14 : 0))}" width="4" height="10" rx="2" fill="${K}" opacity=".5"/>`).join('')}<rect x="-9" y="-120" width="18" height="86" fill="${Y}"/><path d="M-9 -120q9 -34 18 0z" fill="${P}"/><path d="M0 -150v-12M-5 -157h10" stroke="${S}" stroke-width="1.6"/><path d="M-52 0v-20a8 8 0 0 1 16 0v20zM-8 0v-24a8 8 0 0 1 16 0v24zM36 0v-20a8 8 0 0 1 16 0v20z" fill="${K}" opacity=".5"/><path d="M-60 -34h120M-60 -26h120" stroke-width=".8"/>`,
    },
    { place: 'Dubai', country: 'UAE', landmark: 'the Burj Khalifa',
      land: `<path d="M-34 0V-28l18 -10V0zM34 0V-28l-18 -10V0z" fill="${L}"/><path d="M-16 0V-58h32V0z" fill="${L}"/><path d="M-13 -58V-90h26V-58z" fill="${W}"/><path d="M-10 -90V-114h20V-90z" fill="${L}"/><path d="M-8 -114V-134h16V-114z" fill="${W}"/><path d="M-5 -134V-148h10V-134z" fill="${L}"/><path d="M-3 -148L0 -176 3 -148z" fill="${W}"/><path d="M-16 -58h32M-13 -90h26M-10 -114h20M-8 -134h16" stroke-width="1"/><path d="M-10 -10V-52M0 -10V-52M10 -10V-52M-7 -62V-86M7 -62V-86M-4 -92V-110M4 -92V-110" stroke-width=".7"/><path d="M-30 -8V-26M-24 -8V-30M24 -8V-30M30 -8V-26" stroke-width=".7"/><path d="M-60 0h120" stroke-width="1"/><circle cx="-52" cy="-8" r="6" fill="${T}"/><circle cx="52" cy="-8" r="6" fill="${T}"/>`,
    },
    { place: 'San Francisco', country: 'USA', landmark: 'the Golden Gate Bridge',
      land: `<rect x="-70" y="-24" width="140" height="5" fill="${S}"/><path d="M-72 -19h144" stroke-width="1"/><rect x="-46" y="-104" width="9" height="104" fill="${S}"/><rect x="37" y="-104" width="9" height="104" fill="${S}"/><rect x="-46" y="-86" width="9" height="5" fill="${S}"/><rect x="-46" y="-62" width="9" height="5" fill="${S}"/><rect x="-46" y="-38" width="9" height="5" fill="${S}"/><rect x="37" y="-86" width="9" height="5" fill="${S}"/><rect x="37" y="-62" width="9" height="5" fill="${S}"/><rect x="37" y="-38" width="9" height="5" fill="${S}"/><path d="M-42 -104Q0 -22 42 -104" fill="none" stroke="${S}" stroke-width="1.8"/><path d="M-42 -104Q-62 -64 -76 -24M42 -104Q62 -64 76 -24" fill="none" stroke="${S}" stroke-width="1.8"/>${row(11, i => `<path d="M${-33 + i * 6.6} ${-24 - 0}V${-98 + Math.pow((i - 5) / 5, 2) * 70 + 0}" stroke-width=".6"/>`)}<path d="M-72 8q6 -4 12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0" stroke="#7fb3c9" stroke-width="1.2"/>`,
    },
    { place: 'Tokyo', country: 'Japan', landmark: 'Mount Fuji',
      land: `<path d="M-70 0L-13 -86H13L70 0z" fill="${L}"/><path d="M-13 -86h26l9 14-8 -6-6 8-7 -9-7 9-6 -8-8 6z" fill="${W}"/><path d="M-30 -44l8 6M-8 -50l4 22M18 -50l6 14M34 -26l10 8M-44 -20l10 6" stroke-width=".8"/><path d="M-70 0l16 -10 10 -2 10 12" fill="${T}"/><rect x="-56" y="-14" width="18" height="14" fill="${W}"/><path d="M-62 -14h30l-6 -8h-18zM-58 -22h22l-5 -8h-12zM-54 -30h14l-4 -8h-6z" fill="${S}"/><path d="M-50 -8v8M-46 -8v8" stroke-width=".8"/><rect x="26" y="-40" width="4" height="40" fill="${S}"/><rect x="50" y="-40" width="4" height="40" fill="${S}"/><path d="M20 -44q22 4 40 0v6q-20 3 -40 0z" fill="${S}"/><rect x="26" y="-33" width="28" height="4" fill="${S}"/><rect x="38" y="-44" width="4" height="11" fill="${S}"/><circle cx="-62" cy="-30" r="0" fill="${P}"/><path d="M62 0v-18" stroke-width="1.2"/><circle cx="62" cy="-26" r="10" fill="#f4b6c2"/><circle cx="54" cy="-20" r="7" fill="#f4b6c2"/><circle cx="70" cy="-21" r="7" fill="#f4b6c2"/>`,
    },
    { place: 'Siem Reap', country: 'Cambodia', landmark: 'Angkor Wat',
      land: `<rect x="-66" y="-8" width="132" height="8" fill="${Y}"/><rect x="-58" y="-16" width="116" height="8" fill="${P}"/><rect x="-50" y="-24" width="100" height="8" fill="${Y}"/>${[-36, -18, 0, 18, 36].map((x, i) => { const h = i === 2 ? 108 : 84; return `<rect x="${x - 8}" y="${-h * 0.5}" width="16" height="${h * 0.5 - 24}" fill="${P}"/><rect x="${x - 6}" y="${-h * 0.72}" width="12" height="${h * 0.22}" fill="${Y}"/><rect x="${x - 4}" y="${-h * 0.88}" width="8" height="${h * 0.16}" fill="${P}"/><path d="M${x - 4} ${-h * 0.88}Q${x} ${-h - 8} ${x + 4} ${-h * 0.88}z" fill="${Y}"/><path d="M${x} ${-h - 4}v-8" stroke-width="1"/><path d="M${x - 3} ${-h * 0.3}v-14a3 3 0 0 1 6 0v14z" fill="${K}" opacity=".5"/>`; }).join('')}<path d="M-60 8q6 -4 12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0" stroke="#7fb3c9" stroke-width="1.2"/>`,
    },
    { place: 'Petra', country: 'Jordan', landmark: 'the Treasury at Petra',
      land: `<path d="M-68 0V-66L-44 -104H44L68 -66V0z" fill="${P}"/><path d="M-60 -30l12 6M50 -50l10 6M-56 -70l8 -4M40 -86l8 6" stroke-width=".7"/>${row(6, i => `<rect x="${-42 + i * 15.6}" y="-40" width="7" height="40" fill="${Y}"/>`)}<path d="M-46 -40h92v-5h-92z" fill="${Y}"/><path d="M-48 -45L-24 -62M48 -45L24 -62" stroke-width="1.2"/>${row(4, i => `<rect x="${-30 + i * 17}" y="-84" width="6" height="36" fill="${Y}"/>`)}<path d="M-34 -84h68v-5h-68z" fill="${Y}"/><circle cx="0" cy="-66" r="13" fill="${P}"/><path d="M-8 -66a8 8 0 0 1 16 0" fill="none"/><path d="M0 -79v-8M-4 -87c0 -6 8 -6 8 0z" fill="${Y}"/><path d="M-9 0v-24a9 9 0 0 1 18 0v24z" fill="${K}" opacity=".55"/><path d="M-64 0l-6 -14M64 0l6 -14" stroke-width="1"/>`,
    },
    { place: 'Cusco', country: 'Peru', landmark: 'Machu Picchu',
      land: `<path d="M-34 -22L0 -116 22 -88 44 -22z" fill="${T}"/><path d="M0 -116L-6 -70 -20 -22M22 -88L30 -50" stroke-width=".8"/><rect x="-68" y="-8" width="136" height="8" fill="${Y}"/><rect x="-58" y="-16" width="116" height="8" fill="${T}"/><rect x="-46" y="-24" width="92" height="8" fill="${Y}"/><rect x="-32" y="-32" width="64" height="8" fill="${T}"/><path d="M-58 -8h116M-46 -16h92M-32 -24h64M-18 -32h36" stroke-width=".7"/><rect x="-26" y="-44" width="14" height="12" fill="${MIST}"/><path d="M-30 -44l14 -9 14 9z" fill="${P}"/><rect x="-6" y="-44" width="14" height="12" fill="${MIST}"/><path d="M-10 -44l14 -9 14 9z" fill="${P}"/><rect x="14" y="-44" width="12" height="12" fill="${MIST}"/><path d="M11 -44l11 -8 11 8z" fill="${P}"/><ellipse cx="52" cy="-16" rx="9" ry="6" fill="${W}"/><path d="M58 -18l4 -14 6 2-4 14z" fill="${W}"/><path d="M62 -32l1 -5 5 2-1 4z" fill="${W}"/><path d="M45 -10v8M54 -10v8" stroke-width="1"/>`,
    },
    { place: 'Pisa', country: 'Italy', landmark: 'the Leaning Tower',
      land: `<g transform="rotate(7) translate(-14 0)">${row(7, i => `<rect x="-13" y="${-14 * (i + 1)}" width="26" height="14" fill="${W}"/>${row(5, j => `<path d="M${-11 + j * 4.8} ${-14 * i - 2}v-7a2.2 2.2 0 0 1 4.4 0v7z" fill="${K}" opacity=".45"/>`)}`)}<rect x="-10" y="-112" width="20" height="14" fill="${Y}"/><path d="M-10 -112h20l-3 -8h-14z" fill="${P}"/><rect x="-4" y="-132" width="8" height="12" fill="${P}"/><path d="M-5 -132L0 -142 5 -132z" fill="${S}"/></g><rect x="22" y="-40" width="44" height="40" fill="${W}"/><path d="M18 -40L44 -62 70 -40z" fill="${Y}"/>${row(4, i => `<path d="M${26 + i * 10} 0v-16a3.6 3.6 0 0 1 7.2 0v16z" fill="${K}" opacity=".45"/>`)}<path d="M22 -26h44M22 -34h44" stroke-width=".7"/><circle cx="44" cy="-48" r="4" fill="${P}"/><path d="M-60 0q8 -8 16 0M60 0q6 -10 16 0" stroke="${ACT}" opacity=".5"/>`,
    },
    { place: 'Salisbury', country: 'England', landmark: 'Stonehenge',
      land: `<rect x="-64" y="-50" width="15" height="50" fill="${MIST}"/><rect x="-36" y="-50" width="15" height="50" fill="${MIST}"/><rect x="-68" y="-60" width="52" height="11" fill="${MIST}"/><rect x="-4" y="-62" width="16" height="62" fill="${MIST}"/><rect x="24" y="-62" width="16" height="62" fill="${MIST}"/><rect x="-8" y="-72" width="52" height="11" fill="${MIST}"/><rect x="48" y="-38" width="12" height="38" fill="${MIST}"/><rect x="62" y="-26" width="10" height="26" fill="${MIST}"/><path d="M-76 0l8 -10 6 10M-20 0l4 -14 8 14M72 0l6 -8 5 8" fill="${MIST}"/><path d="M-60 -34l6 -4M-32 -28l6 6M8 -44l6 -6M28 -30l6 -6M-60 -52h40M0 -64h42" stroke-width=".7"/><path d="M-82 0h164" stroke="${ACT}" stroke-width="1" opacity=".5"/>`,
    },
    { place: 'Moscow', country: 'Russia', landmark: 'St Basil’s Cathedral',
      land: `<rect x="-16" y="-62" width="32" height="62" fill="${P}"/><path d="M-12 -62L0 -108 12 -62z" fill="${W}"/><path d="M-6 -86h12M-9 -74h18" stroke-width=".8"/><ellipse cx="0" cy="-116" rx="8" ry="11" fill="${S}"/><path d="M0 -127v-9M-3 -133h6" stroke-width="1.2"/><rect x="-46" y="-40" width="20" height="40" fill="${Y}"/><path d="M-46 -40q10 -30 20 0z" fill="${W}"/><ellipse cx="-36" cy="-62" rx="9" ry="11" fill="${T}"/><path d="M-44 -62q8 12 16 0M-36 -73v22" stroke-width=".8"/><rect x="26" y="-40" width="20" height="40" fill="${Y}"/><ellipse cx="36" cy="-62" rx="9" ry="11" fill="${L}"/><path d="M28 -62q8 12 16 0M36 -73v22" stroke-width=".8"/><rect x="-68" y="-28" width="18" height="28" fill="${P}"/><ellipse cx="-59" cy="-40" rx="8" ry="10" fill="${S}"/><path d="M-66 -40l14 0M-59 -50v20" stroke-width=".8"/><rect x="50" y="-28" width="18" height="28" fill="${P}"/><ellipse cx="59" cy="-40" rx="8" ry="10" fill="${Y}"/><path d="M52 -40l14 0M59 -50v20" stroke-width=".8"/><path d="M-12 0v-20a6 6 0 0 1 12 0v20zM6 0v-20a6 6 0 0 1 12 0v20z" fill="${K}" opacity=".5"/>`,
    },
  ];
  const sceneFor = lv => SCENES[Math.min(SCENES.length, Math.max(1, Math.floor(lv) || 1)) - 1];

  // How each trip is staged: the traveller always walks, standing on the circles of the progress bar.
  const STAGE = Array.from({ length: 20 }, () => ({ walk: { s: 0.3 } }));
  SCENES.forEach((sc, i) => Object.assign(sc, STAGE[i]));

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
  const INK = K, ACCENT = S;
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

  // The traveller: a small chibi wanderer (big head, big shiny eyes) in a long cloak and a wide bamboo hat, with a walking staff. About 100 x 140
  // (hat tip y 22, shoulders y 62, hem y 134). Head items are drawn for a bigger head, so they are scaled to fit.
  const HEADFIT = 'translate(50 44) scale(.5) translate(-50 -48)', FACEFIT = 'translate(50 49.5) scale(.5) translate(-50 -48)'; // face items sit over the bigger eyes
  function body(look) {
    const top = itemIn('outfit', look.outfit), hand = itemIn('hand', look.hand), hat = itemIn('head', look.head);
    const cloak = top ? top.art.fill : ACT;
    return (hand ? '' : `<g class="staff"><path d="M75 56h3l2 80h-3z" fill="${K}" opacity=".55" stroke="none"/><circle cx="76" cy="55" r="2.2" fill="${S}" stroke="none"/></g>`) +
      `<path d="M50 50c-9 1-15 8-18 26-3 20-7 44-12 58 22 6 38 6 60 0-5-14-9-38-12-58-3-18-9-25-18-26z" fill="${cloak}"/>` +
      (top ? `<g data-item="${top.id}">${top.art.extra}</g>` : `<path d="M45 72c-2 22-5 42-9 60M56 72c2 20 4 38 6 58" stroke="${W}" stroke-width="1" opacity=".5"/>`) +
      `<path d="M41 61c5 6 13 6 18 0"/>` +
      `<g class="armL"><path d="M34 62c-6 10-10 22-10 32l6 1c1-9 5-20 11-28z" fill="${cloak}"/></g>` +
      `<circle cx="75" cy="97" r="2.6" fill="${W}"/>` +
      `<circle cx="50" cy="46" r="11.5" fill="${W}"/>` +
      `<g class="face" stroke="none"><ellipse cx="44.5" cy="49.5" rx="2.7" ry="3.4" fill="${K}"/><ellipse cx="55.5" cy="49.5" rx="2.7" ry="3.4" fill="${K}"/><circle cx="45.4" cy="48.3" r="1.1" fill="${W}"/><circle cx="56.4" cy="48.3" r="1.1" fill="${W}"/><circle cx="39.5" cy="54" r="2.2" fill="${P}" opacity=".8"/><circle cx="60.5" cy="54" r="2.2" fill="${P}" opacity=".8"/></g><path d="M48 55c1.4 1.4 2.6 1.4 4 0" stroke-width="1"/>` +
      (hat ? '' : `<path d="M23 44c10-3 18-11 27-24 9 13 17 21 27 24-17-4-37-4-54 0z" fill="${Y}"/><path d="M33 39c11-2 23-2 34 0" stroke-width="1"/><circle cx="50" cy="20" r="2" fill="${S}" stroke="none"/>`) +
      ['neck', 'head', 'face'].map(sl => { const i = itemIn(sl, look[sl]); return i ? `<g transform="${sl === 'face' ? FACEFIT : HEADFIT}" data-item="${i.id}">${i.art}</g>` : ''; }).join('') +
      (hand ? `<g class="staff"><g transform="translate(75 97)" data-item="${hand.id}">${hand.art}</g></g>` : '');
  }

  // Scene pieces. Horizon at y 121 in a 320 x 190 picture.
  const GROUND_TRACK = [[0, 152], [78, 152], [157, 152], [235, 152]];
  const bez = (c, t) => { const u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [0, 1].map(j => c.reduce((a, q, i) => a + w[i] * q[j], 0)); };
  const clamp01 = p => (typeof p === 'number' && p > 0 ? Math.min(1, p) : 0);
  const r2 = n => Math.round(n * 100) / 100;
  // Where the traveller stands for points progress p (0 to 1): left to right along the circles, feet on top of them.
  function trackPoint(sc, p) {
    const t = 0.1 + 0.78 * clamp01(p), [x, y] = bez(GROUND_TRACK, t);
    return { x: r2(x), y: r2(y), k: 1, t: r2(t) };
  }
  // The CSS that places the traveller for progress p.
  function move(level, p) {
    const sc = sceneFor(level), q = trackPoint(sc, p), s = sc.walk.s, ax = 50, ay = 134;
    return { x: r2(q.x - ax * s), y: r2(q.y - ay * s), s: r2(s), css: `translate(${r2(q.x - ax * s)}px,${r2(q.y - ay * s)}px) scale(${r2(s)})`, dash: r2(q.t * 100) };
  }
  // The progress bar: ten small circles in a row. The traveller stands on top and the circles up to them fill in orange.
  // The progress bar under the picture is ten small circles spread across its width; the ones the traveller has walked past fill orange.
  const PIPS = 10, pipX = i => r2(4 + i * 312 / (PIPS - 1));
  // Footprints as words for screen readers: steps taken and the percentage to the next level.
  const stepsText = (level, p) => { const q = Math.round(Math.min(1, Math.max(0, +p || 0)) * 100); return `${litCount(level, p)} of ${PIPS} footsteps taken. ${q}% of the way to level ${level + 1}.`; };
  const litCount = (level, p) => { const x = trackPoint(sceneFor(level), p).x; let n = 0; while (n < PIPS && pipX(n) <= x) n++; return n; };
  // Hand-drawn look for the vehicles: a loose colour wash laid slightly off the lines, then two wobbly ink passes.
  let uid = 0;

  // A trip scene with the traveller in it, as one picture with a text description for screen readers.
  // (hour is accepted for older callers and ignored: there is no sky any more.) progress (0 to 1) is how far along towards the next level, shown as the traveller's way along the trail.
  function avatarSvg({ level = 1, look = {}, name = '', hour, progress } = {}) {
    const lv = Math.max(1, Math.floor(level) || 1), sc = sceneFor(lv), l = look && typeof look === 'object' ? look : {}, n = ++uid;
    const worn = SLOTS.map(s => itemIn(s, l[s])).filter(Boolean), pet = itemIn('pet', l.pet), pose = itemIn('pose', l.pose), has = typeof progress === 'number';
    const desc = `${name ? name + ', ' : ''}level ${lv} traveller on a trip to ${sc.landmark} in ${sc.place}, ${sc.country}${worn.length ? ', with ' + worn.map(i => i.name.toLowerCase()).join(', ') : ''}${has ? `, ${Math.round(clamp01(progress) * 100)}% of the way to level ${lv + 1}` : ''}`;
    const fig = `<g class="av${pose ? ' pose-' + pose.id : ''}"${pose ? ` data-item="${pose.id}"` : ''}>${body(l)}</g>`;
    const mv = move(lv, progress);
    const ride = `<g class="mover" style="transform:${mv.css}" stroke="${K}" stroke-opacity=".7" stroke-width="2.4"><ellipse cx="50" cy="134" rx="22" ry="3" fill="${K}" stroke="none" opacity=".16"/>${fig}</g>`;
    return tone(`<svg viewBox="0 0 320 154" role="img" aria-label="${esc(desc)}" class="avscene" xmlns="http://www.w3.org/2000/svg"><title>${esc(desc)}</title>` +
      `<g fill="none" stroke="none" stroke-linecap="round" stroke-linejoin="round">` +
      `` +
      `<g class="end" transform="translate(262 152) scale(.75)" stroke="${K}" stroke-width="1.3">${sc.land}</g>` + ride +
      (pet ? `<g transform="translate(214 152) scale(.5)" stroke="${K}" stroke-opacity=".6" stroke-width="2" data-item="${pet.id}"><g class="pet">${pet.art}</g></g>` : '') +
      (pose && pose.id === 'stardust' ? `<g class="stars">${sparkle(70, 46)}${sparkle(140, 60)}${sparkle(196, 40)}${sparkle(112, 30)}</g>` : '') +
      `</g></svg>`);
  }

  // The level-up card is a little cut scene: the traveller walks into the shot and does something touristy at the landmark.
  // kind = the movement, prop = what they hold or ride, fx = the small extras (steam, crumbs, a camera flash...). x,y = where the feet start; dx,dy = how far they travel (scene units).
  const ACTS = [
    { say: 'sipping tea by Big Ben', kind: 'sip', prop: 'cup', fx: 'steam', x: 96, y: 170 },
    { say: 'eating a croissant at the Eiffel Tower', kind: 'eat', prop: 'croissant', fx: 'crumbs', x: 104, y: 170 },
    { say: 'swinging a stick like a gladiator at the Colosseum', kind: 'swing', x: 104, y: 170 },
    { say: 'dancing a Greek dance at the Parthenon', kind: 'dance', fx: 'sparkle', x: 96, y: 170 },
    { say: 'eating a falafel wrap at the Great Pyramids', kind: 'eat', prop: 'wrap', fx: 'crumbs', x: 96, y: 170 },
    { say: 'taking a photo of the Taj Mahal', kind: 'snap', prop: 'camera', fx: 'flash', x: 100, y: 170 },
    { say: 'walking the Great Wall with a lantern', kind: 'walk', prop: 'lantern', x: 112, y: 146, dx: 80 },
    { say: 'surfing in front of the Opera House', kind: 'surf', prop: 'board', x: 100, y: 164 },
    { say: 'dancing samba under Christ the Redeemer', kind: 'dance', fx: 'confetti', x: 100, y: 170 },
    { say: 'eating a hot dog by the Statue of Liberty', kind: 'eat', prop: 'hotdog', fx: 'crumbs', x: 100, y: 170 },
    { say: 'dipping a churro at the Sagrada Família', kind: 'eat', prop: 'churro', fx: 'crumbs', x: 100, y: 170 },
    { say: 'riding up the Burj Khalifa to the top', kind: 'climb', fx: 'sparkle', x: 170, y: 170, dx: 0, dy: -100 },
    { say: 'strolling the Golden Gate Bridge with a coffee', kind: 'walk', prop: 'cup', fx: 'steam', x: 100, y: 144, dx: 120 },
    { say: 'planting a flag on top of Mount Fuji', kind: 'climb', prop: 'flag', x: 124, y: 170, dx: 46, dy: -88 },
    { say: 'bowing with a lotus flower at Angkor Wat', kind: 'bow', prop: 'lotus', x: 100, y: 170 },
    { say: 'sipping tea at the Treasury at Petra', kind: 'sip', prop: 'cup', fx: 'steam', x: 100, y: 170 },
    { say: 'waving a flag at Machu Picchu', kind: 'wave', prop: 'flag', x: 100, y: 170 },
    { say: 'holding up the Leaning Tower of Pisa', kind: 'lean', fx: 'sparkle', x: 104, y: 170 },
    { say: 'dancing around the stones at Stonehenge', kind: 'dance', fx: 'sparkle', x: 100, y: 170 },
    { say: 'sipping hot chocolate in the snow at St Basil’s', kind: 'sip', prop: 'cup', fx: 'snow', x: 100, y: 170 },
  ];
  // The view behind the landmark, as thin outlines: city buildings, dunes or mountains.
  const SKY_KIND = ['city', 'city', 'city', 'city', 'dunes', 'dunes', 'peaks', 'city', 'peaks', 'city', 'city', 'city', 'city', 'peaks', 'dunes', 'peaks', 'peaks', 'city', 'dunes', 'city'];
  const skyline = (kind, n) => { let d = '', x = 0, seed = n * 7919 % 97;
    if (kind === 'city') { d = 'M0 170'; while (x < 320) { seed = (seed * 31 + 11) % 97; const w = 10 + seed % 14, h = 22 + (seed * 5) % 46; d += `V${170 - h}h${w}`; x += w; } d += 'V170'; }
    else if (kind === 'dunes') d = 'M0 170Q40 130 90 160T190 150T320 160V170';
    else d = 'M0 170L40 120 70 150 110 96 150 150 190 112 230 150 270 104 320 170';
    return `<path class="skyline" d="${d}" fill="none" stroke="${MIST}" stroke-width="1.2"/>`; };
  // What the traveller holds, drawn around the hand (0,0), in the traveller's own units.
  const PROPS = {
    cup: `<path d="M-5 -5h10l-1.5 10h-7z" fill="${W}"/><path d="M5 -3c4.5 0 4.5 6 0 6"/><path d="M-4 -1.5h8" stroke="${ACT}"/>`,
    croissant: `<path d="M-11 4C-13-4-6-9 0-9s13 5 11 13C8 0 5-3 0-3s-8 3-11 7z" fill="${Y}"/><path d="M-5-7l-1 4M0-9v6M5-7l1 4"/>`,
    hotdog: `<rect x="-10" y="-3.5" width="20" height="7" rx="3.5" fill="${Y}"/><rect x="-11" y="-1.5" width="22" height="3" rx="1.5" fill="${ACT}"/>`,
    churro: `<rect x="-3" y="-11" width="6" height="22" rx="3" fill="${Y}" transform="rotate(35)"/><path d="M-1 -9l3 3M-1 -4l3 3" transform="rotate(35)"/><ellipse cx="9" cy="8" rx="6" ry="2.5" fill="${P}"/>`,
    camera: `<rect x="-8" y="-5.5" width="16" height="11" rx="2" fill="${L}"/><circle r="3.5" fill="${W}"/><rect x="-4" y="-8" width="5" height="2.5" fill="${S}" stroke="none"/>`,
    lantern: `<path d="M0 0v6"/><path d="M-4 6h8" /><ellipse cy="12" rx="5.5" ry="7" fill="${ACT}"/><path d="M0 19v4" />`,
    flag: `<path d="M0 6V-38"/><path d="M0 -38l17 5.5-17 6z" fill="${ACT}"/>`,
    lotus: `<path d="M0 8v-5"/><path d="M0 3c-8 0-9-8-6-11 3 2 5 5 6 11zM0 3c8 0 9-8 6-11-3 2-5 5-6 11zM0 3c-3-3-3-9 0-13 3 4 3 10 0 13z" fill="${P}"/>`,
    board: `<ellipse cx="0" cy="0" rx="36" ry="4.5" fill="${ACT}"/><path d="M-30 0h60" stroke="${W}"/>`,
    wrap: `<path d="M-8 5l4-12h8l4 12z" fill="${Y}" transform="rotate(40)"/><path d="M-6 -4h12" stroke="${ACT}" transform="rotate(40)"/><circle cx="-6" cy="-8" r="2.5" fill="${T}"/>`,
  };
  // Little extras that play around the traveller (steam, crumbs, a flash) or across the scene (confetti, snow, sparkles).
  const FX = {
    steam: `<g class="fx fx-steam" fill="none" stroke="${MIST}" stroke-width="1.3"><path class="s1" d="M-2 -8c-3-3 3-5 0-9"/><path class="s2" d="M3 -8c-3-3 3-5 0-9"/></g>`,
    crumbs: `<g class="fx fx-crumbs" stroke="none"><circle class="c1" cx="-4" cy="6" r="1.6" fill="${Y}"/><circle class="c2" cx="2" cy="6" r="1.3" fill="${Y}"/><circle class="c3" cx="6" cy="7" r="1.6" fill="${P}"/></g>`,
    flash: `<g class="fx fx-flash"><circle r="14" fill="${Y}" opacity=".8" stroke="none"/><path d="M-20 0h8M12 0h8M0 -20v8M0 12v8" stroke="${ACT}"/></g>`,
  };
  const SCENE_FX = {
    confetti: () => `<g class="fx fx-confetti" stroke="none">${Array.from({ length: 16 }, (_, i) => `<rect class="k${i % 4}" x="${12 + i * 19}" y="${-8 - (i * 7) % 20}" width="4" height="6" fill="${[ACT, Y, S, L, P][i % 5]}"/>`).join('')}</g>`,
    snow: () => `<g class="fx fx-snow" stroke="none">${Array.from({ length: 18 }, (_, i) => `<circle class="k${i % 4}" cx="${8 + i * 17}" cy="${-6 - (i * 11) % 24}" r="1.8" fill="${W}" stroke="${MIST}" stroke-width=".6"/>`).join('')}</g>`,
    sparkle: () => `<g class="fx fx-sparkle">${[[70, 52], [250, 44], [214, 86], [120, 34]].map(([x, y], i) => `<g class="k${i}">${sparkle(x, y)}</g>`).join('')}</g>`,
  };
  // The level-up card's picture: the traveller walks in, then does their touristy thing at the level's landmark (CSS animates it; still if you prefer less motion).
  function levelUpScene({ level = 1, look = {}, name = '', title = '' } = {}) {
    const lv = Math.max(1, Math.floor(level) || 1), idx = Math.min(SCENES.length, lv) - 1, sc = SCENES[idx], a = ACTS[idx], l = look && typeof look === 'object' ? look : {}, sc2 = 0.375;
    const desc = `${name ? name + ', ' : ''}${title ? title + ', ' : ''}${a.say}, ${sc.place}`;
    const held = ['sip', 'eat', 'snap'].includes(a.kind), top = itemIn('outfit', l.outfit), cloak = top ? top.art.fill : ACT;
    const fig = `<g class="av">${body(l)}</g>`;
    // The prop sits in the raised hand for eat/sip/snap, hangs from the staff hand for walking, and goes under the feet for a board.
    const at = held ? 'translate(68 54) scale(1.7)' : a.prop === 'board' ? 'translate(50 139) scale(1.5)' : a.prop === 'flag' ? 'translate(80 98) scale(1.6)' : a.prop === 'lotus' ? 'translate(66 90) scale(1.7)' : 'translate(75 97) scale(1.6)';
    const prop = a.prop ? `<g transform="${at}"><g class="prop prop-${a.prop}">${PROPS[a.prop]}</g>${a.fx && FX[a.fx] ? `<g transform="translate(0 ${a.kind === 'snap' ? 0 : -2})">${FX[a.fx]}</g>` : ''}</g>` : '';
    const arm = held ? `<path d="M60 62c9 1 14-2 15-9l5 2c0 11-9 17-21 14z" fill="${cloak}"/>` : '';
    const under = a.prop === 'board';
    const wave = a.prop === 'board' ? `<path class="swell" d="M-20 172q20-8 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0V190h-320z" fill="${T}" opacity=".9"/>` : '';
    return tone(`<svg viewBox="0 0 320 190" role="img" aria-label="${esc(desc)}" class="lvscene" xmlns="http://www.w3.org/2000/svg"><title>${esc(desc)}</title>` +
      `<g fill="none" stroke="none" stroke-linecap="round" stroke-linejoin="round">${skyline(SKY_KIND[idx], lv)}<rect x="0" y="170" width="320" height="20" fill="${T}" opacity=".6"/>` +
      `<g class="end" transform="translate(170 170) scale(1.15)" stroke="${K}" stroke-width="1.2">${sc.land}</g>${wave}` +
      `<g class="enter"><g transform="translate(${a.x - 50 * sc2} ${a.y - 134 * sc2}) scale(${sc2})"><g class="actor act-${a.kind}${held ? ' holding' : ''}" style="--dx:${r2((a.dx || 0) / sc2)}px;--dy:${r2((a.dy || 0) / sc2)}px" stroke="${K}" stroke-opacity=".7" stroke-width="2.4"><ellipse cx="50" cy="134" rx="22" ry="3" fill="${K}" stroke="none" opacity=".16"/>${under ? prop : ''}${fig}${arm}${under ? '' : prop}</g></g></g>` +
      `${SCENE_FX[a.fx] ? SCENE_FX[a.fx]() : ''}</g></svg>`);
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

  const api = { INK, ACCENT, PALETTE, PIPS, pipX, litCount, stepsText, ACTS, levelUpScene, trackPoint, move, itemThumb, COIN_RULES, DAILY_CAP, SCENES, sceneFor, RARITIES, RARITY_NAME, SLOTS, CATS, ITEMS, ITEM, cleanLook, wear, shopView, coinGain, avatarSvg };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AV = api;
})(this);
