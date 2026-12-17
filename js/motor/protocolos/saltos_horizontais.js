// SALTOS HORIZONTAIS / hop tests (porta de protocolos/saltos_horizontais.py).
import * as np from "../np.js";
import * as B from "../biomec.js";
import { LADO, OUTRO, NOME_LADO, ErroAnalise } from "../pose.js";

export const CODIGO = "saltos_horizontais";
export const NOME = "Saltos horizontais";
export const APELIDOS = ["hop test", "hop tests", "single hop", "single leg hop", "salto unipodal", "salto horizontal",
  "triple hop", "salto triplo", "crossover hop", "salto cruzado", "6m timed hop", "6 m timed hop",
  "salto cronometrado", "hop and stick", "saltos unipodais", "saltos horizontais", "medial hop",
  "salto medial", "salto rotacional", "rotational hop"];
export const VISTAS = ["sagital", "frontal"];
export const FPS_MAX = 240;
export const QUADROS_MAX = 3600;
export const CORTE_HZ = 12.0;
export const CAMERA_LENTA = true;
export const DESCRICAO = "Hop tests unipodais (single, triple, crossover, 6 m, hop-and-stick, medial e rotacional): distância, tempos, pausas, pouso e estabilidade.";
export const GRAVACAO = "LATERAL para distância e pouso: celular parado a 4-5 m, perpendicular ao trajeto, enquadrando a pista toda (início ao fim) e os pés. FRENTE (paciente saltando em direção à câmera) para valgo e pelve no pouso. Mãos na cintura (ou livres, sempre igual). Segure o pouso 2 s (3 s no hop-and-stick) e continue filmando. 3 tentativas válidas por perna, começando pela não acometida.";
export const REFERENCIAS = [
  "Noyes FR, Barber SD, Mangine RE. Am J Sports Med 1991;19(5):513-8 - hop tests e índice de simetria (LSI).",
  "Apostila Moving Academy - Avaliação Funcional Ortopédica: critérios de validade e LSI ≥ 90%.",
  "Padua DA et al. Am J Sports Med 2009;37(10):1996-2002 - critérios de pouso.",
];
export const LIMITES = { joelho_pico: [45.0, 30.0], valgo: [10.0, 15.0], pelve: [5.0, 8.0], tronco_lateral: [5.0, 10.0], tronco_flexao: [45.0, 60.0], lsi: [90.0, 80.0] };
export const PESOS = { joelho_pico: 20, valgo: 30, pelve: 15, tronco_lateral: 10, estavel: 25, outro_pe: 20, pausa: 20, erros: 30 };
export const DICAS = {
  joelho_pico: "Pouso rígido: joelho flexiona só {v:.0f}°. Aterrissar absorvendo com joelho e quadril.",
  valgo: "Joelho entra {v:.0f}° para dentro no pouso. Treinar pouso unipodal com joelho alinhado ao pé.",
  pelve: "Pelve cai {v:.0f}° no pouso. Controle de quadril (glúteo médio) no apoio unipodal.",
  tronco_lateral: "Tronco inclina {v:.0f}° para o lado no pouso. Controle de tronco.",
  estavel: "Não manteve o pouso parado pelo tempo exigido: tentativa inválida. Treinar a estabilização.",
  outro_pe: "O outro pé tocou o chão no pouso: tentativa inválida.",
  pausa: "Micro-pausa entre os saltos: tentativa inválida. Os saltos devem ser contínuos.",
  erros: "Hop-and-stick com {v:.0f} erro(s) no pouso. Rever os itens marcados.",
};
export const NOMES_VAR = { unipodal: "Single hop (salto unipodal)", triplo: "Triple hop (salto triplo)",
  cruzado: "Crossover hop (salto cruzado)", "6m": "Salto cronometrado de 6 m", hop_and_stick: "Hop-and-stick",
  medial: "Salto medial", rotacional: "Salto rotacional 90°" };

export function variante(op) {
  const t = `${op.variante || ""} ${op.teste_pedido || ""}`.toLowerCase();
  for (const [chave, v] of [["stick", "hop_and_stick"], ["cross", "cruzado"], ["cruzad", "cruzado"], ["tripl", "triplo"],
    ["6m", "6m"], ["6 m", "6m"], ["timed", "6m"], ["cronometr", "6m"], ["medial", "medial"], ["rotac", "rotacional"]]) if (t.includes(chave)) return v;
  return "unipodal";
}

export function analisar(P, op = {}) {
  const vari = variante(op);
  let vista = op.vista || P.vista || "sagital";
  vista = vista === "frontal" ? "frontal" : "sagital";
  if (vista === "sagital") P.corrigirTrocaPernas();
  const d = P.direcao();
  const L = B.perna_px(P);
  const nivelC = B.chao_comum(P, 92);
  const m = { E: B.mascara_chao(P, "E", 0.03, 95, nivelC), D: B.mascara_chao(P, "D", 0.03, 95, nivelC) };
  const noAr = m.E.map((v, i) => !v && !m.D[i]);
  const voos = B.fases_voo(noAr, P.fps, 0.08, 1.0);
  if (!voos.length) throw new ErroAnalise("não encontrei os saltos (fase de voo). Filme a pista inteira, com a câmera parada.");
  const y = { E: B.ponto_baixo(P, "E"), D: B.ponto_baixo(P, "D") };
  const nivel = { E: nivelC, D: nivelC };
  const marcados = [];
  for (const [a, b] of voos) {
    const k = Math.min(P.n - 1, b + 1);
    const cand = ["E", "D"].filter(l => m[l][b] || m[l][k]);
    const perna = op.perna || (cand.length === 1 ? cand[0] : (y.E[k] > y.D[k] ? "E" : "D"));
    marcados.push([a, b, perna]);
  }
  const tentativas = []; let atual = [marcados[0]];
  for (const v of marcados.slice(1)) {
    const ult = atual[atual.length - 1];
    if (v[2] === ult[2] && (v[0] - ult[1]) / P.fps < 0.7) atual.push(v);
    else { tentativas.push(atual); atual = [v]; }
  }
  tentativas.push(atual);
  const segurar = vari === "hop_and_stick" ? 3.0 : 2.0;
  const reps = [];
  for (const tent of tentativas) {
    try { reps.push(tentativa(P, tent, tent[0][2], vari, vista, d, L, m, y, nivel, segurar)); }
    catch (e) { if (!(e instanceof ErroAnalise) && !(e instanceof RangeError)) throw e; }
  }
  if (!reps.length) throw new ErroAnalise("não consegui medir as tentativas.");
  reps.forEach((r, i) => { r.n = i + 1; });
  const resumo = B.resumo_lados(reps, DICAS);
  const med = [], lsi = {}, ordemLsi = [];
  const dados = op.dados || {};
  const acometida = { direita: "D", esquerda: "E", d: "D", e: "E" }[String(dados.acometida ?? "").trim().toLowerCase()] || null;
  for (const l of ["D", "E"]) {
    const rs = reps.filter(r => r.lado === l);
    if (!rs.length) continue;
    const val = rs.filter(r => r.valida);
    const dist = val.filter(r => r.distancia).map(r => r.distancia);
    const tempos = val.filter(r => r.tempo_total).map(r => r.tempo_total);
    med.push(B.medida(`Tentativas válidas · perna ${NOME_LADO[l]}`, null, "", "", "info", `${val.length} de ${rs.length}`));
    if (dist.length) {
      const mx = dist.reduce((a, b) => np.pyMax(a, b));
      med.push(B.medida(`Melhor distância · perna ${NOME_LADO[l]}`, mx, P.cm_por_px ? "cm" : "% perna"));
      if (!lsi.distancia) { lsi.distancia = {}; ordemLsi.push("distancia"); } lsi.distancia[l] = mx;
    }
    if (vari === "6m" && tempos.length) {
      const mn = tempos.reduce((a, b) => np.pyMin(a, b));
      med.push(B.medida(`Melhor tempo · perna ${NOME_LADO[l]}`, mn, "s", "tempo do 1º salto ao último pouso visível"));
      if (!lsi.tempo) { lsi.tempo = {}; ordemLsi.push("tempo"); } lsi.tempo[l] = mn;
    }
  }
  for (const k of ordemLsi) {
    const v = lsi[k];
    if ("D" in v && "E" in v && v.D && v.E) {
      let ind, nome;
      if (acometida) {
        const s_ = OUTRO[acometida];
        ind = 100.0 * (k === "distancia" ? v[acometida] / v[s_] : v[s_] / v[acometida]);
        nome = `LSI (${k}, acometida ${NOME_LADO[acometida]})`;
      } else {
        ind = 100.0 * Math.min(v.D, v.E) / Math.max(v.D, v.E);
        nome = `Simetria entre pernas (${k}, menor ÷ maior)`;
      }
      med.push(B.medida(nome, ind, "%", "meta ≥ 90% para retorno ao esporte", B.classificar(ind, LIMITES.lsi[0], LIMITES.lsi[1], false)));
    }
  }
  resumo.medidas = med;
  const avisos = [];
  if (!P.cm_por_px && vista === "sagital") avisos.push("Sem a altura do paciente, a distância sai em % do comprimento da perna. Informe --altura.");
  if (vista === "sagital") avisos.push("Distância medida no vídeo: o salto precisa ser perpendicular à câmera. Confira com a fita métrica.");
  if (vari === "cruzado" || vari === "rotacional") avisos.push("Cruzar a linha e a rotação do tronco no crossover/rotacional são conferidos no vídeo.");
  if (vari === "hop_and_stick") avisos.push("Apoio das mãos não é detectado: confira no vídeo e some ao total de erros se houver.");
  const perna0 = reps[0].lado;
  const serie = vista === "sagital" ? B.joelho_sagital(P, perna0, d) : B.fppa(P, perna0);
  return { teste: CODIGO, nome: NOMES_VAR[vari], vista, reps, unidade_rep: "tentativa", resumo,
    series: { principal: serie, lado: new Array(P.n).fill(perna0) },
    ao_vivo: [{ rotulo: vista === "sagital" ? "Joelho" : "Valgo", serie, unid: "°", faixas: vista === "sagital" ? null : LIMITES.valgo, pontos: LADO[perna0].joelho }],
    desenho: { modo: vista === "sagital" ? "sagital_unipodal" : "frontal_unipodal" }, avisos, referencias: REFERENCIAS };
}

function tentativa(P, tent, l, vari, vista, d, L, m, y, nivel, segurar) {
  const a1 = tent[0][0], bFim = tent[tent.length - 1][1];
  const finos = tent.map(([a, b]) => B.refinar_voo(y[l], nivel[l], a, b));
  const voosMs = finos.map(([ta, tb]) => 1000.0 * (tb - ta) / P.fps);
  const contMs = []; for (let k = 0; k < finos.length - 1; k++) contMs.push(1000.0 * (finos[k + 1][0] - finos[k][1]) / P.fps);
  const pausa = contMs.some(c => c > 450);
  const A = LADO[l];
  const xPonta = P.p(A.pe).x[Math.max(0, a1 - 1)], xCalc = P.p(A.calcanhar).x[Math.min(P.n - 1, bFim + 2)];
  let dist = null, uD = "";
  if (vista === "sagital" || vari === "medial" || vari === "rotacional") [dist, uD] = B.para_cm(P, Math.abs(xCalc - xPonta), L);
  const tTotal = (finos[finos.length - 1][1] - finos[0][0]) / P.fps;
  const t1 = bFim;
  const resta = (P.n - 1 - t1) / P.fps;
  const jan = B.janela(t1, t1 + Math.trunc(segurar * P.fps), P.n);
  const [j0, j1] = B.limitesFatia(P.n, jan.start, jan.stop);
  const outro = m[OUTRO[l]].slice(j0, j1);
  let toque = false;
  if (outro.length >= 3) for (let i = 0; i + 2 < outro.length; i++) if (outro[i] && outro[i + 1] && outro[i + 2]) { toque = true; break; }
  const ref = B.janela(t1 + Math.trunc(0.3 * P.fps), t1 + Math.trunc(segurar * P.fps), P.n);
  const calc = B.sel(P.p(A.calcanhar).x, ref);
  const moveu = np.algumFinito(calc) && (np.nanmax(calc) - np.nanmin(calc)) > 0.04 * L;
  const noChao = jan.stop > jan.start ? m[l].slice(j0, j1).filter(Boolean).length / Math.max(1, j1 - j0) > 0.9 : false;
  const estavel = resta < segurar ? null : (!moveu && noChao && !toque);
  const tts = B.tempo_estabilizar(P, t1);
  const checks = [
    B.check("distancia", "Distância", dist, uD, { quadro: t1, criterio: "ponta do pé na decolagem ao calcanhar no pouso" }),
    B.check("saltos", "Saltos na tentativa", tent.length, "", { quadro: a1, painel: false }),
    B.check("voo", "Tempo de voo (média)", np.media(Float64Array.from(voosMs)), "ms", { quadro: a1, painel: false }),
  ];
  if (contMs.length) checks.push(
    B.check("contato", "Contato entre saltos (média)", np.media(Float64Array.from(contMs)), "ms", { quadro: tent[0][1], painel: false }),
    B.check("pausa", "Saltos contínuos (sem pausa)", contMs.reduce((a, b) => np.pyMax(a, b)), "ms", { quadro: tent[0][1], peso: PESOS.pausa,
      texto: pausa ? "pausa" : "contínuo", status: pausa ? "alterado" : "ok", criterio: "contato > 450 ms entre saltos = micro-pausa (tentativa inválida)" }));
  if (vari === "6m") checks.push(B.check("tempo_total", "Tempo total", tTotal, "s", { quadro: t1 }));
  let valgo = null, troncoExc = null;
  if (vista === "sagital") {
    const ps = B.pouso_sagital(P, l, t1, d);
    checks.push(
      B.check("joelho_pico", "Absorção no pouso (flexão do joelho)", ps.joelho_pico, "°", { limites: LIMITES.joelho_pico, peso: PESOS.joelho_pico, maiorPior: false, quadro: ps.quadro_pico, criterio: "pouso macio: ok > 45°" }),
      B.check("joelho_contato", "Joelho no contato", ps.joelho_contato, "°", { quadro: t1, painel: false }),
      B.check("tronco_pico", "Tronco à frente no pouso", ps.tronco_pico, "°", { quadro: ps.quadro_pico, painel: false }),
      B.check("quadril_pico", "Flexão do quadril no pouso", ps.quadril_pico, "°", { quadro: ps.quadro_pico, painel: false }));
    troncoExc = np.fin(ps.tronco_pico) ? ps.tronco_pico > LIMITES.tronco_flexao[0] : null;
  } else {
    const pf = B.pouso_frontal(P, l, t1, 0.35, true);
    checks.push(
      B.check("valgo", "Joelho alinhado no pouso", pf.valgo, "°", { limites: LIMITES.valgo, peso: PESOS.valgo, quadro: pf.quadro_valgo, criterio: "FPPA: ok < 10°" }),
      B.check("pelve", "Pelve nivelada no pouso", pf.pelve, "°", { limites: LIMITES.pelve, peso: PESOS.pelve, quadro: t1 }),
      B.check("tronco_lateral", "Tronco sem inclinar", pf.tronco_lateral, "°", { limites: LIMITES.tronco_lateral, peso: PESOS.tronco_lateral, quadro: t1 }));
    valgo = np.fin(pf.valgo) ? pf.valgo > LIMITES.valgo[0] : null;
    troncoExc = np.fin(pf.tronco_lateral) ? pf.tronco_lateral > LIMITES.tronco_lateral[1] : null;
  }
  checks.push(
    B.check("estavel", `Pouso mantido ${B.f(segurar, 0)} s`, null, "", { quadro: t1, peso: PESOS.estavel,
      texto: estavel === null ? "sem vídeo suficiente" : (estavel ? "sim" : "não"),
      status: estavel === null ? "sem_dado" : (estavel ? "ok" : "alterado"), criterio: "pé parado, sem apoiar o outro pé, pelo tempo exigido" }),
    B.check("outro_pe", "Outro pé sem tocar o chão", null, "", { quadro: t1, peso: PESOS.outro_pe, texto: toque ? "tocou" : "não tocou", status: toque ? "alterado" : "ok" }),
    B.check("tts", "Tempo para estabilizar", tts, "s", { quadro: t1, painel: false, criterio: "até a pelve parar (velocidade baixa por 0,5 s)" }));
  if (vari === "hop_and_stick") {
    const itens = [["pé deslocou", moveu], ["outro pé tocou", toque], ["valgo visível", valgo], ["tronco excessivo", troncoExc]];
    const erros = itens.filter(([, v]) => v).length;
    checks.push(B.check("erros", "Erros do hop-and-stick", erros, "de 4", { quadro: t1, peso: PESOS.erros,
      texto: `${erros} (${itens.filter(([, v]) => v).map(([k]) => k).join(", ") || "nenhum"})`,
      status: erros === 0 ? "ok" : (erros === 1 ? "atencao" : "alterado"),
      criterio: "pé desloca, outro pé toca, valgo visível, tronco excessivo (mãos: conferir no vídeo)" }));
  }
  const valida = estavel !== false && !toque && !pausa;
  return B.montar_rep(0, l, Math.max(0, a1 - Math.trunc(0.4 * P.fps)), t1, Math.min(P.n - 1, t1 + Math.trunc(segurar * P.fps)), checks, DICAS,
    { quadro: t1, padrao: "Tentativa válida, pouso estável.", valida, distancia: np.num(dist), tempo_total: np.num(tTotal, 2) });
}
