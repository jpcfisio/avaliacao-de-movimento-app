// Evolução entre sessões (porta de evolucao.py): junta resultados do mesmo teste em datas diferentes,
// escolhe as variáveis de cada gráfico (direita x esquerda), marca a mudança mínima detectável e o limite
// do critério e monta a tabela de mudanças. O desenho do gráfico fica na interface (SVG).
import * as C from "./conteudo.js";
import { get } from "./conteudo.js";
import { NOME_LADO } from "./pose.js";
import { f } from "./biomec.js";
import { chave as chaveCalc } from "./calculadora.js";
import { achar as acharProtocolo } from "./analisar.js";

export const COR_LADO = { D: "#257de0", E: "#EC5A2B", G: "#257de0" };
const RANK = { alterado: 0, atencao: 1, ok: 2 };
export const MAX_GRAFICOS = 6;

function baseId(mid) {
  for (const [suf, l] of [["_direita", "D"], ["_esquerda", "E"]]) if (mid.endsWith(suf)) return [mid.slice(0, -suf.length), l];
  return [mid, "G"];
}
function nomeSemLado(nome) {
  for (const t of [" · direita", " · esquerda", " direita", " esquerda", " (direita)", " (esquerda)"]) nome = nome.replaceAll(t, "");
  return nome.trim();
}

// grupos por teste (e vista, no vídeo); cada grupo: sessões por data e variáveis com valores por lado
export function agrupar(resultados) {
  const grupos = new Map();
  for (const d of resultados) {
    if (d._tipo !== "video" && d._tipo !== "calculo") continue;
    const [cod] = C.ficha(d.teste);
    let chave, nome;
    if (d._tipo === "video") {
      chave = JSON.stringify(["video", cod || d.teste, d.vista ?? null]);
      nome = `${C.nome_teste(d)} · vista ${d.vista}`;
    } else {
      chave = JSON.stringify(["calculo", chaveCalc(d.teste ?? "None")]);
      nome = d.nome || C.nome_teste(d);
    }
    if (!grupos.has(chave)) grupos.set(chave, { nome, tipo: d._tipo, codigo: cod || d.teste, sessoes: new Map(), vars: new Map() });
    const g = grupos.get(chave);
    const data = C.data_de(d);
    if (!g.sessoes.has(data)) g.sessoes.set(data, []);
    g.sessoes.get(data).push(d);
  }
  for (const g of grupos.values()) {
    const ks = [...g.sessoes.keys()];
    g.datas = ks.filter(k => k !== null).sort().concat(ks.includes(null) ? [null] : []);
    g.datas.forEach((data, si) => {
      for (const d of g.sessoes.get(data)) (g.tipo === "video" ? varsVideo : varsCalculo)(g, si, d);
    });
  }
  return grupos;
}
function put(g, vid, nome, unid, lado, si, valor, extra = {}) {
  if (!g.vars.has(vid)) g.vars.set(vid, { nome, unid, lados: {}, ordem: g.vars.size });
  const v = g.vars.get(vid);
  (v.lados[lado] || (v.lados[lado] = {}))[si] = { valor, ...extra };
}
function varsVideo(g, si, d) {
  const pesos = {};
  for (const r of d.reps || []) for (const c of r.checks || []) pesos[c.id] = Math.max(pesos[c.id] ?? 0, c.peso || 0);
  for (const [l, s] of Object.entries((d.resumo || {}).lados || {})) {
    const n = Math.max(1, s.repeticoes || 1);
    if (s.nota !== null && s.nota !== undefined) put(g, "_nota", "Nota (0-100)", "", l, si, s.nota, { sentido: 1 });
    if (s.piva_media !== null && s.piva_media !== undefined) put(g, "_piva", "Piva (0-6, estimado)", "", l, si, s.piva_media, { sentido: -1 });
    const flag = {};
    for (const a of s.achados || []) flag[a.id] = a;
    for (const [cid, mt] of Object.entries(s.metricas || {})) {
      if (!pesos[cid] || mt.media === null || mt.media === undefined) continue;
      const a = flag[cid];
      put(g, cid, get(mt, "nome", cid), get(mt, "unid", ""), l, si, mt.media,
        { alertas: a ? a.reps : 0, alterado: a ? get(a, "alterado", 0) : 0, de: n, peso: pesos[cid] });
    }
  }
}
function varsCalculo(g, si, d) {
  for (const m of d.medidas || []) {
    if (!m.id || m.valor === null || m.valor === undefined) continue;
    const [base, l] = baseId(m.id);
    // só tira o lado do nome quando ele vem no id (_direita/_esquerda); "LSI (acometido: esquerda)" fica inteiro
    put(g, base, l !== "G" ? nomeSemLado(m.nome) : m.nome, get(m, "unid", ""), l, si, m.valor, { status: m.status ?? null, id: m.id });
  }
}
const pontos = v => Object.values(v.lados).flatMap(x => Object.values(x));
const maxPeso = v => Math.max(...pontos(v).map(p => get(p, "peso", 0)));
function estavel(arr, chave) { return arr.map((x, i) => [x, i]).sort((a, b) => (chave(a[0]) - chave(b[0])) || (a[1] - b[1])).map(x => x[0]); }

// variáveis com pelo menos 2 sessões; no vídeo: nota, Piva e critérios com alerta em alguma sessão
export function escolher(g) {
  const ok = new Map([...g.vars].filter(([, v]) => Object.values(v.lados).some(x => Object.keys(x).length >= 2)));
  let escolha;
  if (g.tipo === "video") {
    const fixas = ["_nota", "_piva"].filter(k => ok.has(k));
    let alert = [...ok].filter(([k, v]) => !k.startsWith("_") && pontos(v).some(p => p.alertas)).map(([k]) => k);
    alert = estavel(alert, k => -maxPeso(ok.get(k)));
    let resto = [...ok.keys()].filter(k => !fixas.includes(k) && !alert.includes(k) && !k.startsWith("_"));
    resto = estavel(resto, k => -maxPeso(ok.get(k)));
    escolha = [...fixas, ...alert, ...(alert.length ? [] : resto.slice(0, 3))];
  } else {
    const com = [...ok].filter(([, v]) => pontos(v).some(p => p.status in RANK)).map(([k]) => k);
    escolha = [...com, ...[...ok.keys()].filter(k => !com.includes(k))];
  }
  return escolha.slice(0, MAX_GRAFICOS);
}

export function limite(g, vid) {
  if (g.tipo === "calculo") return vid.startsWith("lsi_") ? [90.0, "meta: 90%"] : null;
  if (vid.startsWith("_")) return null;
  const mod = acharProtocolo(g.codigo);
  const lim = mod && mod.LIMITES ? mod.LIMITES[vid] : null;
  if (Array.isArray(lim) && lim.length === 2 && lim.every(x => typeof x === "number")) {
    const un = (g.vars.get(vid) || {}).unid || "";
    return [lim[0], `limite do ok: ${f(lim[0])}${un === "°" || un === "%" ? un : (" " + un).trimEnd()}`];
  }
  return null;
}
function sentido(g, vid) {
  if (g.tipo !== "video" || vid.startsWith("_")) return null;
  const mod = acharProtocolo(g.codigo);
  const lim = mod && mod.LIMITES ? mod.LIMITES[vid] : null;
  if (Array.isArray(lim) && lim.length === 2 && lim.every(x => typeof x === "number"))
    return lim[0] < lim[1] ? -1 : (lim[0] > lim[1] ? 1 : null);
  return null;
}
function mdcDe(g, vid) {
  if (g.tipo === "calculo") {
    const p = pontos(g.vars.get(vid)).find(p => p.id);
    return C.mdc(p ? p.id : vid, true);
  }
  return C.mdc(vid);
}

// [primeiro, último, diferença, texto] para uma variável e um lado
export function leitura(g, vid, lado) {
  const pts = g.vars.get(vid).lados[lado];
  const ks = Object.keys(pts).map(Number).sort((a, b) => a - b);
  if (ks.length < 2) return null;
  const a = pts[ks[0]], b = pts[ks[ks.length - 1]];
  const dif = b.valor - a.valor;
  const partes = [];
  const m = mdcDe(g, vid);
  let un = g.vars.get(vid).unid || "";
  un = un === "°" || un === "%" ? un : (un ? " " + un : "");
  if (m && Math.abs(dif) < m[0]) return [a.valor, b.valor, dif, `dentro do erro de medida (mudança mínima detectável: ${f(m[0])}${un})`];
  if ("sentido" in a) {
    const pequena = vid === "_nota" ? 10.0 : 1.0;   // nota e Piva não têm MDC publicado
    if (Math.abs(dif) < pequena) partes.push("estável (diferença pequena)");
    else partes.push(a.sentido * dif > 0 ? "melhorou" : "piorou");
  } else if ("alertas" in a) {
    const fa = a.alertas / a.de, fb = b.alertas / b.de;
    const xa = get(a, "alterado", 0) / a.de, xb = get(b, "alterado", 0) / b.de;
    let txt;
    if (fb < fa || (fb === fa && xb < xa)) txt = "melhorou";
    else if (fb > fa || (fb === fa && xb > xa)) txt = "piorou";
    else {
      const sen = sentido(g, vid);
      const rel = Math.abs(dif) / Math.max(Math.abs(a.valor), 1e-6);
      txt = sen && rel >= 0.2 ? (sen * dif > 0 ? "o valor melhorou, mas o alerta continua" : "o valor piorou") : "estável";
    }
    txt += ` (alertas ${Math.trunc(a.alertas)}/${Math.trunc(a.de)} → ${Math.trunc(b.alertas)}/${Math.trunc(b.de)}`;
    if (get(a, "alterado", 0) !== get(b, "alterado", 0)) txt += `; alterado ${Math.trunc(get(a, "alterado", 0))} → ${Math.trunc(get(b, "alterado", 0))}`;
    partes.push(txt + ")");
  } else if (a.status in RANK && b.status in RANK) {
    const ra = RANK[a.status], rb = RANK[b.status];
    const st = { ok: "ok", atencao: "atenção", alterado: "alterado" };
    partes.push(`${rb > ra ? "melhorou" : (rb < ra ? "piorou" : "estável")} (${st[a.status]} → ${st[b.status]})`);
  }
  if (m) partes.push(`mudança maior que o erro de medida (${f(m[0])}${un})`);
  return [a.valor, b.valor, dif, partes.join("; ") || "—"];
}

// grupos com pelo menos 2 datas: datas, tabela de mudanças e dados dos gráficos
export function evolucao(resultados) {
  const grupos = agrupar(resultados);
  const saida = [];
  for (const [chave, g] of grupos) {
    if (g.datas.length < 2) continue;
    const vids = escolher(g);
    if (!vids.length) continue;
    const linhas = [];
    for (const vid of vids) for (const l of ["D", "E", "G"]) {
      if (!(l in g.vars.get(vid).lados)) continue;
      const r = leitura(g, vid, l);
      if (r) linhas.push({ variavel: g.vars.get(vid).nome, unid: get(g.vars.get(vid), "unid", ""), lado: NOME_LADO[l] || "—",
        antes: r[0], depois: r[1], dif: r[2], leitura: r[3] });
    }
    const datas = g.datas.map(d => (d ? C.dataBR(d) : "sem data"));
    const soUma = {};
    for (const vid of vids) for (const [l, pts] of Object.entries(g.vars.get(vid).lados))
      if (Object.keys(pts).length === 1 && NOME_LADO[l]) soUma[NOME_LADO[l]] = datas[Number(Object.keys(pts)[0])];
    const graficos = vids.map(vid => {
      const v = g.vars.get(vid);
      const series = {};
      for (const l of ["D", "E", "G"]) if (v.lados[l]) series[l] = Object.keys(v.lados[l]).map(Number).sort((a, b) => a - b).map(si => [si, v.lados[l][si].valor]);
      return { id: vid, nome: v.nome, unid: v.unid || "", limite: limite(g, vid), series };
    });
    saida.push({ chave: JSON.parse(chave), nome: g.nome, tipo: g.tipo, datas, linhas, so_uma: soUma, graficos });
  }
  return saida;
}
