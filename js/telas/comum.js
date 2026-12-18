// Peças comuns das telas: faixa de abertura, ícones, resumo de cada avaliação e imagens guardadas.
import { esc, dataBR, f, idade } from "../util.js";
import * as db from "../db.js";
import * as C from "../motor/conteudo.js";
import { CALCULO, video } from "../catalogo.js";
import { fraseMovimento, amplitudeMov, comparaReferencia, POSTURAS } from "../motor/livre.js";
import { resumoMao } from "../motor/mao.js";

export const ICONE = {
  video: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2" y="6" width="14" height="12" rx="2"/><path d="m16 10 6-3v10l-6-3z"/></svg>`,
  camera: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="13" r="4"/><path d="M4 7h3l2-3h6l2 3h3v13H4z"/></svg>`,
  calculo: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 17 17 3l4 4L7 21H3z"/><path d="m7 13 2 2m1-5 2 2m1-5 2 2"/></svg>`,
  bateria: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/></svg>`,
  livre: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 20h16"/><path d="M4 20 15 6"/><path d="M10 20a6 6 0 0 0-2.2-4.6"/></svg>`,
  condicao: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/></svg>`,
  questionario: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2"/></svg>`,
  mao: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12"/><path d="M11 11.5V4.5a1.5 1.5 0 0 1 3 0V12"/><path d="M14 12V6a1.5 1.5 0 0 1 3 0v7"/><path d="M17 10a1.5 1.5 0 0 1 3 0v4.5a7.5 7.5 0 0 1-7.5 7.5H12a6 6 0 0 1-4.6-2.2l-3.6-4.4a1.6 1.6 0 0 1 2.4-2.1L8 15"/></svg>`,
};
export const LOGO = `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="31" fill="#EC5A2B"/><g fill="none" stroke="#F4F0E6" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><circle cx="33" cy="13" r="4.5" fill="#F4F0E6" stroke="none"/><path d="M33 21 31 36l-9 7-3 10M31 36l8 7 1 11M21 27l12-6 11 7"/></g></svg>`;

// faixa verde no alto da tela
export function abre({ titulo, sub = "", volta = null, acoes = "" }) {
  return `<section class="band abre"><div class="miolo">${volta ? `<a class="volta" href="${esc(volta[0])}">← ${esc(volta[1])}</a>` : ""}
    <div><h1>${esc(titulo)}</h1>${sub ? `<p>${sub}</p>` : ""}</div>${acoes ? `<div class="abre-linha">${acoes}</div>` : ""}</div></section>`;
}

export function descPaciente(p) {
  const i = idade(p.nascimento);
  return [i !== null ? `${i} anos` : null, p.esporte, p.queixa].filter(Boolean).map(esc).join(" · ");
}

// uma linha curta para listar uma avaliação
export function resumoRec(r) {
  const d = r.resultado || {};
  if (r.tipo === "video") {
    const lados = Object.entries(d.resumo?.lados || {});
    const notas = lados.map(([l, s]) => `${l === "G" ? "" : `${l} `}${s.nota ?? "—"}`).join(" · ");
    const ach = lados.flatMap(([, s]) => s.achados || []).length;
    return `nota ${notas}${ach ? ` · ${ach} achado${ach > 1 ? "s" : ""}` : " · sem achados"}`;
  }
  if (r.tipo === "calculo") {
    const ms = d.medidas || [];
    const alt = ms.filter(m => m.status === "alterado").length, at = ms.filter(m => m.status === "atencao").length;
    return `${ms.length} medida${ms.length !== 1 ? "s" : ""}${alt ? ` · ${alt} alterada${alt > 1 ? "s" : ""}` : ""}${at ? ` · ${at} em atenção` : ""}`;
  }
  if (r.tipo === "bateria") return `${d.decisao?.rotulo || ""}`;
  if (r.tipo === "condicao") return d.resumo || "em andamento";
  if (r.tipo === "questionario") return `${d.sigla || d.nome || ""} ${d.texto || "—"}${d.faixa?.rot ? ` · ${d.faixa.rot}` : ""}`.trim();
  if (r.tipo === "mao") {
    const partes = [resumoMao(d)];
    const g = (r.goniometria || []).reduce((n, x) => n + (x.medidas || []).length, 0);
    if (g) partes.push(`${g} medida${g > 1 ? "s" : ""} no goniômetro`);
    return partes.join(" · ");
  }
  if (r.tipo === "livre") {
    const partes = [], mv = (d.movimentos || [])[0];
    if (mv) {
      const a = amplitudeMov(mv), pct = comparaReferencia(mv).pct;
      partes.push(`${fraseMovimento(mv)} ${a.graus === null ? "—" : `${f(a.graus, 0)}°`}${pct !== null ? ` (${pct}% da referência)` : ""}`);
      if (POSTURAS[d.postura]) partes.push(POSTURAS[d.postura].em);
    } else if (d.angulos?.length) partes.push(`${new Set(d.angulos.map(a => a.id)).size} ângulos`, `vista ${d.vista}`, `${f(d.duracao, 1)} s`);
    const g = (r.goniometria || []).reduce((n, x) => n + (x.medidas || []).length, 0);
    if (g) partes.push(`${g} medida${g > 1 ? "s" : ""} no goniômetro`);
    return partes.join(" · ") || "sem medidas";
  }
  return "";
}
export function stRec(r) {
  const d = r.resultado || {};
  if (r.tipo === "livre" || r.tipo === "mao") return "info";
  if (r.tipo === "bateria") return d.decisao?.cor || "info";
  if (r.tipo === "condicao") return d.st || "info";
  if (r.tipo === "questionario") return d.faixa?.st || "info";
  if (r.tipo === "calculo") return (d.medidas || []).some(m => m.status === "alterado") ? "alterado" : ((d.medidas || []).some(m => m.status === "atencao") ? "atencao" : "ok");
  const ach = Object.values(d.resumo?.lados || {}).flatMap(s => s.achados || []);
  return ach.some(a => a.alterado) ? "alterado" : (ach.length ? "atencao" : "ok");
}
export const iconeRec = r => (r.tipo === "video" ? (r.origem === "camera" ? ICONE.camera : ICONE.video) : ICONE[r.tipo] || "");
// ids das imagens guardadas de uma avaliação (quadros-chave, momentos marcados e goniômetro)
export const idsImagens = r => [...Object.values(r.quadros || {}), ...(r.momentos || []).map(m => m.imagem), ...(r.goniometria || []).map(g => g.imagem), ...(r.comparacoes || []).map(c => c.imagem)].filter(Boolean);
export function nomeRec(r) {
  if (r.nome) return r.nome;
  const d = r.resultado || {};
  if (r.tipo === "calculo") return CALCULO.find(c => c.chave === d.teste)?.nome || d.nome || d.teste;
  return d.nome || video(d.teste)?.nome || d.teste;
}

// sessões: avaliações agrupadas por data (mais recente primeiro)
export function sessoes(recs) {
  const m = new Map();
  for (const r of recs) { const k = r.data || "sem data"; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
}

// URLs das imagens guardadas (pior/melhor repetição) de uma lista de avaliações
export const imagens = recs => db.urlsArquivos(recs.flatMap(r => idsImagens(r)));

export function nomeFicha(cod) { const [, fi] = C.ficha(cod); return fi?.nome || cod; }
export const dataTxt = d => dataBR(d);
export { f };
