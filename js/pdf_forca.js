// Leitura do PDF do aplicativo de força (dinamômetro): o texto sai do PDF aqui no aparelho (pdf.js) e o app
// procura, para cada movimento, o valor do lado direito e do esquerdo e a unidade. O profissional confere e
// corrige antes de guardar; o PDF fica junto da avaliação. PDF que é só imagem (escaneado) não tem texto.
import { movForca } from "./motor/condicoes.js";

let lib = null;
async function carregar() {
  if (lib) return lib;
  const base = new URL("../vendor/pdfjs-6.5.438/", import.meta.url);   // pasta com a versão: o cache dos arquivos pesados não fica velho
  lib = await import(new URL("pdf.min.mjs", base).href);
  lib.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", base).href;
  return lib;
}

const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

// linhas do PDF (de cima para baixo), cada uma com os pedaços de texto e a posição x de cada um
export async function lerPDF(blob, { maxPaginas = 15 } = {}) {
  const pdf = await carregar();
  const doc = await pdf.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false, useSystemFonts: true }).promise;
  const linhas = [];
  try {
    for (let p = 1; p <= Math.min(doc.numPages, maxPaginas); p++) {
      const pg = await doc.getPage(p);
      const tc = await pg.getTextContent();
      const itens = tc.items.filter(i => i.str && i.str.trim()).map(i => ({ x: i.transform[4], y: i.transform[5], w: i.width || 0, h: Math.abs(i.transform[3]) || i.height || 8, t: i.str.replace(/\s+/g, " ").trim() }));
      itens.sort((a, b) => b.y - a.y || a.x - b.x);
      const grupo = [];
      for (const it of itens) {
        const g = grupo.find(l => Math.abs(l.y - it.y) <= Math.max(2, 0.45 * Math.min(l.h, it.h)));
        if (g) { g.itens.push(it); g.h = Math.max(g.h, it.h); } else grupo.push({ p, y: it.y, h: it.h, itens: [it] });
      }
      grupo.sort((a, b) => b.y - a.y);
      for (const l of grupo) { l.itens.sort((a, b) => a.x - b.x); l.texto = l.itens.map(i => i.t).join(" "); linhas.push(l); }
      pg.cleanup?.();
    }
  } finally { doc.destroy?.(); }
  return { paginas: doc.numPages, linhas };
}

// ------------------------------------------------------------------ números, unidades e lados
const UNID = u => {
  const x = norm(u).replace(/[\s.·]/g, "");
  if (!x) return "";
  if (x === "kg" || x === "kgf") return "kgf";
  if (x === "nm") return "Nm";
  if (x === "n/kg") return "N/kg";
  if (x === "n") return "N";
  if (x === "lb" || x === "lbs" || x === "lbf") return "lbf";
  return x === "%" ? "%" : (x === "°" ? "°" : null);
};
function numero(t) {
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, "").replace(",", "."));
  return Number(t.replace(",", "."));
}
// palavras da linha com a posição x de cada uma (os números com a unidade que vem colada ou logo depois)
function tokens(l) {
  const out = [];
  for (const it of l.itens) {
    const re = /\S+/g;
    let m;
    while ((m = re.exec(it.t))) out.push({ s: m[0], x: it.x + (it.t.length ? it.w * (m.index + m[0].length / 2) / it.t.length : 0) });
  }
  for (let k = 0; k < out.length; k++) {
    const t = out[k], m = /^\(?(-?\d{1,3}(?:\.\d{3})+(?:,\d+)?|-?\d+(?:[.,]\d+)?)\s*(kgf|kg|n·m|n\.m|nm|n\/kg|n|lbf|lbs?|%|°)?[)*;:,]?$/i.exec(t.s);
    if (!m) continue;
    t.num = numero(m[1]);
    t.u = m[2] ? UNID(m[2]) : "";
    const prox = out[k + 1];
    if (!t.u && prox) { const u = UNID(prox.s.replace(/[)*;:,]$/, "")); if (u) { t.u = u; prox.unid = true; } }
  }
  return out;
}
// lado escrito no texto: palavra inteira (direito, esquerda, right, left, dir., esq.) ou letra maiúscula
// sozinha (D, E, R, L) logo antes do número ou no cabeçalho
const PAL_D = /^(direit[oa]s?|dir|right|rt)$/, PAL_E = /^(esquerd[oa]s?|esq|left|lt)$/;
function ladoDe(s, { letra = false } = {}) {
  const x = norm(s).replace(/[:().[\]]/g, "");
  if (PAL_D.test(x)) return "D";
  if (PAL_E.test(x)) return "E";
  if (letra) { const y = s.replace(/[:().[\]]/g, ""); if (y === "D" || y === "R") return "D"; if (y === "E" || y === "L") return "E"; }
  return null;
}
// cabeçalho com as colunas dos lados (direito/esquerdo, right/left, D/E): {D: x, E: x}
function colunasLados(toks) {
  const col = {}, curto = toks.length <= 10;
  for (const t of toks) { const l = ladoDe(t.s, { letra: curto }); if (l && col[l] === undefined) col[l] = t.x; }
  return col.D !== undefined && col.E !== undefined && !toks.some(t => t.num !== undefined && t.u !== "%") ? col : null;
}

// movimento que a linha nomeia: o padrão mais longo que casa (abdução do quadril vence abdução). Padrão com
// letra maiúscula (siglas como RE, RI, ER, IR) só casa com o texto em maiúsculas: "ir" do português não é RI.
const semAcento = s => String(s || "").normalize("NFD").replace(/\p{M}/gu, "");
const RE_CACHE = new Map();
function padrao(p) {
  if (!RE_CACHE.has(p)) {
    const cs = /[A-Z]/.test(p.replace(/\\[a-zA-Z]/g, ""));
    RE_CACHE.set(p, { re: new RegExp(p, cs ? "" : "i"), cs });
  }
  return RE_CACHE.get(p);
}
function movimentoDaLinha(texto, ids) {
  const t = norm(texto), tc = semAcento(texto);
  let melhor = null;
  for (const id of ids) {
    const M = movForca(id);
    for (const p of M?.pdf || []) {
      const P = padrao(p);
      const m = P.re.exec(P.cs ? tc : t);
      if (m && (!melhor || m[0].length > melhor.n)) melhor = { id, n: m[0].length, fim: m.index + m[0].length };
    }
  }
  return melhor;
}

// procura os valores dos movimentos pedidos. todos: os movimentos conhecidos (para não confundir a abdução do
// ombro com a do quadril). Devolve {unidade, achados: {id: {D, E, certeza: {D, E}, linhas}}}
// unidade escrita fora dos números: "Esquerdo (N)", "Força [kgf]", "Unidade: kgf", "Valores em N", "Unit: lbs"
const U_RE = "(kgf|kg|n·m|n\\.m|nm|n\\/kg|n|lbf|lbs?)";
const DICA_UNID = new RegExp(`\\(${U_RE}\\)|\\[${U_RE}\\]|\\b(?:unidades?|units?|valores?\\s+em|values?\\s+in|medid[ao]s?\\s+em|for[cç]a\\s+em|force\\s+in)\\s*:?\\s*${U_RE}(?![\\p{L}\\d])`, "giu");
export function acharForca({ linhas }, pedidos, todos = pedidos) {
  const achados = {}, unidades = {}, dicas = {};
  for (const l of linhas) for (const m of l.texto.matchAll(DICA_UNID)) { const u = UNID(m[1] || m[2] || m[3]); if (u) dicas[u] = (dicas[u] || 0) + 1; }
  const ORDEM = { alta: 3, media: 2, baixa: 1 };
  let cols = null, secao = null;
  const guardar = (id, lado, v, certeza, linha) => {
    if (!pedidos.includes(id) || !Number.isFinite(v)) return;
    const a = achados[id] || (achados[id] = { D: null, E: null, certeza: {}, linhas: [] });
    if (a[lado] === null || (ORDEM[certeza] || 0) > (ORDEM[a.certeza[lado]] || 0)) { a[lado] = v; a.certeza[lado] = certeza; }
    if (!a.linhas.includes(linha)) a.linhas.push(linha);
  };
  const valores = toks => toks.filter(t => t.num !== undefined && t.u !== "%" && t.u !== "°" && t.u !== "N/kg");
  for (let k = 0; k < linhas.length; k++) {
    const l = linhas[k], toks = tokens(l);
    const mov = movimentoDaLinha(l.texto, todos);
    if (!mov) {
      const c = colunasLados(toks);
      if (c) { cols = c; continue; }
      // título de seção com um lado só ("Lado direito", "Right side")
      const lados = [...new Set(toks.map(t => ladoDe(t.s)).filter(Boolean))];
      if (lados.length === 1 && !valores(toks).length && toks.length <= 4) secao = lados[0];
      continue;
    }
    // números da linha (ou das 2 de baixo, quando o nome do movimento vem sozinho em cima)
    let fonte = toks, txt = l.texto, nums = valores(toks);
    for (let j = 1; !nums.length && j <= 2 && k + j < linhas.length; j++) {
      const prox = linhas[k + j];
      if (movimentoDaLinha(prox.texto, todos)) break;
      fonte = tokens(prox); nums = valores(fonte); txt = `${l.texto} · ${prox.texto}`;
    }
    if (!nums.length) continue;
    for (const n of nums) if (n.u) unidades[n.u] = (unidades[n.u] || 0) + 1;
    // 1) lado escrito logo antes do número: "direito 12,3", "R: 135 N", "Esq. 10,1"
    let usados = 0;
    for (const n of nums) {
      const i = fonte.indexOf(n);
      let lado = null;
      for (let j = i - 1, passos = 0; j >= 0 && passos < 3; j--) {
        const t = fonte[j];
        if (t.num !== undefined) break;
        if (t.unid) continue;
        lado = ladoDe(t.s, { letra: passos === 0 });
        if (lado) break;
        passos++;
      }
      if (lado) { guardar(mov.id, lado, n.num, "alta", txt); usados++; }
    }
    if (usados) continue;
    // 2) lado no nome da linha ("rotação externa direita 12,3 kgf") ou no título da seção
    const resto = norm(l.texto).slice(mov.fim).split(/[\s:–-]+/).slice(0, 3);
    const ladoNome = resto.map(p => ladoDe(p)).find(Boolean);
    if (ladoNome) { guardar(mov.id, ladoNome, nums[0].num, "alta", txt); continue; }
    if (secao && nums.length === 1) { guardar(mov.id, secao, nums[0].num, "media", txt); continue; }
    // 3) colunas do cabeçalho da tabela
    if (cols) {
      const larg = Math.max(20, Math.abs(cols.D - cols.E) / 2);
      for (const lado of ["D", "E"]) {
        const n = nums.filter(x => Math.abs(x.x - cols[lado]) <= larg).sort((a, b) => Math.abs(a.x - cols[lado]) - Math.abs(b.x - cols[lado]))[0];
        if (n) guardar(mov.id, lado, n.num, "media", txt);
      }
      continue;
    }
    // 4) dois números sem lado: ordem incerta (direito e esquerdo)
    if (nums.length === 2) { guardar(mov.id, "D", nums[0].num, "baixa", txt); guardar(mov.id, "E", nums[1].num, "baixa", txt); }
  }
  const maisVista = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  return { unidade: maisVista(unidades) || maisVista(dicas), achados };
}
