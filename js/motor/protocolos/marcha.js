// MARCHA, esteira ou corredor (porta de protocolos/marcha.py).
// Vista lateral: eventos de contato e retirada do pé (Zeni et al. 2008), cadência, tempo de apoio,
// simetria e ângulos de joelho, coxa, tornozelo, pé e tronco por ciclo.
// Vista frontal: queda contralateral da pelve, inclinação lateral do tronco, valgo e largura do passo.
import * as np from "../np.js";
import * as B from "../biomec.js";
import { LADO, OUTRO, NOME_LADO, QUADRIL_E, QUADRIL_D, OMBRO_E, OMBRO_D, anguloVertical, anguloHorizontal,
  picos, mediaMovel, classificar, classificarFaixa, nota, ErroAnalise } from "../pose.js";

export const CODIGO = "marcha";
export const NOME = "Marcha";
export const APELIDOS = ["marcha", "gait", "caminhada", "andar", "treino de marcha", "esteira", "corredor"];
export const VISTAS = ["sagital", "frontal"];
export const DESCRICAO = "Ciclos de marcha: tempos, cadência, simetria e ângulos por ciclo.";
export const GRAVACAO = "Vista lateral (principal): celular parado na altura do quadril, perpendicular à direção " +
  "da marcha, a 3-4 m, corpo inteiro no quadro. Na esteira: 20-30 s depois de 1 min de " +
  "adaptação. No corredor: 3-4 passagens. Filme os dois lados para comparar. Para pelve e " +
  "joelho no plano frontal, filme também de frente ou de costas.";
export const REFERENCIAS = [
  "Zeni JA, Richards JG, Higginson JS. Gait Posture 2008;27(4):710-4 - eventos da marcha por cinemática.",
  "Perry J, Burnfield JM. Gait Analysis: Normal and Pathological Function - valores de referência.",
  "Bramah C et al. Am J Sports Med 2018;46(12):3023-31 - queda contralateral da pelve.",
];
export const LIMITES = {
  joelho_balanco: [55.0, 45.0],   // pico de flexão no balanço (maior é melhor)
  hiperextensao: [-3.0, -7.0],    // menor flexão no apoio (abaixo de 0 = hiperextensão)
  flexo_apoio: [15.0, 25.0],      // flexão residual no apoio (marcha agachada)
  coxa_extensao: [10.0, 5.0],     // coxa atrás da vertical no fim do apoio (maior é melhor)
  pe_contato: [5.0, 0.0],         // ponta do pé para cima no contato (calcanhar primeiro)
  apoio_pct: [57.0, 66.0, 4.0],   // faixa esperada + margem
  tronco_flexao: [10.0, 20.0],
  simetria: [5.0, 10.0],          // % de diferença entre lados
  cpd: [5.0, 8.0],                // frontal: queda contralateral da pelve
  tronco_lateral: [5.0, 8.0],
  valgo: [8.0, 12.0],
};
export const PESOS = { joelho_balanco: 20, joelho_apoio: 20, coxa_extensao: 15, pe_contato: 15, apoio_pct: 10,
  tronco_flexao: 10, cpd: 30, tronco_lateral: 20, valgo: 25 };
export const DICAS = {
  joelho_balanco: "Pouca flexão do joelho no balanço ({v:.0f}°; esperado ~60°). Marcha rígida: treinar a fase de balanço.",
  joelho_apoio_hiper: "Joelho em hiperextensão no apoio ({v:.0f}°). Trabalhar controle do joelho na resposta à carga.",
  joelho_apoio_flexo: "Joelho não estende no apoio ({v:.0f}° de flexão). Marcha agachada: rever extensão e força.",
  coxa_extensao: "Pouca extensão do quadril no fim do apoio ({v:.0f}°). Passo curto atrás: mobilidade e força de extensores.",
  pe_contato: "Contato inicial sem calcanhar (pé {v:.0f}°). Estimular o contato pelo calcanhar.",
  apoio_pct: "Tempo de apoio fora do esperado ({v:.0f}% do ciclo).",
  tronco_flexao: "Tronco inclinado à frente ({v:.0f}°). Manter o tronco mais alto.",
  cpd: "A pelve cai {v:.0f}° do lado do balanço (sinal de Trendelenburg). Fortalecer abdutores do quadril.",
  tronco_lateral: "Tronco inclina {v:.0f}° para o lado do apoio (compensação). Controle de tronco e quadril.",
  valgo: "Joelho entra {v:.0f}° para dentro no apoio. Controle de quadril e alinhamento do joelho.",
};

// ValueError do numpy (fatia vazia ou só NaN): o ciclo é descartado, como no Python
class ErroValor extends Error { constructor(m) { super(m); this.name = "ValueError"; } }
const med = arr => np.mediana(Float64Array.from(arr));
const fat = (x, s, e) => B.sel(x, { start: s, stop: e });
function nanminE(v) { if (!v.length) throw new ErroValor("zero-size array to reduction operation fmin which has no identity"); return np.nanmin(v); }
function nanmaxE(v) { if (!v.length) throw new ErroValor("zero-size array to reduction operation fmax which has no identity"); return np.nanmax(v); }
function argE(k) { if (k < 0) throw new ErroValor("All-NaN slice encountered"); return k; }

function periodo(sinal, fps) {   // período da passada (s) pela autocorrelação
  let s = Float64Array.from(Array.from(sinal).filter(np.fin));
  if (s.length < fps * 2) return 1.1;
  s = np.menosEsc(s, np.media(s));
  const ac = np.autocorr(s), a0 = ac[0] + 1e-9;
  for (let i = 0; i < ac.length; i++) ac[i] /= a0;
  const a = Math.trunc(0.6 * fps), b = Math.min(ac.length - 1, Math.trunc(2.2 * fps));
  if (b <= a) return 1.1;
  return (a + np.nanargmax(ac.subarray(a, b))) / fps;
}

function dicaBruta(c) {
  let cid = c.id;
  if (cid === "joelho_apoio") cid = (c.valor || 0) < 0 ? "joelho_apoio_hiper" : "joelho_apoio_flexo";
  const modelo = DICAS[cid];
  if (!modelo) return c.nome;
  try { return np.formatar(modelo, { v: c.valor !== null && c.valor !== undefined ? c.valor : 0 }); }
  catch (e) { return c.nome; }
}
const dicaM = c => np.virgula(dicaBruta(c));

export function analisar(P, op = {}) {
  const vista = op.vista || P.vista || "sagital";
  if (vista === "frontal") return frontal(P, op);
  return sagital(P, op, vista);
}

// ------------------------------------------------------------------ lateral
function sagital(P, op, vista) {
  const avisos = [];
  if (vista === "obliqua") avisos.push("Câmera em diagonal: os ângulos laterais ficam distorcidos. Filme de lado, perpendicular à marcha.");
  const trocas = P.corrigirTrocaPernas();
  const d = P.direcao();
  const perto = op.perna || P.ladoPertoCamera();
  const pelve = P.meio(QUADRIL_E, QUADRIL_D);
  const tronco = B.tronco_sagital(P, d);
  const pernaPx = B.perna_px(P);

  const ang = {}, ev = {};
  for (const l of ["E", "D"]) {
    const S = LADO[l], c = P.p(S.calcanhar), p = P.p(S.pe);
    ang[l] = { joelho: B.joelho_sagital(P, l, d), coxa: B.coxa_sagital(P, l, d), tornozelo: B.tornozelo_sagital(P, l, d), pe: B.pe_sagital(P, l, d) };
    const calcRel = np.mapa(P.n, i => (c.x[i] - pelve.x[i]) * d);
    const peRel = np.mapa(P.n, i => (p.x[i] - pelve.x[i]) * d);
    const per = periodo(calcRel, P.fps);
    const amp = np.nanpercentil(calcRel, 95) - np.nanpercentil(calcRel, 5);
    const hs = Array.from(picos(calcRel, P.fps, 0.6 * per, 0.3 * amp));
    const amp2 = np.nanpercentil(peRel, 95) - np.nanpercentil(peRel, 5);
    const to = Array.from(picos(np.negV(peRel), P.fps, 0.6 * per, 0.3 * amp2));
    ev[l] = { hs, to, periodo: per };
  }

  const ciclos = [];
  const fase = { E: new Int8Array(P.n).fill(-1), D: new Int8Array(P.n).fill(-1) };   // 1 = apoio, 0 = balanço
  for (const l of ["E", "D"]) {
    const { hs, to, periodo: per } = ev[l];
    for (let k = 0; k + 1 < hs.length; k++) {
      const a = hs[k], b = hs[k + 1];
      const dur = (b - a) / P.fps;
      if (!(0.55 * per <= dur && dur <= 1.6 * per) || !(0.6 <= dur && dur <= 3.0)) continue;
      const tt = to.filter(x => a < x && x < b);
      if (!tt.length) continue;
      const t = tt[0];
      if (t - a < 3 || b - t < 3) continue;
      let c;
      try { c = ciclo(P, l, a, t, b, ang[l], tronco, l === perto); }
      catch (e) { if (e instanceof ErroValor) continue; throw e; }
      fase[l].fill(1, a, t);
      fase[l].fill(0, t, b);
      ciclos.push(c);
    }
  }
  if (!ciclos.length) throw new ErroAnalise("não encontrei ciclos de marcha. Confira se o paciente aparece inteiro, de lado, andando.");
  ciclos.sort((x, y) => x.ini - y.ini);
  ciclos.forEach((c, i) => { c.n = i + 1; });

  // espaço-temporal
  const todos = [];
  for (const l of ["E", "D"]) for (const x of ev[l].hs) todos.push([x, l]);
  todos.sort((p, q) => (p[0] - q[0]) || (p[1] < q[1] ? -1 : (p[1] > q[1] ? 1 : 0)));
  const passos = [];
  for (let k = 0; k + 1 < todos.length; k++) {
    const [a, la] = todos[k], [b, lb] = todos[k + 1];
    const dt = (b - a) / P.fps;
    if (la !== lb && 0.25 < dt && dt < 1.5) passos.push(dt);
  }
  const cad = passos.length ? 60.0 / med(passos) : null;
  const estab = {};
  for (const l of ["E", "D"]) {
    const cl = ciclos.filter(c => c.lado === l);
    if (!cl.length) continue;
    const ps = Float64Array.from(cl.map(c => c.passada_s));
    estab[l] = { passada_s: np.num(np.mediana(ps), 2), apoio_pct: np.num(med(cl.map(c => c.apoio_pct))),
      variabilidade_pct: cl.length > 2 ? np.num(100 * np.dp(ps) / np.media(ps)) : null };
  }
  const simetria = {};
  if (estab.E && estab.D) for (const k of ["apoio_pct", "passada_s"]) {
    const a = estab.E[k], b = estab.D[k];
    if (a && b) simetria[k] = np.num(100 * Math.abs(a - b) / ((a + b) / 2));
  }
  const esteira = np.nanpercentil(pelve.x, 95) - np.nanpercentil(pelve.x, 5) < 0.6 * pernaPx;
  let passoCm = null;
  if (esteira && op.velocidade_esteira && cad) passoCm = Number(op.velocidade_esteira) / 3.6 * 100 / (cad / 60.0);
  else if (!esteira && P.cm_por_px) {
    const dist = todos.map(([x, l]) => Math.abs(P.p(LADO[l].calcanhar).x[x] - P.p(LADO[OUTRO[l]].calcanhar).x[x]) * P.cm_por_px);
    passoCm = dist.length ? med(dist) : null;
  }
  if (trocas > P.n * 0.05) avisos.push("As pernas se cruzam muito na imagem; confira os ângulos do lado mais distante.");
  avisos.push(`Lado ${NOME_LADO[perto]} mais perto da câmera: medidas mais confiáveis. Lado ${NOME_LADO[OUTRO[perto]]} é estimado.`);

  const stSim = Object.keys(simetria).length ? classificar(simetria.apoio_pct, LIMITES.simetria[0], LIMITES.simetria[1]) : "sem_dado";
  const resumo = resumoM(ciclos, perto);
  Object.assign(resumo, { cadencia: np.num(cad), esteira: !!esteira, passo_cm: np.num(passoCm), por_lado: estab,
    simetria, simetria_status: stSim, lado_confiavel: NOME_LADO[perto] });
  const A = ang[perto];
  return {
    teste: CODIGO, nome: NOME, vista: "sagital", reps: ciclos, unidade_rep: "ciclo", resumo,
    series: { principal: Float64Array.from(A.joelho), lado: new Array(P.n).fill(perto), fase_E: fase.E, fase_D: fase.D },
    eventos: Object.fromEntries(["E", "D"].map(l => [l, { contato: ev[l].hs.slice(), retirada: ev[l].to.slice() }])),
    principal: { nome: `Flexão do joelho (${NOME_LADO[perto]})`, unid: "°", faixas: null },
    ao_vivo: [
      { rotulo: "Joelho", serie: A.joelho, unid: "°", faixas: null, pontos: LADO[perto].joelho },
      { rotulo: "Coxa (quadril)", serie: A.coxa, unid: "°", faixas: null, pontos: LADO[perto].quadril },
      { rotulo: "Tornozelo", serie: A.tornozelo, unid: "°", faixas: null, pontos: LADO[perto].tornozelo },
      { rotulo: "Tronco à frente", serie: tronco, unid: "°", faixas: LIMITES.tronco_flexao, pontos: LADO[perto].ombro },
    ],
    desenho: { modo: "sagital_marcha", lado: perto },
    avisos, referencias: REFERENCIAS,
  };
}

function ciclo(P, l, a, t, b, A, tronco, confiavel) {
  const n = b - a;
  const j = A.joelho, cx = A.coxa, tz = A.tornozelo, pe = A.pe;
  const apoioIni = a + Math.max(1, Math.trunc(0.1 * n)), apoioFim = Math.max(a + 2, t);
  const joelhoIc = np.nanmedia(fat(j, Math.max(0, a - 1), a + 2));
  const vApoio = fat(j, apoioIni, apoioFim);
  const joelhoMin = nanminE(vApoio);
  const iMin = apoioIni + argE(np.nanargmin(vApoio));
  const vBal = fat(j, t, b + 1);
  const joelhoBal = nanmaxE(vBal);
  const iBal = t + argE(np.nanargmax(vBal));
  const vCx = fat(cx, a, t + 1);
  const coxaExt = -nanminE(vCx);
  const iExt = a + argE(np.nanargmin(vCx));
  const peIc = np.nanmedia(fat(pe, Math.max(0, a - 1), a + 2));
  const tr = np.nanmedia(fat(tronco, a, b));
  const apoioPct = 100.0 * (t - a) / n;
  const checks = [];
  checks.push({ id: "joelho_balanco", nome: "Flexão do joelho no balanço", valor: np.num(joelhoBal), unid: "°",
    status: classificar(joelhoBal, LIMITES.joelho_balanco[0], LIMITES.joelho_balanco[1], false),
    peso: PESOS.joelho_balanco, quadro: iBal, criterio: "esperado ~60° (ok > 55°)" });
  let st, crit;
  if (joelhoMin < 0) {
    st = classificar(joelhoMin, LIMITES.hiperextensao[0], LIMITES.hiperextensao[1], false);
    crit = `sem hiperextensão (ok > ${np.fixoPy(LIMITES.hiperextensao[0], 0)}°)`;
  } else {
    st = classificar(joelhoMin, LIMITES.flexo_apoio[0], LIMITES.flexo_apoio[1]);
    crit = `estende no apoio (ok < ${np.fixoPy(LIMITES.flexo_apoio[0], 0)}° de flexão)`;
  }
  checks.push({ id: "joelho_apoio", nome: "Extensão do joelho no apoio", valor: np.num(joelhoMin), unid: "°",
    status: st, peso: PESOS.joelho_apoio, quadro: iMin, criterio: crit });
  checks.push({ id: "coxa_extensao", nome: "Extensão do quadril (fim do apoio)", valor: np.num(coxaExt), unid: "°",
    status: classificar(coxaExt, LIMITES.coxa_extensao[0], LIMITES.coxa_extensao[1], false),
    peso: PESOS.coxa_extensao, quadro: iExt, criterio: "coxa atrás da vertical (ok ≥ 10°)" });
  checks.push({ id: "pe_contato", nome: "Contato pelo calcanhar", valor: np.num(peIc), unid: "°",
    status: classificar(peIc, LIMITES.pe_contato[0], LIMITES.pe_contato[1], false),
    peso: PESOS.pe_contato, quadro: a, criterio: "ponta do pé para cima no contato (ok ≥ 5°)" });
  checks.push({ id: "apoio_pct", nome: "Tempo de apoio", valor: np.num(apoioPct), unid: "% ciclo",
    status: classificarFaixa(apoioPct, ...LIMITES.apoio_pct), peso: PESOS.apoio_pct,
    quadro: t, criterio: "esperado 57-66% do ciclo" });
  checks.push({ id: "tronco_flexao", nome: "Tronco alinhado", valor: np.num(tr), unid: "°",
    status: classificar(tr, LIMITES.tronco_flexao[0], LIMITES.tronco_flexao[1]), peso: PESOS.tronco_flexao,
    quadro: a + Math.floor(n / 2), criterio: "inclinação à frente: ok < 10°" });
  const resp = { start: a, stop: a + Math.max(2, Math.trunc(0.2 * n)) };
  const dfMax = np.nanmax(fat(tz, a, t + 1));
  const pfRet = np.nanmin(fat(tz, Math.max(a, t - 3), Math.min(b, t + 4)));
  const coxaFlex = np.nanmax(fat(cx, t, b + 1));
  checks.push(
    B.check("joelho_contato", "Joelho no contato inicial", joelhoIc, "°", { quadro: a, painel: false, criterio: "~0-5° (Perry)" }),
    B.check("joelho_resposta", "Flexão do joelho na resposta à carga", B.maxv(j, resp), "°", { quadro: B.argmaxv(j, resp),
      painel: false, criterio: "~15-20° no início do apoio (Perry)" }),
    B.check("tornozelo_df", "Dorsiflexão máxima no apoio", dfMax, "°", { quadro: a, painel: false }),
    B.check("tornozelo_pf", "Flexão plantar na retirada", pfRet, "°", { quadro: t, painel: false,
      criterio: "~15-20° de flexão plantar na retirada (Perry)" }),
    B.check("coxa_flexao", "Flexão do quadril no balanço", coxaFlex, "°", { quadro: t, painel: false, criterio: "~25-30° (Perry)" }),
    B.check("balanco_pct", "Tempo de balanço", 100.0 - apoioPct, "% ciclo", { quadro: t, painel: false }),
    B.check("passada_s", "Duração da passada", n / P.fps, "s", { quadro: a, painel: false }),
  );
  if (!confiavel) for (const c of checks) c.peso = c.peso * 0.5;
  const pior = B.piores(checks);
  return { lado: l, ini: a, fundo: t, fim: b, quadro_chave: pior.length ? Math.trunc(pior[0].quadro) : Math.trunc(a + Math.floor(n / 3)),
    passada_s: np.num(n / P.fps, 2), apoio_pct: np.num(apoioPct), confiavel,
    nota: nota(checks), checks,
    dica: pior.length ? dicaM(pior[0]) : "Ciclo dentro do esperado.",
    detalhes: { joelho_contato: np.num(joelhoIc), tornozelo_df_max: np.num(dfMax), tornozelo_pf_retirada: np.num(pfRet),
      coxa_flexao_max: np.num(coxaFlex) } };
}

function resumoM(ciclos, perto) {
  const lados = {};
  for (const l of ["E", "D"]) {
    const cl = ciclos.filter(c => c.lado === l);
    if (!cl.length) continue;
    const notas = cl.filter(c => c.nota !== null && c.nota !== undefined).map(c => c.nota);
    const metr = {}, ordem = [], info = {};
    for (const c of cl) for (const c2 of c.checks) if (!ordem.includes(c2.id)) { ordem.push(c2.id); info[c2.id] = [c2.nome, c2.unid]; }
    for (const cid of ordem) {
      const vals = [];
      for (const c of cl) for (const c2 of c.checks) if (c2.id === cid && c2.valor !== null && c2.valor !== undefined) vals.push(c2.valor);
      if (vals.length) {
        const v = Float64Array.from(vals);
        metr[cid] = { media: np.num(np.media(v)), dp: np.num(np.dp(v)), max: np.num(Math.max(...vals)),
          min: np.num(Math.min(...vals)), nome: info[cid][0], unid: info[cid][1] };
      }
    }
    const cont = {}, ordC = [];
    for (const c of cl) for (const k of c.checks) if (k.status === "alterado" || k.status === "atencao") {
      if (!cont[k.id]) { cont[k.id] = []; ordC.push(k.id); }
      cont[k.id].push(k);
    }
    const nomes = {};
    for (const c of cl) for (const k of c.checks) nomes[k.id] = k.nome;
    const achados = B.chaveSort(ordC.map(k => [k, cont[k]]), kv => [-kv[1].filter(x => x.status === "alterado").length, -kv[1].length]);
    let dica = "Padrão dentro do esperado nos ciclos analisados.";
    if (achados.length) {
      const ks = achados[0][1];
      dica = dicaM(B.maxPor(ks, k => Math.abs(k.valor || 0))) + ` (${ks.length} de ${cl.length} ciclos)`;
    }
    lados[l] = { perna: NOME_LADO[l], repeticoes: cl.length, confiavel: l === perto || perto === null,
      nota: notas.length ? np.round(np.media(Float64Array.from(notas)), 0) : null, metricas: metr,
      achados: achados.map(([k, v]) => ({ id: k, nome: nomes[k] ?? k, reps: v.length, alterado: v.filter(x => x.status === "alterado").length })),
      dica_principal: dica };
  }
  const base = ciclos.filter(c => c.nota !== null && c.nota !== undefined && (c.confiavel || perto === null)).map(c => c.nota);
  return { nota: base.length ? np.round(np.media(Float64Array.from(base)), 0) : null, lados };
}

// ------------------------------------------------------------------ frontal
function frontal(P, op) {
  const avisos = [];
  const pelve = P.meio(QUADRIL_E, QUADRIL_D), ombros = P.meio(OMBRO_E, OMBRO_D);
  const troncoPx = np.mapa(P.n, i => Math.hypot(ombros.x[i] - pelve.x[i], ombros.y[i] - pelve.y[i]));
  const estavel = np.nandp(troncoPx) / np.pyMax(np.nanmedia(troncoPx), 1) < 0.08;   // esteira (distância constante)
  const ciclos = [];
  const fase = { E: new Int8Array(P.n).fill(-1), D: new Int8Array(P.n).fill(-1) };
  const principal = np.full(P.n);
  const ladoQ = new Array(P.n).fill("");
  const eventos = {};
  const valgoL = {};
  for (const l of ["E", "D"]) {
    const A = LADO[l], O = LADO[OUTRO[l]];
    const y = P.p(A.tornozelo).y;
    const yd = np.sub(y, mediaMovel(y, P.fps * 1.5));
    const per = periodo(yd, P.fps);
    const amp = np.nanpercentil(yd, 95) - np.nanpercentil(yd, 5);
    const pk = Array.from(picos(yd, P.fps, 0.6 * per, 0.3 * amp));
    const vl = Array.from(picos(np.negV(yd), P.fps, 0.6 * per, 0.3 * amp));
    eventos[l] = { apoio_medio: pk.slice() };
    const valgo = valgoL[l] = B.fppa(P, l);
    const ob = B.queda_pelve(P, l);              // + = quadril do balanço mais baixo
    const obBase = np.nanmediana(ob);
    const tr = B.tronco_lateral(P, l);           // + = tronco para o lado do apoio
    const trBase = np.nanmediana(tr);
    const adq = B.aducao_quadril(P, l), adf = B.aducao_femoral(P, l);
    for (const p of pk) {
      const antes = vl.filter(v => v < p), depois = vl.filter(v => v > p);
      if (!antes.length || !depois.length) continue;
      const a = antes[antes.length - 1], b = depois[0];
      const dur = (b - a) / P.fps;
      if (!(0.25 * per <= dur && dur <= 1.2 * per)) continue;
      const jan = { start: a, stop: b + 1 };
      fase[l].fill(1, a, b);
      const obJ = np.menosEsc(B.sel(ob, jan), obBase);
      for (let i = a; i <= b && i < P.n; i++) { principal[i] = ob[i] - obBase; ladoQ[i] = l; }
      const cpd = np.nanmax(obJ);
      const tl = np.nanmax(np.menosEsc(B.sel(tr, jan), trBase));
      const vg = np.nanmax(fat(valgo, a, a + Math.max(2, Math.trunc(0.6 * (b - a)))));
      const kc = np.nanargmax(obJ);
      if (kc < 0) throw new ErroValor("All-NaN slice encountered");
      const checks = [
        { id: "cpd", nome: "Pelve nivelada no apoio", valor: np.num(cpd), unid: "°",
          status: classificar(cpd, LIMITES.cpd[0], LIMITES.cpd[1]), peso: PESOS.cpd, quadro: a + kc,
          criterio: `queda do lado do balanço: ok < ${np.fixoPy(LIMITES.cpd[0], 0)}°` },
        { id: "tronco_lateral", nome: "Tronco sem inclinar", valor: np.num(tl), unid: "°",
          status: classificar(tl, LIMITES.tronco_lateral[0], LIMITES.tronco_lateral[1]), peso: PESOS.tronco_lateral, quadro: p,
          criterio: `para o lado do apoio: ok < ${np.fixoPy(LIMITES.tronco_lateral[0], 0)}°` },
        { id: "valgo", nome: "Joelho alinhado no apoio", valor: np.num(vg), unid: "°",
          status: classificar(vg, LIMITES.valgo[0], LIMITES.valgo[1]), peso: PESOS.valgo, quadro: p,
          criterio: `valgo: ok < ${np.fixoPy(LIMITES.valgo[0], 0)}°` },
        B.check("aducao_quadril", "Adução do quadril", B.maxv(adq, jan), "°", { quadro: B.argmaxv(adq, jan),
          painel: false, criterio: "coxa em relação à pelve (2D)" }),
        B.check("aducao_femoral", "Adução do fêmur", B.maxv(adf, jan), "°", { quadro: B.argmaxv(adf, jan), painel: false }),
      ];
      if (estavel && P.cm_por_px) {
        const larg = Math.abs(P.p(A.tornozelo).x[p] - P.p(O.tornozelo).x[p]) * P.cm_por_px;
        checks.push({ id: "largura", nome: "Largura do passo", valor: np.num(larg), unid: "cm",
          status: "info", peso: 0, quadro: p, criterio: "referência ~5-13 cm" });
      }
      const pior = B.piores(checks);
      ciclos.push({ lado: l, ini: a, fundo: p, fim: b, quadro_chave: pior.length ? Math.trunc(pior[0].quadro) : p, confiavel: true,
        nota: nota(checks), checks, dica: pior.length ? dicaM(pior[0]) : "Apoio dentro do esperado." });
    }
  }
  if (!ciclos.length) throw new ErroAnalise("não encontrei os apoios da marcha na vista frontal.");
  ciclos.sort((x, y) => x.ini - y.ini);
  ciclos.forEach((c, i) => { c.n = i + 1; });
  if (!estavel) avisos.push("O paciente muda de distância da câmera: ângulos valem, larguras em cm não.");
  const resumo = resumoM(ciclos, null);
  const obAll = anguloHorizontal(P.p(23), P.p(24));
  const pelveViva = np.absV(np.menosEsc(obAll, np.nanmediana(obAll)));
  const trAll = anguloVertical(pelve, ombros, 1);
  const troncoVivo = np.absV(np.menosEsc(trAll, np.nanmediana(trAll)));
  const valgoVivo = np.full(P.n);
  for (const l of ["E", "D"]) for (let i = 0; i < P.n; i++) if (fase[l][i] === 1) valgoVivo[i] = valgoL[l][i];
  return { teste: CODIGO, nome: NOME, vista: "frontal", reps: ciclos, unidade_rep: "apoio",
    ao_vivo: [
      { rotulo: "Queda da pelve", serie: pelveViva, unid: "°", faixas: LIMITES.cpd, pontos: null },
      { rotulo: "Tronco (lateral)", serie: troncoVivo, unid: "°", faixas: LIMITES.tronco_lateral, pontos: null },
      { rotulo: "Valgo no apoio", serie: valgoVivo, unid: "°", faixas: LIMITES.valgo, pontos: null },
    ],
    desenho: { modo: "frontal_marcha" }, resumo,
    series: { principal, lado: ladoQ, fase_E: fase.E, fase_D: fase.D },
    eventos,
    principal: { nome: "Queda da pelve", unid: "°", faixas: LIMITES.cpd },
    avisos, referencias: REFERENCIAS };
}
