// Dibuja cada lista ficticia como hoja carta. Uso: node papeles_png.js SALIDA
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), P = require('./papeles.js'), out = process.argv[2];
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const css = {
  lineas: 'td,th{border-bottom:2px solid #333}', cuadros: 'td,th{border:2px solid #444}', nada: '',
  bandas: 'tr:nth-child(odd) td{background:#e6eaf0}th{background:#27405e;color:#fff}', puntos: '',
};
(async () => {
  fs.mkdirSync(path.join(out, 'papel'), { recursive: true });
  const b = await chromium.launch(), g = await b.newPage({ viewport: { width: 1100, height: 1424 }, deviceScaleFactor: 2 });
  for (const p of P) {
    const R = p.filas.map(r => { const [d, u, m] = r.split('|'), [c, n] = d.includes('~') ? d.split('~') : [null, d]; return { c, d: n, u, m }; });
    const body = p.h ? `<table><tr>${p.h.map((h, i) => `<th class="${i === p.h.length - 1 ? 'n' : ''}">${h}</th>`).join('')}</tr>${R.map(r => `<tr>${r.c ? `<td>${r.c}</td>` : ''}<td>${esc(r.d)}</td><td>${r.u}</td><td class="n">${r.m}</td></tr>`).join('')}</table>`
      : R.map(r => `<div class="pt"><span>${esc(r.d)} (${r.u})</span><i></i><span>${r.m}</span></div>`).join('');
    await g.setContent(`<style>body{margin:0;padding:80px 75px;font:${p.px}px "${p.f}";color:#1d1d20;background:#fbfaf6}h1{font-size:1.5em;margin:0 0 8px}p{margin:4px 0;font-size:.85em}table{width:100%;border-collapse:collapse;margin:36px 0}td,th{padding:.36em .5em;text-align:left}.n{text-align:right}.pt{display:flex;margin:.75em 0;align-items:baseline}.pt i{flex:1;border-bottom:3px dotted #555;margin:0 10px}${css[p.est]}</style><h1>${p.emp}</h1><p>${p.t}. Fecha: 01/12/2026</p>${body}<p>Precios sin IVA. Documento ficticio, valores de ejemplo.</p>`);
    await g.screenshot({ path: path.join(out, 'papel', p.id + '.png') });
  }
  await b.close();
})();
