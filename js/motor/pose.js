// Pontos do corpo ao longo do tempo (porta de nucleo.py: Pose, limpeza, vista, calibração e geometria).
import * as np from "./np.js";

export const NARIZ = 0, OLHO_E = 2, OLHO_D = 5, ORELHA_E = 7, ORELHA_D = 8;
export const OMBRO_E = 11, OMBRO_D = 12, COTOVELO_E = 13, COTOVELO_D = 14, PUNHO_E = 15, PUNHO_D = 16;
export const QUADRIL_E = 23, QUADRIL_D = 24, JOELHO_E = 25, JOELHO_D = 26;
export const TORNOZELO_E = 27, TORNOZELO_D = 28, CALCANHAR_E = 29, CALCANHAR_D = 30, PE_E = 31, PE_D = 32;
export const LADO = {
  E: { ombro: 11, cotovelo: 13, punho: 15, quadril: 23, joelho: 25, tornozelo: 27, calcanhar: 29, pe: 31 },
  D: { ombro: 12, cotovelo: 14, punho: 16, quadril: 24, joelho: 26, tornozelo: 28, calcanhar: 30, pe: 32 },
};
export const NOME_LADO = { E: "esquerda", D: "direita" };
export const OUTRO = { E: "D", D: "E" };
export const CONEXOES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31], [24, 26], [26, 28], [28, 30], [30, 32], [28, 32]];

export class ErroAnalise extends Error {}

// ------------------------------------------------------------------ limpeza
// a: Float64Array com nc colunas por quadro (layout quadro-major). Interpola lacunas curtas por coluna.
export function interpLacunas(a, n, nc, maxLacuna) {
  const out = Float64Array.from(a);
  const t = np.mapa(n, i => i);
  for (let j = 0; j < nc; j++) {
    const col = np.mapa(n, i => out[i * nc + j]);
    let nok = 0; for (let i = 0; i < n; i++) if (np.fin(col[i])) nok++;
    if (nok < 2 || nok === n) continue;
    const xp = [], fp = [];
    for (let i = 0; i < n; i++) if (np.fin(col[i])) { xp.push(i); fp.push(col[i]); }
    const cheia = np.interp(t, Float64Array.from(xp), Float64Array.from(fp));
    let i = 0;
    while (i < n) {
      if (!np.fin(col[i])) {
        let k = i; while (k < n && !np.fin(col[k])) k++;
        if ((k - i) <= maxLacuna && i > 0 && k < n) for (let q = i; q < k; q++) col[q] = cheia[q];
        i = k;
      } else i++;
    }
    for (let q = 0; q < n; q++) out[q * nc + j] = col[q];
  }
  return out;
}

function pyRoundInt(x) { return np.round(x, 0); }

export function suavizar(a, n, nc, fps, corte = 6.0) {
  const wn = Math.min(0.95, corte / (fps / 2.0));
  const coef = np.butter2(wn);
  const saida = Float64Array.from(a);
  for (let j = 0; j < nc; j++) {
    const col = np.mapa(n, i => a[i * nc + j]);
    let i = 0;
    while (i < n) {
      if (np.fin(col[i])) {
        let k = i; while (k < n && np.fin(col[k])) k++;
        const seg = col.slice(i, k), L = seg.length;
        let res = null;
        if (L > 15) res = np.filtfilt(coef, seg, Math.min(L - 1, 9));
        else if (L > 4) {
          const jan = Math.max(3, pyRoundInt(fps / corte / 2) | 1), h = Math.floor(jan / 2);
          const pad = new Float64Array(L + 2 * h);
          for (let q = 0; q < pad.length; q++) pad[q] = seg[Math.min(L - 1, Math.max(0, q - h))];
          res = new Float64Array(L);
          for (let q = 0; q < L; q++) { let s = 0; for (let m = 0; m < jan; m++) s += pad[q + m] * (1 / jan); res[q] = s; }
        }
        if (res) for (let q = 0; q < L; q++) saida[(i + q) * nc + j] = res[q];
        i = k;
      } else i++;
    }
  }
  return saida;
}

// ------------------------------------------------------------------ geometria (séries {x, y})
export const vet = (a, b) => ({ x: np.sub(b.x, a.x), y: np.sub(b.y, a.y) });   // b - a
export function angulo3(a, b, c) {
  const n = a.x.length, o = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const v1x = a.x[i] - b.x[i], v1y = a.y[i] - b.y[i], v2x = c.x[i] - b.x[i], v2y = c.y[i] - b.y[i];
    const cos = (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) + 1e-9);
    o[i] = Math.acos(Math.min(1, Math.max(-1, cos))) * np.GRAUS;
    if (Number.isNaN(cos)) o[i] = NaN;
  }
  return o;
}
export function desvioLateral(a, b, c) {
  const n = a.x.length, o = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const acx = c.x[i] - a.x[i], acy = c.y[i] - a.y[i], abx = b.x[i] - a.x[i], aby = b.y[i] - a.y[i];
    const cruz = acx * aby - acy * abx;
    o[i] = -cruz / (Math.hypot(acx, acy) + 1e-9);
  }
  return o;
}
export function anguloVertical(base, topo, sentido = 1) {
  const n = base.x.length, o = new Float64Array(n);
  for (let i = 0; i < n; i++) o[i] = Math.atan2((topo.x[i] - base.x[i]) * sentido, -(topo.y[i] - base.y[i])) * np.GRAUS;
  return o;
}
export function anguloHorizontal(a, b) {
  const n = a.x.length, o = new Float64Array(n);
  for (let i = 0; i < n; i++) o[i] = Math.atan2(b.y[i] - a.y[i], Math.abs(b.x[i] - a.x[i]) + 1e-9) * np.GRAUS;
  return o;
}
export function picos(sinal, fps, distanciaS = 0.5, proeminencia = null, altura = null) {
  const s = Float64Array.from(sinal);
  const algum = np.algumFinito(s), mn = algum ? np.nanmin(s) : 0;
  for (let i = 0; i < s.length; i++) if (!np.fin(s[i])) s[i] = mn;
  return np.findPeaks(s, { distance: Math.max(1, Math.trunc(distanciaS * fps)), prominence: proeminencia, height: altura });
}
export const mediaMovel = np.mediaMovel;

// ------------------------------------------------------------------ notas
export const PESO_STATUS = { ok: 1.0, atencao: 0.5, alterado: 0.0 };
export function classificar(valor, okAte, alteradoDesde, maiorPior = true) {
  if (valor === null || valor === undefined || !np.fin(valor)) return "sem_dado";
  if (maiorPior) return valor < okAte ? "ok" : (valor < alteradoDesde ? "atencao" : "alterado");
  return valor > okAte ? "ok" : (valor > alteradoDesde ? "atencao" : "alterado");
}
export function classificarFaixa(valor, okMin, okMax, margem) {
  if (valor === null || valor === undefined || !np.fin(valor)) return "sem_dado";
  if (okMin <= valor && valor <= okMax) return "ok";
  if (okMin - margem <= valor && valor <= okMax + margem) return "atencao";
  return "alterado";
}
export function nota(checks) {
  let tot = 0, s = 0;
  for (const c of checks) if (c.status in PESO_STATUS) tot += c.peso;
  if (!tot) return null;
  for (const c of checks) if (c.status in PESO_STATUS) s += c.peso * PESO_STATUS[c.status];
  return np.round(100 * s / tot, 0);
}

// ------------------------------------------------------------------ Pose
export class Pose {
  // d: {n, fps, w, h, xy (n*33*2, NaN = ausente), z (n*33), vis (n*33), info}
  constructor(d, corte = 6.0) {
    this.fps = d.fps; this.w = d.w; this.h = d.h; this.info = d.info || {};
    this.n = d.n;
    this.bruto = Float64Array.from(d.xy);
    this.vis = Float64Array.from(d.vis);
    this.z = Float64Array.from(d.z);
    this.t = np.mapa(this.n, i => i / this.fps);
    this.detectado = Array.from({ length: this.n }, (_, i) => np.fin(this.bruto[i * 66]));
    this.cobertura = this.detectado.filter(Boolean).length / Math.max(1, this.n);
    this.corte = corte; this.vista = null; this.cm_por_px = null; this.avisos = [];
    this._limpar();
  }
  _limpar() {
    const ml = Math.trunc(this.fps * 0.5);
    const a = interpLacunas(this.bruto, this.n, 66, ml);
    this.xy = suavizar(a, this.n, 66, this.fps, this.corte);
    const zz = interpLacunas(this.z, this.n, 33, ml);
    this.zs = suavizar(zz, this.n, 33, this.fps, 3.0);
    this._cache = {};
    this._xy_ev = null;
  }
  p(i) {
    if (!this._cache[i]) {
      const n = this.n, x = new Float64Array(n), y = new Float64Array(n);
      for (let t = 0; t < n; t++) { x[t] = this.xy[(t * 33 + i) * 2]; y[t] = this.xy[(t * 33 + i) * 2 + 1]; }
      this._cache[i] = { x, y };
    }
    return this._cache[i];
  }
  meio(i, j) {
    const a = this.p(i), b = this.p(j);
    return { x: np.mapa(this.n, t => (a.x[t] + b.x[t]) / 2.0), y: np.mapa(this.n, t => (a.y[t] + b.y[t]) / 2.0) };
  }
  pBruto(t, i) { return [this.bruto[(t * 33 + i) * 2], this.bruto[(t * 33 + i) * 2 + 1]]; }

  corrigirTrocaPernas() {
    const pares = [[23, 24], [25, 26], [27, 28], [29, 30], [31, 32]];
    const a = this.bruto; let trocas = 0, ultimo = null;
    const dist = (t1, i1, t2, i2) => Math.hypot(a[(t1 * 33 + i1) * 2] - a[(t2 * 33 + i2) * 2], a[(t1 * 33 + i1) * 2 + 1] - a[(t2 * 33 + i2) * 2 + 1]);
    for (let t = 0; t < this.n; t++) {
      if (!np.fin(a[(t * 33 + 25) * 2])) continue;
      if (ultimo !== null) {
        // np.nansum(hypot(ce - pe)) + np.nansum(hypot(cd - pd)), na mesma ordem
        const manter = np.nansoma(Float64Array.from(pares.map(([e]) => dist(t, e, ultimo, e)))) + np.nansoma(Float64Array.from(pares.map(([, d]) => dist(t, d, ultimo, d))));
        const trocar = np.nansoma(Float64Array.from(pares.map(([e, d]) => dist(t, e, ultimo, d)))) + np.nansoma(Float64Array.from(pares.map(([e, d]) => dist(t, d, ultimo, e))));
        if (trocar < 0.6 * manter) {
          for (const [e, d] of pares) {
            for (const c of [0, 1]) { const ie = (t * 33 + e) * 2 + c, id = (t * 33 + d) * 2 + c; const tmp = a[ie]; a[ie] = a[id]; a[id] = tmp; }
            for (const arr of [this.vis, this.z]) { const tmp = arr[t * 33 + e]; arr[t * 33 + e] = arr[t * 33 + d]; arr[t * 33 + d] = tmp; }
          }
          trocas++;
        }
      }
      ultimo = t;
    }
    this._limpar();
    return trocas;
  }

  detectarVista() {
    const oe = this.p(OMBRO_E), od = this.p(OMBRO_D), qe = this.p(QUADRIL_E), qd = this.p(QUADRIL_D);
    const mo = this.meio(OMBRO_E, OMBRO_D), mq = this.meio(QUADRIL_E, QUADRIL_D);
    const r = np.nanmediana(np.mapa(this.n, t => {
      const ombros = Math.abs(oe.x[t] - od.x[t]), quadris = Math.abs(qe.x[t] - qd.x[t]);
      const tronco = Math.hypot(mo.x[t] - mq.x[t], mo.y[t] - mq.y[t]);
      const den = Number.isNaN(tronco) ? NaN : Math.max(tronco, 1);
      return (ombros + quadris) / 2.0 / den;
    }));
    this.razao_vista = r;
    this.vista = r > 0.32 ? "frontal" : (r < 0.2 ? "sagital" : "obliqua");
    return this.vista;
  }
  ladoPertoCamera() {
    const col = (arr, pts) => { const o = new Float64Array(this.n * pts.length); let k = 0; for (let t = 0; t < this.n; t++) for (const p of pts) o[k++] = arr[t * 33 + p]; return o; };
    const ze = np.nanmedia(col(this.zs, [23, 25, 27])), zd = np.nanmedia(col(this.zs, [24, 26, 28]));
    const ve = np.nanmedia(col(this.vis, [23, 25, 27, 29, 31])), vd = np.nanmedia(col(this.vis, [24, 26, 28, 30, 32]));
    const pontosE = (ze < zd ? 1 : 0) + (ve > vd ? 1 : 0);
    return pontosE >= 1 && !(ze > zd && ve < vd) ? "E" : "D";
  }
  direcao() {
    const pe = this.p(PE_E), ce = this.p(CALCANHAR_E), pd = this.p(PE_D), cd = this.p(CALCANHAR_D);
    const v = new Float64Array(2 * this.n);
    for (let t = 0; t < this.n; t++) { v[t] = pe.x[t] - ce.x[t]; v[this.n + t] = pd.x[t] - cd.x[t]; }
    let m = np.nanmediana(v);
    if (!np.fin(m) || Math.abs(m) < 1) {
      const na = this.p(NARIZ), o1 = this.p(ORELHA_E), o2 = this.p(ORELHA_D);
      m = np.nanmediana(np.mapa(this.n, t => na.x[t] - (o1.x[t] + o2.x[t]) / 2));
    }
    if (Number.isNaN(m)) return -1;
    return (m || 0) >= 0 ? 1 : -1;
  }
  calibrar(alturaCm = null) {
    const o1 = this.p(OLHO_E), o2 = this.p(OLHO_D);
    const pts = [29, 30, 31, 32].map(i => this.p(i).y);
    const jE = angulo3(this.p(23), this.p(25), this.p(27)), jD = angulo3(this.p(24), this.p(26), this.p(28));
    let alt = [], altEreto = [];
    for (let t = 0; t < this.n; t++) {
      const olho = (o1.y[t] + o2.y[t]) / 2;
      const chao = np.nanmax(pts.map(a => a[t]));
      const joelhos = (Number.isNaN(jE[t]) || Number.isNaN(jD[t])) ? NaN : Math.min(jE[t], jD[t]);
      const v = (chao - olho) / 0.936;
      alt.push(v); if (joelhos > 165) altEreto.push(v);
    }
    if (altEreto.length >= 5) alt = altEreto;
    alt = alt.filter(np.fin);
    this.altura_px = alt.length ? np.percentil(Float64Array.from(alt), 75) : null;
    if (alturaCm && this.altura_px && this.altura_px > 50) this.cm_por_px = Number(alturaCm) / this.altura_px;
    return this.cm_por_px;
  }
  comprimento(i, j) {
    const a = this.p(i), b = this.p(j);
    return np.nanmediana(np.mapa(this.n, t => Math.hypot(a.x[t] - b.x[t], a.y[t] - b.y[t])));
  }
  qualidade(pontos) {
    const o = []; for (let t = 0; t < this.n; t++) for (const p of pontos) o.push(this.vis[t * 33 + p]);
    return np.nanmedia(Float64Array.from(o));
  }
}
