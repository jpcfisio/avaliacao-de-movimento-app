// ELEVAÇÃO DOS BRAÇOS / DISCINESIA ESCAPULAR, sinais indiretos (porta de protocolos/ombro_elevacao.py).
import * as np from "../np.js";
import * as B from "../biomec.js";
import { LADO, NOME_LADO, angulo3, ErroAnalise } from "../pose.js";

export const CODIGO = "ombro_elevacao";
export const NOME = "Elevação dos braços (discinesia escapular)";
export const APELIDOS = ["ombro", "elevacao dos bracos", "elevacao do ombro", "discinesia", "discinesia escapular",
  "scapular dyskinesis", "teste de discinesia", "flexao de ombro", "abducao de ombro", "ritmo escapuloumeral"];
export const VISTAS = ["frontal"];
export const QUADROS_MAX = 3600;
export const DESCRICAO = "Elevação dos braços: amplitude, simetria, atraso, ombro subindo, tronco e controle da descida.";
export const GRAVACAO = "De COSTAS, celular parado a 2-3 m na altura dos ombros, tronco e braços inteiros no quadro, costas descobertas (top/sem camisa) para ver as escápulas. Halteres de 1,5 kg (< 68 kg) ou 2,5 kg (≥ 68 kg). 5 repetições de flexão e 5 de abdução, 3 s subindo e 3 s descendo, polegares para cima.";
export const REFERENCIAS = [
  "McClure P et al. J Athl Train 2009;44(2):160-4 - teste de discinesia escapular: normal, sutil, evidente.",
  "Tate AR et al. J Athl Train 2009;44(2):165-73 - validade do teste de discinesia escapular.",
];
export const LIMITES = { elevacao: [160.0, 140.0], assimetria: [10.0, 20.0], atraso: [0.15, 0.30],
  encolhe_dif: [4.0, 8.0], tronco: [5.0, 10.0], descida: [1.5, 1.0] };
export const PESOS = { assimetria: 20, atraso: 15, encolhe_dif: 25, tronco: 15, descida: 10, elevacao: 15 };
export const DICAS = {
  assimetria: "Um braço sobe {v:.0f}° menos que o outro. Investigar mobilidade e ritmo escapuloumeral.",
  atraso: "Um braço atrasa {v:.2f} s em relação ao outro (disritmia). Observar a escápula desse lado.",
  encolhe_dif: "Um ombro sobe mais que o outro ({v:.0f}% do tronco): possível dominância do trapézio superior.",
  tronco: "O tronco inclina {v:.0f}° para completar a elevação: compensação.",
  descida: "Descida rápida ({v:.1f} s): pouco controle excêntrico; observe a escápula na descida.",
  elevacao: "Elevação incompleta ({v:.0f}°). Investigar mobilidade glenoumeral, torácica e escapular.",
};

export function analisar(P, op = {}) {
  const mo = P.meio(11, 12), mq = P.meio(23, 24);
  const troncoPx = np.nanmediana(np.mapa(P.n, t => Math.hypot(mo.x[t] - mq.x[t], mo.y[t] - mq.y[t])));
  const el = { E: B.elevacao_braco(P, "E"), D: B.elevacao_braco(P, "D") };
  const media = np.mapa(P.n, t => {
    const a = el.E[t], b = el.D[t];
    if (Number.isNaN(a) && Number.isNaN(b)) return NaN;
    if (Number.isNaN(a)) return b; if (Number.isNaN(b)) return a;
    return (a + b) / 2;
  });
  const repsRaw = B.segmentar(P, media, 40.0, 2.0, 0.4, 0.4);
  if (!repsRaw.length) throw new ErroAnalise("não encontrei as elevações dos braços. Filme tronco e braços inteiros, câmera parada.");
  const sobe = {};
  for (const l of ["E", "D"]) { const o = P.p(LADO[l].ombro).y, q = P.p(LADO[l].quadril).y; sobe[l] = np.mapa(P.n, t => -(o[t] - q[t])); }
  const rep0 = repsRaw[0].ini;
  const baseS = { E: np.nanmediana(sobe.E.subarray(0, Math.max(3, rep0))), D: np.nanmediana(sobe.D.subarray(0, Math.max(3, rep0))) };
  const tl = B.tronco_lateral(P, "E");
  const tl0 = np.nanmediana(tl.subarray(0, Math.max(3, rep0)));
  const tlAbs = np.mapa(P.n, t => Math.abs(tl[t] - tl0));
  const cotSerie = {};
  for (const l of ["E", "D"]) { const ang = angulo3(P.p(LADO[l].ombro), P.p(LADO[l].cotovelo), P.p(LADO[l].punho)); cotSerie[l] = np.mapa(P.n, t => 180.0 - ang[t]); }
  const cruz = (s, a, b, subindo) => {
    if (subindo) { for (let i = a; i < b; i++) if (np.fin(s[i]) && s[i] >= 90) return i; }
    else { for (let i = b; i > a; i--) if (np.fin(s[i]) && s[i] >= 90) return i; }
    return null;
  };
  const reps = [];
  repsRaw.forEach((r, idx) => {
    const k = idx + 1, { ini, pico, fim } = r;
    const jan = B.janela(ini, fim, P.n);
    const mx = { E: B.maxv(el.E, jan), D: B.maxv(el.D, jan) };
    const enc = { E: 100.0 * (B.maxv(sobe.E, jan) - baseS.E) / troncoPx, D: 100.0 * (B.maxv(sobe.D, jan) - baseS.D) / troncoPx };
    const atr = [];
    for (const [subindo, a, b] of [[true, ini, pico], [false, pico, fim]]) {
      const ce = cruz(el.E, a, b + 1, subindo), cd = cruz(el.D, a, b + 1, subindo);
      if (ce !== null && cd !== null) atr.push(Math.abs(ce - cd) / P.fps);
    }
    const atraso = atr.length ? atr.reduce((m, v) => np.pyMax(m, v)) : null;
    const jc = B.janela(pico - Math.trunc(0.3 * P.fps), pico + Math.trunc(0.3 * P.fps), P.n);
    const cot = { E: B.maxv(cotSerie.E, jc), D: B.maxv(cotSerie.D, jc) };
    const checks = [
      B.check("elev_D", "Elevação máxima direita", mx.D, "°", { limites: LIMITES.elevacao, peso: PESOS.elevacao / 2, maiorPior: false, quadro: pico, criterio: "braço em relação ao tronco: ok ≥ 160° (2D)" }),
      B.check("elev_E", "Elevação máxima esquerda", mx.E, "°", { limites: LIMITES.elevacao, peso: PESOS.elevacao / 2, maiorPior: false, quadro: pico }),
      B.check("assimetria", "Diferença de elevação D x E", Math.abs(mx.D - mx.E), "°", { limites: LIMITES.assimetria, peso: PESOS.assimetria, quadro: pico, extra: { lado: NOME_LADO[mx.D < mx.E ? "D" : "E"] } }),
      B.check("atraso", "Atraso entre os braços", atraso, "s", { limites: LIMITES.atraso, peso: PESOS.atraso, quadro: pico, criterio: "diferença no tempo de passar por 90° (subida ou descida)" }),
      B.check("encolhe_D", "Ombro direito sobe", enc.D, "% tronco", { quadro: pico, painel: false }),
      B.check("encolhe_E", "Ombro esquerdo sobe", enc.E, "% tronco", { quadro: pico, painel: false }),
      B.check("encolhe_dif", "Diferença na subida dos ombros", Math.abs(enc.D - enc.E), "% tronco", { limites: LIMITES.encolhe_dif, peso: PESOS.encolhe_dif, quadro: pico, criterio: "um ombro encolhendo mais (trapézio superior): ok < 4% do tronco" }),
      B.check("tronco", "Tronco sem compensar", B.maxv(tlAbs, jan), "°", { limites: LIMITES.tronco, peso: PESOS.tronco, quadro: pico }),
      B.check("descida", "Descida controlada", (fim - pico) / P.fps, "s", { limites: LIMITES.descida, peso: PESOS.descida, maiorPior: false, quadro: fim, criterio: "ok ≥ 1,5 s (protocolo: 3 s)" }),
      B.check("cotovelo", "Cotovelo dobrado (maior)", np.pyMax(cot.E, cot.D), "°", { quadro: pico, painel: false, criterio: "flexão do cotovelo no topo; > 20° sugere compensação" }),
    ];
    reps.push(B.montar_rep(k, null, ini, pico, fim, checks, DICAS, { quadro: pico, padrao: "Repetição simétrica e controlada." }));
  });
  const resumo = B.resumo_lados(reps, DICAS, { G: "bilateral" });
  const sinais = reps.filter(r => r.checks.some(c => c.status === "alterado" && ["atraso", "encolhe_dif", "assimetria"].includes(c.id))).length;
  const mediaElev = id => { const v = []; for (const r of reps) for (const c of r.checks) if (c.id === id && c.valor) v.push(c.valor); return np.media(Float64Array.from(v.length ? v : [NaN])); };
  resumo.medidas = [
    B.medida("Repetições com sinal indireto de discinesia", sinais, `de ${reps.length}`,
      "evidente se ≥ 3 de 5 repetições (McClure 2009) - confirmar olhando a escápula",
      sinais >= 3 ? "alterado" : (sinais ? "atencao" : "ok")),
    B.medida("Elevação máxima direita (média)", mediaElev("elev_D"), "°"),
    B.medida("Elevação máxima esquerda (média)", mediaElev("elev_E"), "°"),
  ];
  return { teste: CODIGO, nome: NOME, vista: "frontal", reps, unidade_rep: "rep", resumo,
    series: { principal: media, lado: new Array(P.n).fill(null) },
    ao_vivo: [{ rotulo: "Braço direito", serie: el.D, unid: "°", faixas: null, pontos: LADO.D.cotovelo },
      { rotulo: "Braço esquerdo", serie: el.E, unid: "°", faixas: null, pontos: LADO.E.cotovelo },
      { rotulo: "Diferença", serie: np.mapa(P.n, t => Math.abs(el.D[t] - el.E[t])), unid: "°", faixas: LIMITES.assimetria, pontos: null }],
    desenho: { modo: "generico", destacar: [[11, 13, 15], [12, 14, 16], [11, 12], [11, 23], [12, 24]] },
    avisos: ["Escápula alada e inclinação da escápula são avaliadas olhando o vídeo; o sistema mede sinais indiretos.",
      "Elevação medida no plano da câmera: na flexão (braço vindo para a frente) o meio do movimento aparece menor."],
    referencias: REFERENCIAS };
}
