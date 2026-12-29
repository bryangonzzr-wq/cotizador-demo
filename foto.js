// Prepares a photo of a printed page for reading: finds the sheet, flattens its perspective and removes table rules.
// Works on plain pixels, runs in the browser. No outside service.
(function (root) {
  'use strict';
  // The four edges of a light sheet on a darker table. g: grey levels of a small copy. Returns corners 0..1 (tl, tr, br, bl) or null.
  function page(g, w, h) {
    const at = (x, y) => { x |= 0; y |= 0; return x < 0 || y < 0 || x >= w || y >= h ? -1 : g[y * w + x]; };
    // share of the edge where the inside is clearly lighter than the outside, right at the edge
    function hold(side, a, t) {
      const v = side < 2, N = v ? h : w, M = v ? w : h, s = side % 2 ? -1 : 1; let ok = 0, sum = 0, n = 0;
      for (let q = .16; q < .85; q += .014) {
        const p = q * N, c = a + t * (p - N / 2), f = k => v ? at(c + k * s, p) : at(p, c + k * s), i = f(2), o = f(-2), I = f(5), O = f(-5); n++;
        if (i < 0 || o < 0) continue; const d = (i - o) / Math.max(i, o, 12), D = O < 0 || I < 0 ? d : (I - O) / Math.max(I, O, 12); if (d > .1 && D > .12) { ok++; sum += d; }
      } return [ok / n, sum / n, M];
    }
    const lines = [];
    for (let side = 0; side < 4; side++) {
      const M = side < 2 ? w : h, all = []; let top = 0;
      for (let a = 2; a < M * .45; a += 1) for (let t = -.26; t <= .261; t += .01) { const A = side % 2 ? M - 1 - a : a, [k, d] = hold(side, A, t); if (k > .6) { all.push([a, A, t, k, d]); top = Math.max(top, k); } }
      if (top < .72) return null;
      const out = all.find(x => x[3] >= Math.max(.7, top * .88)), near = all.filter(x => x[0] - out[0] < 8 && Math.abs(x[2] - out[2]) < .06).sort((p, q) => q[3] + q[4] - p[3] - p[4])[0];
      lines.push([near[1], near[2]]);
    }
    const meet = ([a, t], [b, u]) => { const y = (b + u * (a - t * h / 2 - w / 2)) / (1 - t * u); return [a + t * (y - h / 2), y]; }; // x=a+t(y-h/2), y=b+u(x-w/2)
    const [L, R, T, B] = lines, q = [meet(L, T), meet(R, T), meet(R, B), meet(L, B)];
    let area = 0; q.forEach((p, i) => { const n = q[(i + 1) % 4]; area += p[0] * n[1] - n[0] * p[1]; });
    if (area / 2 < w * h * .35 || Math.abs(L[1] - R[1]) > .22 || Math.abs(T[1] - B[1]) > .22 || q.some(([x, y]) => x < -w * .08 || y < -h * .08 || x > w * 1.08 || y > h * 1.08)) return null;
    return q.map(([x, y]) => [+(x / w).toFixed(5), +(y / h).toFixed(5)]);
  }
  // Redraws the sheet as seen from straight above. s: ImageData; quad 0..1; make(w,h) gives an empty ImageData.
  function flatten(s, quad, make) {
    const W = s.width, H = s.height, q = quad.map(([x, y]) => [x * W, y * H]), len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const w = Math.round(Math.max(len(q[0], q[1]), len(q[3], q[2]))), h = Math.round(Math.max(len(q[0], q[3]), len(q[1], q[2])));
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1;
    const G = (dx3 * dy2 - dx2 * dy3) / den, K = (dx1 * dy3 - dx3 * dy1) / den, a = x1 - x0 + G * x1, b = x3 - x0 + K * x3, d = y1 - y0 + G * y1, e = y3 - y0 + K * y3;
    const o = make(w, h), D = o.data, S = s.data;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0, v = y / h; x < w; x++, i += 4) {
      const u = x / w, z = G * u + K * v + 1, X = (a * u + b * v + x0) / z, Y = (d * u + e * v + y0) / z, l = Math.floor(X), t = Math.floor(Y); D[i + 3] = 255;
      if (l < 0 || t < 0 || l >= W - 1 || t >= H - 1) { D[i] = D[i + 1] = D[i + 2] = 255; continue; }
      const fx = X - l, fy = Y - t, j = (t * W + l) * 4, p = (1 - fx) * (1 - fy), q1 = fx * (1 - fy), r = (1 - fx) * fy, m = fx * fy;
      for (let c = 0; c < 3; c++) D[i + c] = S[j + c] * p + S[j + 4 + c] * q1 + S[j + W * 4 + c] * r + S[j + W * 4 + 4 + c] * m;
    } return o;
  }
  // Erases long thin straight strokes (table rules), also when they are faint, broken or one pixel off level.
  // A character that touches a rule keeps its own strokes.
  function rules(im) {
    const w = im.width, h = im.height, d = im.data, ink = new Uint8Array(w * h), kill = new Uint8Array(w * h); let any = 0; for (let i = 0; i < ink.length; i++) ink[i] = d[i * 4] < 185 ? 1 : 0;
    const pass = (n, m, N, M, min, share) => { // n,m: step along and across; N,M: lengths
      const on = (i, j) => ink[i * n + j * m] || j > 0 && ink[i * n + (j - 1) * m] || j < M - 1 && ink[i * n + (j + 1) * m];
      // how thick the stroke is at this point, up and down from the first ink
      const span = (i, j) => { let c = j; if (!ink[i * n + c * m]) c = j > 0 && ink[i * n + (j - 1) * m] ? j - 1 : j + 1 < M && ink[i * n + (j + 1) * m] ? j + 1 : -1; if (c < 0) return null; let lo = c, hi = c; while (lo > 0 && c - lo < 12 && ink[i * n + (lo - 1) * m]) lo--; while (hi < M - 1 && hi - c < 12 && ink[i * n + (hi + 1) * m]) hi++; return [lo, hi]; };
      for (let j = 0; j < M; j++) for (let i = 0, from = -1, last = -9; i <= N; i++) {
        if (i < N && on(i, j)) { if (from < 0) from = i; last = i; continue; }
        if (from < 0 || i < N && i - last <= 5) continue;
        if (last - from >= min) {
          let thin = 0, c = 0; for (let k = from; k <= last; k += 4) { const s = span(k, j); if (!s) continue; c++; if (s[1] - s[0] < 10) thin++; }
          if (thin > c * share) { any++; for (let k = from; k <= last; k++) { const s = span(k, j); if (!s || s[1] - s[0] >= 10) continue; for (let q = Math.max(0, s[0] - 2); q <= Math.min(M - 1, s[1] + 2); q++) kill[k * n + q * m] = 1; } }
        } from = -1;
      }
    };
    pass(1, w, w, h, Math.round(w / 14), .92); pass(w, 1, h, w, Math.round(Math.max(w, h) / 32), .8);
    if (any) crumbs(ink, kill, w, h);
    if (any) for (let i = 0; i < kill.length; i++) if (kill[i]) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255;
    return any;
  }
  // Where two rules cross, a dot is left. It would be read as a quote mark or a comma: erase it only if rules reach it both ways.
  function crumbs(ink, kill, w, h) {
    const seen = new Uint8Array(w * h);
    for (let p = w; p < w * h - w; p++) {
      if (!kill[p] || kill[p + 1] || !ink[p + 1] || seen[p + 1]) continue;
      const q = [p + 1], x0 = (p + 1) % w, y0 = (p + 1) / w | 0; seen[p + 1] = 1; let ok = true, sides = 0;
      for (let i = 0; i < q.length && ok; i++) { const c = q[i], x = c % w, y = c / w | 0; if (x < 1 || y < 1 || x > w - 2 || y > h - 2 || Math.abs(x - x0) > 14 || Math.abs(y - y0) > 14 || q.length > 200) { ok = false; break; } [c - 1, c + 1, c - w, c + w].forEach((n, k) => { if (kill[n]) sides |= 1 << k; else if (ink[n] && !seen[n]) { seen[n] = 1; q.push(n); } }); }
      if (ok && sides & 3 && sides & 12) for (const c of q) for (let a = -2; a < 3; a++) for (let b = -2; b < 3; b++) { const n = c + a * w + b; if (n >= 0 && n < kill.length) kill[n] = 1; }
    }
  }
  const api = { page, flatten, rules };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Foto = api;
})(typeof window === 'object' ? window : globalThis);
