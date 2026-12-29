// Reads price tables and customer orders with fixed rules. No outside service, no key, runs in the browser.
(function (root) {
  'use strict';
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9/ ]/g, ' ').replace(/\s+/g, ' ').trim();
  const UNITS = [['m³', 'm3|mt3|mts3|metro cubico|metros cubicos|mts cubicos|metros cubico'], ['m²', 'm2|mt2|mts2|metro cuadrado|metros cuadrados'], ['ton', 'ton|tons|tn|t|tonelada|toneladas'], ['kg', 'kg|kgs|kilo|kilos|kilogramo|kilogramos'], ['saco', 'saco|sacos|sc'], ['viaje', 'viaje|viajes'], ['hora', 'h|hr|hrs|hora|horas'], ['día', 'dia|dias'], ['litro', 'l|lt|lts|litro|litros'], ['galón', 'gal|galon|galones'], ['m', 'm|ml|mt|mts|metro|metros|metro lineal|metros lineales'], ['pie', 'pie|pies|ft'], ['km', 'km|kms|kilometro|kilometros'], ['und', 'und|unds|unid|unids|u|un|unidad|unidades|pza|pzas|pieza|piezas|c/u'], ['mes', 'mes|meses'], ['servicio', 'serv|servicio|servicios'], ['caja', 'caja|cajas'], ['rollo', 'rollo|rollos'], ['tambor', 'tambor|tambores'], ['camión', 'camion|camiones'], ['global', 'global|gbl|sg']];
  const UM = new Map(UNITS.flatMap(([u, l]) => l.split('|').map(x => [x, u])));
  const uk = u => norm(String(u || '').replace(/³/g, '3').replace(/²/g, '2').replace(/\./g, ''));
  const unit = u => UM.get(uk(u)) || String(u || '').toLowerCase().trim().replace(/\.$/, '') || 'und';
  const known = u => UM.has(uk(u));

  /* numbers. dec: ',' or '.' when the document shows which one marks the decimals, '' when unknown */
  const NUM = /\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d+)?/g;
  function number(s, dec) {
    const odd = String(s).match(/(?<![\d.,])(\d{1,3}(?:([.,])\d{3})(?:\2\d{3})*)\2(\d{2})(?![\d.,])/); if (odd) return { n: Number(odd[1].replace(/\D/g, '') + '.' + odd[3]), sure: false, odd: true }; // 1.500.00: one of the two marks was misread
    const m = String(s).match(NUM); if (!m) return { n: null, sure: false }; if (m.length > 1) return { n: null, sure: false };
    let t = m[0], c = t.includes(','), d = t.includes('.'), sure = true;
    if (c && d) { const k = t.lastIndexOf(',') > t.lastIndexOf('.') ? ',' : '.'; t = t.replaceAll(k === ',' ? '.' : ',', '').replace(',', '.'); if (dec && k !== dec) sure = false; }
    else if (c || d) {
      const k = c ? ',' : '.', p = t.split(k), three = p.length > 2 || p[1].length === 3 && p[0] !== '0' && p[0].length <= 3;
      if (p.length > 2) t = p.join('');
      else if (!three) t = p.join('.');
      else if (dec) t = p.join(dec === k ? '.' : '');
      else { t = k === '.' ? p.join('') : p.join('.'); sure = false; } // 1.500 or 1,500 alone: could be either
    }
    const n = Number(t); return Number.isFinite(n) ? { n, sure } : { n: null, sure: false };
  }
  function decimals(text) { const c = (text.match(/\d,\d{2}(?!\d)/g) || []).length, d = (text.match(/\d\.\d{2}(?![\d.]|\/)/g) || []).length; return c && !d ? ',' : d && !c ? '.' : ''; }

  const curOf = s => { s = String(s || ''); const b = /\bbs\b|bs[.\d]|\bves\b|bol[ií]vares/i.test(s), e = /€|\beur(os?)?\b/i.test(s), u = /\$|\busd\b|d[oó]lar(es)?\b|\bref\b/i.test(s); return b + e + u === 1 ? b ? 'VES' : e ? 'EUR' : 'USD' : ''; };
  const MON = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'se', 'oct', 'nov', 'dic'];
  function dates(s) {
    const o = [], add = (y, m, d) => { y = +y; if (y < 100) y += 2000; const t = new Date(Date.UTC(y, m - 1, d)); if (y >= 2000 && t.getUTCMonth() === m - 1 && t.getUTCDate() === +d && t.getTime() < Date.now() + 2 * 864e5) o.push(t.toISOString().slice(0, 10)); };
    for (const m of String(s).matchAll(/(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)|(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)|(\d{1,2}) de ([a-záéíóú]+) (?:de |del )?(\d{4})/gi)) {
      if (m[1]) add(m[1], +m[2], m[3]); else if (m[4]) add(m[6], +m[5], m[4]); else { const i = MON.findIndex(x => m[8].toLowerCase().startsWith(x)); if (i >= 0) add(m[9], i + 1, m[7]); }
    } return o;
  }

  /* text to rows of cells {t,x0,x1}; box is added for photos */
  function split(line, sep) {
    if (sep === '  ') return line.trim().split(/\s{2,}|\t/);
    const o = []; let c = '', q = false;
    for (let i = 0; i < line.length; i++) { if (q) { if (line[i] === '"') { if (line[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += line[i]; } else if (line[i] === '"' && !c.trim()) { q = true; c = ''; } else if (line.startsWith(sep, i)) { o.push(c); c = ''; i += sep.length - 1; } else c += line[i]; }
    o.push(c); return o;
  }
  function sepOf(lines) { for (const s of [' | ', '\t', ';']) if (lines.filter(l => l.includes(s)).length >= lines.length * .5) return s; const cut = lines.map(l => split(l, ',').length), top = Math.max(...cut); return top >= 3 && cut.filter(n => n === top).length >= lines.length * .5 ? ',' : '  '; }
  function textRows(text) { const l = String(text).split('\n').filter(x => x.trim()), s = sepOf(l); return l.map(x => split(x, s).map((t, i) => ({ t: t.trim(), x0: i, x1: i + .9 }))); }
  // words {t,x0,x1,y0,y1,c}: group by height on the page, then cut where the gap is wide
  function wordRows(words) {
    const w = words.filter(x => /[\p{L}\d$€]/u.test(x.t)).sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1), rows = []; if (!w.length) return rows;
    const hs = w.map(x => x.y1 - x.y0).sort((a, b) => a - b), h = hs[hs.length >> 1];
    for (const x of w) { const m = (x.y0 + x.y1) / 2; let r = rows.slice(-3).find(r => Math.abs(r.m - m) < h * .55); if (!r) rows.push(r = { m, w: [] }); r.w.push(x); r.m += (m - r.m) / r.w.length; }
    return rows.sort((a, b) => a.m - b.m).map(r => {
      const o = []; for (const x of r.w.sort((a, b) => a.x0 - b.x0)) { const l = o.at(-1); if (l && x.x0 - l.x1 < h * 1.15) { l.t += ' ' + x.t; l.x1 = Math.max(l.x1, x.x1); l.ink = l.ink || !!x.ink; l.um = l.um || !!x.um; l.alt = l.alt || x.alt; l.two = l.two && x.two ? Math.min(l.two, x.two) : l.two || x.two; } else o.push({ t: x.t, x0: x.x0, x1: x.x1, ink: !!x.ink, um: !!x.um, alt: x.alt, two: x.two }); }
      o.box = [Math.min(...r.w.map(x => x.x0)), Math.min(...r.w.map(x => x.y0)), Math.max(...r.w.map(x => x.x1)), Math.max(...r.w.map(x => x.y1))]; return o;
    });
  }

  /* table header */
  const H = { total: /\b(total|importe|monto|subtotal|neto)\b/, price: /\b(precio|precios|tarifa|costo|valor|pvp|p unit|p u|unitario)\b/, date: /\b(fecha|actualizado|actualizacion|vigencia)\b/, cur: /^(moneda|divisa)$/, qty: /\b(cantidad|cant|existencia|stock)\b/, unit: /^(unidad|unidades|unidad de medida|und|unid|um|u m|medida|presentacion)$/, desc: /\b(descripcion|producto|productos|material|materiales|servicio|servicios|concepto|articulo|articulos|item|renglon|detalle|equipo|nombre)\b/, code: /^(codigo|cod|n|nro|no|numero|ref|referencia|sku|#)$/ };
  const kind = t => { const k = norm(t); if (!k || k.length > 45) return ''; for (const n of ['cur', 'unit', 'code', 'date']) if (H[n].test(k)) return n; if (/\bunit/.test(k) || H.price.test(k) && !/\btotal\b/.test(k)) return 'price'; for (const n of ['total', 'qty', 'desc']) if (H[n].test(k)) return n; return ''; };
  function header(rows) { for (let i = 0; i < Math.min(rows.length, 40); i++) { const k = rows[i].map(c => /\d{2,}/.test(c.t) ? '' : kind(c.t)); if (rows[i].length > 1 && k.includes('price') && (k.includes('desc') || k.includes('unit') || k.includes('qty') || k.includes('code'))) return i; } return -1; }
  const INK = 'Hay algo junto al número que no se leyó. Mire si falta un dígito.';
  const ALT = 'Dos lecturas de este número no coinciden. Compárelo dígito por dígito.', UND = 'La unidad no se leyó con claridad.', WEAK = 'El número salió poco claro en la foto. Compárelo dígito por dígito.', FORM = 'El número no tiene el mismo formato que los demás. Puede faltar o sobrar algo.';
  // two readings of the same number: alt = they differ, two = 2 both clear, 1 same but weak, nothing = only read once
  const doubt = (cells, opt) => cells.some(c => c.alt) ? ALT : opt.twice && !cells.some(c => c.two === 2) ? WEAK : '';
  const near = (c, h) => Math.max(0, c.x0 - h.x1, h.x0 - c.x1) * 10 + Math.min(Math.abs(c.x0 - h.x0), Math.abs(c.x1 - h.x1), Math.abs((c.x0 + c.x1 - h.x0 - h.x1) / 2));
  const SKIP = /^(precios? (sin|con|no|mas|incluye|sujetos?) |sub ?total|total|totales|iva|i v a|base imponible|monto|descuento|neto|exento|igtf|pagina|pag|telefono|tel|telf|rif|fecha|factura|control|nro|vence|direccion)\b/;

  // opt: photo (every line must be compared), twice (numbers in the photo were read two times), company (its own name), dec ('.' for spreadsheets, whose numbers are exact)
  function table(rows, opt = {}) {
    const text = rows.map(r => r.map(c => c.t).join('  ')).join('\n'), n0 = norm(text), dec = opt.dec || decimals(text), h = header(rows), out = [], left = [], warn = [];
    const all = curOf(text), top = rows.slice(0, h < 0 ? 6 : h), first = top.map(r => r.map(c => c.t).join(' ')), co = first.find(l => /\b[CS]\.? ?A\.?(?=\W|$)|\bR\.? ?L\.?(?=\W|$)/.test(l) && l.length < 90);
    const inv = /\bfactura\b|\bnota de entrega\b|\borden de compra\b/.test(n0), own = opt.company && n0.slice(0, 200).includes(norm(opt.company).replace(/ (c a|s a|ca|sa)$/, ''));
    const T = { cost: inv && !own, sure: !inv };
    const add = (r, d, u, p, cur, x) => out.push({ d: d.replace(/^[\s\-–•*.:|]+|[\s\-–:|]+$/g, ''), u: u ? unit(u) : '', p: p.n, cur, t: x.cost || T.cost ? 'costo' : 'venta', src: r.map(c => c.t).filter(Boolean).join('  ').slice(0, 300), sure: !opt.photo && x.sure && p.sure && p.n != null && p.n > 0 && !!cur && !!u && T.sure && !!d.trim(), ...(r.box ? { box: r.box } : {}) });
    if (h >= 0) {
      const head = rows[h].map(c => ({ ...c, k: kind(c.t) })), pr = head.filter(c => c.k === 'price'), P = pr.find(c => curOf(c.t) === 'USD') || pr.find(c => /unit/.test(norm(c.t))) || pr[0], D = head.find(c => c.k === 'desc') || head.find(c => !c.k) || null;
      if (pr.length > 1) warn.push('hay varias columnas de precio, se usó "' + P.t + '"');
      const seen = [];
      for (const r of rows.slice(h + 1)) {
        const g = new Map(); for (const c of r) { if (!c.t) continue; const to = head.reduce((a, b) => near(c, b) < near(c, a) ? b : a); g.set(to, g.has(to) ? { ...g.get(to), t: g.get(to).t + ' ' + c.t, ink: g.get(to).ink || c.ink, um: g.get(to).um || c.um, alt: g.get(to).alt || c.alt, two: g.get(to).two || c.two } : c); }
        const at = k => { const x = head.find(c => c.k === k); return x && g.get(x)?.t || ''; };
        let d = D ? g.get(D)?.t || '' : '', u = at('unit'), pt = g.get(P)?.t || ''; const whole = r.map(c => c.t).join(' ');
        if (!d) { const alt = r.find(c => /[a-záéíóúñ]{3}/i.test(c.t) && c.t !== u && !curOf(c.t)); d = alt?.t || ''; }
        if (SKIP.test(norm(d || whole)) && !known(u) || !d && !pt || kind(d) === 'desc' && kind(pt) === 'price') continue;
        const p = number(pt, dec); if (p.n == null && !u && !/\d/.test(pt)) { if (/\d/.test(whole)) left.push(whole); continue; }
        if (!u) { const m = tail(d); if (m) { d = m.d; u = m.u; } }
        let hint = ''; const ink = g.get(P)?.ink; const uc = g.get(head.find(c => c.k === 'unit')); if (opt.photo) { u = u.replace(/^["'“”‘’«|]+/, ''); if ((!known(u) || uk(u) === 'm' && !uc?.um) && /^m\S{0,2}$/i.test(u)) u = ''; else if (u && !known(u)) if (u.length < 4) u = ''; else hint = UND; }
        const cur = curOf(pt) || curOf(at('cur')) || curOf(P.t) || all; seen.push(...dates(at('date')).slice(0, 1));
        add(r, d, u, p, cur, { cost: /\bcosto\b/.test(norm(P.t)), sure: pr.length === 1 && !!u }); if (ink) hint = INK; if (p.n != null) hint = doubt([g.get(P)], opt) || hint; if (hint) out.at(-1).hint = hint; out.at(-1).raw = pt; if (p.odd) out.at(-1).odd = true;
      }
      T.dates = [...new Set(seen)].sort();
    } else for (const r of rows) {
      const s = r.map(c => c.t).join(' '), l = loose(s, dec, !opt.photo || r.some(c => c.um)); if (!l) { if (/\d[.,]\d{2}\b/.test(s) && !SKIP.test(norm(s))) left.push(s); continue; }
      add(r, l.d, l.u, l.p, curOf(s) || all, { sure: false }); if (r.some(c => c.ink)) out.at(-1).hint = INK; const q = doubt(r, opt); if (q) out.at(-1).hint = q; out.at(-1).raw = l.raw; if (l.p.odd) out.at(-1).odd = true;
    }
    if (opt.photo) {
      const w = out.filter(i => i.p != null), two = i => /[.,]\d{2}$/.test(String(i.raw).replace(/[^\d.,]/g, '')), f = w.filter(two).length;
      for (const i of w) if (i.odd) i.hint = FORM; else if (f >= w.length / 2 && !two(i)) i.hint = /[.,]/.test(i.raw) ? FORM : 'Puede faltar la coma de los decimales.';
      // the rows of a list are evenly spaced: a hole means that a line was not read
      const y = out.filter(i => i.box).map(i => [(i.box[1] + i.box[3]) / 2, i.d]), st = y.slice(1).map((v, n) => v[0] - y[n][0]).sort((a, b) => a - b), m = st[st.length >> 1];
      const no = out.filter(i => i.p == null).length; if (no > 2 && no >= out.length / 4) warn.push('hay ' + no + ' precios que no se leyeron, conviene pedir otra foto con luz pareja y sin brillo');
      if (st.length > 2) y.slice(1).forEach((v, n) => { if (v[0] - y[n][0] > m * 1.7) warn.push('puede faltar una línea entre "' + y[n][1] + '" y "' + v[1] + '"'); });
    }
    for (const i of out) { delete i.raw; delete i.odd; }
    let ds = T.dates || []; if (ds.length > 1) warn.push('hay varias fechas, se usó la más antigua');
    if (!ds.length) { const f = text.split('\n').find(l => /fecha|vigen|actualiz/i.test(l) && dates(l).length); ds = f ? dates(f) : dates(text); }
    if (left.length) warn.push(...left.slice(0, 8).map(x => 'línea sin usar "' + x.slice(0, 120) + '"'));
    const name = co || (opt.photo || opt.page ? first.find(l => /[a-záéíóúñ]{4}/i.test(l) && !/lista|precio|factura|cotizaci|fecha|nota/i.test(l) && l.length < 70) : '') || '';
    return { tipo: inv ? 'factura' : /lista de precios|tarifa/.test(n0) ? 'lista de precios' : 'otro', emisor: name.trim(), fecha: ds[0] || '', cur: all, items: out.slice(0, 300), ileg: warn };
  }
  // "Piedra picada m3" -> description and unit
  function tail(d, meter) {
    const q = d.match(/^(.*?\S)\s*\(\s*([\p{L}³²]+\d?|c\/u)\.?\s*\)(?:\s+\S{1,4}){0,4}$/u); if (q && known(q[2]) && (uk(q[2]) !== 'm' || meter)) return { d: q[1], u: q[2] }; // dots that lead to the price may be read as short words
    const m = d.match(/^(.*?)[\s,(]+(?:por |x |el |la )?([\p{L}³²]+\d?|c\/u)\.?\)?$/u); return m && m[1].trim() && known(m[2]) && uk(m[2]).length > 1 ? { d: m[1], u: m[2] } : null;
  }
  // a line without a table header: "Arena lavada 15,00 $ m3"
  function loose(s, dec, meter = true) {
    if (dates(s).length && !/\$|bs|usd/i.test(s) || SKIP.test(norm(s)) || /\b(rif|telf?|cel)\b/i.test(s) || !/[a-záéíóúñ]{3}/i.test(s)) return null;
    const n = [...s.matchAll(NUM)].filter(m => !/[\/\p{L}]$/u.test(s.slice(0, m.index)) && !/^(\s*["″'\/]|\s*(mm|cm|pulg|x\s*\d)|[³²]|\s*%)/i.test(s.slice(m.index + m[0].length)));
    const money = n.filter(m => /(\$|bs\.?|usd|ref\.?|€)\s*$/i.test(s.slice(0, m.index)) || /^\s*(\$|bs|usd|€|d[oó]lares|bol[ií]vares)/i.test(s.slice(m.index + m[0].length)));
    let c = money[0]; if (!c) { const v = n.map(m => number(m[0], dec).n); if (n.length >= 3 && Math.abs(v.at(-3) * v.at(-2) - v.at(-1)) < .02) c = n.at(-2); else c = n.filter(m => /[.,]\d{2}$/.test(m[0]))[0]; }
    if (!c) return null; const p = number(c[0], dec); if (/(^|\s)\d{1,3}\s+$/.test(s.slice(0, c.index)) && /^\d{3}([.,]|$)/.test(c[0])) p.n = null; // "6 720,00": the thousands mark was lost, a person types it
    let a = s.slice(0, c.index).replace(/(\$|bs\.?|usd|ref\.?|€|a|por)\s*$/i, ' ').replace(/[.:_\-–=\s]+$/, '').replace(/\s+(a|por)\s*$/i, ''), b = s.slice(c.index + c[0].length).replace(/^\s*(\$|bs\.?|usd|€|d[oó]lares|bol[ií]vares)/i, '').replace(/^[\s/.,-]+|\b(el|la|por|cada)\s+/gi, '').trim(), u = '';
    const w = b.split(/\s+/)[0]; if (w && known(w)) u = w; const t = u ? null : tail(a.trim(), meter); if (t) { a = t.d; u = t.u; } if (!/[a-záéíóúñ]{3}/i.test(a)) a = b.replace(w, '');
    return /[a-záéíóúñ]{3}/i.test(a) ? { d: a.trim(), u, p, raw: c[0] } : null;
  }

  /* customer orders */
  const STOP = new Set('de del la el los las un una unos unas y e o con para por favor a al en me mi que quiero queremos necesito necesitamos necesita cotizar cotizacion cotizame cotizeme precio precios buenas buenos dias tardes noches hola saludos gracias seria serian tambien mas porfa puede pueden podria enviar envieme mandar mande requiero requerimos solicito solicitamos tipo cada uno como esta estan'.split(' '));
  const WN = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, doce: 12, quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, cien: 100, medio: .5, media: .5 };
  const SIZE = /(\d+[ -])?\d+\/\d+\s*(["″]|pulgadas?|pulg\b)?|\d+([.,]\d+)?\s*(["″]|''|pulgadas?|pulg\b|mm\b|cm\b)/gi;
  const sizes = s => [...String(s).matchAll(SIZE)].map(m => norm(m[0].replace(/["″]|''|pulgadas?|pulg/gi, '').replace(/-/g, ' ').replace(',', '.')).replace(/ (mm|cm)/, '$1'));
  const stem = w => w.length > 4 ? w.replace(/(?<=[^aeiou])es$|s$/, '') : w;
  const words = s => norm(String(s).replace(SIZE, ' ')).split(' ').filter(w => w.length > 1 && !STOP.has(w) && !/^\d/.test(w)).map(stem);
  function close(a, b) { if (a === b) return true; if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false; let i = 0; while (a[i] === b[i] && i < a.length) i++; let x = a.length, y = b.length; while (x > i && y > i && a[x - 1] === b[y - 1]) { x--; y--; } return x - i <= 1 && y - i <= 1; }
  function chunk(raw) {
    let s = ' ' + raw.replace(/m\s?3\b|m³|mts?3\b/gi, 'm3').replace(/m²|mts?2\b/gi, 'm2') + ' ', q = null, u = ''; const keep = []; s = s.replace(SIZE, m => { keep.push(m); return ' \u0001' + String.fromCharCode(0xE000 + keep.length - 1) + ' '; });
    const back = t => t.replace(/\u0001(.)/g, (_, c) => keep[c.charCodeAt(0) - 0xE000]), N = '(\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d+)?|' + Object.keys(WN).join('|') + ')', val = t => { const w = norm(t); if (w in WN) return WN[w]; if (/^\d{1,3}(\.\d{3})+$/.test(t)) return +t.replace(/\./g, ''); return number(t, t.includes(',') && !t.includes('.') ? ',' : '').n; };
    for (const m of s.matchAll(new RegExp('(?<![\\p{L}\\d.,])' + N + '\\s*(metros? c[uú]bicos?|mts c[uú]bicos|metros? cuadrados?|[\\p{L}]+\\d?)?\\.?(?![\\p{L}\\d])', 'giu'))) if (m[2] && known(m[2])) { q = val(m[1]); u = m[2]; s = s.replace(m[0], ' '); break; }
    if (q == null) { const m = [...s.matchAll(/(?<![\p{L}\d.,])\d[\d.,]*(?![\p{L}\d])/gu)]; if (m.length === 1) { q = val(m[0][0].replace(/[.,]$/, '')); s = s.replace(m[0][0], ' '); } }
    if (!u) for (const w of s.split(/[\s,.()]+/)) if (w.length > 1 && known(w) && !WN[norm(w)]) { u = w; s = s.replace(w, ' '); break; }
    return { raw: raw.trim(), q: q > 0 ? q : null, u, d: back(s).replace(/\s+/g, ' ').trim() };
  }
  function order(req, list) {
    const L = list.map((x, i) => ({ i, d: x.d, u: unit(x.u), w: [...new Set(words(x.d))], z: sizes(x.d) })), df = w => L.filter(l => l.w.some(v => close(v, w))).length, idf = w => { const n = df(w); return n ? Math.log(1 + L.length / n) + .3 : 1.2; };
    let parts = String(req).split(/\n|;|,(?!\d)|(?<!\d),|\.(?=\s)|\s\+\s/).flatMap(p => p.split(new RegExp('\\s(?:y|e|más|mas)\\s+(?=\\d|(?:' + Object.keys(WN).join('|') + ')\\s)', 'i'))).map(chunk).filter(c => /[\p{L}\d]/u.test(c.raw));
    parts = parts.reduce((o, c) => { const l = o.at(-1); if (l && !words(c.d).length && !sizes(c.d).length && c.q != null && l.q == null && words(l.d).length) { l.q = c.q; l.u ||= c.u; l.raw += ', ' + c.raw; } else o.push(c); return o; }, []);
    const lineas = [], rest = [];
    for (const c of parts) {
      const w = [...new Set(words(c.d))], z = sizes(c.d); if (!w.length && !z.length) { if (c.q != null) rest.push(c.raw); continue; }
      const sum = w.reduce((a, x) => a + idf(x), 0) || 1, S = L.map(l => { const hit = w.filter(x => l.w.some(v => close(v, x))); return { l, s: hit.reduce((a, x) => a + idf(x), 0) / sum, back: l.w.filter(v => w.some(x => close(v, x))).length / (l.w.length || 1), z: z.length ? z.some(x => l.z.includes(x)) : null }; }).filter(x => x.s >= .55 && x.back > 0 && (x.z !== false || !x.l.z.length)).sort((a, b) => (b.z === true) - (a.z === true) || b.s - a.s || b.back - a.back);
      if (!S.length) { if (c.q == null) rest.push(c.raw); else lineas.push({ n: null, d: c.d || c.raw, q: c.q, u: c.u ? unit(c.u) : '', nota: '' }); continue; }
      const [a, b] = S, u = c.u ? unit(c.u) : '';
      let same = S.filter(x => x.z === a.z && a.s - x.s < .12 && (a.back < 1 || x.back === 1 || x.l.w.length === a.l.w.length)); if (same.length > 1 && u) { const f = same.filter(x => x.l.u === u); if (f.length) same = f; }
      if (same.length > 1 || z.length && a.z !== true) { lineas.push({ n: null, d: c.d, q: c.q, u, nota: same.length > 1 ? 'Varias opciones: ' + same.slice(0, 4).map(x => x.l.d).join('; ') + '. Agregue la correcta de la lista.' : 'En la lista está "' + a.l.d + '", sin esa medida.' }); continue; }
      const it = same[0], note = []; let q = c.q;
      if (u && u !== it.l.u) { if (u === 'm' && it.l.u === 'm³') note.push('Dijo metros. Se tomó como m³.'); else { q = null; note.push('Pidió ' + (c.q == null ? '' : String(c.q).replace('.', ',') + ' ') + u + ', pero el precio es por ' + it.l.u + '.'); } }
      else if (!u && q != null) note.push('No dijo la unidad.');
      if (it.s < 1 || it.back < 1 || it.l.z.length && !z.length) note.push('Pidió: "' + c.raw.slice(0, 120) + '".');
      lineas.push({ n: it.l.i, d: c.d, q, u: it.l.u, nota: note.join(' ') });
    }
    return { lineas, rest };
  }
  const api = { norm, unit, number, dates, textRows, wordRows, header, table, order };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Lector = api;
})(typeof window === 'object' ? window : globalThis);
