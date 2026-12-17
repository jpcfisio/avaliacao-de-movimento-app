// LUNGE TEST / WBLT (porta de protocolos/lunge_test.py).
import * as np from "../np.js";
import * as B from "../biomec.js";
import { LADO, NOME_LADO, ErroAnalise } from "../pose.js";

export const CODIGO = "lunge_test";
export const NOME = "Lunge test";
export const APELIDOS = ["lunge test", "lunge", "wblt", "weight bearing lunge test", "teste de dorsiflexao", "joelho na parede",
  "knee to wall", "dorsiflexao", "teste do lunge", "dorsiflexao com carga"];
export const VISTAS = ["sagital", "frontal"];
export const DESCRICAO = "Dorsiflexão do tornozelo com carga: ângulo da tíbia, calcanhar no chão, joelho sobre o pé e simetria.";
export const GRAVACAO = "LATERAL (principal): celular no chão ou baixo (altura do joelho), perpendicular ao paciente, a 2 m, pegando pé, joelho e quadril do lado testado. O pé da frente aponta para a parede, calcanhar no chão; 3 tentativas levando o joelho à parede. FRENTE: para ver o joelho em relação ao 2º dedo. Meça com a fita a distância hálux-parede e informe com --dados.";
export const REFERENCIAS = [
  "Bennell KL et al. Aust J Physiother 1998;44(3):175-80 - confiabilidade do lunge test (fita e inclinômetro).",
  "Apostila Moving Academy - Avaliação Funcional Ortopédica: referência 14 ± 4 cm e 50 ± 8°; assimetria > 2 cm; mudança mínima detectável 2 cm e 5°.",
];
export const LIMITES = { tibia: [42.0, 34.0], calcanhar_pct: [1.5, 3.0], pe_pct: [3.0, 6.0],
  joelho_pe_cm: [1.0, 3.5], joelho_pe_pct: [1.2, 4.0], assimetria_graus: 5.0, assimetria_cm: 2.0 };
export const PESOS = { tibia: 50, calcanhar: 30, pe: 20, joelho_pe: 60 };
export const DICAS = {
  tibia: "Dorsiflexão com carga limitada (tíbia {v:.0f}°; referência 50 ± 8°). Mobilidade do tornozelo e da cadeia posterior.",
  calcanhar: "O calcanhar saiu do chão: tentativa inválida. Manter o calcanhar apoiado até o fim.",
  pe: "O pé deslizou durante o teste: reposicionar e repetir.",
  joelho_pe: "O joelho desvia para dentro do 2º dedo ({v:.1f}). Conduzir o joelho na direção do 2º dedo.",
};
const sel = (a, j) => a.subarray(Math.min(j.start, a.length), Math.max(Math.min(j.start, a.length), Math.min(j.stop, a.length)));

export function analisar(P, op = {}) {
  let vista = op.vista || P.vista || "sagital";
  vista = vista === "frontal" ? "frontal" : "sagital";
  const L = B.perna_px(P);
  const d = P.direcao();
  let tib = null, sinal;
  if (vista === "sagital") { tib = { E: B.tibia_sagital(P, "E", d), D: B.tibia_sagital(P, "D", d) }; sinal = tib; }
  else {
    sinal = {};
    for (const l of ["E", "D"]) { const y = P.p(LADO[l].joelho).y, m = np.nanmediana(y); sinal[l] = np.menosEsc(y, m); }
  }
  const faixa = l => np.nanpercentil(sinal[l], 95) - np.nanpercentil(sinal[l], 5);
  const perna = op.perna || (faixa("D") > faixa("E") ? "D" : "E");
  const ampMin = vista === "sagital" ? 8.0 : 0.03 * L;
  const repsRaw = B.segmentar(P, sinal[perna], ampMin, 1.0);
  if (!repsRaw.length) throw new ErroAnalise("não encontrei as tentativas do lunge. Filme o pé e o joelho do lado testado, câmera parada.");
  const A = LADO[perna];
  const reps = [];
  const Jsag = vista === "sagital" ? B.joelho_sagital(P, perna, d) : null;
  const fp = vista === "frontal" ? B.fppa(P, perna) : null;
  repsRaw.forEach((r, idx) => {
    const k = idx + 1, { ini, pico, fim } = r;
    const jan = B.janela(ini, fim, P.n);
    let checks, extra, kx;
    if (vista === "sagital") {
      kx = B.argmaxv(tib[perna], jan);
      const ang = tib[perna][kx];
      const jb = B.janela(ini - Math.trunc(0.3 * P.fps), ini + 1, P.n);
      const cy = P.p(A.calcanhar).y;
      const baseC = np.nanmediana(sel(cy, jb));
      const lift = 100.0 * (baseC - cy[kx]) / L;
      const ponta = P.p(A.pe).x;
      const desliz = 100.0 * Math.abs(ponta[kx] - np.nanmediana(sel(ponta, jb))) / L;
      const [jf, uJf] = B.para_cm(P, (P.p(A.joelho).x[kx] - P.p(A.pe).x[kx]) * d, L);
      const jflex = Jsag[kx];
      checks = [
        B.check("tibia", "Inclinação da tíbia (dorsiflexão)", ang, "°", { limites: LIMITES.tibia, peso: PESOS.tibia, maiorPior: false, quadro: kx, criterio: "referência 50 ± 8° (apostila); ok ≥ 42°" }),
        B.check("calcanhar", "Calcanhar no chão", lift, "% perna", { limites: [LIMITES.calcanhar_pct[0], LIMITES.calcanhar_pct[0]], peso: PESOS.calcanhar, quadro: kx, texto: lift < LIMITES.calcanhar_pct[0] ? "sim" : "saiu", criterio: "calcanhar subir invalida a tentativa" }),
        B.check("pe", "Pé parado", desliz, "% perna", { limites: LIMITES.pe_pct, peso: PESOS.pe, quadro: kx, criterio: "a ponta do pé não pode deslizar" }),
        B.check("joelho_frente", "Joelho à frente da ponta do pé", jf, uJf, { quadro: kx, criterio: "aproxima a distância hálux-parede (o joelho toca a parede); confirme com a fita" }),
        B.check("joelho_flexao", "Flexão do joelho", jflex, "°", { quadro: kx, painel: false }),
      ];
      const valida = lift < LIMITES.calcanhar_pct[0] && desliz < LIMITES.pe_pct[1];
      extra = { tibia: np.num(ang), valida };
    } else {
      kx = B.argmaxv(sinal[perna], jan);
      const med = B.medial(P, perna);
      const jpPx = (P.p(A.joelho).x[kx] - P.p(A.pe).x[kx]) * med;
      const [jp, u] = B.para_cm(P, jpPx, L);
      const lim = u === "cm" ? LIMITES.joelho_pe_cm : LIMITES.joelho_pe_pct;
      checks = [
        B.check("joelho_pe", "Joelho na direção do 2º dedo", jp, u, { limites: lim, peso: PESOS.joelho_pe, quadro: kx, criterio: `desvio medial do joelho em relação à ponta do pé: ok < ${B.f(lim[0])} ${u}` }),
        B.check("valgo", "Valgo (FPPA)", fp[kx], "°", { quadro: kx, painel: false }),
      ];
      extra = { valida: true };
    }
    reps.push(B.montar_rep(k, perna, ini, pico, fim, checks, DICAS, { quadro: kx, padrao: "Tentativa válida.", ...extra }));
  });
  const resumo = B.resumo_lados(reps, DICAS);
  const med = [];
  const angs = reps.filter(r => r.tibia !== null && r.tibia !== undefined && r.valida).map(r => r.tibia);
  if (angs.length) {
    const mx = Math.max(...angs);
    med.push(B.medida(`Melhor ângulo da tíbia · perna ${NOME_LADO[perna]}`, mx, "°", "referência 50 ± 8°", B.classificar(mx, LIMITES.tibia[0], LIMITES.tibia[1], false)));
  }
  const dados = op.dados || {};
  const dist = dados.distancia_cm || {};
  const vals = {};
  for (const [nome, l] of [["direita", "D"], ["esquerda", "E"]]) {
    let v = dist[nome];
    if (Array.isArray(v)) v = v.length ? v.reduce((m, x) => np.pyMax(m, x)) : null;
    if (v !== null && v !== undefined) {
      vals[l] = Number(v);
      med.push(B.medida(`Distância hálux-parede · perna ${nome}`, Number(v), "cm", "referência 14 ± 4 cm", B.classificar(Number(v), 10.0, 6.0, false)));
    }
  }
  if (Object.keys(vals).length === 2) {
    const dif = Math.abs(vals.D - vals.E);
    med.push(B.medida("Assimetria hálux-parede", dif, "cm", "> 2 cm = assimetria (apostila)", dif > LIMITES.assimetria_cm ? "alterado" : "ok"));
  }
  resumo.medidas = med;
  const serie = vista === "sagital" ? tib[perna] : B.fppa(P, perna);
  return { teste: CODIGO, nome: NOME, vista, reps, unidade_rep: "tentativa", resumo,
    series: { principal: serie, lado: new Array(P.n).fill(perna) },
    ao_vivo: [{ rotulo: vista === "sagital" ? "Tíbia" : "Valgo", serie, unid: "°", faixas: null, pontos: LADO[perna].joelho }],
    desenho: { modo: vista === "sagital" ? "sagital_unipodal" : "frontal_unipodal" },
    avisos: ["O ângulo da tíbia no vídeo equivale ao inclinômetro na tíbia; a distância oficial é a da fita."],
    referencias: REFERENCIAS };
}
