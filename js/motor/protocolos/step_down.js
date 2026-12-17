// STEP DOWN e agachamento unipodal (porta de protocolos/step_down.py).
import * as np from "../np.js";
import * as B from "../biomec.js";
import { LADO, OUTRO, NOME_LADO, QUADRIL_E, QUADRIL_D, OMBRO_E, OMBRO_D, angulo3, desvioLateral, anguloVertical,
  anguloHorizontal, classificar, nota, ErroAnalise } from "../pose.js";

export const CODIGO = "step_down";
export const NOME = "Step down";
export const APELIDOS = ["step down", "step-down", "lateral step down", "lsdt", "descida do degrau", "degrau",
  "agachamento unipodal", "single leg squat", "agachamento em uma perna"];
export const VISTAS = ["frontal", "sagital"];
export const DESCRICAO = "Descida controlada do degrau em apoio unipodal. Avalia alinhamento do joelho, pelve, tronco, estabilidade e controle.";
export const GRAVACAO = "Celular parado, de frente para o paciente, na altura do quadril, a 3-4 m. Corpo inteiro no quadro, inclusive os pés e o degrau (15-20 cm). Mãos na cintura. 3 a 5 repetições, descendo até o calcanhar livre tocar o chão. Grave cada perna (pode ser no mesmo vídeo).";
export const REFERENCIAS = [
  "Piva SR et al. BMC Musculoskelet Disord 2006;7:33 - qualidade de movimento no step down (0-6).",
  "Munro A, Herrington L, Carolan M. J Sport Rehabil 2012;21(1):7-11 - FPPA 2D: EPM 2,7-3,0 graus; diferenca minima detectavel 7,5-8,9 graus.",
];
export const LIMITES = {
  valgo: [10.0, 15.0], pelve: [5.0, 8.0], tronco: [5.0, 10.0], joelho_pe_cm: [1.0, 3.5], joelho_pe_pct: [2.5, 9.0],
  oscilacao: [2.0, 4.0], descida: [1.0, 0.6], tronco_flexao: [30.0, 45.0],
};
export const PESOS = { valgo: 30, pelve: 20, tronco: 15, joelho_pe: 15, oscilacao: 10, bracos: 5, descida: 5 };
export const DICAS = {
  valgo: "Joelho entrou {v:.0f}° para dentro (valgo). Oriente alinhar o joelho com o 2º dedo do pé na descida.",
  pelve: "A pelve caiu {v:.0f}° do lado livre. Sinal de controle de abdutores do quadril de apoio.",
  tronco: "Tronco inclinou {v:.0f}° para o lado {lado}. Manter o tronco alto e estável.",
  joelho_pe: "Joelho passou para dentro do pé ({v}). Joelho na direção do 2º dedo.",
  oscilacao: "O joelho oscilou durante a descida. Descer mais devagar, com controle.",
  bracos: "Os braços saíram da cintura para equilibrar.",
  descida: "Descida em {v:.1f} s. Descer em cerca de 2 s dá mais controle.",
  tronco_flexao: "Tronco inclinou {v:.0f}° à frente. Pode ser compensação de quadríceps/quadril.",
};
const ORDEM_STATUS = { alterado: 0, atencao: 1, ok: 2, sem_dado: 3, info: 4 };
const fatia = (n, a, b) => ({ start: Math.max(0, a), stop: Math.min(n, b + 1) });
const sel = (arr, j) => arr.subarray(Math.max(0, Math.min(j.start, arr.length)), Math.max(0, Math.min(j.stop, arr.length)));
const mascara = (arr, m) => Float64Array.from(Array.from(arr).filter((_, i) => m[i]));

function segmentar(P, sinal, ampMin) {
  return B.segmentar(P, sinal, ampMin, 0.8, 0.35, 0.4).map(r => ({ ini: r.ini, fundo: r.pico, fim: r.fim, prof_px: r.amp_px }));
}

function seriesFrontal(P, lado) {
  const A = LADO[lado], L = LADO[OUTRO[lado]];
  const qa = P.p(A.quadril), ja = P.p(A.joelho), ta = P.p(A.tornozelo), pa = P.p(A.pe), ql = P.p(L.quadril);
  const ms = Math.sign(np.nanmediana(np.mapa(P.n, i => ql.x[i] - qa.x[i])));
  const medial = Number.isNaN(ms) ? NaN : (ms || 1.0);
  const ang = angulo3(qa, ja, ta), dl = desvioLateral(qa, ja, ta);
  const valgo = np.mapa(P.n, i => { const d = Math.sign(dl[i] * medial); return (180.0 - ang[i]) * (d === 0 ? 1 : d); });
  const pelve = anguloHorizontal(qa, ql);
  const tronco = anguloVertical(P.meio(QUADRIL_E, QUADRIL_D), P.meio(OMBRO_E, OMBRO_D), -medial);
  const joelho_pe_px = np.mapa(P.n, i => (ja.x[i] - pa.x[i]) * medial);
  return { valgo, pelve, tronco, joelho_pe_px, medial };
}

function classePiva(total) { return total <= 1 ? "boa" : (total <= 3 ? "moderada" : "ruim"); }
function dicaBruta(c) {
  const modelo = DICAS[c.id] || c.nome, v = c.valor;
  if (c.id === "joelho_pe") return np.formatar(modelo, { v: `${v === null ? "None" : np.reprPy(v)} ${c.unid}` });
  try { return np.formatar(modelo, { v: v !== null && v !== undefined ? v : 0, lado: (c.extra || {}).lado || "" }); }
  catch (e) { return modelo; }
}
const dicaDe = c => np.virgula(dicaBruta(c));
const ordenarPiores = checks => checks.filter(c => c.status === "alterado" || c.status === "atencao")
  .map((c, i) => [c, i]).sort((a, b) => (ORDEM_STATUS[a[0].status] - ORDEM_STATUS[b[0].status]) || (b[0].peso - a[0].peso) || (a[1] - b[1])).map(x => x[0]);

export function analisar(P, op) {
  const vista = op.vista || P.vista || "frontal";
  if (vista === "sagital") return analisarSagital(P, op);
  const avisos = [];
  if (vista === "obliqua") avisos.push("Câmera em diagonal: os ângulos do plano frontal ficam distorcidos. Filme de frente.");
  const pelveY = P.meio(QUADRIL_E, QUADRIL_D).y;
  const pernaPx = (P.comprimento(23, 25) + P.comprimento(25, 27) + P.comprimento(24, 26) + P.comprimento(26, 28)) / 2;
  const canelaPx = (P.comprimento(25, 27) + P.comprimento(26, 28)) / 2;
  let reps = segmentar(P, pelveY, 0.05 * pernaPx);
  if (!reps.length) {
    const ye = P.p(27).y, yd = P.p(28).y;
    const livre = np.nanpercentil(ye, 95) - np.nanpercentil(ye, 5) > np.nanpercentil(yd, 95) - np.nanpercentil(yd, 5) ? ye : yd;
    reps = segmentar(P, livre, 0.05 * pernaPx);
  }
  if (!reps.length) throw new ErroAnalise("não encontrei descidas no vídeo. Confira se o paciente aparece inteiro e faz a descida.");
  const series = { E: seriesFrontal(P, "E"), D: seriesFrontal(P, "D") };
  const p5 = np.nanpercentil(pelveY, 5), p95 = np.nanpercentil(pelveY, 95);
  let base = Array.from(pelveY, v => v <= p5 + 0.15 * (p95 - p5));
  if (base.filter(Boolean).length < 3) { const p20 = np.nanpercentil(pelveY, 20); base = Array.from(pelveY, v => v <= p20); }
  const cm = P.cm_por_px;
  const mo = P.meio(OMBRO_E, OMBRO_D), mq = P.meio(QUADRIL_E, QUADRIL_D);
  const torsoM = np.nanmediana(np.mapa(P.n, i => Math.hypot(mo.x[i] - mq.x[i], mo.y[i] - mq.y[i])));

  const resultado = [];
  const ladoQuadro = new Array(P.n).fill("");
  for (const r of reps) {
    const jan = fatia(P.n, r.ini, r.fim);
    let apoio;
    if (op.perna) apoio = op.perna;
    else {
      const exc = {};
      for (const l of ["E", "D"]) { const ty = sel(P.p(LADO[l].tornozelo).y, jan); exc[l] = np.nanmax(ty) - np.nanmin(ty); }
      apoio = exc.E < exc.D ? "E" : "D";
    }
    const S = series[apoio], A = LADO[apoio];
    const centro = fatia(P.n, Math.trunc(r.fundo - 0.6 * (r.fundo - r.ini)), Math.trunc(r.fundo + 0.6 * (r.fim - r.fundo)));
    for (let i = jan.start; i < jan.stop; i++) ladoQuadro[i] = apoio;
    const checks = [];

    const v = sel(S.valgo, centro);
    const temV = np.algumFinito(v);
    const iV = temV ? centro.start + np.nanargmax(v) : r.fundo;
    const valgo = temV ? np.nanmax(v) : NaN;
    checks.push({ id: "valgo", nome: "Joelho alinhado (valgo)", valor: np.num(valgo), unid: "°",
      status: classificar(valgo, ...LIMITES.valgo), peso: PESOS.valgo,
      criterio: `ok < ${np.fixoPy(LIMITES.valgo[0], 0)}° | atenção até ${np.fixoPy(LIMITES.valgo[1], 0)}°` });

    const obBase = np.nanmediana(mascara(S.pelve, base));
    const queda = np.nanmax(np.menosEsc(sel(S.pelve, jan), obBase));
    checks.push({ id: "pelve", nome: "Pelve nivelada", valor: np.num(queda), unid: "°",
      status: classificar(queda, ...LIMITES.pelve), peso: PESOS.pelve,
      criterio: `queda do lado livre: ok < ${np.fixoPy(LIMITES.pelve[0], 0)}° | atenção até ${np.fixoPy(LIMITES.pelve[1], 0)}°` });

    const tr = np.menosEsc(sel(S.tronco, jan), np.nanmediana(mascara(S.tronco, base)));
    const temT = np.algumFinito(tr);
    const k = temT ? np.nanargmax(np.absV(tr)) : 0;
    const incl = temT ? Math.abs(tr[k]) : NaN;
    const ladoTr = tr[k] > 0 ? NOME_LADO[apoio] : NOME_LADO[OUTRO[apoio]];
    checks.push({ id: "tronco", nome: "Tronco estável", valor: np.num(incl), unid: "°",
      status: classificar(incl, ...LIMITES.tronco), peso: PESOS.tronco, extra: { lado: ladoTr },
      criterio: `inclinação lateral: ok < ${np.fixoPy(LIMITES.tronco[0], 0)}° | atenção até ${np.fixoPy(LIMITES.tronco[1], 0)}°` });

    const jpPx = S.joelho_pe_px[iV];
    let jp, lim, unid;
    if (cm) { jp = jpPx * cm; lim = LIMITES.joelho_pe_cm; unid = "cm"; }
    else { jp = 100.0 * jpPx / np.pyMax(canelaPx, 1); lim = LIMITES.joelho_pe_pct; unid = "% perna"; }
    const stJp = classificar(jp, ...lim);
    const pivaJoelho = jp >= lim[1] ? 2 : (jp >= lim[0] ? 1 : 0);
    checks.push({ id: "joelho_pe", nome: "Joelho sobre o pé", valor: np.num(jp), unid, status: stJp, peso: PESOS.joelho_pe,
      criterio: `para dentro do 2º dedo: ok < ${np.fixoPy(lim[0], 1)} | borda medial ≈ ${np.fixoPy(lim[1], 1)}` });

    const jx = P.p(A.joelho).x;
    const mm = np.mediaMovel(jx, P.fps * 0.5);
    const osc = np.mapa(P.n, i => jx[i] - mm[i]);
    const oscJ = sel(osc, jan);
    const oscil = 100.0 * Math.sqrt(np.nanmedia(np.mapa(oscJ.length, i => oscJ[i] ** 2))) / np.pyMax(canelaPx, 1);
    checks.push({ id: "oscilacao", nome: "Joelho estável", valor: np.num(oscil), unid: "% perna",
      status: classificar(oscil, ...LIMITES.oscilacao), peso: PESOS.oscilacao,
      criterio: `oscilação: ok < ${np.fixoPy(LIMITES.oscilacao[0], 0)} | atenção até ${np.fixoPy(LIMITES.oscilacao[1], 0)}` });

    let stB = "sem_dado", valB = null;
    const dist = ["E", "D"].map(l => { const pu = P.p(LADO[l].punho), qu = P.p(LADO[l].quadril); return np.mapa(P.n, i => Math.hypot(pu.x[i] - qu.x[i], pu.y[i] - qu.y[i]) / np.pyMax(torsoM, 1)); });
    const dmax = np.mapa(P.n, i => np.nanmax([dist[0][i], dist[1][i]]));
    if (np.nanmediana(mascara(dmax, base)) < 0.45) {
      valB = np.nanmax(sel(dmax, jan));
      stB = valB > 0.75 ? "alterado" : (valB > 0.6 ? "atencao" : "ok");
    }
    checks.push({ id: "bracos", nome: "Mãos na cintura", valor: np.num(valB, 2), unid: "",
      texto: { ok: "na cintura", atencao: "afastaram", alterado: "saíram", sem_dado: "não avaliado" }[stB],
      status: stB, peso: PESOS.bracos, criterio: "braços não saem para equilibrar (só avalia se começar com as mãos na cintura)" });

    const desc = (r.fundo - r.ini) / P.fps, subida = (r.fim - r.fundo) / P.fps;
    checks.push({ id: "descida", nome: "Descida controlada", valor: np.num(desc), unid: "s",
      status: classificar(desc, ...LIMITES.descida, false), peso: PESOS.descida, extra: { subida: np.num(subida) },
      criterio: `ok > ${np.fixoPy(LIMITES.descida[0], 1)} s | atenção até ${np.fixoPy(LIMITES.descida[1], 1)} s` });
    const janR = { start: r.ini, stop: r.fim + 1 };
    const adq = B.aducao_quadril(P, apoio), adf = B.aducao_femoral(P, apoio);
    const profV = cm ? r.prof_px * cm : 100.0 * r.prof_px / np.pyMax(pernaPx, 1);
    checks.push(
      B.check("aducao_quadril", "Adução do quadril", B.maxv(adq, janR), "°", { quadro: B.argmaxv(adq, janR), painel: false, criterio: "coxa em relação à pelve no plano frontal (2D)" }),
      B.check("aducao_femoral", "Adução do fêmur", B.maxv(adf, janR), "°", { quadro: B.argmaxv(adf, janR), painel: false, criterio: "coxa em relação à vertical" }),
      B.check("profundidade", "Profundidade (descida da pelve)", profV, cm ? "cm" : "% perna", { quadro: r.fundo, painel: false }),
      B.check("subida", "Tempo de subida", subida, "s", { quadro: r.fundo, painel: false }),
    );
    const prof = cm ? r.prof_px * cm : 100.0 * r.prof_px / np.pyMax(pernaPx, 1);
    const piva = { bracos: stB === "alterado" ? 1 : 0, tronco: incl >= LIMITES.tronco[0] ? 1 : 0, pelve: queda >= LIMITES.pelve[0] ? 1 : 0,
      joelho: pivaJoelho, estabilidade: oscil >= LIMITES.oscilacao[1] ? 1 : 0 };
    const total = piva.bracos + piva.tronco + piva.pelve + piva.joelho + piva.estabilidade;
    const pior = ordenarPiores(checks);
    resultado.push({ n: resultado.length + 1, lado: apoio, ini: r.ini, fundo: r.fundo, fim: r.fim, quadro_chave: Math.trunc(iV),
      nota: nota(checks), checks, dica: pior.length ? dicaDe(pior[0]) : "Boa repetição: alinhamento e controle dentro do esperado.",
      profundidade: np.num(prof), prof_unid: cm ? "cm" : "% perna", subida_s: np.num(subida),
      piva, piva_total: total, piva_classe: classePiva(total) });
  }
  const conta = l => resultado.filter(r => r.lado === l).length;
  const comum = conta("D") > conta("E") ? "D" : "E";
  const ladoQ = ladoQuadro.map(x => x || comum);
  const vivo = { valgo: np.full(P.n), pelve: np.full(P.n), tronco: np.full(P.n) };
  for (const l of ["E", "D"]) {
    const bp = np.nanmediana(mascara(series[l].pelve, base)), bt = np.nanmediana(mascara(series[l].tronco, base));
    for (let i = 0; i < P.n; i++) if (ladoQ[i] === l) {
      vivo.valgo[i] = series[l].valgo[i]; vivo.pelve[i] = series[l].pelve[i] - bp; vivo.tronco[i] = Math.abs(series[l].tronco[i] - bt);
    }
  }
  const y0 = np.nanmediana(mascara(pelveY, base));
  const descida = np.mapa(P.n, i => cm ? (pelveY[i] - y0) * cm : 100.0 * (pelveY[i] - y0) / np.pyMax(pernaPx, 1));
  const aoVivo = [
    { rotulo: "Valgo do joelho", serie: vivo.valgo, unid: "°", faixas: LIMITES.valgo, pontos: { E: LADO.E.joelho, D: LADO.D.joelho } },
    { rotulo: "Queda da pelve", serie: vivo.pelve, unid: "°", faixas: LIMITES.pelve, pontos: { E: LADO.D.quadril, D: LADO.E.quadril } },
    { rotulo: "Tronco (lateral)", serie: vivo.tronco, unid: "°", faixas: LIMITES.tronco, pontos: { E: LADO.E.ombro, D: LADO.D.ombro } },
    { rotulo: "Descida", serie: descida, unid: cm ? "cm" : "%", faixas: null, pontos: null },
  ];
  const R = montar(P, op, "frontal", resultado, vivo.valgo, ladoQ, avisos);
  R.ao_vivo = aoVivo;
  R.desenho = { modo: "frontal_unipodal" };
  return R;
}

function dicaResumo(rs) {
  const cont = {}, ordem = [];
  for (const r of rs) for (const c of r.checks) if (c.status === "alterado" || c.status === "atencao") { if (!cont[c.id]) { cont[c.id] = []; ordem.push(c.id); } cont[c.id].push(c); }
  if (!ordem.length) return "Movimento dentro do esperado em todas as repetições.";
  const [cid, cs] = B.maxPor(ordem.map(k => [k, cont[k]]), kv => [kv[1].filter(c => c.status === "alterado").length, kv[1].length, PESOS[kv[0]] || 0]);
  const pior = B.maxPor(cs, c => Math.abs(c.valor || 0));
  return dicaDe(pior) + ` (${cs.length} de ${rs.length} repetições)`;
}

function montar(P, op, vista, reps, principal, ladoQuadro, avisos) {
  const porLado = {}, ordemL = [];
  for (const r of reps) { if (!porLado[r.lado]) { porLado[r.lado] = []; ordemL.push(r.lado); } porLado[r.lado].push(r); }
  const resumoLados = {};
  for (const l of ordemL) {
    const rs = porLado[l];
    const notas = rs.filter(r => r.nota !== null).map(r => r.nota);
    const ordem = [], info = {};
    for (const r of rs) for (const c of r.checks) if (!ordem.includes(c.id)) { ordem.push(c.id); info[c.id] = [c.nome, c.unid]; }
    const metr = {};
    for (const cid of ordem) {
      const vals = []; for (const r of rs) for (const c of r.checks) if (c.id === cid && c.valor !== null && c.valor !== undefined) vals.push(c.valor);
      if (vals.length) { const v = Float64Array.from(vals); metr[cid] = { media: np.num(np.media(v)), dp: np.num(np.dp(v)), max: np.num(Math.max(...v)), min: np.num(Math.min(...v)), nome: info[cid][0], unid: info[cid][1] }; }
    }
    const ach = {}, ordA = [];
    for (const r of rs) for (const c of r.checks) if (c.status === "alterado" || c.status === "atencao") { if (!ach[c.id]) { ach[c.id] = []; ordA.push(c.id); } ach[c.id].push(c.status); }
    const lista = B.chaveSort(ordA.map(k => [k, ach[k]]), kv => [-kv[1].filter(s => s === "alterado").length, -kv[1].length]);
    const nomes = {}; for (const r of rs) for (const c of r.checks) nomes[c.id] = c.nome;
    const pivas = Float64Array.from(rs.map(r => r.piva_total ?? NaN));
    resumoLados[l] = {
      perna: NOME_LADO[l], repeticoes: rs.length, nota: notas.length ? np.round(np.media(Float64Array.from(notas)), 0) : null,
      metricas: metr,
      piva_media: vista === "frontal" ? np.num(np.media(pivas)) : null,
      piva_classe: vista === "frontal" ? classePiva(np.round(np.mediana(pivas), 0)) : null,
      achados: lista.map(([k, v]) => ({ id: k, nome: nomes[k] || k, reps: v.length, alterado: v.filter(s => s === "alterado").length })),
      dica_principal: dicaResumo(rs),
    };
  }
  const assimetria = {};
  if (Object.keys(resumoLados).length === 2) {
    for (const cid of ["valgo", "pelve", "tronco"]) {
      const a = (resumoLados.D.metricas[cid] || {}).media, b = (resumoLados.E.metricas[cid] || {}).media;
      if (a !== null && a !== undefined && b !== null && b !== undefined) assimetria[cid] = { direita: a, esquerda: b, diferenca: np.num(Math.abs(a - b)) };
    }
  }
  const notas = reps.filter(r => r.nota !== null).map(r => r.nota);
  return {
    teste: CODIGO, nome: op.nome_teste ? op.nome_teste : NOME, vista, reps,
    resumo: { nota: notas.length ? np.round(np.media(Float64Array.from(notas)), 0) : null, lados: resumoLados, assimetria },
    series: { principal, lado: ladoQuadro },
    principal: { nome: vista === "frontal" ? "Valgo do joelho" : "Flexão do joelho", unid: "°", faixas: vista === "frontal" ? LIMITES.valgo : null },
    avisos, referencias: REFERENCIAS,
  };
}

function analisarSagital(P, op) {
  const avisos = [];
  const pelveY = P.meio(QUADRIL_E, QUADRIL_D).y;
  const pernaPx = (P.comprimento(23, 25) + P.comprimento(25, 27) + P.comprimento(24, 26) + P.comprimento(26, 28)) / 2;
  const reps = segmentar(P, pelveY, 0.05 * pernaPx);
  if (!reps.length) throw new ErroAnalise("não encontrei descidas no vídeo.");
  const frente = P.direcao();
  const cm = P.cm_por_px;
  const resultado = [];
  const principal = np.full(P.n);
  const ladoQuadro = new Array(P.n).fill("");
  const tronco = anguloVertical(P.meio(QUADRIL_E, QUADRIL_D), P.meio(OMBRO_E, OMBRO_D), frente);
  for (const r of reps) {
    const jan = fatia(P.n, r.ini, r.fim);
    let apoio = op.perna;
    if (!apoio) {
      const exc = {};
      for (const l of ["E", "D"]) { const ty = sel(P.p(LADO[l].tornozelo).y, jan); exc[l] = np.nanmax(ty) - np.nanmin(ty); }
      apoio = exc.E < exc.D ? "E" : "D";
    }
    const A = LADO[apoio];
    const ang = angulo3(P.p(A.quadril), P.p(A.joelho), P.p(A.tornozelo));
    const flex = np.mapa(P.n, i => 180.0 - ang[i]);
    for (let i = jan.start; i < jan.stop; i++) { principal[i] = flex[i]; ladoQuadro[i] = apoio; }
    const iF = jan.start + np.nanargmax(sel(flex, jan));
    const checks = [];
    const fj = flex[iF];
    if (fj < 20) continue;
    checks.push({ id: "joelho_flexao", nome: "Flexão do joelho (profundidade)", valor: np.num(fj), unid: "°", status: "info", peso: 0,
      criterio: "referência: cerca de 60° num degrau de 20 cm" });
    const tf = np.nanmax(sel(tronco, jan));
    checks.push({ id: "tronco_flexao", nome: "Tronco à frente", valor: np.num(tf), unid: "°", status: classificar(tf, ...LIMITES.tronco_flexao), peso: 15,
      criterio: `ok < ${np.fixoPy(LIMITES.tronco_flexao[0], 0)}° | atenção até ${np.fixoPy(LIMITES.tronco_flexao[1], 0)}°` });
    const frentePx = (P.p(A.joelho).x[iF] - P.p(A.pe).x[iF]) * frente;
    const jf = cm ? frentePx * cm : 100.0 * frentePx / np.pyMax(pernaPx / 2, 1);
    checks.push({ id: "joelho_frente", nome: "Joelho à frente da ponta do pé", valor: np.num(jf), unid: cm ? "cm" : "% perna", status: "info", peso: 0,
      criterio: "informativo (depende da estratégia e da mobilidade do tornozelo)" });
    const desc = (r.fundo - r.ini) / P.fps;
    checks.push({ id: "descida", nome: "Descida controlada", valor: np.num(desc), unid: "s", status: classificar(desc, ...LIMITES.descida, false), peso: 5,
      criterio: `ok > ${np.fixoPy(LIMITES.descida[0], 1)} s` });
    checks.push(
      B.check("quadril_flexao", "Flexão do quadril (coxa)", B.coxa_sagital(P, apoio, frente)[iF], "°", { quadro: iF, painel: false, criterio: "estratégia de quadril x joelho" }),
      B.check("tibia", "Inclinação da tíbia (dorsiflexão)", B.tibia_sagital(P, apoio, frente)[iF], "°", { quadro: iF, painel: false, criterio: "dorsiflexão usada na descida; pouca dorsiflexão leva a compensações" }),
      B.check("subida", "Tempo de subida", (r.fim - r.fundo) / P.fps, "s", { quadro: r.fundo, painel: false }),
    );
    const pior = ordenarPiores(checks);
    resultado.push({ n: resultado.length + 1, lado: apoio, ini: r.ini, fundo: r.fundo, fim: r.fim, quadro_chave: Math.trunc(iF),
      nota: nota(checks), checks, dica: pior.length ? dicaDe(pior[0]) : "Repetição dentro do esperado na vista lateral.",
      piva_total: null, piva_classe: null });
  }
  if (!resultado.length) throw new ErroAnalise("não encontrei descidas com flexão de joelho no vídeo.");
  avisos.push("Vista lateral: valgo do joelho e pelve só aparecem na filmagem de frente.");
  const conta = l => resultado.filter(r => r.lado === l).length;
  const comum = conta("D") > conta("E") ? "D" : "E";
  const ladoQ = ladoQuadro.map(x => x || comum);
  const flexViva = np.full(P.n);
  for (const l of ["E", "D"]) {
    const A = LADO[l], ang = angulo3(P.p(A.quadril), P.p(A.joelho), P.p(A.tornozelo));
    for (let i = 0; i < P.n; i++) if (ladoQ[i] === l) flexViva[i] = 180.0 - ang[i];
  }
  const R = montar(P, op, "sagital", resultado, flexViva, ladoQ, avisos);
  R.ao_vivo = [
    { rotulo: "Flexão do joelho", serie: flexViva, unid: "°", faixas: null, pontos: { E: 25, D: 26 } },
    { rotulo: "Tronco à frente", serie: tronco, unid: "°", faixas: LIMITES.tronco_flexao, pontos: { E: 11, D: 12 } },
  ];
  R.desenho = { modo: "sagital_unipodal" };
  return R;
}
