// Funções numéricas com o mesmo comportamento do numpy/scipy usado pela skill (NaN = dado ausente).
// Tudo em Float64Array. Nada aqui depende do navegador: roda também no Node (testes de paridade).

export const fin = Number.isFinite;

export function full(n, v = NaN) { const a = new Float64Array(n); a.fill(v); return a; }
export function zeros(n) { return new Float64Array(n); }
export function F(a) { return a instanceof Float64Array ? a : Float64Array.from(a); }

// ------------------------------------------------------------------ somas (numpy: soma pareada)
function pw(a, lo, n) {
  if (n < 8) { let r = 0; for (let i = 0; i < n; i++) r += a[lo + i]; return r; }
  if (n <= 128) {
    const r = [a[lo], a[lo + 1], a[lo + 2], a[lo + 3], a[lo + 4], a[lo + 5], a[lo + 6], a[lo + 7]];
    let i = 8;
    for (; i < n - (n % 8); i += 8) for (let k = 0; k < 8; k++) r[k] += a[lo + i + k];
    let res = ((r[0] + r[1]) + (r[2] + r[3])) + ((r[4] + r[5]) + (r[6] + r[7]));
    for (; i < n; i++) res += a[lo + i];
    return res;
  }
  let n2 = Math.floor(n / 2); n2 -= n2 % 8;
  return pw(a, lo, n2) + pw(a, lo + n2, n - n2);
}
export function soma(a) { return a.length ? pw(a, 0, a.length) : 0; }
export function media(a) { return a.length ? soma(a) / a.length : NaN; }
export function dp(a) {
  if (!a.length) return NaN;
  const m = media(a), d = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) { const x = a[i] - m; d[i] = x * x; }
  return Math.sqrt(soma(d) / a.length);
}
export function nanmedia(a) {
  let c = 0; const b = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) { if (Number.isNaN(a[i])) b[i] = 0; else { b[i] = a[i]; c++; } }
  return c ? soma(b) / c : NaN;
}
export function nandp(a) {   // np.nanstd (ddof 0): NaN vira 0, média e desvios pela soma em pares
  const n = a.length, b = new Float64Array(n); let cnt = 0;
  for (let i = 0; i < n; i++) { if (Number.isNaN(a[i])) b[i] = 0; else { b[i] = a[i]; cnt++; } }
  const avg = soma(b) / cnt;
  for (let i = 0; i < n; i++) { const d = Number.isNaN(a[i]) ? 0 : b[i] - avg; b[i] = d * d; }
  return Math.sqrt(soma(b) / cnt);
}
export function nansoma(a) { let s = 0; const b = new Float64Array(a.length); for (let i = 0; i < a.length; i++) b[i] = Number.isNaN(a[i]) ? 0 : a[i]; return soma(b); }

// ------------------------------------------------------------------ ordem
function finitos(a) { const o = []; for (let i = 0; i < a.length; i++) if (!Number.isNaN(a[i])) o.push(a[i]); return o; }
function ordenar(v) { return Float64Array.from(v).sort(); }

export function nanmediana(a) {
  const v = ordenar(finitos(a)); const n = v.length;
  if (!n) return NaN;
  const h = n >> 1;
  return n % 2 ? v[h] : (v[h - 1] + v[h]) / 2;
}
export function mediana(a) {   // np.median: NaN se houver NaN
  for (let i = 0; i < a.length; i++) if (Number.isNaN(a[i])) return NaN;
  return nanmediana(a);
}

// numpy: método 'linear' (Hyndman & Fan 7), mesma aritmética
function quantil(v, pct) {
  const n = v.length; if (!n) return NaN;
  const q = pct / 100;
  const vi = (n - 1) * q;
  let prev = Math.floor(vi), nxt = prev + 1;
  let a, b, g;
  if (vi >= n - 1) { a = b = v[n - 1]; g = vi + 1; }
  else if (vi < 0) { a = b = v[0]; g = vi; }
  else { a = v[prev]; b = v[nxt]; g = vi - prev; }
  const d = b - a;
  return g >= 0.5 ? b - d * (1 - g) : a + d * g;
}
export function nanpercentil(a, pct) { return quantil(ordenar(finitos(a)), pct); }
export function percentil(a, pct) { return quantil(ordenar(Array.from(a)), pct); }

export function nanmax(a) { let m = -Infinity, ok = false; for (const x of a) if (!Number.isNaN(x)) { ok = true; if (x > m) m = x; } return ok ? m : NaN; }
export function nanmin(a) { let m = Infinity, ok = false; for (const x of a) if (!Number.isNaN(x)) { ok = true; if (x < m) m = x; } return ok ? m : NaN; }
export function nanargmax(a) { let m = -Infinity, k = -1; for (let i = 0; i < a.length; i++) if (!Number.isNaN(a[i]) && (k < 0 || a[i] > m)) { m = a[i]; k = i; } return k; }
export function nanargmin(a) { let m = Infinity, k = -1; for (let i = 0; i < a.length; i++) if (!Number.isNaN(a[i]) && (k < 0 || a[i] < m)) { m = a[i]; k = i; } return k; }
export function algumFinito(a) { for (const x of a) if (fin(x)) return true; return false; }
export function contaFinitos(a) { let c = 0; for (const x of a) if (fin(x)) c++; return c; }

// ------------------------------------------------------------------ elemento a elemento
export function mapa(n, f) { const o = new Float64Array(n); for (let i = 0; i < n; i++) o[i] = f(i); return o; }
export function sub(a, b) { return mapa(a.length, i => a[i] - b[i]); }
export function somaV(a, b) { return mapa(a.length, i => a[i] + b[i]); }
export function mul(a, k) { return mapa(a.length, i => a[i] * k); }
export function absV(a) { return mapa(a.length, i => Math.abs(a[i])); }
export function negV(a) { return mapa(a.length, i => -a[i]); }
export function menosEsc(a, k) { return mapa(a.length, i => a[i] - k); }
export function fmax(a, b) { return mapa(a.length, i => Number.isNaN(a[i]) ? b[i] : (Number.isNaN(b[i]) ? a[i] : Math.max(a[i], b[i]))); }
export function maximo(a, b) { return mapa(a.length, i => (Number.isNaN(a[i]) || Number.isNaN(b[i])) ? NaN : Math.max(a[i], b[i])); }
export function minimo(a, b) { return mapa(a.length, i => (Number.isNaN(a[i]) || Number.isNaN(b[i])) ? NaN : Math.min(a[i], b[i])); }
export function fatia(a, s) { return a.subarray(s.start, s.stop); }
export const GRAUS = 180.0 / Math.PI;

// hypot como o C (sem compensação extra)
export function hyp(x, y) { return Math.hypot(x, y); }

// ------------------------------------------------------------------ arredondamento do Python
function decimalExato(x) {   // dígitos exatos do binário (até 100 casas)
  return Math.abs(x).toFixed(100);
}
export function fixoPy(x, casas) {   // "%.Nf" % x e format(x, ".Nf"): meio-par sobre o valor exato
  if (!Number.isFinite(x)) return String(x);
  const s = decimalExato(x);
  const [ip, fp] = s.split(".");
  const dig = (ip + fp.slice(0, casas)).split("").map(Number);
  const resto = fp.slice(casas);
  const primeiro = Number(resto[0] || 0);
  const temMais = /[1-9]/.test(resto.slice(1));
  let sobe = false;
  if (primeiro > 5 || (primeiro === 5 && temMais)) sobe = true;
  else if (primeiro === 5 && !temMais) sobe = dig[dig.length - 1] % 2 === 1;
  if (sobe) {
    let i = dig.length - 1;
    while (i >= 0) { if (dig[i] === 9) { dig[i] = 0; i--; } else { dig[i]++; break; } }
    if (i < 0) dig.unshift(1);
  }
  const nInt = dig.length - casas;
  let out = dig.slice(0, nInt).join("").replace(/^0+(?=\d)/, "");
  if (casas > 0) out += "." + dig.slice(nInt).join("");
  return (x < 0 || Object.is(x, -0)) ? "-" + out : out;
}
export function round(x, casas = 0) {   // round() do Python (meio-par)
  if (!Number.isFinite(x)) return x;
  return Number(fixoPy(x, casas));
}
export function int(x) { return Math.trunc(x); }
// max()/min() do Python com dois valores (NaN: fica o primeiro, como no Python)
export function pyMax(a, b) { return b > a ? b : a; }
export function pyMin(a, b) { return b < a ? b : a; }

// num() da skill: None se não finito; senão round(x, casas)
export function num(x, casas = 1) {
  if (x === null || x === undefined || typeof x !== "number" || !Number.isFinite(x)) return null;
  return round(x, casas);
}

// ------------------------------------------------------------------ interpolação e convolução
export function interp(x, xp, fp) {   // np.interp com xp crescente
  const n = xp.length, out = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const xv = x[i];
    if (xv <= xp[0]) { out[i] = fp[0]; continue; }
    if (xv >= xp[n - 1]) { out[i] = fp[n - 1]; continue; }
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xp[m] <= xv) lo = m; else hi = m; }
    const sl = (fp[lo + 1] - fp[lo]) / (xp[lo + 1] - xp[lo]);
    let r = sl * (xv - xp[lo]) + fp[lo];
    if (Number.isNaN(r)) { r = sl * (xv - xp[lo + 1]) + fp[lo + 1]; if (Number.isNaN(r) && fp[lo] === fp[lo + 1]) r = fp[lo]; }
    out[i] = r;
  }
  return out;
}

// np.convolve(v, ones(m), 'same') para m <= len(v)
export function somaJanelaMesma(v, m) {
  const n = v.length, out = new Float64Array(Math.max(n, m));
  const esq = Math.ceil((m - 1) / 2), dir = Math.floor((m - 1) / 2);
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    for (let j = i - esq; j <= i + dir; j++) if (j >= 0 && j < n) s += v[j];
    out[i] = s;
  }
  return out;
}

export function mediaMovel(x, jan) {   // nucleo.media_movel
  jan = Math.max(1, Math.trunc(jan));
  if (jan <= 1) return Float64Array.from(x);
  const n = x.length, v = new Float64Array(n), ok = new Float64Array(n);
  for (let i = 0; i < n; i++) { if (fin(x[i])) { v[i] = x[i]; ok[i] = 1; } }
  const nu = somaJanelaMesma(v, jan), de = somaJanelaMesma(ok, jan);
  const out = new Float64Array(nu.length);
  for (let i = 0; i < out.length; i++) out[i] = de[i] > 0 ? nu[i] / Math.max(de[i], 1e-9) : NaN;
  return out;
}

export function gradiente(a) {   // np.gradient (espaçamento 1)
  const n = a.length, o = new Float64Array(n);
  if (n < 2) return o;
  o[0] = a[1] - a[0]; o[n - 1] = a[n - 1] - a[n - 2];
  for (let i = 1; i < n - 1; i++) o[i] = (a[i + 1] - a[i - 1]) / 2.0;
  return o;
}

export function polyfit1(xs, ys) {   // reta por mínimos quadrados: [inclinação, intercepto]
  const n = xs.length; let sx = 0, sy = 0;
  for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; }
  const mx = sx / n, my = sy / n; let sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx; sxx += dx * dx; sxy += dx * (ys[i] - my); }
  const s = sxy / sxx;
  return [s, my - s * mx];
}

export function autocorr(s) {   // np.correlate(s, s, 'full')[n-1:]
  const n = s.length, o = new Float64Array(n);
  for (let k = 0; k < n; k++) { let t = 0; for (let i = 0; i + k < n; i++) t += s[i] * s[i + k]; o[k] = t; }
  return o;
}

// ------------------------------------------------------------------ filtro Butterworth (scipy.signal.butter + filtfilt)
function cmul(a, b) { return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]; }
function cdiv(a, b) {   // numpy (Smith)
  const [ar, ai] = a, [br, bi] = b;
  if (Math.abs(br) >= Math.abs(bi)) {
    const rat = bi / br, scl = 1.0 / (br + bi * rat);
    return [(ar + ai * rat) * scl, (ai - ar * rat) * scl];
  }
  const rat = br / bi, scl = 1.0 / (bi + br * rat);
  return [(ar * rat + ai) * scl, (ai * rat - ar) * scl];
}
export function butter2(wn) {   // passa-baixa de 2ª ordem, como scipy.signal.butter(2, wn)
  const N = 2, ms = [-1, 1];
  const p = ms.map(m => { const t = Math.PI * m / (2 * N); return [-Math.cos(t), -Math.sin(t)]; });
  const fs = 2.0, warped = 2 * fs * Math.tan(Math.PI * wn / fs);
  const plp = p.map(z => [warped * z[0], warped * z[1]]);
  const klp = 1 * warped ** 2;
  const fs2 = 2.0 * fs;
  const pz = plp.map(z => cdiv([fs2 + z[0], z[1]], [fs2 - z[0], -z[1]]));
  let den = [1, 0];
  for (const z of plp) den = cmul(den, [fs2 - z[0], -z[1]]);
  const kz = klp * cdiv([1, 0], den)[0];
  const b = [kz * 1, kz * 2, kz * 1];
  // poly(pz) = conv([1, -p1], [1, -p2])
  const a1 = [-(pz[0][0]) + -(pz[1][0]), -(pz[0][1]) + -(pz[1][1])];
  const a2 = cmul([-pz[0][0], -pz[0][1]], [-pz[1][0], -pz[1][1]]);
  return { b, a: [1, a1[0], a2[0]] };
}
function lfilter(b, a, x, zi) {
  const n = x.length, y = new Float64Array(n);
  let z0 = zi[0], z1 = zi[1];
  for (let k = 0; k < n; k++) {
    const xn = x[k];
    const yn = z0 + b[0] * xn;
    z0 = z1 + xn * b[1] - yn * a[1];
    z1 = xn * b[2] - yn * a[2];
    y[k] = yn;
  }
  return y;
}
function lfilterZi(b, a) {
  // (I - A) zi = B  com A = companion(a).T
  const m11 = 1 + a[1], m12 = -1, m21 = a[2], m22 = 1;
  const B1 = b[1] - a[1] * b[0], B2 = b[2] - a[2] * b[0];
  // resolução 2x2 por eliminação com pivotamento parcial (como LAPACK)
  let r1 = [m11, m12, B1], r2 = [m21, m22, B2];
  if (Math.abs(m21) > Math.abs(m11)) [r1, r2] = [r2, r1];
  const f = r2[0] * (1 / r1[0]);
  const u22 = r2[1] - f * r1[1], c2 = r2[2] - f * r1[2];
  const z2 = c2 / u22;
  const z1 = (r1[2] - r1[1] * z2) / r1[0];
  return [z1, z2];
}
export function filtfilt(coef, x, padlen) {
  const { b, a } = coef, n = x.length, e = padlen;
  const ext = new Float64Array(n + 2 * e);
  for (let i = 0; i < e; i++) ext[i] = 2 * x[0] - x[e - i];
  for (let i = 0; i < n; i++) ext[e + i] = x[i];
  for (let i = 0; i < e; i++) ext[e + n + i] = 2 * x[n - 1] - x[n - 2 - i];
  const zi = lfilterZi(b, a);
  let y = lfilter(b, a, ext, [zi[0] * ext[0], zi[1] * ext[0]]);
  const y0 = y[y.length - 1];
  y.reverse();
  y = lfilter(b, a, y, [zi[0] * y0, zi[1] * y0]);
  y.reverse();
  return y.slice(e, e + n);
}

// ------------------------------------------------------------------ picos (scipy.signal.find_peaks)
export function findPeaks(x, { distance = null, prominence = null, height = null } = {}) {
  const n = x.length;
  let peaks = [];
  let i = 1; const iMax = n - 1;
  while (i < iMax) {
    if (x[i - 1] < x[i]) {
      let ia = i + 1;
      while (ia < iMax && x[ia] === x[i]) ia++;
      if (x[ia] < x[i]) { peaks.push(Math.floor((i + (ia - 1)) / 2)); i = ia; }
    }
    i++;
  }
  if (height !== null) peaks = peaks.filter(p => height <= x[p]);
  if (distance !== null && peaks.length) {
    const d = Math.ceil(distance), m = peaks.length, keep = new Uint8Array(m).fill(1);
    const ordem = peaks.map((p, k) => k).sort((a, b) => (x[peaks[a]] - x[peaks[b]]) || (a - b));
    for (let r = m - 1; r >= 0; r--) {
      const j = ordem[r];
      if (!keep[j]) continue;
      let k = j - 1; while (k >= 0 && peaks[j] - peaks[k] < d) { keep[k] = 0; k--; }
      k = j + 1; while (k < m && peaks[k] - peaks[j] < d) { keep[k] = 0; k++; }
    }
    peaks = peaks.filter((p, k) => keep[k]);
  }
  if (prominence !== null) {
    peaks = peaks.filter(p => {
      let lmin = x[p], k = p;
      while (k >= 0 && x[k] <= x[p]) { if (x[k] < lmin) lmin = x[k]; k--; }
      let rmin = x[p]; k = p;
      while (k <= n - 1 && x[k] <= x[p]) { if (x[k] < rmin) rmin = x[k]; k++; }
      return prominence <= x[p] - Math.max(lmin, rmin);
    });
  }
  return peaks;
}

// ------------------------------------------------------------------ mediana de 3 (scipy.ndimage.median_filter, modo 'nearest')
function niSelect(buf, min, max, rank) {
  if (min === max) return buf[min];
  const x = buf[min]; let ii = min - 1, jj = max + 1;
  for (;;) {
    do jj--; while (buf[jj] > x);
    do ii++; while (buf[ii] < x);
    if (ii < jj) { const t = buf[ii]; buf[ii] = buf[jj]; buf[jj] = t; } else break;
  }
  ii = jj - min + 1;
  return rank < ii ? niSelect(buf, min, jj, rank) : niSelect(buf, jj + 1, max, rank - ii);
}
export function mediana3(a) {
  const n = a.length, o = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const buf = [a[Math.max(0, i - 1)], a[i], a[Math.min(n - 1, i + 1)]];
    o[i] = niSelect(buf, 0, 2, 1);
  }
  return o;
}

// ------------------------------------------------------------------ textos
export function virgula(t) { return String(t).replace(/(\d)\.(\d)/g, "$1,$2"); }

// str.format do Python com {nome} e {nome:.Nf}
export function formatar(modelo, valores) {
  return modelo.replace(/\{(\w+)(?::\.(\d+)f)?\}/g, (m, k, casas) => {
    if (!(k in valores)) throw new Error("campo " + k);
    const v = valores[k];
    if (casas !== undefined) {
      if (typeof v !== "number") throw new Error("formato");
      return fixoPy(v, Number(casas));
    }
    if (typeof v === "number") return reprPy(v);
    return v === null || v === undefined ? "None" : String(v);
  });
}
export function reprPy(v) {   // str(float) do Python
  if (Number.isInteger(v) && Math.abs(v) < 1e16) return Object.is(v, -0) ? "-0.0" : v + ".0";
  return String(v);
}
