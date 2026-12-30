// Athlete profiles: reads the files made by tools/import/profiles.py. A person is a name, whatever the accents and word order, plus a nation.
{
  const divisions = Board.divisions.map(d => d[0]), columns = ['total', ...Board.disciplines.map(d => d[0])];
  const key = s => (s.replace(/ß/g, 'ss').replace(/[øØ]/g, 'o').replace(/[łŁ]/g, 'l').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? []).sort().join(' ');
  function hash(s, n) {
    let v = 5381;
    for (const c of s) v = (Math.imul(v, 33) ^ c.codePointAt(0)) >>> 0;
    return v % n;
  }
  const nums = s => s.split(',').map(x => x ? parseInt(x, 36) : null);
  // Everyone with this name, one record per nation. races: from Board.loadRaces
  function find(text, name, races) {
    const byNo = [], out = [];
    for (const r of races) byNo[r.no] = r;
    let i = text.startsWith('#') ? 0 : text.indexOf('\n#') + 1;
    while (i >= 0 && i < text.length) {
      const next = text.indexOf('\n#', i), head = text.slice(i + 1, text.indexOf('\n', i)), [who, nat, note] = head.split('|');
      if (key(who) === name) out.push({ name: who, nat, mixed: note === '1', results: text.slice(i, next < 0 ? undefined : next).split('\n').slice(1).filter(Boolean).map(l => {
        const [race, division, mates, times, ranks] = l.split('|'), t = nums(times), k = nums(ranks);
        return { race: byNo[parseInt(race, 36)], division: divisions[parseInt(division, 36)], mates: mates ? mates.split('&') : [],
          time: Object.fromEntries(columns.map((c, j) => [c, t[j]])), rank: Object.fromEntries(columns.map((c, j) => [c, k[j]])) };
      }) });
      i = next < 0 ? -1 : next + 1;
    }
    return out;
  }
  // How many entries have which best time, to rank any time: scope|division|discipline|first second|entries per second
  function loadRanks(text) {
    const at = new Map();
    for (const l of text.split('\n')) { const [scope, d, c, from, list] = l.split('|'); at.set(`${scope}|${divisions[d]}|${columns[c]}`, { from: +from, list }); }
    return (scope, division, column, time) => {
      const t = at.get(`${scope}|${division}|${column}`);
      if (!t || time === null) return null;
      if (typeof t.list === 'string') t.list = t.list.split(',').map(Number);
      let place = 1, of = 0;
      t.list.forEach((n, i) => { of += n; if (t.from + i < time) place += n; });
      return { place, of };
    };
  }
  // Search over all names. read: fetches a file as text.
  function searcher(read) {
    let index;
    const files = new Map(), get = i => { if (!files.has(i)) files.set(i, read(`names/${i}.gz`)); return files.get(i); };
    return async (typed, max = 12) => {
      const words = key(typed).split(' ').filter(Boolean);
      if (!words.length) return { people: [], more: 0 };
      index ??= read('names/index.txt').then(t => t.split('\n'));
      const first = await index, lead = words.reduce((a, b) => b.length > a.length ? b : a), rest = words.filter(w => w !== lead);
      const from = Math.max(0, first.findLastIndex(w => w <= lead)), to = Math.max(from, first.findLastIndex(w => w.startsWith(lead) || w < lead));
      const seen = new Map();
      for (const text of await Promise.all(Array.from({ length: Math.min(to - from + 1, 6) }, (_, i) => get(from + i)))) {
        let i = text.startsWith('=' + lead) ? 0 : text.indexOf('\n=' + lead) + 1;
        if (!i && !text.startsWith('=' + lead)) continue;
        for (const l of text.slice(i).split('\n')) {
          if (l[0] === '=') { if (!l.startsWith(lead, 1)) break; continue; }
          if (!seen.has(l)) seen.set(l, 1);
        }
      }
      const people = [];
      for (const l of seen.keys()) {
        const [name, nat, n] = l.split('|'), k = ' ' + key(name);
        if (rest.every(w => k.includes(' ' + w))) people.push({ name, nat, n: +n, whole: words.every(w => (k + ' ').includes(` ${w} `)) });
      }
      people.sort((a, b) => b.n * (b.whole ? 3 : 1) - a.n * (a.whole ? 3 : 1) || a.name.localeCompare(b.name));
      return { people: people.slice(0, max), more: Math.max(0, people.length - max) };
    };
  }
  globalThis.People = { key, hash, find, loadRanks, searcher, columns, files: 160, rankFiles: 16 };
}
