// Catálogo dos testes do app: testes por vídeo (protocolos), testes medidos (calculadora) e os formulários.
import { PROTOCOLOS } from "./motor/analisar.js";
import { TESTES as CALC } from "./motor/calculadora.js";
import { MODO_CALC } from "./motor/bateria.js";

export const GRUPOS = ["Membro inferior", "Saltos", "Corrida e marcha", "Membro superior"];
export const VIDEO = [
  { cod: "step_down", grupo: "Membro inferior", perna: true, variantes: [["", "Step down"], ["agachamento unipodal", "Agachamento unipodal"]] },
  { cod: "y_balance", grupo: "Membro inferior", perna: true },
  { cod: "lunge_test", grupo: "Membro inferior", perna: true },
  { cod: "elevacao_calcanhar", grupo: "Membro inferior", perna: true },
  { cod: "salto_vertical", grupo: "Saltos", perna: true, variantes: [["cmj", "Salto com contramovimento (CMJ)"], ["squat jump", "Squat jump"], ["drop jump", "Drop jump"], ["cmj unipodal", "Salto unipodal"]] },
  { cod: "saltos_horizontais", grupo: "Saltos", perna: true, variantes: [["single hop", "Single hop"], ["triple hop", "Triple hop"], ["crossover hop", "Crossover hop"], ["6m", "6 m cronometrado"], ["hop and stick", "Hop-and-stick"], ["medial", "Salto medial"], ["rotacional", "Salto rotacional 90°"]] },
  { cod: "corrida", grupo: "Corrida e marcha", esteira: true },
  { cod: "marcha", grupo: "Corrida e marcha", esteira: true },
  { cod: "ombro_elevacao", grupo: "Membro superior" },
  { cod: "ckcuest", grupo: "Membro superior", variantes: [["", "CKCUEST"], ["one-arm hop", "One-arm hop"]] },
].map(t => ({ ...t, mod: PROTOCOLOS[t.cod], nome: PROTOCOLOS[t.cod].NOME }));
export const video = cod => VIDEO.find(t => t.cod === cod) || null;

export const CALCULO = Object.entries(CALC).map(([chave, [, nome]]) => ({ chave, nome, modo: MODO_CALC[chave] || "" }));
export const GRUPO_CALC = { y_balance: "Membro inferior", saltos: "Saltos", lunge: "Membro inferior", calcanhar: "Membro inferior",
  ckcuest: "Membro superior", ybt_uq: "Membro superior", sspt: "Membro superior", smbt: "Membro superior", ash: "Membro superior", gird: "Membro superior", forca: "Força" };

// ------------------------------------------------------------------ formulários da calculadora
// tipos: tent (3 tentativas por lado), par (um valor por lado), um (um valor), tent1 (3 tentativas sem lado), lado (select)
const ACOMETIDO = { id: "acometido", rot: "Lado acometido (para o LSI)", tipo: "lado", ajuda: "Sem lado acometido, a simetria usa menor ÷ maior." };
export const FORM = {
  y_balance: {
    campos: [{ id: "comp", rot: "Comprimento do membro (cm)", tipo: "par", ajuda: "Da espinha ilíaca anterossuperior ao maléolo medial." },
      { id: "anterior", rot: "Anterior (cm)", tipo: "tent" }, { id: "posteromedial", rot: "Posteromedial (cm)", tipo: "tent" },
      { id: "posterolateral", rot: "Posterolateral (cm)", tipo: "tent" }, ACOMETIDO],
    dados: v => ({ comprimento_cm: { direita: v.comp.D, esquerda: v.comp.E },
      direita: limpo({ anterior: v.anterior.D, posteromedial: v.posteromedial.D, posterolateral: v.posterolateral.D }),
      esquerda: limpo({ anterior: v.anterior.E, posteromedial: v.posteromedial.E, posterolateral: v.posterolateral.E }), acometido: v.acometido }),
  },
  saltos: {
    campos: [{ id: "single", rot: "Single hop (cm)", tipo: "tent" }, { id: "triple", rot: "Triple hop (cm)", tipo: "tent" },
      { id: "crossover", rot: "Crossover hop (cm)", tipo: "tent" }, { id: "6m", rot: "6 m cronometrado (s)", tipo: "tent", passo: "0.01" }, ACOMETIDO],
    dados: v => ({ single: limpo({ direita: v.single.D, esquerda: v.single.E }), triple: limpo({ direita: v.triple.D, esquerda: v.triple.E }),
      crossover: limpo({ direita: v.crossover.D, esquerda: v.crossover.E }), "6m": limpo({ direita: v["6m"].D, esquerda: v["6m"].E }), acometido: v.acometido }),
  },
  lunge: {
    campos: [{ id: "dist", rot: "Distância hálux-parede (cm)", tipo: "tent", passo: "0.5" }, { id: "ang", rot: "Ângulo da tíbia (°), se medir com inclinômetro", tipo: "tent" }],
    dados: v => ({ distancia_cm: limpo({ direita: v.dist.D, esquerda: v.dist.E }), angulo: limpo({ direita: v.ang.D, esquerda: v.ang.E }) }),
  },
  calcanhar: {
    campos: [{ id: "reps", rot: "Repetições válidas até a falha", tipo: "par", passo: "1" }, ACOMETIDO],
    dados: v => ({ direita: v.reps.D, esquerda: v.reps.E, acometido: v.acometido }),
  },
  ckcuest: {
    campos: [{ id: "toques", rot: "Toques em cada tentativa de 15 s", tipo: "tent1", passo: "1" },
      { id: "altura", rot: "Altura (cm)", tipo: "um", de: "altura" }, { id: "massa", rot: "Massa (kg)", tipo: "um", de: "massa" }],
    dados: v => ({ toques: v.toques, altura_cm: v.altura, massa_kg: v.massa }),
  },
  ybt_uq: {
    campos: [{ id: "comp", rot: "Comprimento do braço (cm)", tipo: "par", ajuda: "De C7 à ponta do dedo médio, braço abduzido a 90°." },
      { id: "medial", rot: "Medial (cm)", tipo: "tent" }, { id: "inferolateral", rot: "Inferolateral (cm)", tipo: "tent" },
      { id: "superolateral", rot: "Superolateral (cm)", tipo: "tent" }, ACOMETIDO],
    dados: v => ({ comprimento_braco_cm: { direita: v.comp.D, esquerda: v.comp.E },
      direita: limpo({ medial: v.medial.D, inferolateral: v.inferolateral.D, superolateral: v.superolateral.D }),
      esquerda: limpo({ medial: v.medial.E, inferolateral: v.inferolateral.E, superolateral: v.superolateral.E }), acometido: v.acometido }),
  },
  sspt: {
    campos: [{ id: "dist", rot: "Arremessos de cada braço (cm)", tipo: "tent" }, ACOMETIDO],
    dados: v => ({ direita: v.dist.D, esquerda: v.dist.E, acometido: v.acometido }),
  },
  smbt: {
    campos: [{ id: "dist", rot: "Arremessos com as duas mãos (cm)", tipo: "tent1" }],
    dados: v => ({ distancia_cm: v.dist }),
  },
  ash: {
    campos: [{ id: "massa", rot: "Massa corporal (kg)", tipo: "um", de: "massa" }, { id: "I", rot: "Posição I (N)", tipo: "par" },
      { id: "Y", rot: "Posição Y (N)", tipo: "par" }, { id: "T", rot: "Posição T (N)", tipo: "par" }, ACOMETIDO],
    dados: v => ({ massa_kg: v.massa, direita: limpo({ I: v.I.D, Y: v.Y.D, T: v.T.D }), esquerda: limpo({ I: v.I.E, Y: v.Y.E, T: v.T.E }), acometido: v.acometido }),
  },
  gird: {
    campos: [{ id: "dominante", rot: "Lado dominante", tipo: "lado", de: "dominante", semVazio: true }, { id: "ri", rot: "Rotação interna (°)", tipo: "par" },
      { id: "re", rot: "Rotação externa (°)", tipo: "par" }],
    dados: v => ({ dominante: v.dominante || "direita", direita: limpo({ ri: v.ri.D, re: v.re.D }), esquerda: limpo({ ri: v.ri.E, re: v.re.E }) }),
  },
  forca: {
    campos: [{ id: "quadriceps", rot: "Quadríceps", tipo: "par" }, { id: "isquiotibiais", rot: "Isquiotibiais", tipo: "par" },
      { id: "abducao_quadril", rot: "Abdução do quadril", tipo: "par" }, { id: "flexores_plantares", rot: "Flexores plantares", tipo: "par" },
      { id: "rotacao_externa", rot: "Rotação externa (ombro)", tipo: "par" }, { id: "rotacao_interna", rot: "Rotação interna (ombro)", tipo: "par" },
      { id: "preensao", rot: "Preensão", tipo: "par" }, { id: "unidade", rot: "Unidade e aparelho", tipo: "texto", ajuda: "Ex.: Nm a 60°/s (isocinético) ou kgf (dinamômetro manual). Use a mesma em todas as sessões." }, ACOMETIDO],
    dados: v => {
      const d = { acometido: v.acometido, unidade: v.unidade };
      for (const k of ["quadriceps", "isquiotibiais", "abducao_quadril", "flexores_plantares", "rotacao_externa", "rotacao_interna", "preensao"])
        if (v[k].D !== null || v[k].E !== null) d[k] = limpo({ direita: v[k].D, esquerda: v[k].E });
      return d;
    },
  },
};

// tira campos vazios (listas vazias, nulos) para a calculadora não pedir o que não foi medido
export function limpo(o) {
  const x = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === null || v === undefined || v === "") continue;
    if (Array.isArray(v) && !v.length) continue;
    if (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length) continue;
    x[k] = v;
  }
  return x;
}
export function limparDados(d) {
  const x = limpo(d);
  for (const k of Object.keys(x)) if (x[k] && typeof x[k] === "object" && !Array.isArray(x[k])) { x[k] = limpo(x[k]); if (!Object.keys(x[k]).length) delete x[k]; }
  return x;
}

// campos extras das baterias
export function tipoDadoBateria(k) {
  if (k === "acometido") return "lado";
  if (k === "derrame") return "simnao";
  return "num";
}
