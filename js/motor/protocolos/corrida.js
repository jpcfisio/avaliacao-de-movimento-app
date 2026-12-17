// CORRIDA, esteira ou pista (porta de protocolos/corrida.py; análise 2D de Souza 2016).
import * as np from "../np.js";
import * as B from "../biomec.js";
import { LADO, OUTRO, NOME_LADO, OMBRO_E, OMBRO_D, picos, mediaMovel, ErroAnalise } from "../pose.js";

export const CODIGO = "corrida";
export const NOME = "Corrida";
export const APELIDOS = ["corrida", "running", "analise da corrida", "analise de corrida", "correr", "run", "corrida na esteira", "biomecanica da corrida"];
export const VISTAS = ["sagital", "frontal"];
export const FPS_MAX = 120;
export const QUADROS_MAX = 2400;
export const CORTE_HZ = 12.0;
export const CAMERA_LENTA = true;
export const DESCRICAO = "Análise da corrida: tempos, cadência, padrão de pisada, sobrepasso, joelho, quadril, pelve, tronco e base do passo, apoio por apoio.";
export const GRAVACAO = "Na esteira, depois de 5 min de aquecimento no ritmo habitual de treino. LATERAL: celular parado na altura do quadril, perpendicular à esteira, a 2-3 m, corpo inteiro e pés visíveis. COSTAS: celular atrás da esteira, centralizado, na altura do joelho/quadril. Use câmera lenta (120-240 qps) se o celular permitir. 20-30 s de cada vista; filme os dois lados na lateral. Short e meia baixa ajudam o rastreamento. Informe a velocidade da esteira.";
export const REFERENCIAS = [
  "Souza RB. Phys Med Rehabil Clin N Am 2016;27(1):217-36 - análise 2D da corrida baseada em evidências.",
  "Altman AR, Davis IS. Gait Posture 2012;35(2):298-300 - ângulo do pé no contato e padrão de pisada.",
  "Bramah C et al. Am J Sports Med 2018;46(12):3023-31 - queda da pelve, tronco, joelho e tornozelo no contato em corredores lesionados.",
  "Dingenen B et al. Phys Ther Sport 2019;38:184-91 - vídeo 2D: queda da pelve, adução do fêmur e do quadril.",
  "Heiderscheit BC et al. Med Sci Sports Exerc 2011;43(2):296-302 - cadência +5-10% reduz carga em joelho e quadril.",
  "Napier C et al. J Appl Biomech 2019;35(1):1-8 - distância calcanhar-centro de massa e taxa de carga.",
  "Teng HL, Powers CM. J Orthop Sports Phys Ther 2014;44(10):785-92 - tronco à frente reduz a carga patelofemoral.",
  "Meardon SA, Derrick TR. J Biomech 2014;47(11):2738-44 - base estreita aumenta a carga na tíbia.",
  "Becker J et al. Med Sci Sports Exerc 2018;50(10):2092-100 - SETM: queda da pelve e eversão do retropé.",
];
export const LIMITES = { joelho_contato: [12.0, 6.0], tibia_contato: [8.0, 15.0], cpd: [5.0, 8.0], aducao_quadril: [12.0, 16.0],
  aducao_femoral: [8.0, 12.0], valgo: [8.0, 12.0], tronco_lateral: [5.0, 8.0], cruzamento: [10.0, 0.0] };
export const PESOS = { joelho_contato: 50, tibia_contato: 50, cpd: 30, aducao_quadril: 20, aducao_femoral: 10, valgo: 15, cruzamento: 15, tronco_lateral: 10 };
export const DICAS = {
  joelho_contato: "Joelho quase estendido ao tocar o solo ({v:.0f}°). Pisar com o joelho levemente flexionado, com o pé embaixo do corpo.",
  tibia_contato: "O pé toca o solo à frente do corpo (canela inclinada {v:.0f}°). Encurtar a passada: cadência +5-10%.",
  cpd: "A pelve cai {v:.0f}° do lado oposto ao apoio. Fortalecer abdutores do quadril e treinar o apoio unipodal.",
  aducao_quadril: "A coxa entra {v:.0f}° em adução no apoio. Controle de quadril e base do passo um pouco mais larga.",
  aducao_femoral: "O joelho se aproxima da linha média ({v:.0f}°). Controle de quadril e alinhamento joelho-pé.",
  valgo: "O joelho entra {v:.0f}° para dentro no apoio. Alinhamento do joelho e controle do quadril.",
  cruzamento: "O pé apoia perto ou além da linha média (passada cruzada). Correr com a base um pouco mais larga.",
  tronco_lateral: "O tronco inclina {v:.0f}° para o lado do apoio. Controle de tronco e quadril.",
};
const med = arr => np.mediana(Float64Array.from(arr));
const pyOr1 = v => (v === 0 ? 1.0 : v);      // "float(x) or 1.0" do Python (NaN continua NaN)

export function analisar(P, op = {}) {
  const vista = op.vista || P.vista || "sagital";
  if (vista === "frontal") return frontal(P, op);
  return sagital(P, op, vista);
}

function sagital(P, op, vista) {
  const avisos = [];
  if (vista === "obliqua") avisos.push("Câmera em diagonal: os ângulos laterais ficam distorcidos. Filme perpendicular à esteira.");
  const trocas = P.corrigirTrocaPernas();
  const d = P.direcao();
  const perto = op.perna || P.ladoPertoCamera();
  const L = B.perna_px(P);
  const pelve = P.meio(23, 24);
  const tronco = B.tronco_sagital(P, d);
  const ang = {};
  for (const l of ["E", "D"]) ang[l] = { joelho: B.joelho_sagital(P, l, d), coxa: B.coxa_sagital(P, l, d), tibia: np.negV(B.tibia_sagital(P, l, d)),
    tornozelo: B.tornozelo_sagital(P, l, d), pe: B.pe_sagital(P, l, d) };
  const cont = {}, fino = new Map(), chaveF = (l, a) => `${l}|${a}`;
  for (const l of ["E", "D"]) {
    const [lst, chao] = B.contatos(P, l, 0.03, null, 88);
    cont[l] = lst.filter(([a, b]) => a > 6 && b < P.n - 7 && 0.06 <= (b - a + 1) / P.fps && (b - a + 1) / P.fps <= 0.7);
    const y = B.ponto_baixo(P, l);
    for (const [a, b] of cont[l]) {
      const ic = B.refinar_voo(y, chao, a - 6, a)[1];
      const to = B.refinar_voo(y, chao, b + 1, b + 7)[0];
      fino.set(chaveF(l, a), [a - 1 <= ic && ic <= a + 3 ? ic : a, b - 3 <= to && to <= b + 1 ? to : b + 1]);
    }
  }
  const todos = [];
  for (const l of ["E", "D"]) for (const [a, b] of cont[l]) todos.push([a, b, l]);
  todos.sort((x, y) => (x[0] - y[0]) || (x[1] - y[1]) || (x[2] < y[2] ? -1 : (x[2] > y[2] ? 1 : 0)));
  if (todos.length < 3) throw new ErroAnalise("não encontrei apoios suficientes da corrida. Confira se os pés aparecem inteiros, de lado, com a câmera parada.");
  const passos = [];
  for (let k = 0; k < todos.length - 1; k++) {
    const [a1, b1, l1] = todos[k], [a2, , l2] = todos[k + 1];
    const dt = (a2 - a1) / P.fps;
    if (l1 !== l2 && 0.18 <= dt && dt <= 0.7)
      passos.push({ lado: l1, ic: a1, to: b1, prox: a2, dt, voo: Math.max(0.0, (fino.get(chaveF(l2, a2))[0] - fino.get(chaveF(l1, a1))[1]) / P.fps) });
  }
  const tcs = todos.map(([a, , l]) => { const fz = fino.get(chaveF(l, a)); return (fz[1] - fz[0]) / P.fps; });
  if (med(tcs) > 0.45 && passos.length && med(passos.map(p => p.voo)) === 0) avisos.push("Não há fase de voo: parece caminhada. Para marcha, use o teste 'marcha'.");
  const basePe = {};
  for (const l of ["E", "D"]) {
    const v = [];
    for (const [a, b] of cont[l]) { const s = a + Math.floor((b - a) / 3), e = a + Math.floor(2 * (b - a) / 3) + 1; for (let i = s; i < Math.min(e, P.n); i++) v.push(ang[l].pe[i]); }
    const vv = v.length ? Float64Array.from(v) : Float64Array.from([NaN]);
    basePe[l] = np.algumFinito(vv) ? np.nanmediana(vv) : 0.0;
  }
  const reps = [];
  todos.forEach(([a, b, l], k) => {
    const prox = todos.slice(k + 1).find(x => x[2] !== l);
    const nxt = prox ? prox[0] : null;
    const r = apoio(P, l, a, b, nxt, ang[l], tronco, pelve, d, L, basePe[l], l === perto, fino, chaveF);
    if (r) reps.push(r);
  });
  if (!reps.length) throw new ErroAnalise("não consegui medir os apoios da corrida.");
  reps.forEach((r, i) => { r.n = i + 1; });
  const resumo = B.resumo_lados(reps, DICAS, null, perto);
  const cad = passos.length ? 60.0 / med(passos.map(p => p.dt)) : null;
  const esteira = np.nanpercentil(pelve.x, 95) - np.nanpercentil(pelve.x, 5) < 0.6 * L;
  const vel = op.velocidade_esteira;
  const medidas = [B.medida("Cadência", cad, "passos/min", "aumentar 5-10% reduz a carga em joelho e quadril (Heiderscheit 2011)")];
  if (esteira && vel) medidas.push(B.medida("Velocidade da esteira", Number(vel), "km/h"));
  let passoCm = null;
  if (esteira && vel && cad) passoCm = Number(vel) / 3.6 * 100 / (cad / 60.0);
  else if (!esteira && P.cm_por_px) {
    const dist = passos.map(p => Math.abs(P.p(LADO[p.lado].calcanhar).x[p.ic] - P.p(LADO[OUTRO[p.lado]].calcanhar).x[p.prox]) * P.cm_por_px);
    passoCm = dist.length ? med(dist) : null;
  }
  if (passoCm) medidas.push(B.medida("Comprimento do passo", passoCm, "cm"));
  const porLado = {};
  for (const l of ["D", "E"]) {
    const tc = cont[l].map(([a]) => { const fz = fino.get(chaveF(l, a)); return 1000.0 * (fz[1] - fz[0]) / P.fps; });
    const voo = passos.filter(p => p.lado === l).map(p => 1000.0 * p.voo);
    if (!tc.length) continue;
    const passada = passos.length ? 2 * med(passos.map(p => p.dt)) : null;
    const df = passada ? 100.0 * med(tc) / 1000.0 / passada : null;
    const tipos = reps.filter(r => r.lado === l).map(r => r.tipo_pisada);
    let pisada = null;
    if (tipos.length) { const cnt = {}; for (const t of tipos) cnt[t] = (cnt[t] || 0) + 1; pisada = Object.keys(cnt).reduce((m, k) => (cnt[k] > cnt[m] ? k : m)); }
    porLado[l] = { contato_ms: np.num(med(tc)), voo_ms: voo.length ? np.num(med(voo)) : null, fator_carga_pct: np.num(df), pisada,
      pisada_pct: tipos.length ? np.num(100.0 * tipos.filter(t => t === pisada).length / tipos.length) : null };
    const rot = ` (${NOME_LADO[l]}${l === perto ? "" : ", estimado"})`;
    medidas.push(B.medida("Tempo de contato" + rot, med(tc), "ms"));
    if (voo.length) medidas.push(B.medida("Tempo de voo" + rot, med(voo), "ms"));
    if (df) medidas.push(B.medida("Fator de carga" + rot, df, "% da passada", "fração da passada com o pé no chão"));
    if (pisada) medidas.push(B.medida("Padrão de pisada" + rot, null, "", "Altman & Davis 2012", "info", `${pisada} em ${B.f(porLado[l].pisada_pct, 0)}% dos apoios`));
  }
  if (porLado.D && porLado.E && porLado.D.contato_ms && porLado.E.contato_ms) {
    const a = porLado.D.contato_ms, b = porLado.E.contato_ms;
    const sim = 100.0 * Math.abs(a - b) / ((a + b) / 2);
    medidas.push(B.medida("Diferença no tempo de contato D x E", sim, "%", "simétrico < 5%", B.classificar(sim, 5.0, 10.0)));
  }
  const osc = []; for (const r of reps) if (r.lado === perto) for (const c of r.checks) if (c.id === "oscilacao" && c.valor !== null && c.valor !== undefined) osc.push(c.valor);
  if (osc.length) medidas.push(B.medida("Oscilação vertical da pelve", med(osc), P.cm_por_px ? "cm" : "% perna", "cadência maior reduz a oscilação (Heiderscheit 2011)"));
  Object.assign(resumo, { cadencia: np.num(cad), esteira: !!esteira, passo_cm: np.num(passoCm), por_lado: porLado, lado_confiavel: NOME_LADO[perto], medidas });
  if (trocas > P.n * 0.05) avisos.push("As pernas se cruzam muito na imagem; confira os ângulos do lado mais distante.");
  avisos.push(`Lado ${NOME_LADO[perto]} mais perto da câmera: medidas mais confiáveis. Lado ${NOME_LADO[OUTRO[perto]]} é estimado (filme o outro lado).`);
  if (P.fps < 59) avisos.push(`Vídeo a ${np.fixoPy(P.fps, 0)} qps: tempos de contato e voo têm erro de ±${np.fixoPy(1000.0 / P.fps, 0)} ms. Use câmera lenta (120-240 qps).`);
  avisos.push("Eversão do retropé e 'heel whip' não são medidos pelos pontos do corpo: observe no vídeo de costas em câmera lenta (maior eversão foi associada à SETM; Becker 2018).");
  const fase = { E: new Uint8Array(P.n), D: new Uint8Array(P.n) };
  for (const l of ["E", "D"]) for (const [a, b] of cont[l]) for (let i = a; i <= b && i < P.n; i++) fase[l][i] = 1;
  const pePerto = np.menosEsc(ang[perto].pe, basePe[perto]);
  return { teste: CODIGO, nome: NOME, vista: "sagital", reps, unidade_rep: "apoio", resumo,
    series: { principal: ang[perto].joelho, lado: new Array(P.n).fill(perto), fase_E: fase.E, fase_D: fase.D },
    eventos: Object.fromEntries(["E", "D"].map(l => [l, { contato: cont[l].map(([a]) => a), retirada: cont[l].map(([, b]) => b) }])),
    ao_vivo: [
      { rotulo: "Joelho", serie: ang[perto].joelho, unid: "°", faixas: null, pontos: LADO[perto].joelho },
      { rotulo: "Canela (sobrepasso)", serie: ang[perto].tibia, unid: "°", faixas: LIMITES.tibia_contato, pontos: LADO[perto].tornozelo },
      { rotulo: "Tronco à frente", serie: tronco, unid: "°", faixas: null, pontos: LADO[perto].ombro },
      { rotulo: "Pé", serie: pePerto, unid: "°", faixas: null, pontos: LADO[perto].pe },
    ],
    desenho: { modo: "sagital_marcha", lado: perto, rotulo_s: 0.12 }, avisos, referencias: REFERENCIAS };
}

function apoio(P, l, a, b, nxt, A, tronco, pelve, d, L, basePe, confiavel, fino, chaveF) {
  const jan = { start: a, stop: b + 1 };
  const jIc = A.joelho[a], tib = A.tibia[a], dfIc = A.tornozelo[a], fsa = A.pe[a] - basePe;
  if (!np.fin(jIc)) return null;
  const tipo = fsa > 8.0 ? "calcanhar" : (fsa < -1.6 ? "antepé" : "médio-pé");
  const calcX = P.p(LADO[l].calcanhar).x[a];
  const [sob, uSob] = B.para_cm(P, (calcX - pelve.x[a]) * d, L);
  const jPk = B.maxv(A.joelho, jan), iPk = B.argmaxv(A.joelho, jan);
  const ext = -A.coxa[b];
  const tr = np.nanmedia(tronco.subarray(a, b + 1));
  const [ic, to] = fino.get(chaveF(l, a));
  const tc = 1000.0 * (to - ic) / P.fps;
  let prox = null;
  if (nxt !== null) for (const [k, v] of fino) { const [kl, ka] = k.split("|"); if (kl !== l && Number(ka) === nxt) { prox = v; break; } }
  const voo = prox ? 1000.0 * Math.max(0.0, prox[0] - to) / P.fps : null;
  let osc = null, uOsc = "";
  if (nxt !== null) { const y = pelve.y.subarray(a, nxt + 1); [osc, uOsc] = B.para_cm(P, np.nanmax(y) - np.nanmin(y), L); }
  const checks = [
    B.check("joelho_contato", "Joelho flexionado no contato", jIc, "°", { limites: LIMITES.joelho_contato, peso: PESOS.joelho_contato, maiorPior: false, quadro: a, criterio: "joelho estendido no contato é mais comum em corredores lesionados (Bramah 2018); alvo > 12°" }),
    B.check("tibia_contato", "Canela no contato (sobrepasso)", tib, "°", { limites: LIMITES.tibia_contato, peso: PESOS.tibia_contato, quadro: a, criterio: "tornozelo à frente do joelho no contato; alvo: canela perto da vertical (< 8°)" }),
    B.check("pe_contato", "Ângulo do pé no contato", fsa, "°", { quadro: a, texto: `${tipo} ${B.f(fsa, 0)}°`, criterio: "> 8° calcanhar; -1,6 a 8° médio-pé; < -1,6° antepé (Altman & Davis 2012)" }),
    B.check("sobrepasso", "Calcanhar à frente da pelve", sob, uSob, { quadro: a, criterio: "distância horizontal no contato; maior distância, maior taxa de carga (Napier 2019)" }),
    B.check("joelho_pico", "Flexão máxima do joelho no apoio", jPk, "°", { quadro: iPk, criterio: "absorção do impacto; cadência maior reduz o pico (Heiderscheit 2011)" }),
    B.check("tornozelo_contato", "Dorsiflexão no contato", dfIc, "°", { quadro: a, criterio: "maior dorsiflexão no contato em corredores lesionados (Bramah 2018)" }),
    B.check("tronco", "Tronco à frente no apoio", tr, "°", { quadro: a + Math.floor((b - a) / 2), criterio: "autosselecionado ~7° (Teng & Powers 2014); mais à frente reduz a carga patelofemoral" }),
    B.check("extensao_quadril", "Extensão do quadril na retirada", ext, "°", { quadro: b, criterio: "coxa atrás da vertical quando o pé sai do chão" }),
    B.check("tempo_contato", "Tempo de contato", tc, "ms", { quadro: a, painel: false, criterio: "pé no chão" }),
    B.check("voo", "Tempo de voo", voo, "ms", { quadro: b, painel: false, criterio: "os dois pés fora do chão" }),
    B.check("oscilacao", "Oscilação vertical da pelve", osc, uOsc, { quadro: a, painel: false, criterio: "subida e descida da pelve no passo" }),
  ];
  if (!confiavel) for (const c of checks) c.peso *= 0.5;
  return B.montar_rep(0, l, a, iPk, b, checks, DICAS, { quadro: a, padrao: "Apoio dentro do esperado.", confiavel, tipo_pisada: tipo });
}

function frontal(P, op) {
  const avisos = [];
  const pelve = P.meio(23, 24), ombros = P.meio(OMBRO_E, OMBRO_D);
  const larg = pyOr1(np.nanmediana(np.mapa(P.n, t => Math.abs(P.p(23).x[t] - P.p(24).x[t]))));
  const largO = pyOr1(np.nanmediana(np.mapa(P.n, t => Math.abs(P.p(11).x[t] - P.p(12).x[t]))));
  const reps = [], eventos = {};
  const fase = { E: new Uint8Array(P.n), D: new Uint8Array(P.n) };
  const vivo = { cpd: np.full(P.n), adq: np.full(P.n), valgo: np.full(P.n), tronco: np.full(P.n) };
  const todosPk = [];
  for (const l of ["E", "D"]) {
    const lat = -B.medial(P, l);
    const cpd0 = B.queda_pelve(P, l), cpd = np.menosEsc(cpd0, np.nanmediana(cpd0));
    const adq = B.aducao_quadril(P, l), adf = B.aducao_femoral(P, l), vg = B.fppa(P, l);
    const tl0 = B.tronco_lateral(P, l), tl = np.menosEsc(tl0, np.nanmediana(tl0));
    const punho = P.p(LADO[OUTRO[l]].punho);
    const mo = -B.medial(P, OUTRO[l]);
    const braco = np.mapa(P.n, t => (ombros.x[t] - punho.x[t]) * mo / largO * 100);
    const y = B.ponto_baixo(P, l);
    const mm = mediaMovel(y, P.fps * 1.0);
    const yd = np.mapa(P.n, t => y[t] - mm[t]);
    const per = B.periodo(yd, P.fps, 0.45, 1.3, 0.7);
    const amp = np.nanpercentil(yd, 95) - np.nanpercentil(yd, 5);
    const pk = picos(yd, P.fps, 0.6 * per, 0.3 * amp);
    eventos[l] = { apoio_medio: pk.slice() };
    const tz = P.p(LADO[l].tornozelo).x;
    for (const p of pk) {
      const [a, b] = B.janela_pico(yd, p, 0.3, Math.max(2, Math.trunc(0.25 * per * P.fps)));
      if (b - a < 2 || a === 0 || b >= P.n - 1) continue;
      const jan = { start: a, stop: b + 1 };
      todosPk.push(p);
      for (let i = a; i <= b; i++) { fase[l][i] = 1; vivo.cpd[i] = cpd[i]; vivo.adq[i] = adq[i]; vivo.valgo[i] = vg[i]; vivo.tronco[i] = tl[i]; }
      const cruz = (tz[p] - pelve.x[p]) * lat / larg * 100;
      const bc = B.maxv(braco, jan);
      const checks = [
        B.check("cpd", "Pelve nivelada no apoio", B.maxv(cpd, jan), "°", { limites: LIMITES.cpd, peso: PESOS.cpd, quadro: B.argmaxv(cpd, jan), criterio: "queda do lado oposto: ok < 5°; cada 1° a mais aumentou em 80% a chance de lesão (Bramah 2018)" }),
        B.check("aducao_quadril", "Adução do quadril", B.maxv(adq, jan), "°", { limites: LIMITES.aducao_quadril, peso: PESOS.aducao_quadril, quadro: B.argmaxv(adq, jan), criterio: "maior em corredores com dor no joelho (Dingenen 2019); ok < 12° (2D)" }),
        B.check("aducao_femoral", "Adução do fêmur", B.maxv(adf, jan), "°", { limites: LIMITES.aducao_femoral, peso: PESOS.aducao_femoral, quadro: B.argmaxv(adf, jan), criterio: "coxa em relação à vertical; maior em lesionados (Dingenen 2019); ok < 8°" }),
        B.check("valgo", "Joelho alinhado (FPPA)", B.maxv(vg, jan), "°", { limites: LIMITES.valgo, peso: PESOS.valgo, quadro: B.argmaxv(vg, jan), criterio: "valgo dinâmico no apoio: ok < 8°" }),
        B.check("cruzamento", "Base do passo (pé x linha média)", cruz, "% pelve", { limites: LIMITES.cruzamento, peso: PESOS.cruzamento, maiorPior: false, quadro: p, criterio: "pé a partir da linha média, em % da largura da pelve; < 0 = cruzou. Base estreita aumenta a carga na tíbia (Meardon & Derrick 2014)" }),
        B.check("tronco_lateral", "Tronco sem inclinar", B.maxv(tl, jan), "°", { limites: LIMITES.tronco_lateral, peso: PESOS.tronco_lateral, quadro: p, criterio: "inclinação para o lado do apoio: ok < 5°" }),
        B.check("braco", "Braço cruza a linha média", bc, "% ombros", { quadro: p, painel: false, texto: (bc || 0) > 0 ? "sim" : "não", criterio: "punho além da linha média do tronco" }),
      ];
      reps.push(B.montar_rep(0, l, a, p, b, checks, DICAS, { quadro: p, padrao: "Apoio dentro do esperado." }));
    }
  }
  if (!reps.length) throw new ErroAnalise("não encontrei os apoios da corrida na vista de costas/frente.");
  reps.sort((x, y) => x.ini - y.ini);
  reps.forEach((r, i) => { r.n = i + 1; });
  const resumo = B.resumo_lados(reps, DICAS);
  todosPk.sort((x, y) => x - y);
  const dts = [];
  for (let i = 0; i + 1 < todosPk.length; i++) { const dt = (todosPk[i + 1] - todosPk[i]) / P.fps; if (0.18 <= dt && dt <= 0.7) dts.push(dt); }
  const cad = dts.length ? 60.0 / med(dts) : null;
  const medidas = [B.medida("Cadência", cad, "passos/min", "aumentar 5-10% reduz a carga em joelho e quadril (Heiderscheit 2011)")];
  const sim = B.simetria_lados(resumo, ["cpd", "aducao_quadril", "valgo"]);
  const nomes = { cpd: "Queda da pelve", aducao_quadril: "Adução do quadril", valgo: "Valgo" };
  for (const [k, v] of Object.entries(sim)) medidas.push(B.medida(`${nomes[k]}: direita x esquerda`, v.diferenca, "°", `D ${B.f(v.direita)}° · E ${B.f(v.esquerda)}°`));
  Object.assign(resumo, { cadencia: np.num(cad), medidas, simetria_lados: sim });
  avisos.push("Eversão do retropé e 'heel whip' não são medidos pelos pontos do corpo: observe o calcanhar no vídeo em câmera lenta (maior eversão foi associada à SETM; Becker 2018).");
  if (P.fps < 59) avisos.push(`Vídeo a ${np.fixoPy(P.fps, 0)} qps: prefira câmera lenta (120-240 qps) para ver o apoio.`);
  return { teste: CODIGO, nome: NOME, vista: "frontal", reps, unidade_rep: "apoio", resumo,
    series: { principal: vivo.cpd, lado: Array.from({ length: P.n }, (_, i) => fase.E[i] ? "E" : (fase.D[i] ? "D" : "")), fase_E: fase.E, fase_D: fase.D },
    eventos,
    ao_vivo: [
      { rotulo: "Queda da pelve", serie: vivo.cpd, unid: "°", faixas: LIMITES.cpd, pontos: null },
      { rotulo: "Adução do quadril", serie: vivo.adq, unid: "°", faixas: LIMITES.aducao_quadril, pontos: null },
      { rotulo: "Valgo no apoio", serie: vivo.valgo, unid: "°", faixas: LIMITES.valgo, pontos: null },
      { rotulo: "Tronco (lateral)", serie: vivo.tronco, unid: "°", faixas: LIMITES.tronco_lateral, pontos: null },
    ],
    desenho: { modo: "frontal_marcha" }, avisos, referencias: REFERENCIAS };
}
