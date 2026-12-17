// Punho e dedos: ângulos da mão a partir dos 21 pontos do modelo da mão (MediaPipe Hand Landmarker).
// Cada quadro traz os pontos na imagem (x, y em pixels, com y para baixo), os pontos "no mundo" (x, y, z em
// metros, com a origem no meio da mão e os eixos da câmera: x para a direita, y para baixo, z para longe da
// câmera) e o lado da mão como ela aparece na imagem (direita ou esquerda).
// Dedos: flexão (+) e extensão (−) da MCF, da IFP e da IFD dos quatro dedos e da MCF e da IF do polegar, e o
// movimento ativo total (TAM) de cada dedo. Quando o plano em que a articulação dobra está de frente para a
// câmera (os dedos vistos de lado), vale o ângulo na imagem, o mais fiel; quando o dedo dobra na direção da
// câmera, vale o ângulo 3D estimado pelo modelo, marcado como estimado.
// Punho: flexão (+) e extensão (−), desvio radial (+) e ulnar (−), a partir da posição neutra (o começo do vídeo,
// o "Zerar" da câmera ao vivo ou o quadro escolhido), com o antebraço parado e apoiado. O modelo da mão não vê o
// antebraço: o zero é a posição em que o punho estava no começo.
// Nada aqui depende do navegador.
import * as np from "./np.js";
import { interpLacunas, suavizar } from "./pose.js";

const G = 180 / Math.PI;
const fin = Number.isFinite;

// ------------------------------------------------------------------ a mão
export const N_MAO = 21;
export const CONEXOES_MAO = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12],
  [13, 14], [14, 15], [15, 16], [0, 17], [17, 18], [18, 19], [19, 20], [5, 9], [9, 13], [13, 17]];
// TAM de referência: dedos 260° (ASSH: MCF 85 + IFP 110 + IFD 65); polegar, a soma das referências da AAOS (MCF 50 + IF 80)
export const DEDOS = [
  { id: "polegar", nome: "Polegar", pts: [1, 2, 3, 4], tam: 130 },
  { id: "indicador", nome: "Indicador", pts: [5, 6, 7, 8], tam: 260 },
  { id: "medio", nome: "Médio", pts: [9, 10, 11, 12], tam: 260 },
  { id: "anelar", nome: "Anelar", pts: [13, 14, 15, 16], tam: 260 },
  { id: "minimo", nome: "Mínimo", pts: [17, 18, 19, 20], tam: 260 },
];
export const DEDO = Object.fromEntries(DEDOS.map(d => [d.id, d]));
export const SIGLA = { MCF: "metacarpofalângica", IFP: "interfalângica proximal", IFD: "interfalângica distal", IF: "interfalângica" };
// cada articulação: os três pontos (o do meio é o vértice) e a referência de adultos (AAOS, em Norkin e White)
const J = (dedo, sigla, pts, flex, ext) => ({ id: `${dedo}_${sigla.toLowerCase()}`, dedo, sigla, pts, ref: { flex, ext } });
export const JUNTAS = [
  J("polegar", "MCF", [1, 2, 3], 50, 0), J("polegar", "IF", [2, 3, 4], 80, 20),
  ...["indicador", "medio", "anelar", "minimo"].flatMap(d => {
    const [m, p, i, t] = DEDO[d].pts;
    return [J(d, "MCF", [0, m, p], 90, 45), J(d, "IFP", [m, p, i], 100, 0), J(d, "IFD", [p, i, t], 90, 0)];
  }),
];
export const JUNTA = Object.fromEntries(JUNTAS.map(j => [j.id, j]));
export const juntasDo = dedo => JUNTAS.filter(j => j.dedo === dedo);
// "MCF do indicador", "IF do polegar"
export const nomeJunta = j => `${j.sigla} do ${DEDO[j.dedo].nome.toLowerCase()}`;
// punho: as duas medidas, no formato dos movimentos da avaliação livre (frase, sentido e referência)
export const PUNHO = {
  flex: { id: "punho_fe", nome: "Punho", pos: "flexão", neg: "extensão", ref: { pos: 80, neg: 70 } },
  dev: { id: "punho_desvio", nome: "Punho", pos: "desvio radial", neg: "desvio ulnar", ref: { pos: 20, neg: 30 } },
};
// o que cada movimento do catálogo mede
export const MEDIDA_MAO = {
  punho_flexao: { tipo: "punho", eixo: "flex", sentido: 1 },
  punho_extensao: { tipo: "punho", eixo: "flex", sentido: -1 },
  punho_desvio_radial: { tipo: "punho", eixo: "dev", sentido: 1 },
  punho_desvio_ulnar: { tipo: "punho", eixo: "dev", sentido: -1 },
  mao_fechar: { tipo: "dedos" },
  polegar_flexao: { tipo: "polegar" },
};
export const REF_MAO = [
  "American Academy of Orthopaedic Surgeons. Joint motion: method of measuring and recording. Chicago: AAOS; 1965. Valores em: Norkin CC, White DJ. Measurement of joint motion: a guide to goniometry. 5th ed. Philadelphia: F.A. Davis; 2016.",
  "American Society for Surgery of the Hand. The hand: examination and diagnosis. 3rd ed. New York: Churchill Livingstone; 1990 (movimento ativo total, TAM).",
  "Létourneau SG, Jin H, Peters E, Grewal R, Ross D, Symonette C. Augmented reality-based finger joint range of motion measurement: assessment of reliability and concurrent validity. J Hand Surg Am. 2025;50(8):966-978. doi:10.1016/j.jhsa.2024.10.006.",
];
export const NOME_MAO = { D: "direita", E: "esquerda" };

// ------------------------------------------------------------------ vetores
const v3 = (w, i) => [w[3 * i], w[3 * i + 1], w[3 * i + 2]];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norma3 = a => Math.hypot(a[0], a[1], a[2]);
const esc3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const unid3 = a => { const n = norma3(a); return n > 1e-9 && fin(n) ? esc3(a, 1 / n) : null; };
const semEixo = (a, e) => sub3(a, esc3(e, dot3(a, e)));
const giro2 = (a, b) => Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) * G;
// ângulo de a para b em torno do eixo k (os dois no plano de normal k), em graus
const giroEm = (a, b, k) => (a && b ? Math.atan2(dot3(cruz3(a, b), k), dot3(a, b)) * G : NaN);
// direção 3D, no plano de normal k, cuja imagem tem a direção d (projeção ortográfica): o osso da imagem "posto de
// volta" no plano em que a articulação dobra. Corrige o encurtamento de quando o plano não está de frente
const noPlano = (d, k) => (d && Math.abs(k[2]) > 1e-3 && Math.hypot(d[0], d[1]) > 0 ? [d[0], d[1], -(d[0] * k[0] + d[1] * k[1]) / k[2]] : null);
const d2 = (p, a, b) => [p[2 * b] - p[2 * a], p[2 * b + 1] - p[2 * a + 1]];
// peso da medida da imagem: 0 com o plano do movimento de perfil para a câmera (q < 0,3), 1 com ele virado para a
// câmera (q > 0,65); no meio, mistura com a medida 3D do modelo. q: |componente do eixo do movimento na direção da câmera|
const pesoImagem = q => { const x = Math.max(0, Math.min(1, (q - 0.3) / 0.35)); return x * x * (3 - 2 * x); };
const mistura = (a2, a3, q) => { const w = pesoImagem(q); return fin(a2) && fin(a3) ? w * a2 + (1 - w) * a3 : (fin(a3) ? a3 : (w > 0.5 ? a2 : NaN)); };
export const Q_CONFIAVEL = 0.45;

// eixos da palma: u (para os dedos), r (para o polegar, o lado radial), v (para a palma, o lado volar) e k, o eixo da
// flexão (u girando em torno de k vai para a palma). chir: +1 mão direita, −1 esquerda, como aparece na imagem.
export function palma(w, chir) {
  if (!w || !fin(w[0])) return null;
  const c = [0, 1, 2].map(k => (w[15 + k] + w[27 + k] + w[39 + k] + w[51 + k]) / 4);   // meio das 4 MCF (5, 9, 13, 17)
  const u = unid3(sub3(c, v3(w, 0)));
  if (!u) return null;
  const r = unid3(semEixo(sub3(v3(w, 5), v3(w, 17)), u));
  if (!r) return null;
  const v = chir > 0 ? cruz3(r, u) : cruz3(u, r);
  return { u, r, v, k: cruz3(u, v) };
}
// eixo da mão na imagem (do punho ao meio das MCF), unitário
export function eixoImagem(p) {
  if (!p || !fin(p[0])) return null;
  const cx = (p[10] + p[18] + p[26] + p[34]) / 4 - p[0], cy = (p[11] + p[19] + p[27] + p[35]) / 4 - p[1];
  const n = Math.hypot(cx, cy);
  return n > 1e-6 ? [cx / n, cy / n] : null;
}

// ângulo de uma articulação num quadro: {v (o valor), q (0 a 1: o quanto o plano do movimento está virado para a
// câmera), a2 (da imagem, posto no plano), a3 (3D do modelo)}
function anguloJunta(p, w, j, F) {
  const [a, b, c] = j.pts;
  const A = v3(w, a), B = v3(w, b), C = v3(w, c);
  const b1 = sub3(B, A), b2 = sub3(C, B);
  // polegar: dobra em direção à base do dedo mínimo (o fim da oposição); dedos: o eixo da flexão da palma
  const eixo = j.dedo === "polegar" ? unid3(cruz3(b1, sub3(v3(w, 17), B))) : F.k;
  if (!eixo || !(norma3(b1) > 0) || !(norma3(b2) > 0)) return { v: NaN, q: 0, a2: NaN, a3: NaN };
  let a3;
  const mcfDedo = j.sigla === "MCF" && j.dedo !== "polegar";
  if (mcfDedo) {   // a MCF também abre e fecha os dedos (abdução): só a flexão conta, a partir do eixo da palma
    a3 = giroEm(F.u, semEixo(b2, eixo), eixo);
  } else {
    const x = cruz3(b1, b2), mag = Math.atan2(norma3(x), dot3(b1, b2)) * G;
    a3 = dot3(x, eixo) >= 0 ? mag : -mag;
  }
  const q = Math.abs(eixo[2]);
  const p2 = noPlano(d2(p, b, c), eixo);
  const a2 = giroEm(mcfDedo ? F.u : noPlano(d2(p, a, b), eixo), p2, eixo);
  return { v: mistura(a2, a3, q), q, a2, a3 };
}

// todas as articulações dos dedos num quadro; p: 42 números (x, y em pixels); w: 63 (x, y, z em metros)
export function medirQuadroMao(p, w, chir) {
  if (!p || !w || !fin(p[0]) || !fin(w[0])) return null;
  const F = palma(w, chir);
  if (!F) return null;
  const juntas = {};
  for (const j of JUNTAS) juntas[j.id] = anguloJunta(p, w, j, F);
  return { F, juntas, eixo: eixoImagem(p) };
}

// posição neutra do punho a partir de um ou mais quadros já medidos: média dos eixos da palma e do eixo na imagem
export function neutroDe(quadros) {
  const ok = quadros.filter(m => m?.F && m.eixo);
  if (!ok.length) return null;
  const soma = (f) => ok.reduce((s, m) => [s[0] + f(m)[0], s[1] + f(m)[1], s[2] + (f(m)[2] || 0)], [0, 0, 0]);
  const u = unid3(soma(m => m.F.u));
  if (!u) return null;
  const r = unid3(semEixo(soma(m => m.F.r), u));
  const vS = soma(m => m.F.v);
  if (!r) return null;
  const v = dot3(vS, cruz3(r, u)) >= 0 ? cruz3(r, u) : cruz3(u, r);
  const a = soma(m => [...m.eixo, 0]), na = Math.hypot(a[0], a[1]);
  return { u, r, v, a: na > 0 ? [a[0] / na, a[1] / na] : null };
}
// punho num quadro em relação à posição neutra: {flex (+ flexão, − extensão), dev (+ radial, − ulnar), qf, qd}
// (q: o quanto o plano de cada movimento está virado para a câmera; perto de 0, o movimento é para a frente ou para
// trás e a medida depende da profundidade estimada pelo modelo). O eixo da mão é o da imagem (preciso no plano da
// foto) com a inclinação em profundidade do modelo 3D; a posição neutra é girada em torno do eixo da câmera para o eixo
// dela coincidir com o da imagem. Assim um movimento no plano da foto é medido como na imagem, qualquer que seja a vista
export function punhoQuadro(m, N) {
  if (!m?.F || !N) return { flex: NaN, dev: NaN, qf: 0, qd: 0 };
  const u = hibrido(m.F.u, m.eixo);
  let { u: u0, r: r0, v: v0 } = N;
  if (N.a && Math.hypot(u0[0], u0[1]) > 1e-6) {
    const th = Math.atan2(u0[0] * N.a[1] - u0[1] * N.a[0], u0[0] * N.a[0] + u0[1] * N.a[1]), c = Math.cos(th), s = Math.sin(th);
    const gz = a => [a[0] * c - a[1] * s, a[0] * s + a[1] * c, a[2]];
    u0 = gz(u0); r0 = gz(r0); v0 = gz(v0);
  }
  const flex = Math.atan2(dot3(u, v0), dot3(u, u0)) * G, dev = Math.atan2(dot3(u, r0), dot3(u, u0)) * G;
  return { flex, dev, qf: Math.abs(cruz3(N.u, N.v)[2]), qd: Math.abs(cruz3(N.u, N.r)[2]) };
}
// direção 3D com a direção da imagem a (unitária, 2D) e a componente em profundidade de u
function hibrido(u, a) {
  if (!a) return u;
  const s = Math.sqrt(Math.max(0, 1 - u[2] * u[2]));
  return [a[0] * s, a[1] * s, u[2]];
}

// ------------------------------------------------------------------ qual mão seguir e de que lado ela é
// res: o que o modelo devolve num quadro ({landmarks, worldLandmarks, handedness}); w, h: tamanho da imagem.
// No primeiro quadro, a mão do lado escolhido (ou a maior); depois, a mais perto da anterior.
export class SeletorMao {
  constructor(w, h, lado = null) { this.w = w; this.h = h; this.lado = lado === "D" || lado === "E" ? lado : null; this.ant = null; }
  escolher(res) {
    const L = res?.landmarks || [];
    if (!L.length) return null;
    let melhor = null, chave = Infinity;
    for (let k = 0; k < L.length; k++) {
      const lm = L[k], wl = res.worldLandmarks?.[k];
      if (!lm || lm.length < N_MAO || !wl || wl.length < N_MAO) continue;
      const cat = res.handedness?.[k]?.[0] || null;
      const rot = cat?.categoryName === "Right" ? 1 : (cat?.categoryName === "Left" ? -1 : 0);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const q of lm) { const x = q.x * this.w, y = q.y * this.h; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const tam = Math.max(1, Math.hypot(x1 - x0, y1 - y0)), c = [(x0 + x1) / 2, (y0 + y1) / 2];
      let v = this.ant ? Math.hypot(c[0] - this.ant[0], c[1] - this.ant[1]) / tam : -tam / Math.hypot(this.w, this.h);
      if (this.lado && rot && rot !== (this.lado === "D" ? 1 : -1)) v += this.ant ? 0.6 : 10;   // prefere a mão do lado escolhido
      if (v < chave) { chave = v; melhor = { lm, wl, rot, sc: cat?.score ?? 0.5, c }; }
    }
    if (!melhor) return null;
    this.ant = melhor.c;
    const xy = new Float64Array(2 * N_MAO), w3 = new Float64Array(3 * N_MAO);
    for (let i = 0; i < N_MAO; i++) {
      xy[2 * i] = melhor.lm[i].x * this.w; xy[2 * i + 1] = melhor.lm[i].y * this.h;
      w3[3 * i] = melhor.wl[i].x; w3[3 * i + 1] = melhor.wl[i].y; w3[3 * i + 2] = melhor.wl[i].z;
    }
    return { xy, wl: w3, rot: melhor.rot, sc: melhor.sc };
  }
}
// lado da mão no vídeo: voto dos quadros pesado pela confiança. {chir: +1 direita | −1 esquerda, conf: 0 a 1}
export function ladoDaMao(rot, sc, n = rot.length) {
  let s = 0, t = 0;
  for (let i = 0; i < n; i++) if (rot[i]) { const c = fin(sc[i]) ? sc[i] : 0.5; s += rot[i] * c; t += c; }
  return { chir: s >= 0 ? 1 : -1, conf: t > 0 ? Math.abs(s) / t : 0 };
}

// ------------------------------------------------------------------ guardar os pontos (replay)
// imagem em décimos de pixel e mundo em décimos de milímetro, em Int16; ausente = -32768
export function compactarMao(a, k) {
  const out = new Int16Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = fin(a[i]) ? Math.max(-32767, Math.min(32767, Math.round(a[i] * k))) : -32768;
  return out;
}
export function descompactarMao(c, k) {
  const out = new Float64Array(c.length);
  for (let i = 0; i < c.length; i++) out[i] = c[i] === -32768 ? NaN : c[i] / k;
  return out;
}
export const K_XY = 10, K_W = 10000;
// pontos de um quadro guardado: {xy (42), wl (63)} ou null
export function quadroMao(R, i) {
  if (!R?.xy || i < 0 || i >= R.n || R.xy[i * 42] === -32768) return null;
  const xy = new Float64Array(42), wl = new Float64Array(63);
  for (let k = 0; k < 42; k++) xy[k] = R.xy[i * 42 + k] === -32768 ? NaN : R.xy[i * 42 + k] / K_XY;
  for (let k = 0; k < 63; k++) wl[k] = R.wl[i * 63 + k] === -32768 ? NaN : R.wl[i * 63 + k] / K_W;
  return { xy, wl };
}

// ------------------------------------------------------------------ séries de um vídeo inteiro
// a primeira janela de 0,4 s, nos primeiros 3 s, em que a mão fica parada (o eixo varia menos de 4°); sem ela, o
// primeiro quadro com a mão. Devolve {i, n} (o começo e o tamanho da janela)
export function acharNeutro(ms, fps) {
  const L = Math.max(3, Math.round(fps * 0.4)), lim = Math.min(ms.length, Math.round(fps * 3));
  const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot3(a, b)))) * G;
  for (let i = 0; i + L <= lim; i++) {
    if (!ms[i]?.F || !ms[i].eixo) continue;
    let ok = true;
    for (let t = i + 1; t < i + L && ok; t++) {
      const m = ms[t];
      if (!m?.F || !m.eixo || ang(m.F.u, ms[i].F.u) > 4 || Math.abs(giro2(ms[i].eixo, m.eixo)) > 4) ok = false;
    }
    if (ok) return { i, n: L };
  }
  const p = ms.findIndex(m => m?.F && m.eixo);
  return p < 0 ? null : { i: p, n: 1 };
}

// valores de cada articulação e do punho em todos os quadros (pontos já limpos)
export function seriesMao(xy, wl, n, chir, neutro = null, fps = 30) {
  const ms = new Array(n);
  for (let t = 0; t < n; t++) ms[t] = medirQuadroMao(xy.subarray(t * 42, t * 42 + 42), wl.subarray(t * 63, t * 63 + 63), chir);
  const J = {}, Q = {};
  for (const j of JUNTAS) { J[j.id] = np.full(n); Q[j.id] = np.full(n); }
  for (let t = 0; t < n; t++) {
    const m = ms[t];
    if (!m) continue;
    for (const j of JUNTAS) { const a = m.juntas[j.id]; J[j.id][t] = a.v; Q[j.id][t] = a.q; }
  }
  const nz = neutro && neutro.i >= 0 && neutro.i < n ? { i: neutro.i, n: neutro.n || 1 } : acharNeutro(ms, fps);
  const N = nz ? neutroDe(ms.slice(nz.i, nz.i + nz.n)) : null;
  const flex = np.full(n), dev = np.full(n), qf = np.full(n), qd = np.full(n);
  for (let t = 0; t < n; t++) {
    const r = punhoQuadro(ms[t], N);
    flex[t] = r.flex; dev[t] = r.dev; qf[t] = r.qf; qd[t] = r.qd;
  }
  return { J, Q, punho: { flex, dev, qf, qd }, neutro: nz ? { i: nz.i, n: nz.n } : null, N };
}

// mediana de 3 que ignora os quadros sem mão (tira picos soltos de um quadro)
function med3(s) {
  const n = s.length, o = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (!fin(s[i])) { o[i] = NaN; continue; }
    const v = [s[i - 1], s[i], s[i + 1]].filter(fin).sort((a, b) => a - b);
    o[i] = v.length === 3 ? v[1] : s[i];
  }
  return o;
}
// resumo de uma série: máximo e mínimo (sem picos soltos de um quadro), quando e a qualidade da vista neles
function resumo(s, q, fps) {
  const m = med3(s);
  const n = s.length, val = np.contaFinitos(m) / Math.max(1, n);
  // os extremos não contam os primeiros e os últimos 0,1 s (o filtro fica menos confiável nas bordas)
  const b = Math.min(Math.round(fps * 0.1), Math.floor(n / 10));
  const mi = b > 0 ? np.mapa(n, i => (i < b || i >= n - b ? NaN : m[i])) : m;
  const iMx = np.nanargmax(np.contaFinitos(mi) ? mi : m), iMn = np.nanargmin(np.contaFinitos(mi) ? mi : m);
  if (iMx < 0) return { max: null, min: null, i_max: null, i_min: null, amplitude: null, validos: 0, q: null, q_max: null, q_min: null };
  const r1 = v => Math.round(v * 10) / 10, r2 = v => (fin(v) ? Math.round(v * 100) / 100 : null);
  // a qualidade da vista perto do extremo (mediana de ±0,15 s)
  const perto = i => { const h = Math.max(1, Math.round(fps * 0.15)), a = []; for (let t = Math.max(0, i - h); t <= Math.min(n - 1, i + h); t++) if (fin(q[t])) a.push(q[t]); return a.length ? np.mediana(Float64Array.from(a)) : NaN; };
  return { max: r1(m[iMx]), min: r1(m[iMn]), i_max: iMx, i_min: iMn, t_max: r2(iMx / fps), t_min: r2(iMn / fps), amplitude: r1(m[iMx] - m[iMn]), validos: r2(val),
    q: r2(np.nanmediana(q)), q_max: r2(perto(iMx)), q_min: r2(perto(iMn)) };
}
// repetições: picos com proeminência de pelo menos 30% da amplitude (e 10°)
function contarPicos(s, fps, sentido) {
  const x = np.mapa(s.length, i => (fin(s[i]) ? s[i] * sentido : NaN));
  const lo = np.nanmin(x), hi = np.nanmax(x);
  if (!fin(lo) || hi - lo < 10) return { reps: hi - lo >= 10 ? 1 : 0, picos: [] };
  const cheio = np.mapa(x.length, i => (fin(x[i]) ? x[i] : lo));
  const picos = np.findPeaks(cheio, { prominence: Math.max(10, 0.3 * (hi - lo)), distance: Math.max(1, Math.round(fps * 0.35)) });
  return { reps: Math.max(1, picos.length), picos };
}

// ------------------------------------------------------------------ análise de um vídeo inteiro
export class ErroMao extends Error {}
// dados: {n, fps, w, h, xy (n*42, NaN = sem mão), wl (n*63), rot (n: +1 direita, −1 esquerda, 0), sc (n), info}
// op: {alvo, lado ("D" | "E": a mão escolhida), movimento (nome), neutro (quadro do zero do punho)}
export function analisarMao(dados, op = {}) {
  const { n, fps } = dados;
  let achados = 0;
  for (let t = 0; t < n; t++) if (fin(dados.xy[t * 42])) achados++;
  const cobertura = achados / Math.max(1, n);
  if (cobertura < 0.3) throw new ErroMao(`a mão só foi encontrada em ${Math.round(100 * cobertura)}% dos quadros. Filme a mão inteira na imagem, com boa luz, perto da câmera e com a câmera parada.`);
  // pontos limpos: lacunas curtas preenchidas e passa-baixa (6 Hz na imagem, 5 Hz no 3D, que treme mais)
  const ml = Math.trunc(fps * 0.3);
  const xy = suavizar(interpLacunas(Float64Array.from(dados.xy), n, 42, ml), n, 42, fps, 6.0);
  const wl = suavizar(interpLacunas(Float64Array.from(dados.wl), n, 63, ml), n, 63, fps, 5.0);
  const base = { n, fps, w: dados.w, h: dados.h, cobertura: Math.round(cobertura * 1000) / 1000, lado_modelo: ladoDaMao(dados.rot, dados.sc, n) };
  const xyC = compactarMao(xy, K_XY), wlC = compactarMao(wl, K_W);
  return { ...medirMao(xyC, wlC, base, op), xyC, wlC };
}

// mede (ou mede de novo, com outro zero do punho, outra mão ou outro movimento) a partir dos pontos guardados
export function medirMao(xyC, wlC, base, op = {}) {
  const { n, fps } = base;
  const xy = descompactarMao(xyC, K_XY), wl = descompactarMao(wlC, K_W);
  const lm = base.lado_modelo || { chir: 1, conf: 0 };
  let chir = lm.chir;
  const neutroEsc = Number.isInteger(op.neutro) ? { i: op.neutro, n: 1 } : null;
  let S = seriesMao(xy, wl, n, chir, neutroEsc, fps);
  // conferência anatômica do lado: a IFP não estende mais que uns 30°. Se, com o lado do modelo, os dedos
  // "estendem" muito mais do que flexionam, o lado está trocado (rótulo errado ou vídeo espelhado)
  const contar = Sx => {
    let neg = 0, pos = 0;
    for (const d of ["indicador", "medio", "anelar", "minimo"]) for (const v of Sx.J[`${d}_ifp`]) { if (v < -35) neg++; else if (v > 35) pos++; }
    return { neg, pos };
  };
  const c0 = contar(S);
  let trocado = false;
  if (c0.neg > 0.05 * n * 4 && c0.neg > 3 * c0.pos) {
    chir = -chir; trocado = true;
    S = seriesMao(xy, wl, n, chir, neutroEsc, fps);
  }
  const medida = MEDIDA_MAO[op.alvo] || null;
  // a mão: a escolhida ou a que o modelo viu (como aparece na imagem; num vídeo espelhado, é a outra)
  const ladoVisto = chir > 0 ? "D" : "E";
  const lado = op.lado === "D" || op.lado === "E" ? op.lado : ladoVisto;
  const juntas = JUNTAS.map(j => {
    const r = resumo(S.J[j.id], S.Q[j.id], fps);
    const motivos = [];
    const qx = Math.min(r.q_max ?? 0, r.q_min ?? 0);
    if (r.max !== null && qx < Q_CONFIAVEL) motivos.push("estimado: o dedo dobrou na direção da câmera");
    if (r.validos !== null && r.validos < 0.6) motivos.push("medido em pouco tempo do vídeo");
    return { id: j.id, dedo: j.dedo, sigla: j.sigla, ...r, ref: j.ref, confiavel: !motivos.length, motivo: motivos.join("; ") };
  });
  const JR = Object.fromEntries(juntas.map(j => [j.id, j]));
  // TAM: soma das flexões máximas menos os déficits de extensão (o que faltou para chegar a 0°)
  const dedos = DEDOS.map(D => {
    const js = juntasDo(D.id).map(j => JR[j.id]);
    if (js.some(j => j.max === null)) return { id: D.id, tam: null, ref: D.tam, deficit: null, flex: null, confiavel: false };
    const flex = js.reduce((s, j) => s + Math.max(0, j.max), 0), deficit = js.reduce((s, j) => s + Math.max(0, j.min), 0);
    const r1 = v => Math.round(v * 10) / 10;
    return { id: D.id, tam: r1(flex - deficit), flex: r1(flex), deficit: r1(deficit), ref: D.tam, pct: Math.round(100 * (flex - deficit) / D.tam), confiavel: js.every(j => j.confiavel) };
  });
  // punho
  const P = S.punho;
  const r4 = v => Math.round(v * 1e4) / 1e4;
  const punho = { flex: resumo(P.flex, P.qf, fps), dev: resumo(P.dev, P.qd, fps), neutro: S.neutro, neutro_escolhido: !!neutroEsc,
    zero_img: S.N?.a ? [r4(S.N.a[0]), r4(S.N.a[1])] : null };
  const movimentos = [];
  if (medida?.tipo === "punho") {
    const Fm = PUNHO[medida.eixo], s = P[medida.eixo], q = medida.eixo === "flex" ? P.qf : P.qd, R = punho[medida.eixo];
    const item = dir => {
      const pico = dir > 0 ? R.max : R.min, i = dir > 0 ? R.i_max : R.i_min;
      if (pico === null) return null;
      const qq = dir > 0 ? R.q_max : R.q_min;
      const motivos = [];
      if (qq !== null && qq < Q_CONFIAVEL) motivos.push(`estimado: a câmera não estava ${medida.eixo === "flex" ? "de lado para a mão" : "olhando a mão de cima ou de baixo"}`);
      const cp = contarPicos(s, fps, dir);
      return { id: Fm.id, lado, nome: Fm.nome, pos: Fm.pos, neg: Fm.neg, mov: dir > 0 ? Fm.pos : Fm.neg, suf: "", dir, ini: 0, pico, adm: Math.round(Math.max(0, dir * pico) * 10) / 10,
        ref: Fm.ref[dir > 0 ? "pos" : "neg"], modo: "absoluto", i_pico: i, reps: cp.reps, plano: null, confiavel: !motivos.length, motivo: motivos.join("; "),
        postura: "sentado", outro: null, oposto: null, mao: true };
    };
    const a = item(medida.sentido), b = item(-medida.sentido);
    if (a) movimentos.push(a);
    if (b && b.adm >= 10) movimentos.push({ ...b, secundario: true });
  }
  // momento principal (a imagem do laudo): o pico do movimento do punho, a mão mais fechada ou o polegar mais dobrado
  const momento = momentoDe(S, medida, movimentos, fps);
  // avisos
  const avisos = [];
  if (base.cobertura < 0.85) avisos.push(`A mão não foi encontrada em ${Math.round(100 * (1 - base.cobertura))}% dos quadros.`);
  if (trocado) avisos.push("Os ângulos indicavam o lado da mão trocado (dedos dobrando para trás); o app corrigiu o lado. Confira a mão avaliada.");
  else if (lm.conf < 0.6) avisos.push("O modelo ficou em dúvida sobre qual mão é (direita ou esquerda). Confira a mão avaliada; se precisar, escolha em “Medir de novo”.");
  if ((op.lado === "D" || op.lado === "E") && op.lado !== ladoVisto) avisos.push(`A mão escolhida é a ${NOME_MAO[op.lado]}, mas no vídeo ela aparece como ${NOME_MAO[ladoVisto]}: comum em vídeos da câmera frontal, que espelham a imagem. As medidas valem do mesmo jeito.`);
  const est = juntas.filter(j => j.max !== null && /estimado/.test(j.motivo) && (medida?.tipo !== "polegar" || j.dedo === "polegar") && (medida?.tipo !== "dedos" || j.dedo !== "polegar"));
  if (medida?.tipo !== "punho" && est.length) avisos.push(`${est.length === 1 ? "Uma articulação dobrou" : `${est.length} articulações dobraram`} na direção da câmera: os valores são estimados em 3D pelo modelo, menos precisos. Para medir melhor, filme ${medida?.tipo === "polegar" ? "com a palma da mão de frente para a câmera" : "a mão de lado, do lado do dedo mínimo, na altura da mão"}.`);
  if (medida?.tipo === "punho") {
    avisos.push(punho.neutro_escolhido ? "O zero do punho é o quadro escolhido como posição neutra." : "O zero do punho é a posição do começo do vídeo (o modelo da mão não vê o antebraço). Se o punho não começou reto, escolha o quadro da posição neutra no replay (“Usar este quadro como 0°”).");
    for (const m of movimentos) if (!m.confiavel) avisos.push(`${m.mov[0].toUpperCase()}${m.mov.slice(1)} do punho: ${m.motivo}.`);
    if (!movimentos.length || movimentos[0].adm < 10) avisos.push("O punho se moveu menos de 10° no sentido escolhido.");
  }
  const resultado = {
    mao: true, versao: 1, nome: "Punho e dedos", alvo: medida ? op.alvo : null, movimento: String(op.movimento || "").trim(),
    lado, lado_visto: ladoVisto, lado_escolhido: op.lado === "D" || op.lado === "E" ? op.lado : null, lado_conf: Math.round(lm.conf * 100) / 100, lado_trocado: trocado, chir,
    ...base, quadros: n, duracao: Math.round(n / fps * 100) / 100, juntas, dedos, punho, movimentos, momento, avisos, postura: "sentado",
    referencias: REF_MAO,
  };
  return { resultado, S, xy, wl };
}

// quadro do momento principal: {i, tipo ("punho" | "dedos" | "polegar")} ou null
function momentoDe(S, medida, movimentos, fps) {
  if (medida?.tipo === "punho") { const m = movimentos[0]; return m && Number.isInteger(m.i_pico) ? { i: m.i_pico, tipo: "punho" } : null; }
  const ids = medida?.tipo === "polegar" ? ["polegar_mcf", "polegar_if"] : JUNTAS.filter(j => j.dedo !== "polegar").map(j => j.id);
  const n = S.J[ids[0]].length, soma = new Float64Array(n);
  for (let t = 0; t < n; t++) { let x = 0, ok = 0; for (const id of ids) { const v = S.J[id][t]; if (fin(v)) { x += v; ok++; } } soma[t] = ok === ids.length ? x : NaN; }
  const m = med3(soma), b = Math.min(Math.round(fps * 0.1), Math.floor(n / 10));
  for (let t = 0; t < n; t++) if (t < b || t >= n - b) m[t] = NaN;
  const i = np.nanargmax(m);
  return i < 0 ? null : { i, tipo: medida?.tipo === "polegar" ? "polegar" : "dedos" };
}

// ------------------------------------------------------------------ nomes e legendas
const LADO_M = { D: "direito", E: "esquerdo" };
// "Flexão do punho direito", "Flexão dos dedos da mão direita", "Flexão do polegar esquerdo"
export function fraseMao(alvo, lado) {
  const ld = LADO_M[lado] ? ` ${LADO_M[lado]}` : "", lf = NOME_MAO[lado] ? ` ${NOME_MAO[lado]}` : "";
  const M = MEDIDA_MAO[alvo];
  if (M?.tipo === "punho") { const F = PUNHO[M.eixo]; return `${cap1(M.sentido > 0 ? F.pos : F.neg)} do punho${ld}`; }
  if (M?.tipo === "polegar") return `Flexão do polegar${ld}`;
  if (M?.tipo === "dedos") return `Flexão dos dedos da mão${lf}`;
  return `Mão${lf}`;
}
const cap1 = t => t.charAt(0).toUpperCase() + t.slice(1);
// nome da avaliação: o que a pessoa escreveu ou o movimento
export const nomeMao = d => `Punho e dedos · ${d.movimento || fraseMao(d.alvo, d.lado).toLowerCase()}`;
const segs = t => `${(Math.round(t * 100) / 100).toFixed(2).replace(".", ",")} s`;
// legenda da imagem do momento principal
export function legendaMao(d, t) {
  const mo = d.momento;
  if (mo?.tipo === "punho") {
    const m = d.movimentos[0];
    return `${fraseMao(d.alvo, d.lado)}: ${Math.round(m.adm)}°${m.ref ? ` (${Math.round(100 * m.adm / m.ref)}% da referência de ${m.ref}°)` : ""} · ${segs(t)}`;
  }
  if (mo?.tipo === "polegar") return `${fraseMao(d.alvo, d.lado)}: o momento de maior flexão · ${segs(t)}`;
  return `Mão ${NOME_MAO[d.lado] || ""} fechada: o momento de maior flexão dos dedos · ${segs(t)}`.replace("Mão  ", "Mão ");
}

// mede de novo a partir do replay guardado (os mesmos números da análise): {resultado, S, xy, wl}
export function medirDoReplay(R, d, op = {}) {
  const base = { n: R.n, fps: R.fps, w: R.w, h: R.h, cobertura: d.cobertura ?? 1, lado_modelo: d.lado_modelo || { chir: d.chir || 1, conf: 0 } };
  const o = { alvo: d.alvo, lado: d.lado_escolhido, movimento: d.movimento, neutro: d.punho?.neutro_escolhido ? d.punho.neutro?.i : undefined, ...op };
  return medirMao(R.xy, R.wl, base, o);
}
// referência do movimento, em texto (adultos)
export function refTexto(alvo) {
  const M = MEDIDA_MAO[alvo];
  if (M?.tipo === "punho") { const r = PUNHO[M.eixo].ref[M.sentido > 0 ? "pos" : "neg"]; return `0 a ${r}° (adultos, AAOS)`; }
  if (M?.tipo === "polegar") return "MCF 0 a 50° e IF 0 a 80° (adultos, AAOS); movimento ativo total (TAM) de 130°";
  if (M?.tipo === "dedos") return "MCF 0 a 90°, IFP 0 a 100° e IFD 0 a 90° (adultos, AAOS); movimento ativo total (TAM) de 260° por dedo (ASSH)";
  return "";
}
// "−10° a 85°" (da extensão à flexão); * quando estimado
export const faixaJunta = j => (j && j.max !== null ? `${grausJunta(j.min)} a ${grausJunta(j.max)}` : "—");

// ------------------------------------------------------------------ ao vivo
// guarda o valor de agora (mediana dos últimos 5 quadros), o máximo e o mínimo de cada articulação desde o último
// "Zerar"; o punho é medido a partir dos primeiros quadros parados depois do "Zerar" (a posição neutra)
export class MaoAoVivo {
  constructor() { this.rots = []; this.zerar(); }
  zerar() { this.est = new Map(); this.N = null; this.bufN = []; this.tN = null; this.pun = { flex: novoEst(), dev: novoEst() }; }
  get chir() { const { chir } = ladoDaMao(this.rots.map(r => r[0]), this.rots.map(r => r[1])); return chir; }
  // a: {t, xy, wl, rot, sc} (pontos do quadro, já suavizados; t em segundos) ou null
  passo(a) {
    if (!a) return null;
    if (a.rot) { this.rots.push([a.rot, a.sc]); if (this.rots.length > 45) this.rots.shift(); }
    const chir = this.chir;
    const m = medirQuadroMao(a.xy, a.wl, chir);
    if (!m) return null;
    const out = { chir, lado: chir > 0 ? "D" : "E", juntas: {}, m };
    for (const j of JUNTAS) {
      let st = this.est.get(j.id);
      if (!st) { st = novoEst(); this.est.set(j.id, st); }
      out.juntas[j.id] = { ...passoEst(st, m.juntas[j.id].v), q: m.juntas[j.id].q };
    }
    // posição neutra: a mão parada (menos de 4° desde o começo da espera) por 1 s, em pelo menos 4 quadros
    // (sem o tempo dos quadros: 6 quadros seguidos). Vale igual com a câmera rápida ou lenta, e uma pausa
    // curta no fim do movimento não vira o zero.
    if (!this.N) {
      const ini = this.bufN[0], t = fin(a.t) ? a.t : null;
      const parado = ini && Math.acos(Math.max(-1, Math.min(1, dot3(ini.F.u, m.F.u)))) * G < 4;
      if (parado) this.bufN.push(m); else { this.bufN = [m]; this.tN = t; }
      const pronto = t !== null && this.tN !== null ? this.bufN.length >= 4 && t - this.tN >= 1 : this.bufN.length >= 6;
      if (pronto) this.N = neutroDe(this.bufN.slice(-12));
    }
    if (this.N) {
      const r = punhoQuadro(m, this.N);
      out.punho = { flex: { ...passoEst(this.pun.flex, r.flex), q: r.qf }, dev: { ...passoEst(this.pun.dev, r.dev), q: r.qd } };
    }
    return out;
  }
}
const novoEst = () => ({ buf: [], mx: -Infinity, mn: Infinity, agora: NaN });
function passoEst(st, v) {
  if (fin(v)) {
    st.buf.push(v); if (st.buf.length > 5) st.buf.shift();
    const med = np.mediana(Float64Array.from(st.buf));
    st.agora = med; st.mx = Math.max(st.mx, med); st.mn = Math.min(st.mn, med);
  }
  return { agora: st.agora, max: fin(st.mx) ? st.mx : NaN, min: fin(st.mn) ? st.mn : NaN };
}

// suavização leve ao vivo dos pontos da imagem e do mundo
export class SuaveMao {
  constructor(alfa = 0.5) { this.alfa = alfa; this.xy = null; this.wl = null; }
  passo(a) {
    if (!a) { this.xy = null; this.wl = null; return null; }
    const mix = (ant, v) => { if (!ant) return Float64Array.from(v); for (let i = 0; i < v.length; i++) ant[i] = fin(ant[i]) ? ant[i] + (v[i] - ant[i]) * this.alfa : v[i]; return ant; };
    this.xy = mix(this.xy, a.xy); this.wl = mix(this.wl, a.wl);
    return { ...a, xy: this.xy, wl: this.wl };
  }
}

// ------------------------------------------------------------------ textos
const virg = v => String(Math.round(v)).replace("-", "−");
// "85°" (flexão) ou "−10°" (extensão além do zero)
export const grausJunta = v => (fin(v) ? `${virg(v)}°` : "—");
// resumo curto para listas: "Mão direita · TAM médio 238° (92%)" ou "Flexão do punho direito 72° (90%)"
export function resumoMao(d) {
  const partes = [`Mão ${NOME_MAO[d.lado] || ""}`.trim()];
  const mv = (d.movimentos || [])[0];
  if (mv) partes.push(`${mv.mov.charAt(0).toUpperCase()}${mv.mov.slice(1)} ${Math.round(mv.adm)}°${mv.ref ? ` (${Math.round(100 * mv.adm / mv.ref)}% da referência)` : ""}`);
  else {
    const ds = (d.dedos || []).filter(x => x.tam !== null && (MEDIDA_MAO[d.alvo]?.tipo === "polegar" ? x.id === "polegar" : x.id !== "polegar"));
    if (ds.length === 1) partes.push(`TAM do ${DEDO[ds[0].id].nome.toLowerCase()} ${Math.round(ds[0].tam)}° (${ds[0].pct}%)`);
    else if (ds.length) { const m = ds.reduce((s, x) => s + x.tam, 0) / ds.length; partes.push(`TAM médio dos dedos ${Math.round(m)}° (${Math.round(100 * m / 260)}%)`); }
  }
  return partes.join(" · ");
}
