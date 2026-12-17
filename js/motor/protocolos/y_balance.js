// Y-BALANCE / SEBT, membro inferior (porta de protocolos/y_balance.py).
import * as np from "../np.js";
import * as B from "../biomec.js";
import { LADO, OUTRO, NOME_LADO, ErroAnalise } from "../pose.js";
import { calcular, ErroCalculo } from "../calculadora.js";

export const CODIGO = "y_balance";
export const NOME = "Y-Balance";
export const APELIDOS = ["y balance", "y-balance", "ybt", "ybt-lq", "sebt", "star excursion", "star excursion balance test",
  "y test", "teste y", "equilibrio em y"];
export const VISTAS = ["frontal", "sagital"];
export const QUADROS_MAX = 5400;
export const DESCRICAO = "Qualidade de cada alcance (joelho, pelve, tronco, calcanhar, pé) e cálculo do Y-Balance com as distâncias.";
export const GRAVACAO = "FRENTE (principal): celular parado a 3 m, na altura do quadril, de frente para o pé de apoio, corpo inteiro e a plataforma no quadro. LATERAL: para joelho, tronco e calcanhar de apoio. Mãos na cintura. 3 alcances em cada direção (anterior, posteromedial, posterolateral) por perna. Anote as distâncias da fita e o comprimento do membro (EIAS ao maléolo medial) e informe com --dados.";
export const REFERENCIAS = [
  "Plisky PJ et al. J Orthop Sports Phys Ther 2006;36(12):911-9 - assimetria anterior > 4 cm e composto < 94%.",
  "Apostila Moving Academy - Avaliação Funcional Ortopédica: valores de referência, MDC e critérios de invalidação.",
];
export const LIMITES = { valgo: [10.0, 15.0], pelve: [5.0, 10.0], tronco_lateral: [10.0, 20.0], calcanhar_pct: [1.5, 3.0], pe_pct: [3.0, 6.0] };
export const PESOS = { valgo: 35, pelve: 20, tronco_lateral: 10, calcanhar: 20, pe: 15, apoio_alcance: 15 };
export const DICAS = {
  valgo: "Joelho de apoio entra {v:.0f}° para dentro no alcance. Controle de quadril e joelho no apoio unipodal.",
  pelve: "A pelve inclina {v:.0f}° no alcance. Controle de quadril.",
  tronco_lateral: "Tronco inclina {v:.0f}° para alcançar mais longe: compensação.",
  calcanhar: "O calcanhar de apoio saiu do chão: alcance inválido.",
  pe: "O pé de apoio deslizou: alcance inválido.",
  apoio_alcance: "O pé de alcance apoiou no chão: alcance inválido (não pode apoiar peso).",
};

export function analisar(P, op = {}) {
  let vista = op.vista || P.vista || "frontal";
  vista = vista === "sagital" ? "sagital" : "frontal";
  const L = B.perna_px(P);
  const d = P.direcao();
  const mov = {};
  for (const l of ["E", "D"]) { const t = P.p(LADO[l].tornozelo); mov[l] = np.nanpercentil(t.x, 95) - np.nanpercentil(t.x, 5) + np.nanpercentil(t.y, 95) - np.nanpercentil(t.y, 5); }
  const apoio = op.perna || (mov.D < mov.E ? "D" : "E");
  const alc = OUTRO[apoio];
  const Aa = LADO[apoio], Ar = LADO[alc];
  const nivel = B.nivel_solo(B.ponto_baixo(P, apoio), 50);
  const mAlc = B.mascara_chao(P, alc, 0.02, 95, nivel);
  const peR = P.p(Ar.pe), peA = P.p(Aa.pe);
  const ini0 = Math.max(5, Math.trunc(0.6 * P.fps));
  const repouso = [np.nanmediana(peR.x.subarray(0, ini0)), np.nanmediana(peR.y.subarray(0, ini0))];
  const dist = np.mapa(P.n, t => Math.hypot(peR.x[t] - repouso[0], peR.y[t] - repouso[1]));
  const repsRaw = B.segmentar(P, dist, 0.12 * L, 1.2, 0.3, 0.3);
  if (!repsRaw.length) throw new ErroAnalise("não encontrei os alcances. Filme o corpo inteiro com a câmera parada.");
  const md = B.medial(P, apoio);
  const fp = vista === "frontal" ? B.fppa(P, apoio) : null;
  const ob = vista === "frontal" ? B.queda_pelve(P, apoio) : null;
  const tlAbs = vista === "frontal" ? B.tronco_lateral(P, apoio).map(Math.abs) : null;
  const Jap = vista === "sagital" ? B.joelho_sagital(P, apoio, d) : null;
  const Tr = vista === "sagital" ? B.tronco_sagital(P, d) : null;
  const tzA = P.p(Aa.tornozelo).x, ac = P.p(Aa.calcanhar).y;
  const reps = [];
  repsRaw.forEach((r, idx) => {
    const k = idx + 1, { ini, pico, fim } = r;
    const jan = B.janela(ini, fim, P.n);
    const lat = (peR.x[pico] - peA.x[pico]) * md / L;
    let direcao;
    if (vista === "frontal") direcao = lat < -0.1 ? "posterolateral" : (lat > 0.25 ? "posteromedial" : "anterior");
    else direcao = (peR.x[pico] - peA.x[pico]) * d > 0 ? "anterior" : "posterior";
    const base = B.janela(ini - Math.trunc(0.4 * P.fps), ini + 1, P.n);
    const tzBase = np.nanmediana(B.sel(tzA, base));
    const desliz = 100.0 * np.nanmax(B.sel(tzA, jan).map(v => Math.abs(v - tzBase))) / L;
    let toque = false;
    if (vista === "sagital") {
      const jt = B.janela(pico - Math.trunc(0.15 * P.fps), pico + Math.trunc(0.15 * P.fps), P.n);
      const [s0, s1] = B.limitesFatia(P.n, jt.start, jt.stop);
      const w = mAlc.slice(s0, s1);
      toque = w.length ? w.filter(Boolean).length / w.length > 0.8 : false;
    }
    const [alcance, uA] = B.para_cm(P, Math.hypot(peR.x[pico] - peA.x[pico], peR.y[pico] - peA.y[pico]), L);
    const checks = [B.check("alcance", `Alcance no vídeo (${direcao})`, alcance, uA, { quadro: pico, criterio: "estimativa no plano da imagem; vale a medida da fita" })];
    if (vista === "frontal") {
      const obBase = np.nanmediana(B.sel(ob, base));
      checks.push(
        B.check("valgo", "Joelho de apoio alinhado", B.maxv(fp, jan), "°", { limites: LIMITES.valgo, peso: PESOS.valgo, quadro: B.argmaxv(fp, jan), criterio: "FPPA do joelho de apoio: ok < 10°" }),
        B.check("pelve", "Pelve nivelada", B.maxv(ob.map(v => Math.abs(v - obBase)), jan), "°", { limites: LIMITES.pelve, peso: PESOS.pelve, quadro: pico, criterio: "inclinação da pelve durante o alcance" }),
        B.check("tronco_lateral", "Tronco sem compensar", B.maxv(tlAbs, jan), "°", { limites: LIMITES.tronco_lateral, peso: PESOS.tronco_lateral, quadro: pico }));
    } else {
      const lift = 100.0 * (np.nanmediana(B.sel(ac, base)) - B.minv(ac, jan)) / L;
      checks.push(
        B.check("calcanhar", "Calcanhar de apoio no chão", lift, "% perna", { limites: [LIMITES.calcanhar_pct[0], LIMITES.calcanhar_pct[0]], peso: PESOS.calcanhar, quadro: pico, texto: lift < LIMITES.calcanhar_pct[0] ? "sim" : "saiu" }),
        B.check("joelho_apoio", "Flexão do joelho de apoio", Jap[pico], "°", { quadro: pico, criterio: "mais flexão de joelho e dorsiflexão permitem alcance anterior maior" }),
        B.check("tronco_flexao", "Flexão do tronco", Tr[pico], "°", { quadro: pico }));
    }
    checks.push(
      B.check("pe", "Pé de apoio parado", desliz, "% perna", { limites: LIMITES.pe_pct, peso: PESOS.pe, quadro: pico }),
      B.check("apoio_alcance", "Pé de alcance sem apoiar", null, "", { quadro: pico, peso: PESOS.apoio_alcance,
        texto: vista === "sagital" ? (toque ? "apoiou" : "não apoiou") : "conferir no vídeo",
        status: vista === "sagital" ? (toque ? "atencao" : "ok") : "sem_dado", criterio: "toque leve é permitido; apoiar peso invalida" }),
      B.check("retorno", "Tempo de retorno", (fim - pico) / P.fps, "s", { quadro: fim, painel: false, criterio: "volta controlada à posição inicial" }));
    reps.push(B.montar_rep(k, apoio, ini, pico, fim, checks, DICAS, { quadro: pico, padrao: "Alcance válido.", direcao }));
  });
  const resumo = B.resumo_lados(reps, DICAS);
  const cont = ["anterior", "posteromedial", "posterolateral", "posterior"].filter(k => reps.some(r => r.direcao === k)).map(k => `${k} ${reps.filter(r => r.direcao === k).length}`);
  let med = [B.medida(`Alcances no vídeo · apoio ${NOME_LADO[apoio]}`, reps.length, "", "", "info", cont.join(", "))];
  const avisos = ["Distâncias e normalização vêm da fita (--dados); o vídeo confere a qualidade e a validade de cada alcance."];
  if (op.dados && Object.keys(op.dados).length) {
    try { const c = calcular("y_balance", op.dados); med = med.concat(c.medidas); avisos.push(...(c.avisos || [])); }
    catch (e) { if (e instanceof ErroCalculo) avisos.push(`Dados do Y-Balance: ${e.message}`); else throw e; }
  }
  resumo.medidas = med;
  const serie = vista === "frontal" ? fp : Jap;
  const escala = P.cm_por_px || 100.0 / L;
  return { teste: CODIGO, nome: NOME, vista, reps, unidade_rep: "alcance", resumo,
    series: { principal: serie, lado: new Array(P.n).fill(apoio) },
    ao_vivo: [{ rotulo: vista === "frontal" ? "Valgo" : "Joelho", serie, unid: "°", faixas: vista === "frontal" ? LIMITES.valgo : null, pontos: Aa.joelho },
      { rotulo: "Alcance", serie: np.mul(dist, escala), unid: P.cm_por_px ? "cm" : "%", faixas: null, pontos: Ar.pe }],
    desenho: { modo: vista === "frontal" ? "frontal_unipodal" : "sagital_unipodal" }, avisos, referencias: REFERENCIAS };
}
