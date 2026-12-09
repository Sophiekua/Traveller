/* Traveller destination data: extra cities for the globe, and researched picks per city.
   PLACES[city] = { src: { key: [source name, https link] }, items: [[name, kind, lat, lon, short note, source key]] }
   kind is food, sight, nature or activity. Each pick links to the guide or blog it came from. */
(function (root) {
  const MORE_CITIES = [
    ['madrid', 'Madrid', 'Spain', 40.42, -3.70], ['valencia', 'Valencia', 'Spain', 39.47, -0.38], ['milan', 'Milan', 'Italy', 45.46, 9.19],
    ['venice', 'Venice', 'Italy', 45.44, 12.33], ['naples', 'Naples', 'Italy', 40.85, 14.27], ['nice', 'Nice', 'France', 43.70, 7.27],
    ['lyon', 'Lyon', 'France', 45.76, 4.84], ['munich', 'Munich', 'Germany', 48.14, 11.58], ['zurich', 'Zurich', 'Switzerland', 47.37, 8.54],
    ['brussels', 'Brussels', 'Belgium', 50.85, 4.35], ['dublin', 'Dublin', 'Ireland', 53.35, -6.26], ['stockholm', 'Stockholm', 'Sweden', 59.33, 18.07],
    ['oslo', 'Oslo', 'Norway', 59.91, 10.75], ['helsinki', 'Helsinki', 'Finland', 60.17, 24.94], ['tallinn', 'Tallinn', 'Estonia', 59.44, 24.75],
    ['krakow', 'Kraków', 'Poland', 50.06, 19.94], ['warsaw', 'Warsaw', 'Poland', 52.23, 21.01], ['split', 'Split', 'Croatia', 43.51, 16.44],
    ['santorini', 'Santorini', 'Greece', 36.39, 25.46], ['tbilisi', 'Tbilisi', 'Georgia', 41.72, 44.79], ['amman', 'Amman', 'Jordan', 31.95, 35.93],
    ['doha', 'Doha', 'Qatar', 25.29, 51.53], ['mumbai', 'Mumbai', 'India', 19.08, 72.88], ['delhi', 'Delhi', 'India', 28.61, 77.21],
    ['jaipur', 'Jaipur', 'India', 26.91, 75.79], ['kathmandu', 'Kathmandu', 'Nepal', 27.72, 85.32], ['colombo', 'Colombo', 'Sri Lanka', 6.93, 79.85],
    ['male', 'Malé', 'Maldives', 4.18, 73.51], ['kualalumpur', 'Kuala Lumpur', 'Malaysia', 3.14, 101.69], ['hochiminh', 'Ho Chi Minh City', 'Vietnam', 10.78, 106.70],
    ['siemreap', 'Siem Reap', 'Cambodia', 13.36, 103.86], ['manila', 'Manila', 'Philippines', 14.60, 120.98], ['beijing', 'Beijing', 'China', 39.90, 116.40],
    ['shanghai', 'Shanghai', 'China', 31.23, 121.47], ['melbourne', 'Melbourne', 'Australia', -37.81, 144.96], ['auckland', 'Auckland', 'New Zealand', -36.85, 174.76],
    ['honolulu', 'Honolulu', 'USA', 21.31, -157.86], ['chicago', 'Chicago', 'USA', 41.88, -87.63], ['neworleans', 'New Orleans', 'USA', 29.95, -90.07],
    ['miami', 'Miami', 'USA', 25.76, -80.19], ['toronto', 'Toronto', 'Canada', 43.65, -79.38], ['montreal', 'Montreal', 'Canada', 45.50, -73.57],
    ['havana', 'Havana', 'Cuba', 23.11, -82.37], ['cartagena', 'Cartagena', 'Colombia', 10.39, -75.51], ['bogota', 'Bogotá', 'Colombia', 4.71, -74.07],
    ['santiago', 'Santiago', 'Chile', -33.45, -70.67], ['nairobi', 'Nairobi', 'Kenya', -1.29, 36.82], ['zanzibar', 'Zanzibar', 'Tanzania', -6.16, 39.19],
    ['accra', 'Accra', 'Ghana', 5.60, -0.19], ['mauritius', 'Mauritius', 'Mauritius', -20.16, 57.50], ['victoriafalls', 'Victoria Falls', 'Zimbabwe', -17.93, 25.83],
    // 100 more (Dec 2026): city-centre coordinates to 2 decimals.
    ['rotterdam', "Rotterdam", 'Netherlands', 51.92, 4.48], ['hamburg', "Hamburg", 'Germany', 53.55, 9.99], ['cologne', "Cologne", 'Germany', 50.94, 6.96],
    ['frankfurt', "Frankfurt", 'Germany', 50.11, 8.68], ['salzburg', "Salzburg", 'Austria', 47.80, 13.04], ['innsbruck', "Innsbruck", 'Austria', 47.27, 11.39],
    ['geneva', "Geneva", 'Switzerland', 46.20, 6.14], ['lucerne', "Lucerne", 'Switzerland', 47.05, 8.31], ['bordeaux', "Bordeaux", 'France', 44.84, -0.58],
    ['marseille', "Marseille", 'France', 43.30, 5.37], ['bologna', "Bologna", 'Italy', 44.49, 11.34], ['turin', "Turin", 'Italy', 45.07, 7.69],
    ['palermo', "Palermo", 'Italy', 38.12, 13.36], ['amalfi', "Amalfi", 'Italy', 40.63, 14.60], ['bilbao', "Bilbao", 'Spain', 43.26, -2.93],
    ['granada', "Granada", 'Spain', 37.18, -3.60], ['malaga', "Málaga", 'Spain', 36.72, -4.42], ['sansebastian', "San Sebastián", 'Spain', 43.32, -1.98],
    ['palma', "Palma de Mallorca", 'Spain', 39.57, 2.65], ['funchal', "Funchal", 'Portugal', 32.65, -16.91], ['thessaloniki', "Thessaloniki", 'Greece', 40.64, 22.94],
    ['mykonos', "Mykonos", 'Greece', 37.45, 25.33], ['valletta', "Valletta", 'Malta', 35.90, 14.51], ['kotor', "Kotor", 'Montenegro', 42.42, 18.77],
    ['sarajevo', "Sarajevo", 'Bosnia and Herzegovina', 43.86, 18.41], ['belgrade', "Belgrade", 'Serbia', 44.79, 20.45], ['sofia', "Sofia", 'Bulgaria', 42.70, 23.32],
    ['bucharest', "Bucharest", 'Romania', 44.43, 26.10], ['ljubljana', "Ljubljana", 'Slovenia', 46.06, 14.51], ['bratislava', "Bratislava", 'Slovakia', 48.15, 17.11],
    ['riga', "Riga", 'Latvia', 56.95, 24.11], ['vilnius', "Vilnius", 'Lithuania', 54.69, 25.28], ['bergen', "Bergen", 'Norway', 60.39, 5.32],
    ['tromso', "Tromsø", 'Norway', 69.65, 18.96], ['rovaniemi', "Rovaniemi", 'Finland', 66.50, 25.73], ['manchester', "Manchester", 'United Kingdom', 53.48, -2.24],
    ['bath', "Bath", 'United Kingdom', 51.38, -2.36], ['cardiff', "Cardiff", 'United Kingdom', 51.48, -3.18], ['cappadocia', "Cappadocia", 'Turkey', 38.64, 34.83],
    ['antalya', "Antalya", 'Turkey', 36.90, 30.70], ['petra', "Petra", 'Jordan', 30.33, 35.44], ['muscat', "Muscat", 'Oman', 23.59, 58.41],
    ['abudhabi', "Abu Dhabi", 'United Arab Emirates', 24.45, 54.38], ['fez', "Fez", 'Morocco', 34.03, -5.00], ['luxor', "Luxor", 'Egypt', 25.69, 32.64],
    ['kigali', "Kigali", 'Rwanda', -1.95, 30.06], ['windhoek', "Windhoek", 'Namibia', -22.56, 17.08], ['johannesburg', "Johannesburg", 'South Africa', -26.20, 28.05],
    ['addisababa', "Addis Ababa", 'Ethiopia', 9.03, 38.74], ['goa', "Goa", 'India', 15.50, 73.83], ['agra', "Agra", 'India', 27.18, 78.02],
    ['varanasi', "Varanasi", 'India', 25.32, 83.01], ['bangalore', "Bengaluru", 'India', 12.97, 77.59], ['thimphu', "Thimphu", 'Bhutan', 27.47, 89.64],
    ['tashkent', "Tashkent", 'Uzbekistan', 41.30, 69.24], ['samarkand', "Samarkand", 'Uzbekistan', 39.65, 66.96], ['almaty', "Almaty", 'Kazakhstan', 43.24, 76.89],
    ['ulaanbaatar', "Ulaanbaatar", 'Mongolia', 47.89, 106.91], ['phuket', "Phuket", 'Thailand', 7.88, 98.39], ['krabi', "Krabi", 'Thailand', 8.09, 98.91],
    ['danang', "Da Nang", 'Vietnam', 16.05, 108.20], ['hoian', "Hội An", 'Vietnam', 15.88, 108.34], ['luangprabang', "Luang Prabang", 'Laos', 19.89, 102.14],
    ['phnompenh', "Phnom Penh", 'Cambodia', 11.56, 104.92], ['georgetown', "George Town", 'Malaysia', 5.41, 100.34], ['cebu', "Cebu", 'Philippines', 10.32, 123.89],
    ['yogyakarta', "Yogyakarta", 'Indonesia', -7.80, 110.36], ['busan', "Busan", 'South Korea', 35.18, 129.08], ['jeju', "Jeju", 'South Korea', 33.50, 126.53],
    ['sapporo', "Sapporo", 'Japan', 43.06, 141.35], ['fukuoka', "Fukuoka", 'Japan', 33.59, 130.40], ['chengdu', "Chengdu", 'China', 30.57, 104.07],
    ['xian', "Xi'an", 'China', 34.34, 108.94], ['guilin', "Guilin", 'China', 25.27, 110.29], ['macau', "Macau", 'China', 22.20, 113.54],
    ['perth', "Perth", 'Australia', -31.95, 115.86], ['brisbane', "Brisbane", 'Australia', -27.47, 153.03], ['cairns', "Cairns", 'Australia', -16.92, 145.78],
    ['wellington', "Wellington", 'New Zealand', -41.29, 174.78], ['rotorua', "Rotorua", 'New Zealand', -38.14, 176.25], ['papeete', "Papeete", 'French Polynesia', -17.54, -149.57],
    ['seattle', "Seattle", 'USA', 47.61, -122.33], ['lasvegas', "Las Vegas", 'USA', 36.17, -115.14], ['boston', "Boston", 'USA', 42.36, -71.06],
    ['washington', "Washington D.C.", 'USA', 38.91, -77.04], ['austin', "Austin", 'USA', 30.27, -97.74], ['banff', "Banff", 'Canada', 51.18, -115.57],
    ['quebec', "Quebec City", 'Canada', 46.81, -71.21], ['cancun', "Cancún", 'Mexico', 21.16, -86.85], ['oaxaca', "Oaxaca", 'Mexico', 17.07, -96.73],
    ['sanjuan', "San Juan", 'Puerto Rico', 18.47, -66.11], ['panamacity', "Panama City", 'Panama', 8.98, -79.52], ['sanjose', "San José", 'Costa Rica', 9.93, -84.08],
    ['medellin', "Medellín", 'Colombia', 6.24, -75.58], ['quito', "Quito", 'Ecuador', -0.18, -78.47], ['lapaz', "La Paz", 'Bolivia', -16.50, -68.15],
    ['montevideo', "Montevideo", 'Uruguay', -34.90, -56.16], ['mendoza', "Mendoza", 'Argentina', -32.89, -68.84], ['saopaulo', "São Paulo", 'Brazil', -23.55, -46.63],
    ['gothenburg', "Gothenburg", 'Sweden', 57.71, 11.97],
  ];

  const PLACES = {};

  // Picks are asked from Claude once a city is chosen (Claude version only), then checked here before use.
  const KINDS = ['food', 'sight', 'nature', 'activity', 'workshop', 'shopping', 'beauty'];
  const SOURCE_HOSTS = ['guide.michelin.com', 'lonelyplanet.com', 'roughguides.com', 'timeout.com', 'cntraveler.com',
    'nationalgeographic.com', 'theguardian.com', 'eater.com', 'atlasobscura.com', 'worlds50best.com', 'theinfatuation.com', 'fodors.com', 'frommers.com', 'foursquare.com', 'openstreetmap.org'];
  const trusted = url => { try { const u = new URL(url); return u.protocol === 'https:' && SOURCE_HOSTS.some(h => u.hostname === h || u.hostname.endsWith('.' + h)); } catch (x) { return false; } };
  const km = (a, b) => { const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
  const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };

  const BUDGET_WORDS = { 1: 'The travellers are on a tight budget: favour free and low-cost places, street food and casual restaurants. ', 2: 'The travellers are on a modest budget: favour good-value places and mid-priced restaurants. ', 3: 'The travellers have a mid-range budget. ', 4: 'The travellers have a generous budget, so special restaurants and premium experiences are welcome. ' };
  const picksPrompt = (c, level) => `Suggest 12 things to do in ${c.name}, ${c.country} for a holiday itinerary. ${BUDGET_WORDS[level] || ''}Include at least 3 places to eat, ` +
    `preferring Michelin Guide Bib Gourmand or recommended restaurants, plus sights, nature, activities and 1 or 2 hands-on workshops or classes (cooking, crafts, tastings) and 1 or 2 places to shop (local markets, design or craft shops, shopping streets) and 1 spa, hammam or beauty treatment if the city is known for one, recommended by Lonely Planet, ` +
    `Rough Guides, Time Out, Condé Nast Traveler or well-known travel writers. Only include real places that are open and that you are confident about. ` +
    `Reply with JSON only, in this shape: {"picks":[{"name":"","kind":"food|sight|nature|activity|workshop|shopping|beauty","lat":0,"lon":0,"note":"under 80 characters","cost":"adult entry price in local currency like 22 EUR, Free, or leave out if unsure",` +
    `"source":"publication name","url":"https link to that publication's page about the place or city"}]}`;

  function cleanPicks(raw, c) {
    const list = raw && Array.isArray(raw.picks) ? raw.picks : [], seen = new Set(), out = [];
    for (const p of list) {
      if (!p || typeof p !== 'object' || out.length >= 28) continue;
      const name = cut(p.name, 60), lat = Number(p.lat), lon = Number(p.lon);
      if (!name || seen.has(name.toLowerCase()) || !KINDS.includes(p.kind) || !isFinite(lat) || !isFinite(lon) || km(c, { lat, lon }) > 80) continue;
      seen.add(name.toLowerCase());
      const item = [name, p.kind, lat, lon, cut(p.note, 80)];
      if (typeof p.url === 'string' && trusted(p.url)) item.push([cut(p.source, 40) || new URL(p.url).hostname, p.url]);
      const cost = typeof p.cost === 'string' && /^(Free|[£€$¥₹₩฿]?\s?\d[\d,.]{0,8}(\s?[A-Z]{3})?)$/.test(p.cost.trim()) ? p.cost.trim() : undefined;
      if (cost) { if (item.length < 6) item.push(null); item.push(cost); }
      // A signature from /api/places, so the server can later check this suggestion is one it gave out.
      if (typeof p.sig === 'string' && /^[0-9a-f]{32}$/.test(p.sig)) { while (item.length < 7) item.push(null); item.push(p.sig); }
      out.push(item);
    }
    return out;
  }

  const api = { MORE_CITIES, PLACES, SOURCE_HOSTS, picksPrompt, cleanPicks };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.assign(root, api);
})(this);
