// Mide la lectura de fotos con la página real en Chromium: recibe la foto, la lee y compara con la lista impresa.
// Uso: node medir.js FOTOS RESULTADO.json [filtro] [carpeta de la página]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), P = require('./papeles.js');
const [dir, dest, only = '', site = path.join(__dirname, '..')] = process.argv.slice(2), L = require(path.resolve(site, 'lector.js'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.gz': 'application/octet-stream', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  const f = path.join(site, q.url.split('?')[0] === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(path.resolve(site)) || !fs.existsSync(f)) return r.writeHead(404).end();
  let b = fs.readFileSync(f); if (path.basename(f) === 'app.js') b = Buffer.from(String(b).replace(/\}\s*$/, ';window.__t={S,read,take,op:()=>{U.role="op"}}\n}')); // solo para medir: da acceso a la lectura
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }).end(b);
});
const sim = (a, b) => { a = L.norm(a); b = L.norm(b); const d = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } } return 1 - d[b.length] / Math.max(a.length, b.length, 1); };
const precio = s => { s = s.replace(/[^\d.,]/g, ''); const k = Math.max(s.lastIndexOf(','), s.lastIndexOf('.')); return +(s.slice(0, k).replace(/\D/g, '') + '.' + s.slice(k + 1)); };
const verdad = p => p.filas.map(f => { const [d, u, m] = f.split('|'); return { d: d.replace(/^.*~/, ''), u, p: precio(m) }; });
// empareja en orden, por parecido de la descripción
function pair(T, I) {
  const n = T.length, m = I.length, D = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  const s = (i, j) => { const v = sim(T[i].d, I[j].d); return (v >= .5 ? v : I[j].p === T[i].p ? .3 : -9) + (I[j].p === T[i].p ? .05 : 0); };
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) D[i][j] = Math.max(D[i + 1][j], D[i][j + 1], D[i + 1][j + 1] + s(i, j));
  const o = Array(n).fill(-1); let i = 0, j = 0; while (i < n && j < m) if (D[i][j] === D[i + 1][j + 1] + s(i, j)) o[i++] = j++; else if (D[i][j] === D[i + 1][j]) i++; else j++; return o;
}
(async () => {
  await new Promise(r => srv.listen(0, r)); const b = await chromium.launch(), out = [];
  const jobs = fs.readdirSync(dir).filter(f => f.endsWith('.jpg') && new RegExp(only).test(f)).sort();
  await Promise.all(Array.from({ length: 3 }, async () => {
    const g = await (await b.newContext()).newPage(); g.on('pageerror', e => console.error('ERROR', e.message)); await g.goto('http://localhost:' + srv.address().port); await g.waitForFunction(() => window.__t?.S.ready, null, { timeout: 60000 });
    for (let f; f = jobs.shift();) {
      const t0 = Date.now(), d = await g.evaluate(async ({ b64, f }) => { __t.op(); const u = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), old = new Set(Object.keys(__t.S.docs)); await __t.take([new File([u], f, { type: 'image/jpeg' })]); const d = Object.values(__t.S.docs).find(d => !old.has(d.id)); await __t.read(d); const r = __t.S.docs[d.id]; return { q: r.q, sk: r.sk, meta: r.meta, ileg: r.ileg, st: r.st, items: r.items.map(({ d, u, p, cur, hint, sure, src }) => ({ d, u, p, cur, hint, sure, src })) }; }, { b64: fs.readFileSync(path.join(dir, f)).toString('base64'), f });
      const [pid, cond] = f.slice(0, -4).split('_'), p = P.find(x => x.id === pid), T = verdad(p), o = pair(T, d.items);
      const filas = T.map((t, i) => { const x = d.items[o[i]]; return x ? { t, x, pOk: x.p === t.p, uOk: L.unit(x.u) === L.unit(t.u) && !!x.u, dOk: L.norm(x.d) === L.norm(t.d), cOk: x.cur === p.cur } : { t }; });
      const sobra = d.items.filter((x, j) => !o.includes(j));
      out.push({ f, grupo: p.grupo, cond, ms: Date.now() - t0, sk: d.sk, q: d.q, ileg: d.ileg, filas, sobra, sinMarcaDeRevision: d.items.filter(x => x.sure).length });
    }
  }));
  await b.close(); srv.close(); out.sort((a, b) => a.f.localeCompare(b.f)); fs.writeFileSync(dest, JSON.stringify(out)); resumen(out);
})();
function resumen(out) {
  const tab = {}; for (const grupo of ['ajuste', 'control', 'nueva', 'todo']) for (const c of ['limpia', 'inclinada', 'sombra', 'reflejo', 'pocaluz', 'cerca', 'TOTAL']) {
    const R = out.filter(r => (grupo === 'todo' || r.grupo === grupo) && (c === 'TOTAL' || r.cond === c)), F = R.flatMap(r => r.filas), X = F.filter(f => f.x), S = R.flatMap(r => r.sobra); if (!F.length) continue;
    tab[grupo + ' ' + c] = { filas: F.length, leidas: X.length, precioBien: X.filter(f => f.pOk).length, unidadBien: X.filter(f => f.uOk).length, descBien: X.filter(f => f.dOk).length, malSinAviso: X.filter(f => !f.pOk && f.x.p != null && !f.x.hint).length + S.filter(x => x.p != null && !x.hint).length, malConAviso: X.filter(f => !f.pOk && f.x.p != null && f.x.hint).length, vacio: X.filter(f => f.x.p == null).length, bienConAviso: X.filter(f => f.pOk && f.x.hint).length, inventadas: S.length, segs: +(R.reduce((a, r) => a + r.ms, 0) / R.length / 1000).toFixed(1) };
  } console.table(tab);
}
