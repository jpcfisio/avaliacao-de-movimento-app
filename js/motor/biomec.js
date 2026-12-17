// Biblioteca biomecânica comum aos testes (porta de biomec.py).
import * as np from "./np.js";
import { LADO, OUTRO, NOME_LADO, QUADRIL_E, QUADRIL_D, OMBRO_E, OMBRO_D, angulo3, desvioLateral, anguloVertical,
  anguloHorizontal, picos, classificar, classificarFaixa, nota, interpLacunas } from "./pose.js";

export const ORDEM = { alterado: 0, atencao: 1, ok: 2, sem_dado: 3, info: 4 };
export const G = 9.81;
export { classificar, classificarFaixa };

export const perna_px = P => (P.comprimento(23, 25) + P.comprimento(25, 27) + P.comprimento(24, 26) + P.comprimento(26, 28)) / 2;

export function para_cm(P, px, refPx = null) {
  if (px === null || px === undefined || !np.fin(px)) return [null, ""];
  if (P.cm_por_px) return [px * P.cm_por_px, "cm"];
  if (refPx) return [100.0 * px / refPx, "% perna"];
  return [px, "px"];
}

export function medial(P, lado) {
  const a = P.p(LADO[OUTRO[lado]].quadril).x, b = P.p(LADO[lado].quadril).x;
  const m = np.nanmediana(np.mapa(P.n, t => a[t] - b[t]));
  const s = Math.sign(m);
  return Number.isNaN(s) ? NaN : (s || 1.0);
}

// plano frontal ---------------------------------------------------------------
export function fppa(P, lado) {
  const A = LADO[lado], q = P.p(A.quadril), j = P.p(A.joelho), t = P.p(A.tornozelo);
  const md = medial(P, lado), dl = desvioLateral(q, j, t), ang = angulo3(q, j, t);
  return np.mapa(P.n, i => { const d = Math.sign(dl[i] * md); return (180.0 - ang[i]) * (d === 0 ? 1 : d); });
}
export function aducao_femoral(P, lado) {
  const A = LADO[lado], q = P.p(A.quadril), j = P.p(A.joelho), md = medial(P, lado);
  return np.mapa(P.n, i => Math.atan2((j.x[i] - q.x[i]) * md, j.y[i] - q.y[i]) * np.GRAUS);
}
export function aducao_quadril(P, lado) {
  const A = LADO[lado], O = LADO[OUTRO[lado]], q = P.p(A.quadril), o = P.p(O.quadril), j = P.p(A.joelho), md = medial(P, lado);
  return np.mapa(P.n, i => {
    const px = o.x[i] - q.x[i], py = o.y[i] - q.y[i];
    let ex = -py, ey = px;
    const s = Math.sign(ey + 1e-9); ex *= s; ey *= s;
    const cx = j.x[i] - q.x[i], cy = j.y[i] - q.y[i];
    const ang = Math.atan2(ex * cy - ey * cx, ex * cx + ey * cy) * np.GRAUS;
    return -ang * md;
  });
}
export const queda_pelve = (P, apoio) => anguloHorizontal(P.p(LADO[apoio].quadril), P.p(LADO[OUTRO[apoio]].quadril));
export const tronco_lateral = (P, paraLado) => anguloVertical(P.meio(QUADRIL_E, QUADRIL_D), P.meio(OMBRO_E, OMBRO_D), -medial(P, paraLado));
export const distancia_joelhos = P => np.mapa(P.n, i => Math.abs(P.p(25).x[i] - P.p(26).x[i]));

// plano sagital ---------------------------------------------------------------
export function joelho_sagital(P, lado, d) {
  const A = LADO[lado], q = P.p(A.quadril), j = P.p(A.joelho), t = P.p(A.tornozelo);
  const dl = desvioLateral(q, j, t), ang = angulo3(q, j, t);
  return np.mapa(P.n, i => { const s = Math.sign(dl[i] * d); return (180.0 - ang[i]) * (s === 0 ? 1 : s); });
}
export function coxa_sagital(P, lado, d) {
  const A = LADO[lado], q = P.p(A.quadril), j = P.p(A.joelho);
  return np.mapa(P.n, i => Math.atan2((j.x[i] - q.x[i]) * d, j.y[i] - q.y[i]) * np.GRAUS);
}
export function tibia_sagital(P, lado, d) {
  const A = LADO[lado], j = P.p(A.joelho), t = P.p(A.tornozelo);
  return np.mapa(P.n, i => Math.atan2((j.x[i] - t.x[i]) * d, t.y[i] - j.y[i]) * np.GRAUS);
}
export function tornozelo_sagital(P, lado, d) {
  const A = LADO[lado], j = P.p(A.joelho), t = P.p(A.tornozelo), c = P.p(A.calcanhar), p = P.p(A.pe);
  return np.mapa(P.n, i => {
    const ux = j.x[i] - t.x[i], uy = j.y[i] - t.y[i], fx = p.x[i] - c.x[i], fy = p.y[i] - c.y[i];
    const cosv = (ux * fx + uy * fy) / (Math.hypot(ux, uy) * Math.hypot(fx, fy) + 1e-9);
    return 90.0 - Math.acos(Math.min(1, Math.max(-1, cosv))) * np.GRAUS;
  });
}
export function pe_sagital(P, lado, d) {
  const A = LADO[lado], c = P.p(A.calcanhar), p = P.p(A.pe);
  return np.mapa(P.n, i => Math.atan2(c.y[i] - p.y[i], (p.x[i] - c.x[i]) * d) * np.GRAUS);
}
export const tronco_sagital = (P, d) => anguloVertical(P.meio(QUADRIL_E, QUADRIL_D), P.meio(OMBRO_E, OMBRO_D), d);
export function elevacao_braco(P, lado) {
  const A = LADO[lado];
  return angulo3(P.p(A.quadril), P.p(A.ombro), P.p(A.cotovelo));
}

// solo e voo -------------------------------------------------------------------
export function xy_eventos(P) {
  if (!P._xy_ev) {
    const a = interpLacunas(P.bruto, P.n, 66, Math.trunc(P.fps * 0.25));
    const out = new Float64Array(a.length);
    for (let j = 0; j < 66; j++) {
      const col = np.mapa(P.n, t => a[t * 66 + j]);
      const m = np.mediana3(col);
      for (let t = 0; t < P.n; t++) out[t * 66 + j] = m[t];
    }
    P._xy_ev = out;
  }
  return P._xy_ev;
}
export function ponto_baixo(P, lado, rapido = true) {
  const A = LADO[lado];
  if (rapido) {
    const xy = xy_eventos(P);
    return np.mapa(P.n, t => { const a = xy[(t * 33 + A.calcanhar) * 2 + 1], b = xy[(t * 33 + A.pe) * 2 + 1]; return Number.isNaN(a) ? b : (Number.isNaN(b) ? a : Math.max(a, b)); });
  }
  return np.fmax(P.p(A.calcanhar).y, P.p(A.pe).y);
}
export function nivel_solo(y, pct = 92) {
  const v = Array.from(y).filter(np.fin);
  return v.length ? np.percentil(Float64Array.from(v), pct) : NaN;
}
export function intervalos(mask, minLen = 1) {
  const out = []; let i = 0; const n = mask.length;
  while (i < n) {
    if (mask[i]) { let j = i; while (j + 1 < n && mask[j + 1]) j++; if (j - i + 1 >= minLen) out.push([i, j]); i = j + 1; }
    else i++;
  }
  return out;
}
function fecharBuracos(m) { for (let k = 1; k < m.length - 1; k++) if (!m[k] && m[k - 1] && m[k + 1]) m[k] = true; return m; }
export function contatos(P, lado, tolFrac = 0.03, solo = null, pct = 92) {
  const y = ponto_baixo(P, lado);
  const chao = solo === null ? nivel_solo(y, pct) : solo;
  const tol = tolFrac * perna_px(P);
  const m = fecharBuracos(Array.from(y, v => v > chao - tol));
  return [intervalos(m, 2), chao];
}
export const voos = (maskChao, minLen = 2) => intervalos(maskChao.map(v => !v), minLen);

// repetições ---------------------------------------------------------------------
export function segmentar(P, sinal, ampMin, distanciaS = 0.8, prom = 0.35, minFrac = 0.4) {
  const s = Float64Array.from(sinal);
  if (np.contaFinitos(s) < P.fps) return [];
  const p5 = np.nanpercentil(s, 5), p95 = np.nanpercentil(s, 95), amp = p95 - p5;
  if (amp < ampMin) return [];
  const pk = picos(s, P.fps, distanciaS, prom * amp);
  const reps = [];
  for (let k = 0; k < pk.length; k++) {
    const p = pk[k], a = k ? pk[k - 1] : 0, b = k + 1 < pk.length ? pk[k + 1] : s.length - 1;
    const i0 = p > a ? a + np.nanargmin(s.subarray(a, p + 1)) : a;
    const i1 = b > p ? p + np.nanargmin(s.subarray(p, b + 1)) : b;
    const prof = s[p] - np.pyMax(s[i0], s[i1]);
    if (prof < minFrac * amp) continue;
    const limI = s[i0] + 0.08 * (s[p] - s[i0]), limF = s[i1] + 0.08 * (s[p] - s[i1]);
    let ini = i0;
    if (p > i0) { ini = i0; let f = 0; for (let q = i0; q <= p; q++) if (s[q] > limI) { f = q - i0; break; } ini = i0 + f; }
    let fim = i1;
    for (let q = i1; q >= p; q--) if (s[q] > limF) { fim = q; break; }
    reps.push({ ini, pico: p, fim, amp_px: prof });
  }
  return reps;
}
export const janela = (a, b, n) => ({ start: Math.max(0, Math.trunc(a)), stop: Math.min(n, Math.trunc(b) + 1) });
// x[slice(start, stop)] do Python: fim negativo conta a partir do final
export function limitesFatia(len, start, stop) {
  const s = start < 0 ? Math.max(0, start + len) : Math.min(start, len);
  const e = stop < 0 ? Math.max(0, stop + len) : Math.min(stop, len);
  return [s, Math.max(s, e)];
}
export function sel(x, j) { const [s, e] = limitesFatia(x.length, j.start, j.stop); return x.subarray(s, e); }
const pedaco = sel;
export function maxv(x, j) { const v = pedaco(x, j); return np.algumFinito(v) ? np.nanmax(v) : NaN; }
export function minv(x, j) { const v = pedaco(x, j); return np.algumFinito(v) ? np.nanmin(v) : NaN; }
export function argmaxv(x, j) { const v = pedaco(x, j); return np.algumFinito(v) ? j.start + np.nanargmax(v) : j.start; }
export function argminv(x, j) { const v = pedaco(x, j); return np.algumFinito(v) ? j.start + np.nanargmin(v) : j.start; }

// critérios ------------------------------------------------------------------------
export function check(cid, nome, valor, unid, o = {}) {
  const { limites = null, peso = 0, maiorPior = true, criterio = "", quadro = null, faixa = null, painel = true,
    texto = null, extra = null, status = null } = o;
  let st;
  if (status !== null) st = status;
  else if (limites !== null) st = classificar(valor, limites[0], limites[1], maiorPior);
  else if (faixa !== null) st = classificarFaixa(valor, faixa[0], faixa[1], faixa[2]);
  else st = (valor !== null && valor !== undefined && np.fin(valor)) ? "info" : "sem_dado";
  const c = { id: cid, nome, valor: np.num(valor), unid, status: st, peso: st !== "info" ? peso : 0, criterio, painel };
  if (quadro !== null && quadro !== undefined) c.quadro = Math.trunc(quadro);
  if (texto !== null) c.texto = texto;
  if (extra && Object.keys(extra).length) c.extra = extra;
  return c;
}
export function piores(checks) {
  return checks.filter(c => c.status === "alterado" || c.status === "atencao")
    .map((c, i) => [c, i]).sort((a, b) => (ORDEM[a[0].status] - ORDEM[b[0].status]) || (b[0].peso - a[0].peso) || (a[1] - b[1])).map(x => x[0]);
}
export function dica(c, dicas, padrao = null) {
  const modelo = dicas[c.id];
  if (!modelo) return padrao || c.nome;
  try {
    const v = c.valor !== null && c.valor !== undefined ? c.valor : 0;
    return np.virgula(np.formatar(modelo, { v, abs: Math.abs(v), u: c.unid || "", ...(c.extra || {}) }));
  } catch (e) { return np.virgula(modelo); }
}
export function montar_rep(n, lado, ini, pico, fim, checks, dicas, { quadro = null, padrao = "Dentro do esperado.", ...extra } = {}) {
  const ps = piores(checks);
  const qk = ps.length ? Math.trunc(ps[0].quadro !== undefined ? ps[0].quadro : (quadro !== null ? quadro : pico))
    : Math.trunc(quadro !== null ? quadro : pico);
  const r = { n, lado, ini: Math.trunc(ini), fundo: Math.trunc(pico), fim: Math.trunc(fim), quadro_chave: qk,
    nota: nota(checks), checks, dica: ps.length ? dica(ps[0], dicas) : padrao };
  Object.assign(r, extra);
  return r;
}
function chaveSort(arr, f) { return arr.map((x, i) => [x, i]).sort((a, b) => { const ka = f(a[0]), kb = f(b[0]); for (let k = 0; k < ka.length; k++) if (ka[k] !== kb[k]) return ka[k] < kb[k] ? -1 : 1; return a[1] - b[1]; }).map(x => x[0]); }
export { chaveSort };
export function maxPor(arr, f) {   // max() do Python: o primeiro maior
  let best = null, bk = null;
  for (const x of arr) { const k = f(x); if (best === null || cmpChave(k, bk) > 0) { best = x; bk = k; } }
  return best;
}
function cmpChave(a, b) { if (!Array.isArray(a)) return a > b ? 1 : (a < b ? -1 : 0); for (let i = 0; i < a.length; i++) { if (a[i] > b[i]) return 1; if (a[i] < b[i]) return -1; } return 0; }

export function resumo_lados(reps, dicas, rotulos = null, confiavel = null) {
  const grupos = {}, ordemG = [];
  for (const r of reps) { const l = r.lado || "G"; if (!grupos[l]) { grupos[l] = []; ordemG.push(l); } grupos[l].push(r); }
  const lados = {};
  for (const l of ordemG) {
    const rs = grupos[l];
    const notas = rs.filter(r => r.nota !== null && r.nota !== undefined).map(r => r.nota);
    const metr = {}, nomes = {}, unids = {}, cont = {}, ordM = [], ordC = [];
    for (const r of rs) for (const c of r.checks) {
      nomes[c.id] = c.nome; unids[c.id] = c.unid;
      if (c.valor !== null && c.valor !== undefined) { if (!metr[c.id]) { metr[c.id] = []; ordM.push(c.id); } metr[c.id].push(c.valor); }
      if (c.status === "alterado" || c.status === "atencao") { if (!cont[c.id]) { cont[c.id] = []; ordC.push(c.id); } cont[c.id].push(c); }
    }
    const achados = chaveSort(ordC.map(k => [k, cont[k]]), kv => [-kv[1].filter(c => c.status === "alterado").length, -kv[1].length]);
    let dp = "Dentro do esperado nos critérios avaliados.";
    if (achados.length) {
      const cs = achados[0][1];
      dp = dica(maxPor(cs, c => Math.abs(c.valor || 0)), dicas) + ` (${cs.length} de ${rs.length})`;
    }
    const rot = (rotulos || {})[l] || NOME_LADO[l] || "geral";
    const metricas = {};
    for (const k of ordM) {
      const v = Float64Array.from(metr[k]);
      metricas[k] = { media: np.num(np.media(v)), dp: np.num(np.dp(v)), max: np.num(Math.max(...v)), min: np.num(Math.min(...v)), nome: nomes[k], unid: unids[k] };
    }
    lados[l] = { perna: rot, repeticoes: rs.length, nota: notas.length ? np.round(np.media(Float64Array.from(notas)), 0) : null,
      confiavel: confiavel === null ? true : l === confiavel, metricas,
      achados: achados.map(([k, v]) => ({ id: k, nome: nomes[k], reps: v.length, alterado: v.filter(c => c.status === "alterado").length })),
      dica_principal: dp };
  }
  const base = reps.filter(r => r.nota !== null && r.nota !== undefined && (confiavel === null || r.lado === confiavel)).map(r => r.nota);
  return { nota: base.length ? np.round(np.media(Float64Array.from(base)), 0) : null, lados };
}

export function lsi(acometido, saudavel, tempo = false) {
  if (!acometido || !saudavel) return null;
  return np.num(100.0 * (tempo ? saudavel / acometido : acometido / saudavel));
}
export function simetria_lados(resumo, ids) {
  const L = resumo.lados || {};
  if (!L.D || !L.E) return {};
  const out = {};
  for (const cid of ids) {
    const a = (L.D.metricas[cid] || {}).media, b = (L.E.metricas[cid] || {}).media;
    if (a === null || a === undefined || b === null || b === undefined) continue;
    const maior = Math.max(Math.abs(a), Math.abs(b)), menor = Math.min(Math.abs(a), Math.abs(b));
    out[cid] = { direita: a, esquerda: b, diferenca: np.num(Math.abs(a - b)), indice: maior ? np.num(100.0 * menor / maior) : null };
  }
  return out;
}

// ciclos e janelas ------------------------------------------------------------------
export function periodo(sinal, fps, tmin = 0.5, tmax = 2.2, padrao = 1.0) {
  let s = Float64Array.from(Array.from(sinal).filter(np.fin));
  if (s.length < fps * 1.5) return padrao;
  const m = np.media(s); s = np.menosEsc(s, m);
  const ac = np.autocorr(s); const a0 = ac[0] + 1e-9;
  for (let i = 0; i < ac.length; i++) ac[i] /= a0;
  const a = Math.trunc(tmin * fps), b = Math.min(ac.length - 1, Math.trunc(tmax * fps));
  if (b <= a) return padrao;
  return (a + np.nanargmax(ac.subarray(a, b))) / fps;
}
export function janela_pico(y, p, frac = 0.3, maxQuadros = null) {
  const n = y.length, m = maxQuadros || n;
  const viz = y.subarray(Math.max(0, p - 2 * m), Math.min(n, p + 2 * m + 1));
  const amp = np.algumFinito(viz) ? y[p] - np.nanmin(viz) : 0;
  const lim = y[p] - frac * amp;
  let a = p; while (a - 1 >= 0 && p - (a - 1) <= m && np.fin(y[a - 1]) && y[a - 1] >= lim) a--;
  let b = p; while (b + 1 < n && (b + 1) - p <= m && np.fin(y[b + 1]) && y[b + 1] >= lim) b++;
  return [a, b];
}

export function f(v, casas = 1) {   // número com vírgula para textos
  if (v === null || v === undefined || !np.fin(v)) return "—";
  let t = np.fixoPy(v, Math.trunc(casas));
  if (casas) t = t.replace(/0+$/, "").replace(/\.$/, "");
  if (/^-[0.]+$/.test(t)) t = t.slice(1);   // -0,0 -> 0
  return t.replace(".", ",");
}
export function medida(nome, valor, unid = "", ref = "", status = "info", texto = null, cod = null) {
  const m = { nome, valor: (typeof valor === "number" && valor !== null) ? np.num(valor, 2) : null, unid, ref, status };
  if (cod) m.id = cod;
  if (texto !== null) m.texto = texto;
  return m;
}

// saltos e pousos ---------------------------------------------------------------------
export const chao_comum = (P, pct = 95) => Math.max(nivel_solo(ponto_baixo(P, "E"), pct), nivel_solo(ponto_baixo(P, "D"), pct));
export function mascara_chao(P, lado, tolFrac = 0.03, pct = 95, chao = null) {
  const y = ponto_baixo(P, lado);
  const c = chao === null ? nivel_solo(y, pct) : chao;
  const tol = tolFrac * perna_px(P);
  return fecharBuracos(Array.from(y, v => v > c - tol));
}
export function fases_voo(noAr, fps, tmin = 0.08, tmax = 1.2) {
  const out = [];
  for (const [a, b] of intervalos(noAr, 2)) {
    const dur = (b - a + 1) / fps;
    if (a > 0 && b < noAr.length - 1 && tmin <= dur && dur <= tmax) out.push([a, b + 1]);
  }
  return out;
}
export const altura_voo = tv => 100.0 * G * tv ** 2 / 8.0;

export function pouso_sagital(P, lado, t1, d, janelaS = 0.5) {
  const jan = janela(t1, t1 + Math.trunc(janelaS * P.fps), P.n);
  const J = joelho_sagital(P, lado, d), T = tronco_sagital(P, d), C = coxa_sagital(P, lado, d);
  const jic = J[t1], jpk = maxv(J, jan), ipk = argmaxv(J, jan);
  return { joelho_contato: jic, joelho_pico: jpk, quadro_pico: ipk,
    joelho_excursao: np.fin(jpk) && np.fin(jic) ? jpk - jic : NaN,
    tronco_contato: T[t1], tronco_pico: maxv(T, jan), quadril_pico: maxv(C, jan),
    tornozelo_contato: tornozelo_sagital(P, lado, d)[t1] };
}
export function pouso_frontal(P, lado, t1, janelaS = 0.35, unipodal = true) {
  const jan = janela(t1, t1 + Math.trunc(janelaS * P.fps), P.n);
  const v = fppa(P, lado);
  const out = { valgo: maxv(v, jan), quadro_valgo: argmaxv(v, jan) };
  if (unipodal) {
    const ob = queda_pelve(P, lado);
    const base = t1 > 0.5 * P.fps ? np.nanmediana(ob.subarray(Math.max(0, t1 - Math.trunc(1.5 * P.fps)), Math.max(1, t1 - Math.trunc(0.4 * P.fps)))) : np.nanmediana(ob);
    const tl = tronco_lateral(P, lado), tb = np.nanmediana(tl);
    const bs = np.fin(base) ? base : 0;
    out.pelve = maxv(np.menosEsc(ob, bs), jan);
    out.tronco_lateral = maxv(np.menosEsc(tl, tb), jan);
  }
  return out;
}
export function tempo_estabilizar(P, t1, limiteFrac = 0.15, sustentarS = 0.5, maxS = 4.0) {
  const pel = P.meio(23, 24);
  const gx = np.gradiente(pel.x), gy = np.gradiente(pel.y);
  const v = np.mapa(P.n, i => Math.hypot(gx[i], gy[i]) * P.fps);
  const lim = limiteFrac * perna_px(P);
  const sus = Math.max(2, Math.trunc(sustentarS * P.fps));
  const fim = Math.min(P.n, t1 + Math.trunc(maxS * P.fps));
  for (let k = t1; k < fim - sus; k++) {
    let ok = true; for (let q = k; q < k + sus; q++) if (!(v[q] < lim)) { ok = false; break; }
    if (ok) return (k - t1) / P.fps;
  }
  return null;
}
export function refinar_voo(y, chao, a, b) {
  const n = y.length;
  const cruza = (i0, i1, lim) => {
    const xs = [], ys = [];
    for (let i = i0; i <= i1; i++) { const v = y[i]; if (i >= 0 && i < n && np.fin(v)) { xs.push(i); ys.push(v); } }
    if (xs.length < 2) return null;
    const [s, c] = np.polyfit1(xs, ys);
    if (Math.abs(s) < 1e-6) return null;
    const t = (chao - c) / s;
    return lim[0] <= t && t <= lim[1] ? t : null;
  };
  const ta = b - a >= 3 ? cruza(a, Math.min(a + 2, b - 1), [a - 4.0, a + 0.5]) : null;
  const tb = (b - a >= 3 && b - 1 < n) ? cruza(Math.max(a + 1, b - 3), b - 1, [b - 1.0, b + 4.0]) : null;
  return [ta !== null ? ta : a - 0.5, tb !== null ? tb : b - 0.5];
}
