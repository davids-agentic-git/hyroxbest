// Ranking rules, kept apart from the page. Times are seconds; an empty time means the split is missing, was judged a timing
// error, or is outside that race's top 100. rank() stops at rank 100; finder() goes on. Races marked
// top10 in races.csv have only their top 10 per discipline and no finish times, so boards that include them can have gaps.
{
  const disciplines = [['ski', 'SkiErg'], ['push', 'Sled push'], ['pull', 'Sled pull'], ['burpee', 'Burpee broad jumps'], ['row', 'Rowing'],
    ['carry', 'Farmers carry'], ['lunge', 'Sandbag lunges'], ['wall', 'Wall balls'], ['run', 'Run total'], ['rox', 'Roxzone']];
  const divisions = [['openwomen', 'Open Women'], ['openmen', 'Open Men'], ['prowomen', 'Pro Women'], ['promen', 'Pro Men'],
    ['doubleswomen', 'Doubles Women'], ['doublesmen', 'Doubles Men'], ['doublesmixed', 'Doubles Mixed'],
    ['doublesprowomen', 'Doubles Pro Women'], ['doublespromen', 'Doubles Pro Men'],
    ['relaywomen', 'Relay Women'], ['relaymen', 'Relay Men'], ['relaymixed', 'Relay Mixed']];
  // Flags in flags.webp, in this order, 16 a row. `nat` holds an entry's codes, joined by /.
  const flagOrder = 'ad ae af ag al am ao ar as at au aw ax az ba bb bd be bf bg bh bi bj bl bm bn bo bq br bs bt bw by bz ca cd cf cg ch ci ck cl cm cn co cr cu cv cw cy cz de dj dk dm do dz ec ee eg er es et fi fj fk fo fr ga gb gd ge gf gg gh gi gl gm gn gp gr gt gu gw gy hk hn hr ht hu id ie il im in iq ir is it je jm jo jp ke kg kh ki km kn kp kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md me mf mg mh mk ml mm mn mo mp mq mr ms mt mu mv mw mx my mz na nc ne nf ng ni nl no np nr nu nz om pa pe pf pg ph pk pl pr ps pt pw py qa re ro rs ru rw sa sb sc sd se sg si sk sl sm sn so sr ss st sv sx sy sz tc td tg th tj tl tm tn to tr tt tv tw tz ua ug us uy uz va vc ve vg vi vn ws xk ye yt za zm zw'.split(' ');
  const views = [['season', 'Season'], ['year', 'Year'], ['alltime', 'All time'], ['race', 'Race'], ['location', 'Location']];

  function parseCsv(text) {
    if (!text.includes('"')) { // the large result files hold no quotes
      const [head, ...lines] = text.trimEnd().split(/\r?\n/).map(l => l.split(','));
      return lines.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
    }
    const rows = [];
    let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c !== '"') cell += c;
        else if (text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (c !== '\r') cell += c;
    }
    if (cell || row.length) rows.push([...row, cell]);
    const head = rows.shift();
    return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
  }

  const limit = 100;
  // Season 8 ran 2025/26.
  const seasonName = s => `${s} (${2017 + Number(s)}/${String(18 + Number(s))})`;
  const slug = s => s.normalize('NFD').replace(/[^a-z0-9]+/gi, '').toLowerCase();
  const loadRaces = text => parseCsv(text)
    .map((r, no) => ({ ...r, no, venue: r.venue || 'venue not confirmed', year: r.date.slice(0, 4), location: slug(r.city + r.venue), seasonId: r.season }))
    .sort((a, b) => b.date.localeCompare(a.date));
  // One file per division.
  function loadResults(races, text, name = x => x) {
    const byId = new Map(races.map(r => [r.race, r]));
    return parseCsv(text).map(r => {
      for (const [k] of disciplines) r[k] = Number(r[k]) > 0 ? Number(r[k]) : null;
      r.total = Number(r.total) || null; // finish time in that race
      r.race = byId.get(name(r.race));
      if (!r.race) throw new Error('A result names a race that is not in races.csv');
      return r;
    });
  }

  // The choices in the drop-down for a view: groups of [value, label]. All time has none.
  function choices(races, view, raceLabel) {
    const once = (key, label) => [...new Map(races.map(r => [r[key], label(r)]))];
    if (view === 'season') return [['', once('seasonId', r => seasonName(r.season))]];
    if (view === 'year') return [['', once('year', r => r.year)]];
    if (view === 'location') return [['', once('location', r => `${r.city}, ${r.venue}`).sort((a, b) => a[1].localeCompare(b[1]))]];
    if (view === 'race') return once('season', r => r.season).map(([s]) => [`Season ${seasonName(s)}`, races.filter(r => r.season === s).map(r => [r.race, raceLabel(r)])]);
    return [];
  }

  const viewKey = { season: 'seasonId', year: 'year', race: 'race', location: 'location' };
  // Is a result on the board? Nationality: any member of a pair or team counts, over all time, one season (s9) or one year (2026).
  function scope({ view, pick, period = '' }) {
    if (view !== 'nation') { const key = viewKey[view]; return race => !key || race[key] === pick; }
    return (race, nat) => nat.split('/').includes(pick) && (!period || (period[0] === 's' ? race.season === period.slice(1) : race.year === period));
  }
  // Open Women and Doubles Women did 75 wall balls until 20 September 2024 and 100 since. Where a board holds both, only 100 reps count.
  const repChange = '2024-09-21', repDivisions = ['openwomen', 'doubleswomen'];
  const repsMatter = (division, discipline) => discipline === 'wall' && repDivisions.includes(division);
  // Fastest first. Equal times share a rank (1, 2, 2, 4). Rows without the split are left out.
  function rank(results, { division, discipline, view, pick, period, every }) {
    const inScope = scope({ view, pick, period });
    let rows = results.filter(r => r[discipline] !== null && inScope(r.race, r.nat))
      .sort((a, b) => a[discipline] - b[discipline] || a.race.date.localeCompare(b.race.date) || a.name.localeCompare(b.name));
    let oldReps = false; // some results were left out because of the rep change
    if (repsMatter(division, discipline) && rows.some(r => r.race.date >= repChange)) {
      const n = rows.length; rows = rows.filter(r => r.race.date >= repChange); oldReps = rows.length < n;
    }
    if (!every) {
      const seen = new Set();
      rows = rows.filter(r => !seen.has(r.entry) && seen.add(r.entry));
    }
    let place = 0;
    const board = rows.map((r, i) => {
      if (!i || r[discipline] !== rows[i - 1][discipline]) place = i + 1;
      return { place, name: r.name, nat: r.nat, race: r.race, total: r.total, time: r[discipline], gap: r[discipline] - rows[0][discipline] };
    }).filter(r => r.place <= limit);
    board.oldReps = oldReps;
    return board;
  }

  // Every result of a division (all/<division>.csv), for the name search. Kept in number columns because it can hold 360,000 rows.
  // Columns: race (row number in races.csv), entry, name, nat, total, then the disciplines.
  function loadAll(text) {
    const lines = text.trimEnd().split('\n'), n = lines.length - 1, cols = lines[0].split(',');
    const all = { n, name: new Array(n), nat: new Array(n) }, words = { name: 1, nat: 1 }, nats = new Map();
    for (const c of cols) if (!words[c]) all[c] = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const cells = lines[i + 1].split(',');
      cols.forEach((c, j) => { if (!words[c]) all[c][i] = cells[j]; });
      all.name[i] = cells[2];
      if (!nats.has(cells[3])) nats.set(cells[3], cells[3]);
      all.nat[i] = nats.get(cells[3]);
    }
    return all;
  }
  // The same ranking as rank(), over every result and without the limit. Returns a function from words to matching rows.
  // Without words it gives the first `count` rows, in the same order as rank().
  function finder(all, races, { division, discipline, view, pick, period, every }) {
    const inScope = scope({ view, pick, period }), byNo = [];
    for (const r of races) byNo[r.no] = r;
    const times = all[discipline], raceIn = view === 'nation' ? null : byNo.map(r => inScope(r));
    const before = (a, b) => times[a] - times[b] || byNo[all.race[a]].date.localeCompare(byNo[all.race[b]].date) || all.name[a].localeCompare(all.name[b]);
    const on = i => times[i] && (raceIn ? raceIn[all.race[i]] : inScope(byNo[all.race[i]], all.nat[i])), isNew = byNo.map(r => r.date >= repChange);
    let onlyNew = false;
    if (repsMatter(division, discipline)) for (let i = 0; i < all.n && !onlyNew; i++) onlyNew = isNew[all.race[i]] && on(i);
    let rows = [];
    const best = new Map();
    for (let i = 0; i < all.n; i++) {
      if (!on(i) || onlyNew && !isNew[all.race[i]]) continue;
      if (every) rows.push(i);
      else { const b = best.get(all.entry[i]); if (b === undefined || before(i, b) < 0) best.set(all.entry[i], i); }
    }
    if (!every) rows = [...best.values()];
    rows.sort((a, b) => times[a] - times[b]);
    const place = [];
    rows.forEach((r, i) => { place[i] = i && times[r] === times[rows[i - 1]] ? place[i - 1] : i + 1; });
    const text = new Map();
    const row = (r, i) => ({ place: place[i], name: all.name[r], nat: all.nat[r], race: byNo[all.race[r]], total: all.total[r] || null, time: times[r], gap: times[r] - times[rows[0]] });
    return (words, count = rows.length) => {
      if (!words.length) {
        let end = Math.min(count, rows.length);
        while (end && end < rows.length && times[rows[end]] === times[rows[end - 1]]) end++;
        return { hits: rows.slice(0, end).sort(before).slice(0, count).map(row), of: rows.length };
      }
      const hits = [];
      rows.forEach((r, i) => {
        if (!text.has(r)) text.set(r, plain(all.name[r]));
        if (words.every(w => text.get(r).includes(w))) hits.push(row(r, i));
      });
      return { hits, of: rows.length };
    };
  }
  // Lower case without accents, so "Roncevic" finds "Rončević".
  const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/æ/g, 'ae').normalize('NFC');

  function clock(sec) {
    const tenths = Math.round(sec * 10), t = Math.floor(tenths / 10), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60;
    const ss = String(t % 60).padStart(2, '0') + (tenths % 10 ? '.' + tenths % 10 : '');
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  }
  globalThis.Board = { flagOrder, disciplines, divisions, views, limit, viewKey, scope, repChange, repsMatter, parseCsv, loadRaces, loadResults, choices, rank, loadAll, finder, plain, clock };
}
