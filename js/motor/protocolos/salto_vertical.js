// SALTO VERTICAL: CMJ, squat jump, drop jump e unipodal (porta de protocolos/salto_vertical.py).
import * as np from "../np.js";
import * as B from "../biomec.js";
import { LADO, NOME_LADO, ErroAnalise } from "../pose.js";

export const CODIGO = "salto_vertical";
export const NOME = "Salto vertical";
export const APELIDOS = ["salto vertical", "cmj", "countermovement jump", "salto com contramovimento", "squat jump",
  "salto agachado", "drop jump", "salto em profundidade", "salto reativo", "forca reativa",
  "rsi", "salto vertical unipodal", "salto unipodal vertical"];
export const VISTAS = ["sagital", "frontal"];
export const FPS_MAX = 240;
export const QUADROS_MAX = 3000;
export const CORTE_HZ = 12.0;
export const CAMERA_LENTA = true;
export const DESCRICAO = "CMJ, squat jump, drop jump e salto unipodal: altura, contramovimento, RSI, tempo de contato e qualidade do pouso.";
export const GRAVACAO = "Celular PARADO, na altura do quadril, a 3 m, corpo inteiro e pés visíveis o tempo todo (inclusive no ar). Câmera lenta (120-240 qps) melhora muito a altura. LATERAL para altura e pouso; FRENTE para valgo e simetria. Mãos na cintura (ou livres, sempre igual). 3 saltos com 1 min de pausa. Drop jump: caixa de 30-40 cm, descer sem pular e saltar o mais rápido possível. Informe a altura.";
export const REFERENCIAS = [
  "Balsalobre-Fernández C et al. J Sports Sci 2015;33(15):1574-9 - altura pelo tempo de voo filmado com celular (ICC 0,997).",
  "Padua DA et al. Am J Sports Med 2009;37(10):1996-2002 - LESS: critérios de erro no pouso.",
  "Bosco C et al. Eur J Appl Physiol 1983;50(2):273-82 - altura pelo tempo de voo (h = g.t²/8).",
  "Ebben WP, Petushek EJ. J Strength Cond Res 2010;24(8):1983-7 - RSI modificado no CMJ.",
];
export const LIMITES = { joelho_contato: [30.0, 20.0], joelho_excursao: [45.0, 30.0], tronco_contato: [5.0, 0.0],
  valgo: [10.0, 15.0], assimetria_ms: [15.0, 30.0], tronco_lateral: [5.0, 10.0], pelve: [5.0, 8.0] };
export const PESOS = { joelho_contato: 30, joelho_excursao: 30, tronco_contato: 15, valgo: 25, assimetria_ms: 10, tronco_lateral: 10, pelve: 15 };
export const DICAS = {
  joelho_contato: "Chega ao solo com o joelho quase estendido ({v:.0f}°). Aterrissar com joelhos e quadris flexionados.",
  joelho_excursao: "Pouso rígido: o joelho flexiona só {v:.0f}°. Absorver o impacto: 'aterrissar macio'.",
  tronco_contato: "Tronco ereto ou para trás no pouso ({v:.0f}°). Levar o tronco levemente à frente ao aterrissar.",
  valgo: "Joelho entra {v:.0f}° para dentro no pouso. Treinar pouso com joelho alinhado ao pé.",
  assimetria_ms: "Um pé toca o chão antes do outro ({v:.0f} ms). Treinar pouso simultâneo e simétrico.",
  tronco_lateral: "Tronco inclina {v:.0f}° para o lado no pouso. Controle de tronco.",
  pelve: "A pelve cai {v:.0f}° no pouso unipodal. Controle de quadril.",
};

export function variante(op) {
  const t = `${op.variante || ""} ${op.teste_pedido || ""}`.toLowerCase();
  let v = "cmj";
  if (["drop", "profundidade", "reativ", "rsi"].some(k => t.includes(k))) v = "drop";
  else if (t.includes("squat") || t.includes("agachad")) v = "sj";
  return [v, ["unipodal", "uma perna", "single"].some(k => t.includes(k))];
}
const mediaBool = m => m.reduce((s, v) => s + (v ? 1 : 0), 0) / m.length;
const filtro = (arr, m) => Float64Array.from(Array.from(arr).filter((_, i) => m[i]));

export function analisar(P, op = {}) {
  let [vari, uni] = variante(op);
  let vista = op.vista || P.vista || "sagital";
  vista = vista === "frontal" ? "frontal" : "sagital";
  if (vista === "sagital") P.corrigirTrocaPernas();
  const d = P.direcao();
  const L = B.perna_px(P);
  const pel = P.meio(23, 24), py = pel.y;
  const nivelC = B.chao_comum(P, 97);
  const m = { E: B.mascara_chao(P, "E", 0.03, 95, nivelC), D: B.mascara_chao(P, "D", 0.03, 95, nivelC) };
  const frac = { E: mediaBool(m.E), D: mediaBool(m.D) };
  let perna;
  if (op.perna) { uni = true; perna = op.perna; }
  else {
    perna = frac.E >= frac.D ? "E" : "D";
    if (Math.min(frac.E, frac.D) < 0.3 * Math.max(frac.E, frac.D)) uni = true;
  }
  const chao = uni ? m[perna] : m.E.map((v, i) => v || m.D[i]);
  const noAr = chao.map(v => !v);
  const voos = B.fases_voo(noAr, P.fps, 0.12, 1.1);
  if (!voos.length) throw new ErroAnalise("não encontrei a fase de voo. Os pés precisam aparecer o tempo todo, com a câmera parada.");
  const perto = vista === "sagital" ? P.ladoPertoCamera() : null;
  const ladoMed = uni ? perna : (perto || "E");
  let emPe;
  if (vista === "sagital") { const jE = B.joelho_sagital(P, "E", d), jD = B.joelho_sagital(P, "D", d); emPe = chao.map((c, i) => jE[i] < 15 && jD[i] < 15 && c); }
  else emPe = chao.slice();
  const nEmPe = emPe.filter(Boolean).length;
  const baseGeral = nEmPe > 5 ? np.nanpercentil(filtro(py, emPe), 50) : np.nanpercentil(py, 50);
  const yBaixo = uni ? B.ponto_baixo(P, perna) : np.fmax(B.ponto_baixo(P, "E"), B.ponto_baixo(P, "D"));
  const nivel = nivelC;
  const Jmed = B.joelho_sagital(P, ladoMed, d);
  const reps = [];
  for (const [a, b] of voos) {
    const [ta, tb] = B.refinar_voo(yBaixo, nivel, a, b);
    const tv = (tb - ta) / P.fps;
    const h = B.altura_voo(tv);
    const pre = B.janela(a - Math.trunc(2.5 * P.fps), a - Math.trunc(0.9 * P.fps), P.n);
    const vpre = B.sel(py, pre);
    const base = np.contaFinitos(vpre) > 3 ? np.nanmediana(vpre) : baseGeral;
    const pico = B.minv(py, B.janela(a, b, P.n));
    const [hDesl, uH] = B.para_cm(P, base - pico, L);
    const janCm = B.janela(a - Math.trunc(1.5 * P.fps), a, P.n);
    const fundo = B.argmaxv(py, janCm);
    const [prof, uP] = B.para_cm(P, py[fundo] - base, L);
    let ini = fundo;
    while (ini > janCm.start && py[ini] > base + 0.02 * L) ini--;
    const tDec = (a - ini) / P.fps;
    const rsiMod = tDec > 0.15 ? (h / 100.0) / tDec : null;
    let tc = null, rsi = null;
    if (vari === "drop") {
      let k = a - 1;
      while (k > 0 && chao[k]) k--;
      if (k > 0 && (a - k - 1) / P.fps < 0.8) { tc = (a - k - 1) / P.fps; rsi = (h / 100.0) / tc; ini = k + 1; }
    }
    const checks = [
      B.check("altura", "Altura (tempo de voo)", h, "cm", { quadro: a, criterio: "h = g.t²/8 (Bosco 1983; Balsalobre-Fernández 2015)" }),
      B.check("voo", "Tempo de voo", 1000 * tv, "ms", { quadro: a, painel: false }),
      B.check("altura_desloc", "Subida da pelve", hDesl, uH, { quadro: Math.floor((a + b) / 2), painel: false, criterio: "pico da pelve no ar menos a pelve em pé" }),
    ];
    if (vari === "drop" && tc) {
      checks.push(B.check("contato", "Tempo de contato", 1000 * tc, "ms", { quadro: a, criterio: "do pouso da caixa à decolagem" }),
        B.check("rsi", "Índice de força reativa (RSI)", rsi, "m/s", { quadro: a, criterio: "altura (m) ÷ tempo de contato (s)" }));
    } else if (vari !== "sj") {
      checks.push(B.check("profundidade", "Profundidade do contramovimento", prof, uP, { quadro: fundo }),
        B.check("tempo_decolagem", "Tempo até decolar", tDec, "s", { quadro: ini, painel: false }),
        B.check("rsi_mod", "RSI modificado", rsiMod, "m/s", { quadro: a, criterio: "altura (m) ÷ tempo do início do movimento à decolagem (Ebben 2010)" }));
    }
    if (vista === "sagital") {
      const ps = B.pouso_sagital(P, ladoMed, b, d);
      if (vari !== "drop" && vari !== "sj") checks.push(B.check("joelho_fundo", "Joelho no fundo do contramovimento", Jmed[fundo], "°", { quadro: fundo, painel: false }));
      checks.push(
        B.check("joelho_contato", "Joelho flexionado no pouso", ps.joelho_contato, "°", { limites: LIMITES.joelho_contato, peso: PESOS.joelho_contato, maiorPior: false, quadro: b, criterio: "LESS: > 30° no contato (Padua 2009)" }),
        B.check("joelho_excursao", "Absorção (excursão do joelho)", ps.joelho_excursao, "°", { limites: LIMITES.joelho_excursao, peso: PESOS.joelho_excursao, maiorPior: false, quadro: ps.quadro_pico, criterio: "LESS: > 45° (Padua 2009)" }),
        B.check("tronco_contato", "Tronco à frente no pouso", ps.tronco_contato, "°", { limites: LIMITES.tronco_contato, peso: PESOS.tronco_contato, maiorPior: false, quadro: b, criterio: "LESS: tronco flexionado no contato" }),
        B.check("joelho_pico", "Flexão máxima do joelho no pouso", ps.joelho_pico, "°", { quadro: ps.quadro_pico, painel: false }),
        B.check("quadril_pico", "Flexão máxima do quadril no pouso", ps.quadril_pico, "°", { quadro: ps.quadro_pico, painel: false }));
    } else {
      const lados = uni ? [perna] : ["D", "E"];
      for (const l of lados) {
        const pf = B.pouso_frontal(P, l, b, 0.35, uni);
        checks.push(B.check("valgo_" + l, `Valgo no pouso (${NOME_LADO[l]})`, pf.valgo, "°", { limites: LIMITES.valgo, peso: PESOS.valgo, quadro: pf.quadro_valgo, criterio: "FPPA: ok < 10° (LESS: joelho sobre o pé)" }));
        if (uni) checks.push(B.check("pelve", "Pelve nivelada no pouso", pf.pelve, "°", { limites: LIMITES.pelve, peso: PESOS.pelve, quadro: b }),
          B.check("tronco_lateral", "Tronco sem inclinar", pf.tronco_lateral, "°", { limites: LIMITES.tronco_lateral, peso: PESOS.tronco_lateral, quadro: b }));
      }
      if (!uni) {
        const lim = Math.min(P.n, b + Math.trunc(0.4 * P.fps));
        let pE = null, pD = null;
        for (let k = b; k < lim; k++) if (m.E[k]) { pE = k; break; }
        for (let k = b; k < lim; k++) if (m.D[k]) { pD = k; break; }
        const ass = pE !== null && pD !== null ? 1000.0 * Math.abs(pE - pD) / P.fps : null;
        checks.push(B.check("assimetria_ms", "Pés tocam o chão juntos", ass, "ms", { limites: LIMITES.assimetria_ms, peso: PESOS.assimetria_ms, quadro: b, criterio: "LESS: pouso simétrico" }));
        const tl = B.tronco_lateral(P, "E"), tm = np.nanmediana(tl);
        const tlv = B.maxv(np.mapa(P.n, i => Math.abs(tl[i] - tm)), B.janela(b, b + Math.trunc(0.35 * P.fps), P.n));
        checks.push(B.check("tronco_lateral", "Tronco sem inclinar", tlv, "°", { limites: LIMITES.tronco_lateral, peso: PESOS.tronco_lateral, quadro: b }));
        const kk = Math.min(P.n - 1, b + Math.trunc(0.15 * P.fps));
        const dj = Math.abs(P.p(25).x[kk] - P.p(26).x[kk]), dt = Math.abs(P.p(27).x[kk] - P.p(28).x[kk]);
        checks.push(B.check("joelhos_tornozelos", "Distância joelhos ÷ tornozelos", dt > 1 ? 100 * dj / dt : null, "%", { quadro: kk, painel: false, criterio: "< 100% = joelhos mais juntos que os pés (padrão em valgo)" }));
      }
    }
    const fim = Math.min(P.n - 1, b + Math.trunc(0.8 * P.fps));
    reps.push(B.montar_rep(0, uni ? perna : null, Math.max(0, ini - Math.trunc(0.2 * P.fps)), b, fim, checks, DICAS, { quadro: b, padrao: "Pouso dentro do esperado.", decolagem: Math.trunc(a), pouso: Math.trunc(b) }));
  }
  reps.forEach((r, i) => { r.n = i + 1; });
  const resumo = B.resumo_lados(reps, DICAS, { G: "geral" });
  const hs = []; for (const r of reps) for (const c of r.checks) if (c.id === "altura" && c.valor) hs.push(c.valor);
  hs.sort((x, y) => y - x);
  const med = [B.medida("Saltos analisados", reps.length, ""),
    B.medida("Melhor altura (tempo de voo)", hs.length ? hs[0] : null, "cm"),
    B.medida("Média dos 3 melhores", hs.length ? np.media(Float64Array.from(hs.slice(0, 3))) : null, "cm")];
  for (const [cid, nome, u] of [["altura_desloc", "Subida da pelve (média)", P.cm_por_px ? "cm" : "% perna"],
    ["rsi_mod", "RSI modificado (média)", "m/s"], ["contato", "Tempo de contato (média)", "ms"],
    ["rsi", "RSI (média)", "m/s"], ["profundidade", "Profundidade (média)", P.cm_por_px ? "cm" : "% perna"]]) {
    const v = []; for (const r of reps) for (const c of r.checks) if (c.id === cid && c.valor !== null && c.valor !== undefined) v.push(c.valor);
    if (v.length) med.push(B.medida(nome, np.media(Float64Array.from(v)), u));
  }
  resumo.medidas = med;
  const avisos = [];
  if (P.fps < 100) {
    const tv = np.mediana(Float64Array.from(voos.map(([a, b]) => (b - a) / P.fps)));
    avisos.push(`Vídeo a ${np.fixoPy(P.fps, 0)} qps: cada quadro muda a altura em ~${np.fixoPy(100 * B.G * tv / 4 / P.fps, 1)} cm. Use câmera lenta (120-240 qps).`);
  }
  avisos.push("A altura pelo tempo de voo supõe que o paciente decola e aterrissa com o corpo na mesma posição (sem dobrar os joelhos no ar).");
  const serie = vista === "sagital" ? Jmed : B.fppa(P, ladoMed);
  const rot = vista === "sagital" ? "Joelho" : "Valgo";
  const ref = nEmPe > 5 ? np.nanmediana(filtro(py, emPe)) : baseGeral;
  const alturaPx = np.mapa(P.n, i => ref - py[i]);
  const [altS, uAlt] = P.cm_por_px ? [np.mul(alturaPx, P.cm_por_px), "cm"] : [np.mul(alturaPx, 100 / L), "% perna"];
  return { teste: CODIGO, nome: ({ drop: "Drop jump", sj: "Squat jump" }[vari] || "Salto vertical (CMJ)") + (uni ? " unipodal" : ""),
    vista, reps, unidade_rep: "salto", resumo,
    series: { principal: serie, lado: new Array(P.n).fill(ladoMed) },
    ao_vivo: [{ rotulo: rot, serie, unid: "°", faixas: vista === "sagital" ? null : LIMITES.valgo, pontos: LADO[ladoMed].joelho },
      { rotulo: "Pelve (subida)", serie: altS, unid: uAlt, faixas: null, pontos: null }],
    desenho: { modo: vista === "sagital" ? "sagital_unipodal" : (uni ? "frontal_unipodal" : "generico"),
      destacar: [[23, 25, 27, 31], [24, 26, 28, 32], [11, 23], [12, 24]] },
    avisos, referencias: REFERENCIAS };
}
