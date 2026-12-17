// ELEVAÇÃO UNIPODAL DO CALCANHAR (porta de protocolos/elevacao_calcanhar.py).
import * as np from "../np.js";
import * as B from "../biomec.js";
import { LADO, ErroAnalise } from "../pose.js";

export const CODIGO = "elevacao_calcanhar";
export const NOME = "Elevação unipodal do calcanhar";
export const APELIDOS = ["elevacao do calcanhar", "elevacao unipodal do calcanhar", "heel raise", "heel rise", "single leg heel raise",
  "calf raise", "flexao plantar", "teste de panturrilha", "triceps sural", "ponta do pe"];
export const VISTAS = ["sagital"];
export const QUADROS_MAX = 5400;
export const DESCRICAO = "Repetições até a falha: altura, ritmo, compensações, trabalho total e fadiga.";
export const GRAVACAO = "Celular parado, de lado, na altura do tornozelo/joelho, a 2 m, pegando o pé testado inteiro e o joelho. Pé descalço no chão plano (ou na borda do degrau, sempre igual), joelho estendido, dedos apoiados na parede só para equilíbrio. Metrônomo a 60 bpm. Grave até a falha. Informe altura e massa.";
export const REFERENCIAS = [
  "Sleeswijk Visser TSO et al. Braz J Phys Ther 2025 - valores normativos: mediana ~25 repetições, altura máxima ~9-10 cm, deslocamento total ~190 cm, trabalho ~1.300-1.400 J.",
  "Apostila Moving Academy - Avaliação Funcional Ortopédica: 60 bpm, 24-25 repetições; falha por dor, perda da amplitude 2 vezes, flexão do joelho ou apoio das mãos; não comparar chão plano com degrau.",
];
export const LIMITES = { amplitude_pct: [80.0, 60.0], ritmo: [1.6, 2.4, 0.4], joelho: [8.0, 15.0], corpo: [5.0, 10.0] };
export const PESOS = { amplitude: 40, ritmo: 20, joelho: 25, corpo: 15 };
export const DICAS = {
  amplitude: "Altura da elevação caiu para {v:.0f}% da inicial: sinal de fadiga do tríceps sural.",
  ritmo: "Fora do ritmo de 60 bpm ({v:.1f} s por repetição; alvo 2 s).",
  joelho: "O joelho flexiona {v:.0f}° para compensar: manter o joelho estendido.",
  corpo: "O corpo inclina {v:.0f}° para compensar: manter o corpo alinhado.",
};

export function analisar(P, op = {}) {
  const L = B.perna_px(P);
  const d = P.direcao();
  P.corrigirTrocaPernas();
  let perna;
  if (op.perna) perna = op.perna;
  else perna = np.nanmediana(P.p(LADO.D.pe).y) > np.nanmediana(P.p(LADO.E.pe).y) ? "D" : "E";
  const A = LADO[perna];
  const calc = P.p(A.calcanhar).y;
  const base = np.nanpercentil(calc, 95);
  const alt = np.mapa(P.n, t => base - calc[t]);
  const repsRaw = B.segmentar(P, alt, 0.02 * L, 0.9, 0.3, 0.2);
  if (!repsRaw.length) throw new ErroAnalise("não encontrei as elevações do calcanhar. Filme o pé testado inteiro, de lado.");
  const J = B.joelho_sagital(P, perna, d);
  const mo = P.meio(11, 12), tz = P.p(A.tornozelo);
  const corpo = np.mapa(P.n, t => Math.atan2((mo.x[t] - tz.x[t]) * d, tz.y[t] - mo.y[t]) * np.GRAUS);
  const lim0 = Math.max(3, repsRaw[0].ini);
  const j0 = np.nanmediana(J.subarray(0, lim0)), c0 = np.nanmediana(corpo.subarray(0, lim0));
  const alturasPx = repsRaw.map(r => alt[r.pico]);
  const ref = alturasPx.length ? np.mediana(Float64Array.from(alturasPx.slice(0, 3))) : 1.0;
  const Jrel = np.menosEsc(J, j0), corpoRel = np.mapa(P.n, t => Math.abs(corpo[t] - c0));
  const reps = []; let falhas = 0, falhou = false;
  repsRaw.forEach((r, idx) => {
    const k = idx + 1, { ini, pico, fim } = r;
    const hPx = alt[pico];
    const [h, u] = B.para_cm(P, hPx, L);
    const pct = 100.0 * hPx / ref;
    const sub = (pico - ini) / P.fps, des = (fim - pico) / P.fps;
    const per = k < repsRaw.length ? (repsRaw[k].pico - pico) / P.fps : (fim - ini) / P.fps;
    const jx = B.maxv(Jrel, B.janela(ini, fim, P.n));
    const cx = B.maxv(corpoRel, B.janela(ini, fim, P.n));
    let valida = pct >= LIMITES.amplitude_pct[0] && jx < LIMITES.joelho[1] && !falhou;
    falhas = pct >= LIMITES.amplitude_pct[0] ? 0 : falhas + 1;
    if (falhas >= 2) { falhou = true; valida = false; }
    const checks = [
      B.check("amplitude", "Altura da elevação", pct, "% inicial", { limites: LIMITES.amplitude_pct, peso: PESOS.amplitude, maiorPior: false, quadro: pico, texto: `${B.f(h)} ${u}`, criterio: "falha: 2 repetições seguidas abaixo de 80% da altura inicial" }),
      B.check("ritmo", "Ritmo (60 bpm = 2 s)", per, "s", { faixa: LIMITES.ritmo, peso: PESOS.ritmo, quadro: pico, criterio: "1 s subindo e 1 s descendo" }),
      B.check("joelho", "Joelho estendido", jx, "°", { limites: LIMITES.joelho, peso: PESOS.joelho, quadro: pico, criterio: "flexão do joelho a mais que no início: ok < 8°" }),
      B.check("corpo", "Corpo alinhado", cx, "°", { limites: LIMITES.corpo, peso: PESOS.corpo, quadro: pico, criterio: "inclinação do corpo em relação ao tornozelo: ok < 5°" }),
      B.check("altura", "Altura do calcanhar", h, u, { quadro: pico, painel: false }),
      B.check("subida", "Tempo de subida", sub, "s", { quadro: ini, painel: false }),
      B.check("descida", "Tempo de descida", des, "s", { quadro: pico, painel: false }),
    ];
    reps.push(B.montar_rep(k, perna, ini, pico, fim, checks, DICAS, { quadro: pico, padrao: "Repetição válida.", valida, altura: np.num(h), altura_unid: u }));
  });
  const resumo = B.resumo_lados(reps, DICAS);
  const val = reps.filter(r => r.valida);
  const hs = val.filter(r => r.altura !== null).map(r => r.altura);
  const u = reps[0].altura_unid;
  const med = [B.medida("Repetições válidas", val.length, "", "≈ 25 (24-25 na apostila; mediana 25 em adultos saudáveis)", B.classificar(val.length, 20, 15, false)),
    B.medida("Repetições totais", reps.length, "")];
  if (hs.length) {
    const desl = hs.reduce((s, v) => s + v, 0);
    med.push(B.medida("Altura máxima", Math.max(...hs), u, u === "cm" ? "≈ 9-10 cm (Sleeswijk Visser 2025)" : ""),
      B.medida("Deslocamento total", desl, u, u === "cm" ? "≈ 190 cm (Sleeswijk Visser 2025)" : ""));
    if (u === "cm" && op.massa) med.push(B.medida("Trabalho total", Number(op.massa) * B.G * desl / 100.0, "J", "≈ 1.300-1.400 J (Sleeswijk Visser 2025)"));
    const todas = reps.filter(r => r.altura !== null).map(r => r.altura);
    if (todas.length >= 6) med.push(B.medida("Índice de fadiga (altura das 3 últimas ÷ 3 primeiras)", 100.0 * np.media(Float64Array.from(todas.slice(-3))) / np.media(Float64Array.from(todas.slice(0, 3))), "%", "queda da altura ao longo do teste"));
  }
  if (falhou) med.push(B.medida("Falha", null, "", "", "info", `na repetição ${reps.find(r => !r.valida && r.n > val.length).n} (perda de amplitude 2 vezes)`));
  resumo.medidas = med;
  const avisos = ["Apoio das mãos e dor não são detectados pelo vídeo: confira e anote."];
  if (!P.cm_por_px) avisos.push("Sem a altura do paciente, a altura sai em % da perna. Informe --altura (e --massa para o trabalho).");
  const escala = P.cm_por_px || 100.0 / L;
  return { teste: CODIGO, nome: NOME, vista: "sagital", reps, unidade_rep: "rep", resumo,
    series: { principal: np.mul(alt, escala), lado: new Array(P.n).fill(perna) },
    ao_vivo: [{ rotulo: "Calcanhar", serie: np.mul(alt, escala), unid: P.cm_por_px ? "cm" : "%", faixas: null, pontos: A.calcanhar },
      { rotulo: "Joelho", serie: J, unid: "°", faixas: null, pontos: A.joelho }],
    desenho: { modo: "sagital_unipodal" }, avisos, referencias: REFERENCIAS };
}
