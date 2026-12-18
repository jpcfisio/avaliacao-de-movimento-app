// Ciclo da marcha e da corrida: marcadores biomecânicos, centro de massa (de Leva 1996), fases do ciclo
// (apoio, balanço, duplo apoio, voo), curvas normalizadas de 0 a 100% do ciclo (média ± desvio por lado),
// simetria e quadros-chave do ciclo mais típico. Roda depois do protocolo (marcha.js ou corrida.js) e usa os
// eventos que ele encontrou, sem mudar nenhum valor do protocolo.
import * as np from "./np.js";
import * as B from "./biomec.js";
import { LADO, OUTRO, NOME_LADO } from "./pose.js";

// ------------------------------------------------------------------ marcadores
// Pontos anatômicos da análise 2D de marcha e corrida (Souza 2016) e o ponto do modelo que faz o papel de cada um.
// O modelo estima o centro das articulações a partir da imagem: não são marcadores colados na pele.
export const MARCADORES = {
  sagital: [
    { id: "acromio", ponto: "ombro", nome: "Acrômio", curto: "Acrômio", modelo: "ombro", uso: "inclinação do tronco (com o trocânter)" },
    { id: "trocanter", ponto: "quadril", nome: "Trocânter maior", curto: "Trocânter", modelo: "quadril", uso: "tronco e coxa (ângulo do quadril)" },
    { id: "epicondilo", ponto: "joelho", nome: "Epicôndilo lateral do fêmur", curto: "Epicôndilo lat.", modelo: "joelho", uso: "coxa e perna (ângulo do joelho)" },
    { id: "maleolo", ponto: "tornozelo", nome: "Maléolo lateral", curto: "Maléolo lat.", modelo: "tornozelo", uso: "perna e tornozelo (canela e dorsiflexão)" },
    { id: "calcaneo", ponto: "calcanhar", nome: "Calcâneo", curto: "Calcâneo", modelo: "calcanhar", uso: "pé, contato inicial e calcanhar × centro de massa" },
    { id: "antepe", ponto: "pe", nome: "Antepé (cabeças dos metatarsos)", curto: "Antepé", modelo: "ponta do pé", uso: "ângulo do pé, padrão de pisada e retirada" },
  ],
  frontal: [
    { id: "acromio", ponto: "ombro", nome: "Acrômio", curto: "Acrômio", modelo: "ombro", uso: "inclinação lateral do tronco" },
    { id: "quadril", ponto: "quadril", nome: "Centro do quadril", curto: "Quadril", modelo: "quadril", uso: "queda da pelve e adução do quadril" },
    { id: "joelho", ponto: "joelho", nome: "Centro do joelho", curto: "Joelho", modelo: "joelho", uso: "valgo dinâmico (FPPA) e adução do fêmur" },
    { id: "tornozelo", ponto: "tornozelo", nome: "Centro do tornozelo", curto: "Tornozelo", modelo: "tornozelo", uso: "valgo dinâmico (FPPA) e base do passo" },
    { id: "calcaneo", ponto: "calcanhar", nome: "Calcâneo", curto: "Calcâneo", modelo: "calcanhar", uso: "base do passo" },
  ],
};
// segmentos desenhados entre marcadores
export const SEGMENTOS = {
  sagital: [["acromio", "trocanter"], ["trocanter", "epicondilo"], ["epicondilo", "maleolo"], ["maleolo", "calcaneo"], ["calcaneo", "antepe"], ["maleolo", "antepe"]],
  frontal: [["acromio", "quadril"], ["quadril", "joelho"], ["joelho", "tornozelo"], ["tornozelo", "calcaneo"]],
};
export const vistaMarcadores = vista => (vista === "frontal" ? "frontal" : "sagital");
export const pontoMarcador = (lado, m) => LADO[lado][m.ponto];

// ------------------------------------------------------------------ centro de massa (de Leva 1996)
// [massa % mulher, massa % homem, centro % mulher, centro % homem]; centro medido a partir da ponta proximal
// (tronco: do meio dos ombros ao meio dos quadris; mão: do punho ao meio dos nós dos dedos; pé: do calcanhar à ponta).
export const DE_LEVA = {
  cabeca: [6.68, 6.94], tronco: [42.57, 43.46, 49.64, 51.38], braco: [2.55, 2.71, 57.54, 57.72],
  antebraco: [1.38, 1.62, 45.59, 45.74], mao: [0.56, 0.61, 74.74, 79.0], coxa: [14.78, 14.16, 36.12, 40.95],
  perna: [4.81, 4.33, 44.16, 44.59], pe: [1.29, 1.37, 40.14, 44.15],
};
const DEDOS = { E: [17, 19], D: [18, 20] };
export function tabelaCM(sexo = null) {
  const k = sexo === "feminino" ? 0 : (sexo === "masculino" ? 1 : -1);
  const o = {};
  for (const [s, v] of Object.entries(DE_LEVA)) {
    const m = k < 0 ? (v[0] + v[1]) / 2 : v[k];
    const c = v.length > 2 ? (k < 0 ? (v[2] + v[3]) / 2 : v[2 + k]) / 100 : null;
    o[s] = { m, c };
  }
  return o;
}
// centro de massa do corpo num quadro. pts: 66 números (x, y dos 33 pontos). Sem uma parte do corpo que pese
// mais de 12% (uma coxa, o tronco), devolve NaN.
export function centroMassa(pts, sexo = null, T = null) {
  T = T || tabelaCM(sexo);
  const x = i => pts[2 * i], y = i => pts[2 * i + 1];
  let sx = 0, sy = 0, sm = 0;
  const soma = (px, py, m) => { if (Number.isFinite(px) && Number.isFinite(py)) { sx += px * m; sy += py * m; sm += m; } };
  const seg = (ax, ay, bx, by, t) => soma(ax + (bx - ax) * t.c, ay + (by - ay) * t.c, t.m);
  // cabeça: meio das orelhas, perto do centro de massa da cabeça; sem as orelhas, o nariz
  const ox = (x(7) + x(8)) / 2, oy = (y(7) + y(8)) / 2;
  if (Number.isFinite(ox) && Number.isFinite(oy)) soma(ox, oy, T.cabeca.m); else soma(x(0), y(0), T.cabeca.m);
  seg((x(11) + x(12)) / 2, (y(11) + y(12)) / 2, (x(23) + x(24)) / 2, (y(23) + y(24)) / 2, T.tronco);
  for (const l of ["E", "D"]) {
    const S = LADO[l], [a, b] = DEDOS[l];
    seg(x(S.ombro), y(S.ombro), x(S.cotovelo), y(S.cotovelo), T.braco);
    seg(x(S.cotovelo), y(S.cotovelo), x(S.punho), y(S.punho), T.antebraco);
    const dx = (x(a) + x(b)) / 2, dy = (y(a) + y(b)) / 2;
    if (Number.isFinite(dx) && Number.isFinite(dy)) seg(x(S.punho), y(S.punho), dx, dy, T.mao); else soma(x(S.punho), y(S.punho), T.mao.m);
    seg(x(S.quadril), y(S.quadril), x(S.joelho), y(S.joelho), T.coxa);
    seg(x(S.joelho), y(S.joelho), x(S.tornozelo), y(S.tornozelo), T.perna);
    seg(x(S.calcanhar), y(S.calcanhar), x(S.pe), y(S.pe), T.pe);
  }
  return sm >= 88 ? [sx / sm, sy / sm] : [NaN, NaN];
}
export function serieCM(P, sexo = null) {
  const T = tabelaCM(sexo), x = new Float64Array(P.n), y = new Float64Array(P.n);
  for (let t = 0; t < P.n; t++) { const [a, b] = centroMassa(P.xy.subarray(t * 66, t * 66 + 66), sexo, T); x[t] = a; y[t] = b; }
  return { x, y };
}

// ------------------------------------------------------------------ referências por fase da marcha (Perry & Burnfield)
// Fases do ciclo (% do ciclo, fim de cada fase) e o ângulo esperado ao fim de cada uma (análise observacional da
// marcha, Rancho Los Amigos). Quadril = coxa em relação à vertical (+ flexão); tornozelo: + dorsiflexão.
export const FASES_MARCHA = [
  { id: "ci", nome: "Contato inicial", sigla: "CI", fim: 0 },
  { id: "rc", nome: "Resposta à carga", sigla: "RC", fim: 12 },
  { id: "am", nome: "Apoio médio", sigla: "AM", fim: 31 },
  { id: "at", nome: "Apoio terminal", sigla: "AT", fim: 50 },
  { id: "pb", nome: "Pré-balanço", sigla: "PB", fim: 62 },
  { id: "bi", nome: "Balanço inicial", sigla: "BI", fim: 75 },
  { id: "bm", nome: "Balanço médio", sigla: "BM", fim: 87 },
  { id: "bt", nome: "Balanço terminal", sigla: "BT", fim: 100 },
];
export const REF_MARCHA = {
  quadril: [20, 20, 0, -20, -10, 15, 25, 20],
  joelho: [0, 15, 5, 5, 40, 60, 25, 0],
  tornozelo: [0, -5, 5, 10, -15, -5, 0, 0],
};
export const FONTE_REF_MARCHA = "Perry J, Burnfield JM. Gait Analysis: Normal and Pathological Function (valores por fase)";
export const REFERENCIAS_CICLO = [
  "de Leva P. J Biomech 1996;29(9):1223-30 - massa e centro de massa de cada segmento do corpo (centro de massa).",
  "Stenum J, Rossi C, Roemmich RT. PLoS Comput Biol 2021;17(4):e1008935 - marcha em vídeo comum com estimativa de pose.",
];

// ------------------------------------------------------------------ variáveis das curvas
export const VARIAVEIS = {
  joelho: { nome: "Joelho", desc: "flexão do joelho", unid: "°", pos: "flexão", neg: "hiperextensão" },
  quadril: { nome: "Quadril", desc: "coxa em relação à vertical", unid: "°", pos: "flexão", neg: "extensão" },
  tornozelo: { nome: "Tornozelo", desc: "pé em relação à perna", unid: "°", pos: "dorsiflexão", neg: "flexão plantar" },
  pe: { nome: "Pé", desc: "pé em relação ao chão", unid: "°", pos: "ponta para cima", neg: "ponta para baixo" },
  perna: { nome: "Canela", desc: "perna em relação à vertical", unid: "°", pos: "tornozelo à frente do joelho", neg: "tornozelo atrás do joelho" },
  tronco: { nome: "Tronco", desc: "inclinação do tronco", unid: "°", pos: "à frente", neg: "para trás" },
  cm: { nome: "Centro de massa", desc: "altura do centro de massa em relação à média do ciclo", unid: "", pos: "para cima", neg: "para baixo" },
};
const VARS_ANG = ["joelho", "quadril", "tornozelo", "pe", "perna", "tronco"];
export const NPTS = 101;

// quadros-chave e o que observar em cada um (texto para o profissional e para o ensino)
export const QUADROS = {
  marcha: [
    { id: "contato", nome: "Contato inicial", obs: "O calcanhar toca o chão com o joelho quase estendido (0-5°), o quadril fletido (~20°) e o tornozelo neutro." },
    { id: "apoio_medio", nome: "Apoio médio", obs: "O corpo passa por cima do pé de apoio: joelho perto de 5° de flexão e a canela avançando sobre o pé (dorsiflexão)." },
    { id: "retirada", nome: "Retirada do pé", obs: "Fim do apoio: coxa atrás da vertical (extensão do quadril), joelho dobrando (~40°) e tornozelo em flexão plantar (~15°)." },
    { id: "balanco", nome: "Balanço", obs: "O joelho chega a ~60° de flexão para o pé passar sem raspar no chão." },
  ],
  corrida: [
    { id: "contato", nome: "Contato inicial", obs: "O pé toca o chão perto da linha do corpo, com o joelho flexionado (> 12°) e a canela perto da vertical (< 8°)." },
    { id: "apoio_medio", nome: "Apoio médio (absorção)", obs: "O joelho chega à flexão máxima do apoio e o centro de massa passa pelo ponto mais baixo." },
    { id: "retirada", nome: "Retirada do pé (propulsão)", obs: "O pé sai do chão com o quadril em extensão e o tornozelo em flexão plantar." },
    { id: "balanco", nome: "Balanço (recuperação)", obs: "O joelho bem dobrado aproxima o calcanhar do glúteo e encurta a perna para trazê-la à frente." },
  ],
};

// ------------------------------------------------------------------ utilidades
const r1 = v => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
const r2 = v => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
const fins = a => Array.from(a).filter(Number.isFinite);
const mediaA = a => { const v = fins(a); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : NaN; };
const medianaA = a => { const v = fins(a).sort((p, q) => p - q); if (!v.length) return NaN; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const dpA = a => { const v = fins(a); if (v.length < 2) return NaN; const mu = mediaA(v); return Math.sqrt(v.reduce((s, x) => s + (x - mu) ** 2, 0) / (v.length - 1)); };
const maxA = a => { const v = fins(a); return v.length ? Math.max(...v) : NaN; };
const minA = a => { const v = fins(a); return v.length ? Math.min(...v) : NaN; };

// série[a..b] (b incluído) reamostrada em NPTS pontos (0 a 100% do ciclo)
export function normalizar(s, a, b, npts = NPTS) {
  const o = new Array(npts), L = b - a;
  for (let k = 0; k < npts; k++) {
    const pos = a + L * k / (npts - 1), i0 = Math.min(b, Math.floor(pos)), i1 = Math.min(b, i0 + 1), u = pos - i0;
    const v0 = s[i0], v1 = s[i1];
    o[k] = Number.isFinite(v0) && Number.isFinite(v1) ? v0 + (v1 - v0) * u : (u < 0.5 ? v0 : v1);
    if (!Number.isFinite(o[k])) o[k] = NaN;
  }
  return o;
}
// média e desvio (amostral) ponto a ponto de várias curvas, com 1 casa
export function mediaDp(lista) {
  const m = new Array(NPTS), dp = new Array(NPTS);
  for (let k = 0; k < NPTS; k++) {
    const v = lista.map(c => c[k]);
    m[k] = r1(mediaA(v));
    dp[k] = lista.length > 1 ? r1(dpA(v)) : null;
  }
  return { m, dp };
}
// intervalos com fase == 1 (apoio)
function intervalosApoio(fase) {
  const out = [];
  if (!fase) return out;
  let i = 0;
  while (i < fase.length) {
    if (fase[i] === 1) { let j = i; while (j + 1 < fase.length && fase[j + 1] === 1) j++; out.push([i, j]); i = j + 1; } else i++;
  }
  return out;
}
const indice = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && (a + b) ? 100 * Math.abs(a - b) / ((a + b) / 2) : NaN);
const statusSim = v => (Number.isFinite(v) ? (v < 5 ? "ok" : (v < 10 ? "atencao" : "alterado")) : "sem_dado");

// ------------------------------------------------------------------ ponto de entrada
// P: Pose já analisada pelo protocolo; R: resultado do protocolo (com eventos e séries); op: opções (sexo, altura...)
export function analisarCiclo(P, R, op = {}) {
  if (!R || !["marcha", "corrida"].includes(R.teste)) return null;
  const sexo = ["feminino", "masculino"].includes(op.sexo) ? op.sexo : null;
  return R.vista === "frontal" ? frontal(P, R, sexo) : sagital(P, R, sexo);
}

// ------------------------------------------------------------------ vista lateral
function sagital(P, R, sexo) {
  const modo = R.teste, corrida = modo === "corrida";
  const d = P.direcao();
  const perto = R.desenho?.lado || P.ladoPertoCamera();
  const L = B.perna_px(P);
  const esc = P.cm_por_px || 100 / L, unid = P.cm_por_px ? "cm" : "% perna";
  const CM = serieCM(P, sexo);
  const tronco = B.tronco_sagital(P, d);
  const ang = {};
  for (const l of ["E", "D"]) ang[l] = { joelho: B.joelho_sagital(P, l, d), quadril: B.coxa_sagital(P, l, d), tornozelo: B.tornozelo_sagital(P, l, d),
    pe: B.pe_sagital(P, l, d), perna: np.negV(B.tibia_sagital(P, l, d)), tronco };
  const ev = R.eventos || {};

  // ciclos: de um contato inicial ao seguinte do mesmo pé
  const ciclos = { E: [], D: [] };
  if (corrida) {
    // toques curtos (o pé raspa no chão no fim do balanço) não começam uma passada
    const cont = {};
    for (const l of ["E", "D"]) { const c = ev[l]?.contato || [], r = ev[l]?.retirada || []; cont[l] = c.map((a, k) => [a, r[k]]).filter(([a, b]) => b >= a); }
    const medC = medianaA([...cont.E, ...cont.D].map(([a, b]) => b - a + 1));
    for (const l of ["E", "D"]) cont[l] = cont[l].filter(([a, b]) => b - a + 1 >= 0.4 * medC);
    for (const l of ["E", "D"]) {
      const c = cont[l], o = cont[OUTRO[l]].map(x => x[0]);
      for (let k = 0; k + 1 < c.length; k++) {
        const [a, ult] = c[k], [b] = c[k + 1];
        const dur = (b - a) / P.fps;
        if (!(0.4 <= dur && dur <= 1.6) || !(a < ult && ult < b)) continue;
        const outros = o.filter(x => a < x && x < b);
        if (outros.length !== 1) continue;
        ciclos[l].push({ ini: a, to: ult + 1, ult, fim: b, oic: outros[0] });
      }
    }
  } else {
    for (const rep of R.reps || []) {
      const l = rep.lado, a = rep.ini, t = rep.fundo, b = rep.fim;
      if (!(l in ciclos) || !(a < t && t < b)) continue;
      const oto = (ev[OUTRO[l]]?.retirada || []).find(x => a < x && x < t);
      const oic = (ev[OUTRO[l]]?.contato || []).find(x => (oto ?? a) < x && x < b);
      ciclos[l].push({ ini: a, to: t, ult: t, fim: b, oto: oto ?? null, oic: oic ?? null });
    }
  }
  // passada muito mais curta ou mais longa que as outras (evento perdido ou a mais) fica fora das curvas
  const medP = medianaA([...ciclos.E, ...ciclos.D].map(c => c.fim - c.ini));
  const tolP = corrida ? 0.1 : 0.2;
  for (const l of ["E", "D"]) ciclos[l] = ciclos[l].filter(c => Math.abs(c.fim - c.ini - medP) <= tolP * medP);
  const calc = { E: P.p(LADO.E.calcanhar), D: P.p(LADO.D.calcanhar) };
  for (const l of ["E", "D"]) for (const c of ciclos[l]) {
    const n = c.fim - c.ini;
    c.to_pct = 100 * (c.to - c.ini) / n;
    c.dur_s = n / P.fps;
    c.oto_pct = c.oto !== null && c.oto !== undefined ? 100 * (c.oto - c.ini) / n : null;
    c.oic_pct = c.oic !== null && c.oic !== undefined ? 100 * (c.oic - c.ini) / n : null;
    c.curvas = {};
    for (const v of VARS_ANG) c.curvas[v] = normalizar(ang[l][v], c.ini, c.fim);
    const cy = normalizar(CM.y, c.ini, c.fim), mu = mediaA(cy);
    c.curvas.cm = cy.map(v => (Number.isFinite(v) ? (mu - v) * esc : NaN));
    const yy = CM.y.subarray(c.ini, c.fim + 1);
    c.cm_osc = (maxA(yy) - minA(yy)) * esc;
    c.calc_cm = (calc[l].x[c.ini] - CM.x[c.ini]) * d * esc;   // + = calcanhar à frente do centro de massa
    c.ok = c.curvas.joelho.filter(v => !Number.isFinite(v)).length < 0.2 * NPTS && Number.isFinite(c.cm_osc);
  }

  // curvas médias por lado
  const curvas = {};
  for (const l of ["E", "D"]) {
    const cs = ciclos[l].filter(c => c.ok);
    if (!cs.length) continue;
    const o = { n: cs.length, to_pct: r1(medianaA(cs.map(c => c.to_pct))) };
    if (!corrida) {
      o.oto_pct = r1(medianaA(cs.map(c => c.oto_pct ?? NaN)));
      o.oic_pct = r1(medianaA(cs.map(c => c.oic_pct ?? NaN)));
    } else o.oic_pct = r1(medianaA(cs.map(c => c.oic_pct ?? NaN)));
    for (const v of [...VARS_ANG, "cm"]) o[v] = mediaDp(cs.map(c => c.curvas[v]));
    curvas[l] = o;
  }
  if (!Object.keys(curvas).length) return null;

  // fases e tempos por lado
  const fases = {};
  const pl = R.resumo?.por_lado || {};
  for (const l of ["D", "E"]) {
    const cs = ciclos[l].filter(c => c.ok);
    if (!cs.length) continue;
    const durs = cs.map(c => c.dur_s);
    const f = { ciclos: cs.length, passada_s: r2(mediaA(durs)), passada_dp: cs.length > 1 ? r2(dpA(durs)) : null,
      variabilidade_pct: cs.length > 2 ? r1(100 * dpA(durs) / mediaA(durs)) : null,
      apoio_pct: r1(medianaA(cs.map(c => c.to_pct))) };
    f.balanco_pct = f.apoio_pct !== null ? r1(100 - f.apoio_pct) : null;
    if (!corrida) {
      const da = cs.filter(c => c.oto_pct !== null && c.oic_pct !== null && c.oic_pct < c.to_pct);
      f.duplo_apoio_pct = da.length ? r1(medianaA(da.map(c => c.oto_pct + (c.to_pct - c.oic_pct)))) : null;
      f.apoio_simples_pct = da.length ? r1(medianaA(da.map(c => c.oic_pct - c.oto_pct))) : null;
    } else {
      const p = pl[l] || {};
      f.contato_ms = p.contato_ms ?? null; f.voo_ms = p.voo_ms ?? null; f.fator_carga_pct = p.fator_carga_pct ?? null;
      f.pisada = p.pisada ?? null;
    }
    f.cm_osc = r1(medianaA(cs.map(c => c.cm_osc)));
    f.calc_cm = r1(medianaA(cs.map(c => c.calc_cm)));
    f.confiavel = l === perto;
    fases[l] = f;
  }

  // picos das curvas médias (para a simetria e a leitura rápida)
  const picos = {};
  for (const [l, o] of Object.entries(curvas)) {
    const to = Math.round(o.to_pct ?? 60);
    const j = o.joelho.m, q = o.quadril.m, t = o.tornozelo.m;
    const ap = { start: 0, stop: Math.max(1, to) }, bal = { start: to, stop: NPTS };
    const fj = a => Float64Array.from(a, v => (v === null ? NaN : v));
    const J = fj(j), Q = fj(q), T = fj(t);
    picos[l] = corrida ? {
      joelho_contato: r1(J[0]), joelho_apoio: r1(B.maxv(J, ap)), joelho_balanco: r1(B.maxv(J, bal)),
      quadril_extensao: r1(-B.minv(Q, { start: 0, stop: NPTS })), quadril_flexao: r1(B.maxv(Q, bal)),
      tornozelo_contato: r1(T[0]), tornozelo_df: r1(B.maxv(T, ap)),
    } : {
      joelho_contato: r1(J[0]), joelho_resposta: r1(B.maxv(J, { start: 0, stop: Math.max(2, Math.round(0.3 * to)) })),
      joelho_balanco: r1(B.maxv(J, bal)), quadril_extensao: r1(-B.minv(Q, { start: 0, stop: NPTS })),
      quadril_flexao: r1(B.maxv(Q, bal)), tornozelo_df: r1(B.maxv(T, ap)),
      tornozelo_pf: r1(B.minv(T, { start: Math.max(0, to - 10), stop: Math.min(NPTS, to + 15) })),
    };
  }
  const NOME_PICO = {
    joelho_contato: ["Joelho no contato inicial", "°"], joelho_resposta: ["Flexão do joelho na resposta à carga", "°"],
    joelho_apoio: ["Flexão máxima do joelho no apoio", "°"], joelho_balanco: ["Flexão máxima do joelho no balanço", "°"],
    quadril_extensao: ["Extensão do quadril (coxa atrás da vertical)", "°"], quadril_flexao: ["Flexão do quadril no balanço", "°"],
    tornozelo_contato: ["Tornozelo no contato inicial", "°"], tornozelo_df: ["Dorsiflexão máxima no apoio", "°"],
    tornozelo_pf: ["Flexão plantar na retirada", "°"],
  };

  // simetria entre os lados
  const simetria = [];
  if (fases.D && fases.E) {
    const linha = (id, nome, unid, a, b, tipo = "indice") => {
      if (!Number.isFinite(a) || !Number.isFinite(b)) return;
      const si = indice(a, b), dif = Math.abs(a - b);
      simetria.push({ id, nome, unid, D: a, E: b, dif: r1(dif), indice: tipo === "indice" ? r1(si) : null,
        status: tipo === "indice" ? statusSim(si) : "info" });
    };
    linha("passada_s", "Duração da passada", "s", fases.D.passada_s, fases.E.passada_s);
    if (corrida) {
      linha("contato_ms", "Tempo de contato", "ms", fases.D.contato_ms, fases.E.contato_ms);
      linha("voo_ms", "Tempo de voo", "ms", fases.D.voo_ms, fases.E.voo_ms);
    } else linha("apoio_pct", "Tempo de apoio", "% ciclo", fases.D.apoio_pct, fases.E.apoio_pct);
    for (const k of corrida ? ["joelho_contato", "joelho_apoio", "quadril_extensao"] : ["joelho_balanco", "quadril_extensao", "tornozelo_df"]) {
      if (picos.D && picos.E) linha(k, NOME_PICO[k][0], "°", picos.D[k], picos.E[k], "dif");
    }
    linha("cm_osc", "Oscilação do centro de massa na passada", unid, fases.D.cm_osc, fases.E.cm_osc, "dif");
  }

  // ciclo mais típico do lado perto da câmera: o de joelho mais parecido com a média do lado
  let lRep = perto in curvas ? perto : Object.keys(curvas)[0];
  const mediaJ = curvas[lRep].joelho.m;
  let rep = null, menor = Infinity;
  for (const c of ciclos[lRep].filter(c => c.ok)) {
    let s = 0, n = 0;
    for (let k = 0; k < NPTS; k++) if (Number.isFinite(c.curvas.joelho[k]) && mediaJ[k] !== null) { s += (c.curvas.joelho[k] - mediaJ[k]) ** 2; n++; }
    const rms = n ? Math.sqrt(s / n) : Infinity;
    if (rms < menor) { menor = rms; rep = c; }
  }
  const quadros = [];
  if (rep) {
    const A = ang[lRep], n = rep.fim - rep.ini;
    const argmax = (s, a, b) => (b > a ? B.argmaxv(s, { start: a, stop: b }) : a);
    let iMed;
    if (corrida) iMed = argmax(A.joelho, rep.ini, rep.ult + 1);
    else {
      // apoio médio: o tornozelo do outro pé passa pelo do pé de apoio (entre a retirada e o contato do outro pé)
      const tz = P.p(LADO[lRep].tornozelo).x, to = P.p(LADO[OUTRO[lRep]].tornozelo).x;
      const a = rep.oto ?? rep.ini + Math.round(0.1 * n), b = rep.oic ?? rep.ini + Math.round(0.5 * n);
      iMed = null;
      for (let i = a; i < b; i++) if ((to[i] - tz[i]) * d < 0 && (to[i + 1] - tz[i + 1]) * d >= 0) { iMed = i + 1; break; }
      if (iMed === null) iMed = rep.ini + Math.round(0.25 * n);
    }
    const frames = { contato: rep.ini, apoio_medio: iMed, retirada: corrida ? rep.ult : rep.to, balanco: argmax(A.joelho, rep.to, rep.fim + 1) };
    for (const q of QUADROS[modo]) {
      const i = Math.max(0, Math.min(P.n - 1, frames[q.id]));
      const angulos = {};
      for (const v of VARS_ANG) angulos[v] = r1(A[v][i]);
      const k = { id: q.id, nome: q.nome, lado: lRep, i, pct: r1(100 * (i - rep.ini) / n), angulos, cm: [r1(CM.x[i]), r1(CM.y[i])] };
      if (q.id === "contato") k.calc_cm = r1((calc[lRep].x[i] - CM.x[i]) * d * esc);
      quadros.push(k);
    }
  }

  const avisos = [];
  if (!(perto in curvas)) avisos.push(`Sem ciclos completos do lado ${NOME_LADO[perto]} (perto da câmera): os quadros-chave são do lado ${NOME_LADO[lRep]}, estimado.`);
  if (!P.cm_por_px) avisos.push("Sem a altura do paciente, as distâncias do centro de massa saem em % do comprimento da perna.");
  return {
    versao: 1, vista: "sagital", modo, lado_perto: perto, direcao: d, sexo_cm: sexo, unid,
    apoios: { E: intervalosApoio(R.series?.fase_E), D: intervalosApoio(R.series?.fase_D) },
    ciclos: Object.fromEntries(["E", "D"].map(l => [l, ciclos[l].filter(c => c.ok).map(c => ({ ini: c.ini, to: c.to, fim: c.fim,
      to_pct: r1(c.to_pct), oto_pct: r1(c.oto_pct ?? NaN), oic_pct: r1(c.oic_pct ?? NaN), dur_s: r2(c.dur_s), cm_osc: r1(c.cm_osc), calc_cm: r1(c.calc_cm) }))])),
    curvas, fases, picos, nomes_picos: NOME_PICO, simetria,
    representativo: rep ? { lado: lRep, ini: rep.ini, to: rep.to, fim: rep.fim } : null,
    quadros, avisos, referencias: REFERENCIAS_CICLO,
  };
}

// ------------------------------------------------------------------ vista de frente ou de costas
function frontal(P, R, sexo) {
  const L = B.perna_px(P);
  const esc = P.cm_por_px || 100 / L, unid = P.cm_por_px ? "cm" : "% perna";
  const CM = serieCM(P, sexo);
  const ev = R.eventos || {};
  // passadas: de um apoio médio ao seguinte do mesmo pé
  const osc = [], lat = [];
  for (const l of ["E", "D"]) {
    const pk = ev[l]?.apoio_medio || [];
    for (let k = 0; k + 1 < pk.length; k++) {
      const a = pk[k], b = pk[k + 1], dur = (b - a) / P.fps;
      if (!(0.4 <= dur && dur <= 1.8)) continue;
      const yy = CM.y.subarray(a, b + 1), xx = CM.x.subarray(a, b + 1);
      osc.push((maxA(yy) - minA(yy)) * esc);
      lat.push((maxA(xx) - minA(xx)) * esc);
    }
  }
  // quadro-chave por lado: o apoio com a queda da pelve mais perto da mediana do lado, no momento da maior queda
  const quadros = [];
  for (const l of ["D", "E"]) {
    const reps = (R.reps || []).filter(r => r.lado === l);
    const val = r => r.checks.find(c => c.id === "cpd")?.valor;
    const vs = reps.map(val).filter(Number.isFinite);
    if (!vs.length) continue;
    const med = medianaA(vs);
    let rep = null;
    for (const r of reps) if (Number.isFinite(val(r)) && (!rep || Math.abs(val(r) - med) < Math.abs(val(rep) - med))) rep = r;
    const c = rep.checks.find(c => c.id === "cpd");
    const i = Math.max(0, Math.min(P.n - 1, c.quadro ?? rep.fundo));
    const valores = {};
    for (const k of rep.checks) if (["cpd", "valgo", "tronco_lateral", "aducao_quadril", "aducao_femoral", "cruzamento"].includes(k.id) && Number.isFinite(k.valor))
      valores[k.id] = { nome: k.nome, valor: k.valor, unid: k.unid, status: k.status };
    quadros.push({ id: `apoio_${l}`, nome: `Apoio ${l === "D" ? "direito" : "esquerdo"}`, lado: l, i, rep: rep.n, valores, cm: [r1(CM.x[i]), r1(CM.y[i])] });
  }
  return {
    versao: 1, vista: "frontal", modo: R.teste, sexo_cm: sexo, unid,
    apoios: { E: intervalosApoio(R.series?.fase_E), D: intervalosApoio(R.series?.fase_D) },
    cm: { oscilacao: r1(medianaA(osc)), lateral: r1(medianaA(lat)), passadas: osc.length },
    quadros, avisos: P.cm_por_px ? [] : ["Sem a altura do paciente, as distâncias do centro de massa saem em % do comprimento da perna."],
    referencias: REFERENCIAS_CICLO,
  };
}
