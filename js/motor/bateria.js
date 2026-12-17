// Baterias por objetivo (porta de bateria.py): conferência dos critérios de retorno ou de triagem a partir
// dos resultados (vídeo e calculadora). Linguagem da decisão: apoio à decisão clínica ("critérios
// atingidos", "ainda não"), nunca "liberado".
import * as C from "./conteudo.js";
import { norm, juntar, fnmatchcase, get } from "./conteudo.js";
import { NOME_LADO } from "./pose.js";
import { f } from "./biomec.js";
import { chave as chaveCalc } from "./calculadora.js";
import { reprPy } from "./np.js";

export const ROTULO = { atingido: "Atingido", perto: "Quase", nao: "Ainda não", sem_dado: "Sem dado", info: "Informativo" };
export const COR_ST = { atingido: "ok", perto: "atencao", nao: "alterado", sem_dado: "sem_dado", info: "info" };
const SIM = new Set(["s", "sim", "yes", "true", "1", "y"]);
const NAO = new Set(["n", "nao", "no", "false", "0"]);

// campos em branco do roteiro, por teste da calculadora
export const FORMULARIO = {
  y_balance: [["Comprimento do membro (EIAS ao maléolo medial)", "D ______ cm    E ______ cm"],
    ["Anterior (3 tentativas)", "D ____ ____ ____    E ____ ____ ____"],
    ["Posteromedial", "D ____ ____ ____    E ____ ____ ____"],
    ["Posterolateral", "D ____ ____ ____    E ____ ____ ____"]],
  saltos: [["Single hop (cm)", "D ____ ____ ____    E ____ ____ ____"],
    ["Triple hop (cm)", "D ____ ____ ____    E ____ ____ ____"],
    ["Crossover hop (cm)", "D ____ ____ ____    E ____ ____ ____"],
    ["6 m cronometrado (s)", "D ____ ____ ____    E ____ ____ ____"]],
  lunge: [["Distância hálux-parede (cm)", "D ____ ____ ____    E ____ ____ ____"]],
  calcanhar: [["Repetições válidas até a falha", "D ______    E ______"]],
  forca: [["Quadríceps", "D ______    E ______"], ["Isquiotibiais", "D ______    E ______"],
    ["Rotação externa / interna (ombro)", "D ____ / ____    E ____ / ____"],
    ["Unidade e aparelho", "____________________"]],
  ckcuest: [["Toques (3 tentativas de 15 s)", "____  ____  ____"], ["Altura e massa", "______ cm    ______ kg"]],
  gird: [["Rotação interna (°)", "D ______    E ______"], ["Rotação externa (°)", "D ______    E ______"],
    ["Lado dominante", "________"]],
  ash: [["Massa corporal", "______ kg"], ["I (N)", "D ______    E ______"], ["Y (N)", "D ______    E ______"],
    ["T (N)", "D ______    E ______"]],
  ybt_uq: [["Comprimento do braço (C7 ao dedo médio)", "D ______ cm    E ______ cm"],
    ["Medial", "D ____ ____ ____    E ____ ____ ____"],
    ["Inferolateral", "D ____ ____ ____    E ____ ____ ____"],
    ["Superolateral", "D ____ ____ ____    E ____ ____ ____"]],
  sspt: [["Distância (cm)", "D ____ ____ ____    E ____ ____ ____"]],
};
export const MODO_CALC = { y_balance: "Fita", saltos: "Fita e cronômetro", lunge: "Fita ou inclinômetro", calcanhar: "Contagem",
  ckcuest: "Cronômetro", ybt_uq: "Fita", sspt: "Fita", smbt: "Fita", ash: "Dinamômetro", gird: "Goniômetro", forca: "Dinamômetro" };

// str() do Python para valores de dados (números de float() aparecem como 9.0)
const strPy = v => (typeof v === "number" ? reprPy(v) : (v === null || v === undefined ? "None" : (v === true ? "True" : (v === false ? "False" : String(v)))));

// metas vêm do JSON: inteiro escrito sem ".0" é int no Python (str(9) = "9")
const strMeta = m => (typeof m === "number" && Number.isInteger(m) ? String(m) : strPy(m));

// float() do Python: aceita espaços, sinal, expoente, inf e nan; senão erro
class ErroValor extends Error {}
export function floatPy(v) {
  if (v === null || v === undefined) throw new ErroValor("None");
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number") return v;
  const s = String(v).trim().replace(/(\d)_(?=\d)/g, "$1");
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return Number(s);
  const m = /^([+-]?)(inf|infinity|nan)$/i.exec(s);
  if (m) return m[2].toLowerCase() === "nan" ? NaN : (m[1] === "-" ? -Infinity : Infinity);
  throw new ErroValor(s);
}

export function achar(bid) {
  const B = C.baterias();
  const k = String(bid ?? "").trim();
  if (Object.hasOwn(B, k)) return [k, B[k]];
  const alvo = norm(k).replaceAll(" ", "_");
  for (const [key, b] of Object.entries(B)) if (alvo === key || key.includes(alvo) || norm(b.nome).includes(alvo)) return [key, b];
  throw new C.Erro(`bateria '${bid}' não existe. Baterias: ${Object.keys(B).join(", ")}`);
}
export const listar = () => C.baterias();

function ladoCod(v) {
  return { direita: "D", d: "D", esquerda: "E", e: "E" }[norm(v || "")] || null;
}
function pior(vals, op) {
  vals = vals.filter(v => v !== null && v !== undefined);
  if (!vals.length) return null;
  if (op === ">=" || op === ">") return vals.reduce((a, b) => (b < a ? b : a));
  if (op === "<=" || op === "<") return vals.reduce((a, b) => (b > a ? b : a));
  return vals[0];
}

export class Contexto {
  constructor(resultados, dados = null) {
    this.resultados = resultados.filter(d => d._tipo === "video" || d._tipo === "calculo");
    this.dados = {};
    for (const d of this.resultados) for (const k of ["acometido", "acometida"]) {
      const v = (d.dados || {})[k] || (((d.opcoes || {}).dados) || {})[k];
      if (v && !Object.hasOwn(this.dados, "acometido")) this.dados.acometido = v;
    }
    Object.assign(this.dados, dados || {});
    if (Object.hasOwn(this.dados, "acometida") && !Object.hasOwn(this.dados, "acometido")) this.dados.acometido = this.dados.acometida;
    this.acometido = ladoCod(this.dados.acometido);
    this.medidas = [];
    for (const d of this.resultados) if (d._tipo === "calculo") this.medidas.push(...(d.medidas || []));
  }

  videos(teste) {
    const [cod] = C.ficha(teste);
    return this.resultados.filter(d => d._tipo === "video" && ((C.ficha(d.teste)[0] || d.teste) === (cod || teste)));
  }

  // lados a considerar: acometido (ou todos, se não informado), pior (todos), D, E ou G
  lados(sLados, spec) {
    const ks = Object.keys(sLados);
    if (spec === "acometido") return this.acometido && ks.includes(this.acometido) ? [this.acometido] : ks;
    if (spec === "D" || spec === "E" || spec === "G") return ks.includes(spec) ? [spec] : [];
    return ks;
  }

  // critério com lado no nome (valgo_D) num resumo geral (G): respeita o lado pedido
  idDoLado(cid, ladoResumo, spec) {
    if (ladoResumo !== "G" || !(cid.endsWith("_D") || cid.endsWith("_E"))) return true;
    const alvo = spec === "acometido" ? this.acometido : (spec === "D" || spec === "E" ? spec : null);
    return !alvo || cid.endsWith("_" + alvo);
  }

  // [valor, detalhe] para um critério da bateria
  valor(c) {
    const fonte = get(c, "fonte", "");
    const i = fonte.indexOf(":");
    const tipo = i < 0 ? fonte : fonte.slice(0, i), resto = i < 0 ? "" : fonte.slice(i + 1);
    const op = get(c, "op", ">=");
    if (tipo === "dado") {
      const v = get(this.dados, resto);
      if (v === null || v === undefined) return [null, ""];
      if (typeof v === "boolean") return [v ? "sim" : "não", ""];
      try { return [floatPy(String(strPy(v)).replaceAll(",", ".")), ""]; }
      catch (e) { const n = norm(strPy(v)); return [SIM.has(n) ? "sim" : (NAO.has(n) ? "não" : strPy(v)), ""]; }
    }
    if (tipo === "medida") {
      const k = resto.indexOf("|");
      const padrao = k < 0 ? resto : resto.slice(0, k), agg = k < 0 ? "" : resto.slice(k + 1);
      let achados = this.medidas.filter(m => m.valor !== null && m.valor !== undefined && m.id && fnmatchcase(m.id, padrao));
      if (!achados.length) {
        const ch = norm(padrao.replaceAll("*", "").replaceAll("_", " ")).trim();
        achados = this.medidas.filter(m => m.valor !== null && m.valor !== undefined && ch && norm(m.nome).includes(ch));
      }
      if (!achados.length) return [null, ""];
      if (agg === "acometido" && this.acometido) {
        const suf = "_" + NOME_LADO[this.acometido];
        const doLado = achados.filter(m => String(get(m, "id", "")).endsWith(suf));
        achados = doLado.length ? doLado : achados;
      }
      const vals = achados.map(m => m.valor);
      const v = agg === "min" ? vals.reduce((a, b) => (b < a ? b : a)) : (agg === "max" ? vals.reduce((a, b) => (b > a ? b : a)) : pior(vals, op));
      return [v, achados.find(m => m.valor === v).nome];
    }
    if (tipo === "metrica") {
      const partes = resto.split(":");
      const [teste, padrao] = partes;
      const stat = partes.length > 2 ? partes[2] : "media", spec = partes.length > 3 ? partes[3] : "pior";
      const cand = [];
      for (const d of this.videos(teste)) {
        const lados = (d.resumo || {}).lados || {};
        for (const l of this.lados(lados, spec))
          for (const [cid, mt] of Object.entries(lados[l].metricas || {}))
            if (fnmatchcase(cid, padrao) && this.idDoLado(cid, l, spec) && mt[stat] !== null && mt[stat] !== undefined)
              cand.push([mt[stat], `${get(mt, "nome", cid)}${NOME_LADO[l] ? ` · ${NOME_LADO[l]}` : ""}`]);
      }
      if (!cand.length) return [null, ""];
      const v = pior(cand.map(x => x[0]), op);
      return [v, cand.find(x => x[0] === v)[1]];
    }
    if (tipo === "piva") {
      const cand = [];
      for (const d of this.videos("step_down")) {
        const lados = (d.resumo || {}).lados || {};
        for (const l of this.lados(lados, resto || "pior"))
          if (lados[l].piva_media !== null && lados[l].piva_media !== undefined) cand.push([lados[l].piva_media, `perna ${NOME_LADO[l] || l}`]);
      }
      if (!cand.length) return [null, ""];
      const v = pior(cand.map(x => x[0]), op);
      return [v, cand.find(x => x[0] === v)[1]];
    }
    if (tipo === "frac_ok") {
      const [teste, padrao, spec] = [...resto.split(":"), "pior"].slice(0, 3);
      const cand = [];
      for (const d of this.videos(teste)) {
        const ladosRes = (d.resumo || {}).lados || {};
        const porLado = {};
        for (const r of d.reps || []) {
          const l = r.lado || "G";
          for (const ch of r.checks || [])
            if (fnmatchcase(ch.id, padrao) && ["ok", "atencao", "alterado"].includes(ch.status) && this.idDoLado(ch.id, l, spec)) {
              const t = porLado[l] || (porLado[l] = [0, 0]);
              t[1] += 1;
              t[0] += ch.status === "ok" ? 1 : 0;
            }
        }
        const base = Object.keys(porLado).length ? Object.fromEntries(Object.keys(porLado).map(k => [k, 1])) : ladosRes;
        for (const l of this.lados(base, spec))
          if (porLado[l] && porLado[l][1]) {
            const [ok, tot] = porLado[l];
            cand.push([100.0 * ok / tot, `${ok} de ${tot}${NOME_LADO[l] ? ` · ${NOME_LADO[l]}` : ""}`]);
          }
      }
      if (!cand.length) return [null, ""];
      const v = pior(cand.map(x => x[0]), op);
      return [v, cand.find(x => x[0] === v)[1]];
    }
    if (tipo === "resumo") {
      const [teste, ch] = [...resto.split(":"), ""].slice(0, 2);
      for (const d of this.videos(teste)) {
        const v = (d.resumo || {})[ch];
        if (typeof v === "number" || typeof v === "boolean") return [v, ""];
      }
      return [null, ""];
    }
    throw new C.Erro(`fonte desconhecida no critério '${c.nome}': ${fonte}`);
  }
}

export function status(v, c) {
  const op = get(c, "op", ">=");
  if (op === "info") return v !== null && v !== undefined ? "info" : "sem_dado";
  if (v === null || v === undefined) return "sem_dado";
  const meta = c.meta;
  if (op === "==") {
    let a = norm(strPy(v)), b = norm(strMeta(meta ?? null));
    a = SIM.has(a) ? "sim" : (NAO.has(a) ? "nao" : a);
    b = SIM.has(b) ? "sim" : (NAO.has(b) ? "nao" : b);
    return a === b ? "atingido" : "nao";
  }
  let x, m;
  try { x = floatPy(v); m = floatPy(meta); } catch (e) { return "sem_dado"; }
  const perto = floatPy(c.perto || 0);
  if (op === ">=") return x >= m ? "atingido" : (x >= m - perto ? "perto" : "nao");
  if (op === ">") return x > m ? "atingido" : (x > m - perto ? "perto" : "nao");
  if (op === "<=") return x <= m ? "atingido" : (x <= m + perto ? "perto" : "nao");
  if (op === "<") return x < m ? "atingido" : (x < m + perto ? "perto" : "nao");
  return "info";
}

export function texto_valor(v, c) {
  if (v === null || v === undefined) return "—";
  if (typeof v === "string") return v;
  const u = c.unid || "";
  const x = Number(v);
  const casas = ["%", "% das tentativas", "% das repetições"].includes(u) ? 1
    : (["meses", "pontos", "/10", "repetições", "toques"].includes(u) || Math.abs(x) >= 20 ? 0 : 1);
  const sep = ["°", "%", "/10", "/6"].includes(u) ? "" : " ";
  return `${f(x, casas)}${sep}${u}`.trim();
}

export function texto_meta(c) {
  const op = get(c, "op", ">=");
  if (op === "info") return "informativo";
  if (op === "==") return strMeta(c.meta ?? null);
  const simb = { ">=": "≥", ">": ">", "<=": "≤", "<": "<" }[op];
  return `${simb} ${texto_valor(c.meta ?? null, c)}`;
}

export function testes_faltando(B, resultados) {
  const falta = [];
  for (const t of B.testes || []) {
    let ok;
    if (t.modo === "video") {
      const alvo = C.ficha(t.teste)[0] || t.teste;
      ok = resultados.some(d => d._tipo === "video" && (C.ficha(d.teste)[0] || d.teste) === alvo);
    } else {
      ok = resultados.some(d => d._tipo === "calculo" && chaveCalc(d.teste ?? "None") === chaveCalc(t.teste));
    }
    if (!ok) {
      const [, fi] = C.ficha(t.teste);
      falta.push(`${get(fi || {}, "nome", t.teste)} (${t.modo === "video" ? "vídeo" : "medida"})`);
    }
  }
  return falta;
}

export function avaliar(bidPedido, resultados, dados = null, op = null) {
  const [bid, B] = achar(bidPedido);
  op = op || {};
  const ctx = new Contexto(resultados, dados);
  const crits = [];
  for (const c of B.criterios) {
    const [v, det] = ctx.valor(c);
    const st = status(v, c);
    crits.push({ id: c.id, nome: c.nome, valor: v, texto: texto_valor(v, c), detalhe: det, meta: texto_meta(c), status: st,
      critico: !!c.critico, ref: get(c, "ref", ""), fonte: c.fonte ?? null });
  }
  const cont = {};
  for (const k of Object.keys(ROTULO)) cont[k] = crits.filter(c => c.status === k).length;
  const criticos = crits.filter(c => c.critico);
  Object.assign(cont, { total: crits.filter(c => c.status !== "info").length, criticos: criticos.length,
    criticos_ok: criticos.filter(c => c.status === "atingido").length });
  const pend = crits.filter(c => c.status === "nao" || c.status === "perto");
  let dec;
  if (get(B, "tipo") === "triagem") {
    const alerta = crits.filter(c => c.status === "nao");
    if (!crits.filter(c => c.status !== "sem_dado" && c.status !== "info").length)
      dec = ["Faltam dados", "Nenhum critério pôde ser conferido. Rode os testes do roteiro.", "sem_dado"];
    else if (!pend.length)
      dec = ["Sem sinais de risco nos testes feitos",
        "Todos os critérios conferidos ficaram dentro da meta. Mantenha o treino preventivo e repita a triagem " +
        "no meio da temporada.", "ok"];
    else
      dec = [`${alerta.length} sinal(is) de risco · ${pend.length - alerta.length} em atenção`,
        `Prioridades de treino: ${juntar([...alerta, ...pend.filter(c => !alerta.includes(c))].map(c => c.nome).slice(0, 4))}.`,
        alerta.length ? "alterado" : "atencao"];
  } else {
    const faltam = criticos.filter(c => c.status === "sem_dado");
    const naoCrit = criticos.filter(c => c.status !== "atingido" && c.status !== "sem_dado");
    if (naoCrit.length)
      dec = [`Ainda não: ${cont.criticos_ok} de ${criticos.length} critérios críticos atingidos`,
        `Pendentes: ${juntar(naoCrit.map(c => c.nome))}.${faltam.length ? ` Também faltam dados de: ${juntar(faltam.map(c => c.nome))}.` : ""}`,
        "alterado"];
    else if (faltam.length)
      dec = ["Faltam dados para decidir", `Os critérios conferidos estão atingidos, mas faltam: ${juntar(faltam.map(c => c.nome))}.`, "sem_dado"];
    else if (pend.length)
      dec = ["Critérios críticos atingidos, com pendências",
        `Ainda fora da meta: ${juntar(pend.map(c => c.nome))}. Trabalhe esses pontos e reavalie antes do retorno pleno.`, "atencao"];
    else
      dec = ["Critérios atingidos",
        "Os critérios objetivos apoiam a progressão do retorno. A decisão final é clínica e compartilhada: " +
        "considere também dor, derrame, confiança e a volta gradual aos treinos com contato e competição.", "ok"];
  }
  return { bateria: bid, nome: B.nome, tipo: get(B, "tipo", "retorno"), objetivo: get(B, "objetivo", ""),
    paciente: op.paciente || C.paciente_de(resultados), data: op.data ?? null,
    acometido: NOME_LADO[ctx.acometido] ?? null, dados: ctx.dados, criterios: crits,
    decisao: { rotulo: dec[0], texto: dec[1], cor: dec[2] }, contagem: cont,
    testes_faltando: testes_faltando(B, resultados), referencias: get(B, "referencias", []),
    arquivos: resultados.map(d => d._arquivo ?? null) };
}
