// Testes medidos (fita, cronômetro, goniômetro, dinamômetro) e baterias de critérios.
import { esc, $, $$, hoje, avisar, dataBR, cap } from "../util.js";
import * as db from "../db.js";
import { abre, nomeRec, resumoRec } from "./comum.js";
import { CALCULO, FORM, limparDados, tipoDadoBateria, video } from "../catalogo.js";
import { calcular } from "../motor/calculadora.js";
import { ficha } from "../motor/conteudo.js";
import * as B from "../motor/bateria.js";
import { prep } from "../laudo.js";

const LADOS = [["D", "Direita"], ["E", "Esquerda"]];
const num = t => { const s = String(t ?? "").trim().replace(",", "."); if (!s) return null; const v = Number(s); return Number.isFinite(v) ? v : NaN; };

function campoHTML(c, pre, x) {
  const passo = c.passo || "0.1";
  const inp = (id, v, rot) => `<input id="${id}" type="number" inputmode="decimal" step="${passo}" aria-label="${esc(rot)}" value="${esc(v ?? "")}">`;
  const ajuda = c.ajuda ? `<small>${esc(c.ajuda)}</small>` : "";
  if (c.tipo === "tent") return `<fieldset><legend>${esc(c.rot)}</legend>${LADOS.map(([l, n]) => `<div class="tent"><span>${n}</span>${[0, 1, 2].map(k => inp(`${c.id}_${l}_${k}`, pre?.[l]?.[k], `${c.rot}, ${n}, tentativa ${k + 1}`)).join("")}</div>`).join("")}${ajuda}</fieldset>`;
  if (c.tipo === "par") return `<fieldset><legend>${esc(c.rot)}</legend><div class="grade2">${LADOS.map(([l, n]) => `<div class="campo"><label for="${c.id}_${l}">${n}</label>${inp(`${c.id}_${l}`, pre?.[l], `${c.rot}, ${n}`)}</div>`).join("")}</div>${ajuda}</fieldset>`;
  if (c.tipo === "tent1") return `<fieldset><legend>${esc(c.rot)}</legend><div class="grade3">${[0, 1, 2].map(k => `<div class="campo"><label for="${c.id}_${k}">Tentativa ${k + 1}</label>${inp(`${c.id}_${k}`, pre?.[k], `${c.rot}, tentativa ${k + 1}`)}</div>`).join("")}</div>${ajuda}</fieldset>`;
  if (c.tipo === "um") return `<div class="campo"><label for="${c.id}">${esc(c.rot)}</label>${inp(c.id, pre ?? (c.de ? x[c.de] : ""), c.rot)}${ajuda}</div>`;
  if (c.tipo === "lado") {
    const atual = pre ?? (c.de ? x[c.de] : x.acometido) ?? "";
    return `<div class="campo"><label for="${c.id}">${esc(c.rot)}</label><select id="${c.id}">${c.semVazio ? "" : `<option value="">Nenhum</option>`}<option value="direita" ${atual === "direita" ? "selected" : ""}>Direito</option><option value="esquerda" ${atual === "esquerda" ? "selected" : ""}>Esquerdo</option></select>${ajuda}</div>`;
  }
  if (c.tipo === "texto") return `<div class="campo"><label for="${c.id}">${esc(c.rot)}</label><input id="${c.id}" value="${esc(pre ?? "")}" autocomplete="off">${ajuda}</div>`;
  return "";
}
function lerCampo(el, c) {
  const g = id => $(`#${CSS.escape(id)}`, el)?.value;
  if (c.tipo === "tent") return Object.fromEntries(LADOS.map(([l]) => [l, [0, 1, 2].map(k => num(g(`${c.id}_${l}_${k}`))).filter(v => v !== null)]));
  if (c.tipo === "par") return Object.fromEntries(LADOS.map(([l]) => [l, num(g(`${c.id}_${l}`))]));
  if (c.tipo === "tent1") return [0, 1, 2].map(k => num(g(`${c.id}_${k}`))).filter(v => v !== null);
  if (c.tipo === "um") return num(g(c.id));
  if (c.tipo === "lado") return g(c.id) || null;
  return (g(c.id) || "").trim() || null;
}
const temNaN = v => (Array.isArray(v) ? v.some(temNaN) : (v && typeof v === "object" ? Object.values(v).some(temNaN) : Number.isNaN(v)));

export async function medidas(el, p, q) {
  // força: a tela própria (mais movimentos e leitura do PDF do aplicativo do dinamômetro)
  if (p.chave === "forca") { location.replace(`#/forca?${new URLSearchParams(Object.entries({ p: q.p, c: q.c, editar: q.editar }).filter(([, v]) => v))}`); return; }
  const cfg = FORM[p.chave], cat = CALCULO.find(c => c.chave === p.chave);
  if (!cfg || !cat) throw new Error("teste não encontrado");
  const x = q.p ? await db.paciente(q.p) : null;
  if (!x) { location.hash = "#/avaliar"; return; }
  const antigo = q.editar ? await db.avaliacao(q.editar) : null;
  const pre = antigo?.formulario || {};
  const [cod, fi] = ficha(p.chave);
  // vindo da avaliação por condição: guarda, liga a medida a ela e volta para a aba dos testes funcionais
  const crec = q.c ? await db.avaliacao(q.c) : null;
  const cond = crec?.tipo === "condicao" && crec.paciente === x.id ? crec : null;
  const volta = cond ? [`#/clinica/${cond.id}?aba=funcionais`, cond.nome] : [`#/avaliar?p=${x.id}`, "Escolher outro teste"];
  el.innerHTML = `${abre({ titulo: cat.nome, sub: `${esc(x.nome)} · ${esc(cat.modo)}`, volta })}
  <section class="band"><div class="miolo"><div class="grade2" style="align-items:start;gap:16px 32px">
    <form id="f" novalidate>
      <div class="campo"><label for="data">Data da avaliação</label><input id="data" type="date" value="${esc(antigo?.data || cond?.data || hoje())}"></div>
      ${cfg.campos.map(c => campoHTML(c, pre[c.id], x)).join("")}
      <p class="nota">Deixe em branco o que não mediu. Nas tentativas vale a melhor (no 6 m, o menor tempo).</p>
      <div class="botoes"><button class="prim" type="submit">Calcular e guardar</button><a class="botao" href="${esc(volta[0])}">Cancelar</a></div>
      <div id="erro"></div>
    </form>
    <div>${fi ? `<h2>${esc(fi.nome)}</h2><p>${esc(fi.objetivo || "")}</p>${fi.registro?.length ? `<h3>O que anotar</h3><ul class="lista">${fi.registro.map(r => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
      ${fi.execucao?.length ? `<details><summary>Execução</summary><ul class="lista">${fi.execucao.map(r => `<li>${esc(r)}</li>`).join("")}</ul></details>` : ""}<p><a href="#/biblioteca/${esc(cod)}">Aula completa do teste</a></p>` : ""}</div>
  </div></div></section>`;
  $("#f", el).onsubmit = async ev => {
    ev.preventDefault();
    const v = {};
    for (const c of cfg.campos) v[c.id] = lerCampo(el, c);
    const er = $("#erro", el);
    if (temNaN(v)) { er.innerHTML = `<div class="erro-caixa">Há um valor que não é número. Use vírgula ou ponto para decimais.</div>`; return; }
    const dados = limparDados(cfg.dados(v));
    let R;
    try { R = calcular(p.chave, dados); }
    catch (e) { er.innerHTML = `<div class="erro-caixa">${esc(traduzir(e.message))}</div>`; return; }
    const data = $("#data", el).value || hoje();
    const rec = await db.salvarAvaliacao({ ...(antigo || {}), paciente: x.id, data, tipo: "calculo", teste: p.chave, nome: R.nome, origem: "medidas", formulario: v,
      resultado: { teste: p.chave, dados, ...R, opcoes: { paciente: x.nome, data } } });
    avisar("Medidas guardadas.");
    if (cond) {
      const { ligar } = await import("./condicao.js");
      await ligar(cond.id, `medida:${p.chave}`, rec.id);
      location.hash = `#/clinica/${cond.id}?aba=funcionais`;
    } else location.hash = `#/resultado/${rec.id}`;
  };
}
// mensagens da calculadora pensadas para a linha de comando
function traduzir(t) {
  return String(t).replace(/informe .*comprimento.*/i, "Informe o comprimento do membro do lado medido.")
    .replace(/^informe [{'"].*$/i, "Preencha pelo menos um valor.").replace(/^informe 'direita'.*$/i, "Preencha pelo menos um lado.");
}

// ------------------------------------------------------------------ baterias
export async function bateria(el, p, q) {
  let bid, Bt;
  try { [bid, Bt] = B.achar(p.bid); } catch { throw new Error("bateria não encontrada"); }
  const x = q.p ? await db.paciente(q.p) : null;
  if (!x) { location.hash = "#/"; return; }
  const recs = (await db.avaliacoes(x.id)).filter(r => !["bateria", "condicao", "questionario"].includes(r.tipo));
  // pré-marca a mais recente de cada teste
  const vistos = new Set(), marcados = new Set();
  for (const r of [...recs].reverse()) { const k = `${r.tipo}|${r.teste}|${r.nome}`; if (!vistos.has(k)) { vistos.add(k); marcados.add(r.id); } }
  const prepped = recs.map(prep);
  const linhaRoteiro = t => {
    const ok = t.modo === "video"
      ? recs.filter(r => r.tipo === "video" && (ficha(r.teste)[0] || r.teste) === (ficha(t.teste)[0] || t.teste))
      : recs.filter(r => r.tipo === "calculo" && r.teste === t.teste);
    const [, fi] = ficha(t.teste);
    const nome = t.modo === "video" ? (video(t.teste)?.nome || fi?.nome || t.teste) : (CALCULO.find(c => c.chave === t.teste)?.nome || fi?.nome || t.teste);
    const link = t.modo === "video" ? `#/teste/${t.teste}?p=${x.id}` : `#/medidas/${t.teste}?p=${x.id}`;
    return `<li><span class="tipo">${ok.length ? "✓" : "–"}</span><div class="desc"><b>${esc(nome)}</b> <small>(${t.modo === "video" ? "vídeo" : "medida"})</small><br><small class="meta">${esc(t.como || "")}${ok.length ? ` · feito em ${dataBR(ok[ok.length - 1].data)}` : ""}</small></div><a class="botao pequeno ${ok.length ? "" : "prim"}" href="${link}">${ok.length ? "Refazer" : "Fazer"}</a></li>`;
  };
  const campos = Object.entries(Bt.dados || {}).map(([k, bruto]) => {
    const tipo = tipoDadoBateria(k);
    // rótulo da base de conteúdo: tira a dica de formato que o select já resolve
    const desc = cap(String(bruto).replace(/\s*\((direita ou esquerda|sim ou não)\)/i, ""));
    if (tipo === "lado") return `<div class="campo"><label for="d_${k}">${esc(desc)}</label><select id="d_${k}"><option value="">Não informado</option><option value="direita" ${x.acometido === "direita" ? "selected" : ""}>Direito</option><option value="esquerda" ${x.acometido === "esquerda" ? "selected" : ""}>Esquerdo</option></select></div>`;
    if (tipo === "simnao") return `<div class="campo"><label for="d_${k}">${esc(desc)}</label><select id="d_${k}"><option value="">Não informado</option><option value="não">Não</option><option value="sim">Sim</option></select></div>`;
    return `<div class="campo"><label for="d_${k}">${esc(desc)}</label><input id="d_${k}" type="number" inputmode="decimal" step="any"></div>`;
  }).join("");
  el.innerHTML = `${abre({ titulo: Bt.nome, sub: `${esc(x.nome)} · ${esc(Bt.objetivo)}`, volta: [`#/paciente/${x.id}`, x.nome] })}
  <section class="band"><div class="miolo">
    <p><b>Quando:</b> ${esc(Bt.quando || "")}</p>
    <h2>Roteiro</h2><ul class="itens sessao">${Bt.testes.map(linhaRoteiro).join("")}</ul>
    <form id="f" novalidate>
      <h2>Avaliações que entram</h2>
      ${recs.length ? recs.slice().reverse().map(r => `<label class="check"><input type="checkbox" name="rec" value="${esc(r.id)}" ${marcados.has(r.id) ? "checked" : ""}><span><b>${esc(nomeRec(r))}</b> · ${dataBR(r.data)} · <small>${esc(resumoRec(r))}</small></span></label>`).join("")
        : `<p class="nota">Ainda não há testes deste paciente. Faça os do roteiro acima.</p>`}
      ${campos ? `<h2>Dados clínicos</h2><div class="grade2">${campos}</div>` : ""}
      <div class="campo" style="max-width:260px"><label for="data">Data da conferência</label><input id="data" type="date" value="${hoje()}"></div>
      <div class="botoes"><button class="prim" type="submit">Conferir critérios</button></div><div id="erro"></div>
    </form>
  </div></section>`;
  $("#f", el).onsubmit = async ev => {
    ev.preventDefault();
    const ids = new Set($$("input[name=rec]:checked", el).map(i => i.value));
    const usados = prepped.filter(d => ids.has(d._arquivo));
    const dados = {};
    for (const k of Object.keys(Bt.dados || {})) { const v = $(`#d_${k}`, el).value.trim(); if (v !== "") dados[k] = v; }
    const data = $("#data", el).value || hoje();
    try {
      const res = B.avaliar(bid, usados, dados, { paciente: x.nome, data: dataBR(data) });
      const rec = await db.salvarAvaliacao({ paciente: x.id, data, tipo: "bateria", teste: bid, nome: Bt.nome, origem: "bateria", resultado: res, base: [...ids] });
      location.hash = `#/relatorio-bateria/${rec.id}`;
    } catch (e) { console.error(e); $("#erro", el).innerHTML = `<div class="erro-caixa">${esc(e.message)}</div>`; }
  };
}
