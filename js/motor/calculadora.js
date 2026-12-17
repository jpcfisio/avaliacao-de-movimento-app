// Calculadora dos testes medidos com fita, cronômetro, goniômetro ou dinamômetro (porta de calculadora.py).
// Cada medida tem um "id" fixo (ex.: lsi_single, ybt_composto_direita) usado pelas baterias e pela evolução.
import * as np from "./np.js";
import { medida, classificar, f } from "./biomec.js";

export class ErroCalculo extends Error {}
const LADOS = [["direita", "D"], ["esquerda", "E"]];

export function slug(t) {
  let s = String(t).toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
  s = Array.from(s, c => /[\p{L}\p{N}]/u.test(c) ? c : "_").join("");
  return s.split("_").filter(Boolean).join("_");
}
const capitalizar = s => s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s;
const vazio = v => v === null || v === undefined || v === "" || v === 0 || v === false || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length);
const num = v => { const x = Number(v); if (Number.isNaN(x)) throw new ErroCalculo(`valor inválido: ${v}`); return x; };

function lado(dados, nome) {
  for (const k of [nome, nome[0].toUpperCase(), nome[0]]) if (dados && Object.prototype.hasOwnProperty.call(dados, k)) return dados[k];
  return null;
}
export function melhor(v, menor = false) {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) {
    const xs = v.filter(x => x !== null && x !== undefined && x !== "").map(num);
    if (!xs.length) return null;
    return xs.reduce((m, x) => menor ? np.pyMin(m, x) : np.pyMax(m, x));
  }
  if (v === "") return null;
  return num(v);
}
function acometido(dados) {
  const a = String(dados.acometido || dados.acometida || "").trim().toLowerCase();
  return { direita: "direita", d: "direita", esquerda: "esquerda", e: "esquerda" }[a] || null;
}
export function lsi(nome, vd, ve, dados, { tempo = false, meta = 90.0, cod = null } = {}) {
  if (!vd || !ve) return null;
  const ac = acometido(dados);
  let v, rot;
  if (ac) {
    const [a, s] = ac === "direita" ? [vd, ve] : [ve, vd];
    v = 100.0 * (tempo ? s / a : a / s);
    rot = `LSI ${nome} (acometido: ${ac})`;
  } else {
    v = 100.0 * Math.min(vd, ve) / Math.max(vd, ve);
    rot = `Simetria ${nome} (menor ÷ maior)`;
  }
  return medida(rot, v, "%", `meta ≥ ${f(meta, 0)}%`, classificar(v, meta, meta - 10, false), null, cod);
}

// ------------------------------------------------------------------ membro inferior
export const YBT_REF = { anterior: [76.7, 4.4, 6.37, 5.87], posteromedial: [122.5, 4.3, 7.12, 7.84], posterolateral: [118.5, 5.0, 8.76, 7.55] };
const ALIAS_YBT = { ant: "anterior", anterior: "anterior", pm: "posteromedial", posteromedial: "posteromedial", pl: "posterolateral", posterolateral: "posterolateral" };

function y_balance(dados) {
  const med = [], best = {}, comp = {};
  const cm = dados.comprimento_cm || dados.comprimento_membro_cm || dados.comprimento;
  for (const [nome] of LADOS) {
    const l = lado(dados, nome);
    if (vazio(l)) continue;
    const c = (cm && typeof cm === "object") ? cm[nome] : cm;
    if (vazio(c)) throw new ErroCalculo("informe o comprimento do membro (EIAS ao maléolo medial) em 'comprimento_cm'");
    const b = {};
    for (const [k, v] of Object.entries(l)) { const dirc = ALIAS_YBT[String(k).toLowerCase()]; if (dirc) b[dirc] = melhor(v); }
    best[nome] = b;
    for (const [dirc, v] of Object.entries(b)) {
      if (v === null) continue;
      const [mu, dp, , ] = YBT_REF[dirc];
      const pct = 100.0 * v / num(c);
      med.push(medida(`${capitalizar(dirc)} ${nome}`, pct, "% membro", `ref. ${f(mu)} ± ${f(dp)}% (${f(v)} cm)`,
        classificar(pct, mu - dp, mu - 2 * dp, false), null, `ybt_${dirc}_${nome}`));
    }
    const vals = Object.values(b);
    if (vals.length === 3 && vals.every(x => x !== null)) {
      comp[nome] = 100.0 * vals.reduce((s, x) => s + x, 0) / (3 * num(c));
      med.push(medida(`Composto ${nome}`, comp[nome], "% membro", "ref. 105,7 ± 3,4%; < 94% = risco (Plisky 2006)",
        comp[nome] < 94 ? "alterado" : (comp[nome] < 102.3 ? "atencao" : "ok"), null, `ybt_composto_${nome}`));
    }
  }
  if (best.direita && best.esquerda) {
    for (const dirc of ["anterior", "posteromedial", "posterolateral"]) {
      const a = best.direita[dirc], b = best.esquerda[dirc];
      if (a !== null && a !== undefined && b !== null && b !== undefined) {
        const dif = Math.abs(a - b), lim = 4.0;
        const st = dif > lim && dirc === "anterior" ? "alterado" : (dif > lim ? "atencao" : "ok");
        med.push(medida(`Assimetria ${dirc}`, dif, "cm", dirc === "anterior" ? "> 4 cm no anterior: 2,5-2,7× mais lesão (Plisky 2006; apostila)" : "> 4 cm: atenção", st, null, `ybt_assimetria_${dirc}`));
      }
    }
  }
  if (!med.length) throw new ErroCalculo("informe 'direita' e/ou 'esquerda' com anterior, posteromedial e posterolateral (cm)");
  return { nome: "Y-Balance (membro inferior)", medidas: med,
    avisos: ["Mudança mínima detectável (apostila): anterior 6,4 cm/5,9%; posteromedial 7,1 cm/7,8%; posterolateral 8,8 cm/7,6%."],
    referencias: ["Plisky PJ et al. J Orthop Sports Phys Ther 2006;36(12):911-9.", "Apostila Moving Academy - valores de referência e MDC do Y-Balance."] };
}

const SALTO_SLUG = { single: "single", unipodal: "single", triple: "triple", triplo: "triple", crossover: "crossover", cruzado: "crossover", "6m": "6m" };
function saltos(dados) {
  const med = [];
  let testes = Object.fromEntries(Object.entries(dados).filter(([k]) => k in SALTO_SLUG));
  if (!Object.keys(testes).length && ("direita" in dados || "esquerda" in dados)) testes = { [dados.teste || "single"]: dados };
  const nomes = { single: "single hop", triple: "triple hop", crossover: "crossover hop", "6m": "6 m cronometrado" };
  for (const [k, d] of Object.entries(testes)) {
    const sl = SALTO_SLUG[k] || slug(k);
    const tempo = sl === "6m";
    const vd = melhor(lado(d, "direita"), tempo), ve = melhor(lado(d, "esquerda"), tempo);
    const u = tempo ? "s" : "cm";
    for (const [nome, v] of [["direita", vd], ["esquerda", ve]]) if (v !== null) med.push(medida(`${capitalizar(nomes[sl] || k)} · ${nome}`, v, u, "", "info", null, `hop_${sl}_${nome}`));
    const m = lsi(nomes[sl] || k, vd, ve, { ...dados, ...d }, { tempo, cod: `lsi_${sl}` });
    if (m) med.push(m);
  }
  if (!med.length) throw new ErroCalculo('informe, por exemplo, {"single": {"direita": [150, 155], "esquerda": [130]}, "acometido": "esquerda"}');
  return { nome: "Hop tests (saltos horizontais)", medidas: med,
    avisos: ["Melhor de 3 tentativas válidas; 6 m: menor tempo. LSI ≥ 90% é a meta usual para retorno ao esporte."],
    referencias: ["Noyes FR et al. Am J Sports Med 1991;19(5):513-8.", "Apostila Moving Academy - hop tests e LSI."] };
}

function lunge(dados) {
  const med = [], vals = {};
  const dist = vazio(dados.distancia_cm) ? dados : dados.distancia_cm;
  for (const [nome] of LADOS) {
    const v = melhor(lado(dist, nome));
    if (v !== null) { vals[nome] = v; med.push(medida(`Hálux-parede ${nome}`, v, "cm", "ref. 14 ± 4 cm (apostila)", classificar(v, 10.0, 6.0, false), null, `lunge_cm_${nome}`)); }
  }
  const ang = dados.angulo || {};
  for (const [nome] of LADOS) {
    const v = melhor(lado(ang, nome));
    if (v !== null) med.push(medida(`Ângulo da tíbia ${nome}`, v, "°", "ref. 50 ± 8° (apostila)", classificar(v, 42.0, 34.0, false), null, `lunge_tibia_${nome}`));
  }
  if (Object.keys(vals).length === 2) {
    const dif = Math.abs(vals.direita - vals.esquerda);
    med.push(medida("Assimetria", dif, "cm", "> 2 cm = assimetria; MDC 2 cm", dif > 2 ? "alterado" : "ok", null, "lunge_assimetria"));
  }
  if (!med.length) throw new ErroCalculo('informe {"distancia_cm": {"direita": 12, "esquerda": 9}}');
  return { nome: "Lunge test", medidas: med, avisos: [], referencias: ["Apostila Moving Academy - lunge test."] };
}

function calcanhar(dados) {
  const med = [];
  const vd = melhor(lado(dados, "direita")), ve = melhor(lado(dados, "esquerda"));
  for (const [nome, v] of [["direita", vd], ["esquerda", ve]]) if (v !== null) med.push(medida(`Repetições ${nome}`, v, "", "≈ 25 (apostila; Sleeswijk Visser 2025)", classificar(v, 20, 15, false), null, `calcanhar_reps_${nome}`));
  const m = lsi("repetições", vd, ve, dados, { cod: "lsi_calcanhar" });
  if (m) med.push(m);
  if (!med.length) throw new ErroCalculo('informe {"direita": 25, "esquerda": 18}');
  return { nome: "Elevação unipodal do calcanhar", medidas: med, avisos: ["Não compare chão plano com borda de degrau."], referencias: ["Apostila Moving Academy."] };
}

// ------------------------------------------------------------------ membro superior
function ckcuest(dados) {
  let t = dados.toques;
  if (vazio(t)) throw new ErroCalculo('informe {"toques": [24, 26, 25], "altura_cm": 175, "massa_kg": 70}');
  t = (Array.isArray(t) ? t : [t]).map(num);
  const media = np.media(Float64Array.from(t));
  const med = [medida("Toques (média)", media, "", "< 21 = maior risco (OR 18,75); MDC 3-4 toques (apostila)", media >= 21 ? "ok" : "alterado", null, "ckcuest_toques"),
    medida("Tentativas", null, "", "", "info", t.map(x => f(x, 0)).join(", "), "ckcuest_tentativas")];
  if (!vazio(dados.altura_cm)) med.push(medida("Escore normalizado (÷ estatura em polegadas)", media / (num(dados.altura_cm) / 2.54), "", "ativos: homens 0,40 · mulheres 0,44 (apostila)", "info", null, "ckcuest_normalizado"));
  if (!vazio(dados.massa_kg)) med.push(medida("Potência (toques × 68% massa ÷ 15)", media * 0.68 * num(dados.massa_kg) / 15.0, "", "ativos: homens 84,5 · mulheres 72,6 (apostila)", "info", null, "ckcuest_potencia"));
  return { nome: "CKCUEST", medidas: med, avisos: [], referencias: ["Tucci HT et al. BMC Musculoskelet Disord 2014;15:1.", "Apostila Moving Academy - CKCUEST."] };
}

function ybt_uq(dados) {
  const med = [], best = {};
  const cb = dados.comprimento_braco_cm || dados.comprimento_cm;
  for (const [nome] of LADOS) {
    const l = lado(dados, nome);
    if (vazio(l)) continue;
    const c = (cb && typeof cb === "object") ? cb[nome] : cb;
    if (vazio(c)) throw new ErroCalculo("informe 'comprimento_braco_cm' (C7 à ponta do dedo médio, braço abduzido a 90°)");
    const b = {};
    for (const [k, v] of Object.entries(l)) b[String(k).toLowerCase()] = melhor(v);
    best[nome] = b;
    for (const [k, v] of Object.entries(b)) if (v !== null) med.push(medida(`${capitalizar(k)} ${nome}`, 100.0 * v / num(c), "% braço", `${f(v)} cm`, "info", null, `ybtuq_${slug(k)}_${nome}`));
    const vals = Object.values(b);
    if (vals.length >= 3 && vals.slice(0, 3).every(x => x !== null)) {
      const comp = 100.0 * vals.slice(0, 3).reduce((s, x) => s + x, 0) / (3 * num(c));
      med.push(medida(`Composto ${nome}`, comp, "% braço", "≈ 81-82% (apostila)", "info", null, `ybtuq_composto_${nome}`));
    }
  }
  if (Object.keys(best).length === 2) {
    for (const k of Object.keys(best.direita)) if (k in best.esquerda && best.direita[k] !== null && best.esquerda[k] !== null)
      med.push(medida(`Assimetria ${k}`, Math.abs(best.direita[k] - best.esquerda[k]), "cm", "", "info", null, `ybtuq_assimetria_${slug(k)}`));
  }
  if (!med.length) throw new ErroCalculo("informe 'direita'/'esquerda' com medial, inferolateral e superolateral (cm)");
  return { nome: "Y-Balance (membro superior)", medidas: med, avisos: [], referencias: ["Apostila Moving Academy - YBT-UQ."] };
}

function arremesso(dados, nome = "SSPT (arremesso unilateral sentado)", mdc = "MDC 43-46 cm (apostila)", pref = "sspt") {
  const vd = melhor(lado(dados, "direita")), ve = melhor(lado(dados, "esquerda"));
  const med = [];
  for (const [n, v] of [["direita", vd], ["esquerda", ve]]) if (v !== null) med.push(medida(`Distância ${n}`, v, "cm", mdc, "info", null, `${pref}_${n}`));
  const m = lsi("arremesso", vd, ve, dados, { cod: `lsi_${pref}` });
  if (m) med.push(m);
  if (!vazio(dados.distancia_cm)) med.push(medida("Distância (bilateral)", melhor(dados.distancia_cm), "cm", "", "info", null, `${pref}_distancia`));
  if (!med.length) throw new ErroCalculo('informe {"direita": [cm], "esquerda": [cm]} ou {"distancia_cm": [cm]}');
  return { nome, medidas: med, avisos: ["Lado dominante costuma arremessar mais longe."], referencias: ["Apostila Moving Academy - testes de arremesso."] };
}

function ash(dados) {
  const massa = dados.massa_kg;
  const med = [];
  for (const pos of ["I", "Y", "T"]) {
    const vd = melhor((lado(dados, "direita") || {})[pos]), ve = melhor((lado(dados, "esquerda") || {})[pos]);
    for (const [n, v] of [["direita", vd], ["esquerda", ve]]) if (v !== null)
      med.push(medida(`ASH ${pos} ${n}`, !vazio(massa) ? v / num(massa) : v, !vazio(massa) ? "N/kg" : "N", "MDC 13,2-25,9 N (apostila)", "info", null, `ash_${pos.toLowerCase()}_${n}`));
    const m = lsi(`ASH ${pos}`, vd, ve, dados, { cod: `lsi_ash_${pos.toLowerCase()}` });
    if (m) med.push(m);
  }
  if (!med.length) throw new ErroCalculo('informe {"massa_kg": 70, "direita": {"I": 180, "Y": 160, "T": 150}, "esquerda": {...}}');
  return { nome: "Athletic Shoulder Test (ASH)", medidas: med, avisos: [], referencias: ["Apostila Moving Academy - ASH."] };
}

function gird(dados) {
  const dom = String(dados.dominante || "direita").toLowerCase();
  const nd = dom === "direita" ? "esquerda" : "direita";
  const D = lado(dados, dom) || {}, N = lado(dados, nd) || {};
  const riD = melhor(D.ri), riN = melhor(N.ri), reD = melhor(D.re), reN = melhor(N.re);
  const med = [];
  if (riD !== null && riN !== null) {
    const g = riN - riD;
    med.push(medida("GIRD (RI não dominante - dominante)", g, "°", "≥ 20° = GIRD (apostila)", g >= 20 ? "alterado" : (g >= 15 ? "atencao" : "ok"), null, "gird"));
  }
  if (![riD, riN, reD, reN].includes(null)) {
    const td = riD + reD, tn = riN + reN;
    med.push(medida(`Rotação total ${dom}`, td, "°", "", "info", null, `rotacao_total_${dom}`),
      medida(`Rotação total ${nd}`, tn, "°", "", "info", null, `rotacao_total_${nd}`),
      medida("Déficit de rotação total", tn - td, "°", "> 5° = déficit (apostila)", tn - td > 5 ? "alterado" : "ok", null, "deficit_rotacao_total"));
  }
  if (!med.length) throw new ErroCalculo('informe {"dominante": "direita", "direita": {"ri": 45, "re": 110}, "esquerda": {"ri": 65, "re": 100}}');
  return { nome: "Rotação do ombro (GIRD)", medidas: med, avisos: [], referencias: ["Apostila Moving Academy - GIRD."] };
}

export const FORCA_CONHECIDAS = { quadriceps: "Quadríceps", isquiotibiais: "Isquiotibiais", rotacao_externa: "Rotação externa",
  rotacao_interna: "Rotação interna", abducao_quadril: "Abdução do quadril", flexores_plantares: "Flexores plantares", preensao: "Preensão" };
function par(v) {
  if (v && typeof v === "object" && !Array.isArray(v)) return [melhor(lado(v, "direita")), melhor(lado(v, "esquerda"))];
  return [num(v[0]), num(v[1])];
}
function forca(dados) {
  const med = [];
  const itens = Object.entries(dados.medidas || {});
  for (const [k, rot] of Object.entries(FORCA_CONHECIDAS)) if (k in dados) itens.push([rot, dados[k]]);
  const valores = {};
  for (const [nome, p] of itens) {
    const [vd, ve] = par(p);
    const sl = slug(nome);
    valores[sl] = [vd, ve];
    med.push(medida(`${nome} direita`, vd, "", "", "info", null, `forca_${sl}_direita`), medida(`${nome} esquerda`, ve, "", "", "info", null, `forca_${sl}_esquerda`));
    const m = lsi(nome, vd, ve, dados, { cod: `lsi_forca_${sl}` });
    if (m) med.push(m);
  }
  const achar = pre => { for (const [k, v] of Object.entries(valores)) if (k.startsWith(pre)) return v; return null; };
  const q = achar("quadriceps"), i = achar("isquiotibiais");
  if (q && i) LADOS.forEach(([nome], j) => { if (q[j] && i[j]) med.push(medida(`Razão I:Q ${nome}`, i[j] / q[j], "", "convencional ≈ 0,5-0,8; baixa associada a ruptura do enxerto (Kyritsis 2016)", "info", null, `razao_iq_${nome}`)); });
  const re = achar("rotacao_externa"), ri = achar("rotacao_interna");
  if (re && ri) LADOS.forEach(([nome], j) => {
    if (re[j] && ri[j]) { const v = 100.0 * re[j] / ri[j]; med.push(medida(`Razão RE:RI ${nome}`, v, "%", "≈ 66-75% em atletas overhead", classificar(v, 66, 60, false), null, `razao_re_ri_${nome}`)); }
  });
  if (!med.length) throw new ErroCalculo('informe {"quadriceps": {"direita": 220, "esquerda": 180}, "acometido": "esquerda"} ou {"medidas": {"Quadríceps 60°/s (Nm)": [D, E]}}');
  return { nome: "Força (dinamômetro / isocinético)", medidas: med, avisos: [], referencias: [] };
}

export const TESTES = {
  y_balance: [y_balance, "Y-Balance (membro inferior)"], saltos: [saltos, "Hop tests (saltos horizontais)"],
  lunge: [lunge, "Lunge test (fita)"], calcanhar: [calcanhar, "Elevação do calcanhar (repetições)"],
  ckcuest: [ckcuest, "CKCUEST (toques)"], ybt_uq: [ybt_uq, "Y-Balance (membro superior)"],
  sspt: [arremesso, "SSPT (arremesso unilateral sentado)"],
  smbt: [d => arremesso(d, "SMBT (arremesso de medicine ball sentado)", "", "smbt"), "SMBT (medicine ball sentado)"],
  ash: [ash, "Athletic Shoulder Test (ASH)"], gird: [gird, "Rotação do ombro (GIRD)"], forca: [forca, "Força (dinamômetro / isocinético)"],
};
export const APELIDOS = { ybt: "y_balance", "y-balance": "y_balance", sebt: "y_balance", hop: "saltos", hops: "saltos",
  lunge_test: "lunge", elevacao_calcanhar: "calcanhar", "heel raise": "calcanhar", isocinetico: "forca",
  dinamometro: "forca", handgrip: "forca", "ybt-uq": "ybt_uq", saltos_horizontais: "saltos" };
export const chave = teste => { const t = String(teste).toLowerCase(); return Object.hasOwn(APELIDOS, t) ? APELIDOS[t] : t; };
export function calcular(teste, dados) {
  const k = chave(teste);
  if (!(k in TESTES)) throw new ErroCalculo(`teste '${teste}' não está na calculadora. Disponíveis: ${Object.keys(TESTES).join(", ")}`);
  return TESTES[k][0](dados || {});
}
