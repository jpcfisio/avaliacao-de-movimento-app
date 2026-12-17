// CKCUEST e ONE-ARM HOP (porta de protocolos/ckcuest.py).
import * as np from "../np.js";
import * as B from "../biomec.js";
import { LADO, NOME_LADO, picos, anguloHorizontal, mediaMovel, ErroAnalise } from "../pose.js";

export const CODIGO = "ckcuest";
export const NOME = "CKCUEST";
export const APELIDOS = ["ckcuest", "closed kinetic chain upper extremity stability test", "teste de estabilidade do membro superior",
  "toques", "one arm hop", "one-arm hop", "salto com um braco", "salto unilateral do membro superior"];
export const VISTAS = ["frontal", "sagital"];
export const QUADROS_MAX = 7200;
export const DESCRICAO = "Conta toques (CKCUEST) ou saltos da mão (one-arm hop), tempos e alinhamento do tronco.";
export const GRAVACAO = "CKCUEST: celular no chão, à frente da cabeça do paciente (ou de cima), a 1,5-2 m, pegando as duas mãos e as fitas a 91,4 cm. 3 tentativas de 15 s com 45 s de pausa, no mesmo vídeo. ONE-ARM HOP: celular de lado, pegando a mão, o degrau de 10,2 cm e o tronco. Informe altura e massa.";
export const REFERENCIAS = [
  "Tucci HT et al. BMC Musculoskelet Disord 2014;15:1 - CKCUEST: toques, escore normalizado e potência.",
  "Apostila Moving Academy - Avaliação Funcional Ortopédica: 15 s, 3 tentativas, MDC 3-4 toques, < 21 toques associado a maior risco (OR 18,75); one-arm hop com LSI pelos tempos invertidos.",
];
export const TABELA = { ativos_homens: [24.8, 0.40, 84.5], ativas_mulheres: [28.0, 0.44, 72.6] };

export function analisar(P, op = {}) {
  const t = `${op.variante || ""} ${op.teste_pedido || ""}`.toLowerCase();
  if (t.includes("hop") || t.includes("salto")) return oneArmHop(P, op);
  return ckcuest(P, op);
}

const distPts = (P, i, j) => { const a = P.p(i), b = P.p(j); return np.mapa(P.n, t => Math.hypot(a.x[t] - b.x[t], a.y[t] - b.y[t])); };

function ckcuest(P, op) {
  const d1 = distPts(P, 11, 15), d2 = distPts(P, 12, 16);
  const bracos = np.nanmediana(np.mapa(P.n, t => d1[t] + d2[t]));
  const dist = distPts(P, 15, 16);
  const g = np.gradiente(dist);
  const vel = np.mapa(P.n, i => Math.abs(g[i]) * P.fps);
  const mm = mediaMovel(vel, P.fps * 1.0);
  const ativo = Array.from(mm, v => v > 0.25 * bracos);
  const blocos = B.intervalos(ativo, Math.trunc(5 * P.fps)).filter(([a, b]) => (b - a) / P.fps >= 5);
  if (!blocos.length) throw new ErroAnalise("não encontrei os toques. Filme as duas mãos inteiras, com a câmera parada.");
  const ob = anguloHorizontal(P.p(11), P.p(12));
  const reps = [];
  blocos.slice(0, 3).forEach(([a, b], idx) => {
    const k = idx + 1;
    const b15 = Math.min(b, a + Math.trunc(15.5 * P.fps));
    const seg = dist.subarray(a, b15 + 1);
    const amp = np.nanpercentil(seg, 95) - np.nanpercentil(seg, 5);
    const vales = picos(np.negV(seg), P.fps, 0.25, 0.4 * amp).map(v => a + v);
    const toques = vales.length;
    const osc = b15 > a ? np.nanmax(ob.subarray(a, b15)) - np.nanmin(ob.subarray(a, b15)) : NaN;
    const checks = [
      B.check("toques", "Toques em 15 s", toques, "", { limites: [21, 21], peso: 60, maiorPior: false, quadro: a, criterio: "< 21 toques associado a maior risco de lesão no ombro (apostila)" }),
      B.check("tronco", "Ombros estáveis (oscilação)", osc, "°", { limites: [10.0, 20.0], peso: 20, quadro: a, criterio: "inclinação da linha dos ombros durante o teste" }),
      B.check("duracao", "Duração analisada", (b15 - a) / P.fps, "s", { quadro: a, painel: false }),
    ];
    reps.push(B.montar_rep(k, null, a, Math.min(b15, a + Math.trunc(7 * P.fps)), b15, checks, {}, { quadro: a, padrao: `${toques} toques.`, toques, vales }));
  });
  const resumo = B.resumo_lados(reps, {}, { G: "bilateral" });
  const media = np.media(Float64Array.from(reps.map(r => r.toques)));
  const med = [B.medida("Toques (média das tentativas)", media, "", "< 21: maior risco (apostila); MDC 3-4 toques", media >= 21 ? "ok" : "alterado"),
    B.medida("Tentativas", reps.length, "", "", "info", reps.map(r => String(r.toques)).join(", "))];
  if (op.altura) {
    const pol = Number(op.altura) / 2.54;
    med.push(B.medida("Escore normalizado (toques ÷ estatura em polegadas)", media / pol, "", "ativos: homens 0,40 · mulheres 0,44 (apostila)"));
  }
  if (op.massa) med.push(B.medida("Potência (toques × 68% da massa ÷ 15)", media * 0.68 * Number(op.massa) / 15.0, "", "ativos: homens 84,5 · mulheres 72,6 (apostila)"));
  resumo.medidas = med;
  const marc = reps.flatMap(r => r.vales).sort((x, y) => x - y);
  const toqueVivo = new Float64Array(P.n); let cont = 0;
  for (let i = 0; i < P.n; i++) { while (cont < marc.length && marc[cont] <= i) cont++; toqueVivo[i] = cont; }
  return { teste: CODIGO, nome: NOME, vista: P.vista || "frontal", reps, unidade_rep: "tentativa", resumo,
    series: { principal: dist, lado: new Array(P.n).fill(null) },
    ao_vivo: [{ rotulo: "Toques (acumulado)", serie: toqueVivo, unid: "", faixas: null, pontos: null },
      { rotulo: "Distância entre as mãos", serie: np.mul(dist, 100 / Math.max(bracos, 1)), unid: "%", faixas: null, pontos: null }],
    desenho: { modo: "generico", destacar: [[11, 13, 15], [12, 14, 16], [11, 12]] },
    avisos: ["Confira no vídeo se cada toque cruzou até a outra mão e se o paciente manteve a prancha."],
    referencias: REFERENCIAS };
}

function oneArmHop(P, op) {
  const mao = { E: P.p(LADO.E.punho).y, D: P.p(LADO.D.punho).y };
  const faixa = l => np.nanpercentil(mao[l], 95) - np.nanpercentil(mao[l], 5);
  const lado = op.perna || (faixa("D") > faixa("E") ? "D" : "E");
  const y = np.negV(mao[lado]);
  const amp = np.nanpercentil(y, 95) - np.nanpercentil(y, 5);
  const pk = picos(y, P.fps, 0.2, 0.4 * amp);
  if (pk.length < 2) throw new ErroAnalise("não encontrei os saltos da mão. Filme de lado, pegando a mão e o degrau.");
  const a = pk[0], b = pk[Math.min(pk.length - 1, 9)];
  const tempo = (b - a) / P.fps;
  const checks = [B.check("saltos", "Saltos da mão", pk.length, "", { quadro: a }),
    B.check("tempo", "Tempo (do 1º ao último salto contado)", tempo, "s", { quadro: b })];
  const reps = [B.montar_rep(1, lado, a, b, Math.min(P.n - 1, b + Math.trunc(0.5 * P.fps)), checks, {}, { quadro: b, padrao: `${pk.length} saltos em ${B.f(tempo)} s.` })];
  const resumo = B.resumo_lados(reps, {});
  resumo.medidas = [B.medida(`Tempo · braço ${NOME_LADO[lado]}`, tempo, "s", "LSI com tempos invertidos: não acometido ÷ acometido")];
  const ymin = np.nanmin(y);
  return { teste: CODIGO, nome: "One-arm hop", vista: P.vista || "sagital", reps, unidade_rep: "tentativa", resumo,
    series: { principal: np.negV(y), lado: new Array(P.n).fill(lado) },
    ao_vivo: [{ rotulo: "Altura da mão", serie: np.mapa(P.n, i => (y[i] - ymin) / Math.max(amp, 1) * 100), unid: "%", faixas: null, pontos: LADO[lado].punho }],
    desenho: { modo: "generico", destacar: [[11, 13, 15], [12, 14, 16], [11, 12], [11, 23], [12, 24]] },
    avisos: ["O tempo oficial é das 5 subidas e descidas do degrau: confira a contagem no vídeo."],
    referencias: REFERENCIAS };
}
