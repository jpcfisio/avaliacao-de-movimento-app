// Avaliação por condição clínica: o profissional escolhe a região da lesão e a condição; a avaliação segue em
// abas (testes clínicos, funcionais, físicos e questionários) e termina no laudo integrado com recomendações.
// Também aqui: a força (digitada ou lida do PDF do aplicativo do dinamômetro) e a aplicação dos questionários.
// Os testes que já existem no app (medidas, vídeos, avaliação livre) são feitos nas telas deles e entram na
// condição pela data (até 60 dias antes) ou pela escolha feita na aba.
import { esc, $, $$, hoje, avisar, dataBR } from "../util.js";
import * as db from "../db.js";
import { abre, resumoRec, stRec } from "./comum.js";
import * as K from "../motor/condicoes.js";
import * as Q from "../motor/questionarios.js";
import { limparDados, limpo } from "../catalogo.js";
import { calcular } from "../motor/calculadora.js";
import * as LC from "../laudo_condicao.js";

const fin = v => typeof v === "number" && Number.isFinite(v);
const num = t => { const s = String(t ?? "").trim().replace(",", "."); if (!s) return null; const v = Number(s); return Number.isFinite(v) ? v : NaN; };
const ROT_ST = { ok: "ok", atencao: "atenção", alterado: "alterado", sem_dado: "faltam dados", info: "—" };
const opLado = atual => `<option value="" ${!atual ? "selected" : ""}>Não informado</option><option value="direita" ${atual === "direita" ? "selected" : ""}>Direito</option><option value="esquerda" ${atual === "esquerda" ? "selected" : ""}>Esquerdo</option>`;
const ordemData = (a, b) => (a.data === b.data ? (a.criado < b.criado ? -1 : 1) : (a.data < b.data ? -1 : 1));

// ------------------------------------------------------------------ volta para a avaliação da condição
// enquanto o profissional faz um teste que a condição usa, as telas mostram o caminho de volta
const ATIVA = "condicao-ativa";
export function marcarAtiva(rec, aba) { try { sessionStorage.setItem(ATIVA, JSON.stringify({ id: rec.id, p: rec.paciente, nome: rec.nome, aba })); } catch { /* sem sessionStorage */ } }
export function ativa() { try { return JSON.parse(sessionStorage.getItem(ATIVA) || "null"); } catch { return null; } }
export function esquecerAtiva() { try { sessionStorage.removeItem(ATIVA); } catch { /* sem sessionStorage */ } }

// liga uma avaliação (medida, força, questionário) à avaliação da condição
export async function ligar(cid, chave, id) {
  const c = cid ? await db.avaliacao(cid) : null;
  if (!c || c.tipo !== "condicao") return null;
  const f = { ...(c.formulario || {}) };
  f.ligados = { ...(f.ligados || {}), [chave]: id };
  return db.salvarAvaliacao({ ...c, formulario: f });
}

async function escolherPaciente(el, titulo, rota) {
  const ps = await db.pacientes();
  el.innerHTML = `${abre({ titulo, sub: "Escolha o paciente." })}
  <section class="band"><div class="miolo">${ps.length ? `<div class="cartoes">${ps.map(p => `<a class="card" href="${rota}?p=${esc(p.id)}"><h3>${esc(p.nome)}</h3><p class="meta">${esc([p.esporte, p.queixa].filter(Boolean).join(" · ")) || "&nbsp;"}</p></a>`).join("")}</div>` : ""}
  <p><a class="botao prim" href="#/paciente/novo">Cadastrar paciente</a></p></div></section>`;
}

// ------------------------------------------------------------------ 1) região da lesão
export async function regioes(el, p, q) {
  const x = q.p ? await db.paciente(q.p) : null;
  if (!x) return escolherPaciente(el, "Avaliação por condição", "#/condicao");
  const feitas = (await db.avaliacoes(x.id)).filter(r => r.tipo === "condicao").sort(ordemData).reverse();
  el.innerHTML = `${abre({ titulo: "Avaliação por condição", sub: `${esc(x.nome)} · escolha a região da lesão`, volta: [`#/paciente/${x.id}`, x.nome] })}
  <section class="band"><div class="miolo">
    ${feitas.length ? `<h2>Avaliações deste paciente</h2><ul class="itens sessao">${feitas.slice(0, 6).map(r => `<li><span class="tipo">${LC_ICONE}</span><div class="desc"><a href="#/clinica/${esc(r.id)}">${esc(r.nome)}</a><br><small class="meta">${dataBR(r.data)} · ${esc(resumoRec(r))}</small></div><span class="chip st-${stRec(r)}">${ROT_ST[stRec(r)] || "—"}</span></li>`).join("")}</ul>` : ""}
    <h2>Região da lesão</h2>
    <div class="testes">${K.regioes().map(R => `<a class="teste" href="#/condicao/${esc(R.id)}?p=${esc(x.id)}"><b>${esc(R.nome)}</b><span>${esc(K.condicoesDa(R.id).map(c => c.nome).join(" · "))}</span></a>`).join("")}</div>
    <p class="nota">Cada condição tem o seu roteiro: testes clínicos (com os clusters), testes funcionais, amplitude e força, e questionários. No fim, o laudo junta tudo com as recomendações.</p>
  </div></section>`;
}
const LC_ICONE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/></svg>`;

// ------------------------------------------------------------------ 2) condições da região
export async function condicoes(el, p, q) {
  const R = K.regiao(p.regiao);
  if (!R) throw new Error("região não encontrada");
  const x = q.p ? await db.paciente(q.p) : null;
  if (!x) return escolherPaciente(el, R.nome, `#/condicao/${esc(R.id)}`);
  el.innerHTML = `${abre({ titulo: R.nome, sub: `${esc(x.nome)} · escolha a condição clínica`, volta: [`#/condicao?p=${x.id}`, "Regiões"] })}
  <section class="band"><div class="miolo"><div class="testes">${K.condicoesDa(R.id).map(c => `<a class="teste" href="#/condicao/${esc(R.id)}/${esc(c.id)}?p=${esc(x.id)}"><b>${esc(c.nome)}</b>${c.sinonimos?.length ? `<span>${esc(c.sinonimos.join(" · "))}</span>` : ""}${c.resumo ? `<span>${esc(c.resumo)}</span>` : ""}</a>`).join("")}</div></div></section>`;
}

// ------------------------------------------------------------------ 3) começar a avaliação da condição
function roteiro(cond) {
  const E = cond.etapas || {}, F = E.fisicos || {};
  const nomesQ = (E.questionarios || []).map(Q.questionario).filter(Boolean).map(q => (q.sigla && q.sigla !== q.nome ? `${q.nome} (${q.sigla})` : q.nome));
  return [
    E.clinicos?.testes?.length ? [E.clinicos.titulo || "Testes clínicos", E.clinicos.testes.map(K.testeClinico).filter(Boolean).map(t => t.nome).join(", ")] : null,
    E.funcionais?.length ? ["Testes funcionais", E.funcionais.map(fu => LC.nomeFuncional({ tipo: fu.video ? "video" : "medida", cod: fu.video || fu.medida }) + (fu.desde ? ` (a partir de ${fu.desde} semanas)` : "")).join(", ")] : null,
    (F.adm?.length || F.forca?.length) ? ["Testes físicos", [F.adm?.length ? `amplitude (${F.adm.map(K.movADM).filter(Boolean).map(m => m.nome.toLowerCase()).join(", ")})` : null,
      F.forca?.length ? `força (${F.forca.map(K.movForca).filter(Boolean).map(m => m.nome.toLowerCase()).join(", ")})${F.forca_desde ? `, a partir de ${F.forca_desde} semanas` : ""}` : null].filter(Boolean).join(" e ")] : null,
    nomesQ.length ? ["Questionários", nomesQ.join(", ")] : null,
  ].filter(Boolean);
}
export async function nova(el, p, q) {
  const R = K.regiao(p.regiao), cond = K.condicao(p.cond);
  if (!R || !cond || !(R.condicoes || []).includes(cond.id)) throw new Error("condição não encontrada");
  const x = q.p ? await db.paciente(q.p) : null;
  if (!x) return escolherPaciente(el, cond.nome, `#/condicao/${esc(R.id)}/${esc(cond.id)}`);
  const recs = await db.avaliacoes(x.id);
  const deHoje = recs.filter(r => r.tipo === "condicao" && r.condicao === cond.id && r.data === hoje()).sort(ordemData).at(-1);
  el.innerHTML = `${abre({ titulo: cond.nome, sub: `${esc(x.nome)} · ${esc(R.nome)}`, volta: [`#/condicao/${R.id}?p=${x.id}`, "Outra condição"] })}
  <section class="band"><div class="miolo"><div class="grade2" style="align-items:start;gap:16px 32px">
    <form id="f" novalidate>
      ${deHoje ? `<div class="info-caixa">Já existe uma avaliação desta condição hoje. <a href="#/clinica/${esc(deHoje.id)}">Continuar a avaliação de hoje</a></div>` : ""}
      <div class="campo"><label for="data">Data da avaliação</label><input id="data" type="date" value="${hoje()}"></div>
      <div class="campo"><label for="lado">Lado acometido</label><select id="lado">${opLado(x.acometido || "")}</select><small>Usado na simetria (LSI) da força e na diferença de amplitude.</small></div>
      ${cond.pos_op ? `<div class="campo"><label for="cirurgia">Data da cirurgia</label><input id="cirurgia" type="date" max="${hoje()}"><small>Para saber a fase da reabilitação e quais testes já cabem.</small></div>` : ""}
      <div class="botoes"><button class="prim" type="submit">Começar a avaliação</button><a class="botao" href="#/condicao/${esc(R.id)}?p=${esc(x.id)}">Cancelar</a></div>
    </form>
    <div>${cond.resumo ? `<p>${esc(cond.resumo)}</p>` : ""}<h2>Roteiro</h2><ol class="passos">${roteiro(cond).map(([t, d]) => `<li><div><b>${esc(t)}</b><br><small>${esc(d)}</small></div></li>`).join("")}</ol>
      <p class="nota">Pode seguir em qualquer ordem e deixar para depois o que não fizer agora. O laudo mostra o que falta.</p></div>
  </div></div></section>`;
  $("#f", el).onsubmit = async ev => {
    ev.preventDefault();
    const data = $("#data", el).value || hoje();
    const cir = cond.pos_op ? $("#cirurgia", el).value || null : null;
    if (cir && cir > data) { avisar("A data da cirurgia é depois da data da avaliação.", "erro"); return; }
    const rec = await db.salvarAvaliacao({ paciente: x.id, data, tipo: "condicao", teste: cond.id, condicao: cond.id, nome: cond.nome, origem: "condicao",
      formulario: { lado: $("#lado", el).value || null, cirurgia: cir, clinicos: {}, adm: {}, ligados: {} }, resultado: { condicao: cond.id, resumo: "", st: "info" } });
    location.hash = `#/clinica/${rec.id}`;
  };
}

// ------------------------------------------------------------------ 4) a avaliação em abas
const ABAS = [["clinicos", "Testes clínicos"], ["funcionais", "Funcionais"], ["fisicos", "Físicos"], ["questionarios", "Questionários"], ["laudo", "Laudo"]];

export async function clinica(el, p, q) {
  let rec = await db.avaliacao(p.id);
  if (!rec || rec.tipo !== "condicao") throw new Error("avaliação não encontrada");
  const x = await db.paciente(rec.paciente);
  if (!x) throw new Error("paciente não encontrado");
  const cond = K.condicao(rec.condicao);
  if (!cond) {
    el.innerHTML = `${abre({ titulo: rec.nome || "Avaliação por condição", volta: [`#/paciente/${x.id}`, x.nome] })}<section class="band"><div class="miolo"><div class="erro-caixa">Esta condição não está mais no conteúdo do app. Os testes feitos continuam guardados nas avaliações do paciente.</div></div></section>`;
    return;
  }
  const R = K.regiaoDaCondicao(cond.id);
  let recs = await db.avaliacoes(x.id);
  rec.formulario = { lado: null, cirurgia: null, ...(rec.formulario || {}) };
  const F = rec.formulario;
  F.clinicos ||= {}; F.adm ||= {}; F.ligados ||= {};
  let I = K.integrar({ rec, recs, paciente: x });
  const abasVis = ABAS.filter(([k]) => k === "laudo" || (I.progresso[k]?.[1] ?? 0) > 0);
  let aba = abasVis.some(([k]) => k === q.aba) ? q.aba : abasVis[0][0];
  marcarAtiva(rec, aba);

  el.innerHTML = `${abre({ titulo: cond.nome, sub: `${esc(x.nome)}${R ? ` · ${esc(R.nome)}` : ""}`, volta: [`#/paciente/${x.id}`, x.nome],
    acoes: `<a class="botao prim" href="#/laudo-condicao/${esc(rec.id)}">Laudo para imprimir</a>` })}
  <section class="band"><div class="miolo">
    <div class="cond-dados">
      <div class="campo"><label for="c-data">Data da avaliação</label><input id="c-data" type="date" value="${esc(rec.data)}"></div>
      <div class="campo"><label for="c-lado">Lado acometido</label><select id="c-lado">${opLado(F.lado || "")}</select></div>
      ${cond.pos_op ? `<div class="campo"><label for="c-cir">Data da cirurgia</label><input id="c-cir" type="date" value="${esc(F.cirurgia || "")}"><small id="c-sem"></small></div>` : ""}
    </div>
    <div class="abas" role="tablist" aria-label="Etapas da avaliação" id="abas"></div>
    <div id="painel" role="tabpanel" tabindex="-1"></div>
  </div></section>`;
  const painel = $("#painel", el);

  // guardar: recalcula o resultado integrado e grava (com espera curta para não gravar a cada toque)
  let timer = null, fila = Promise.resolve();
  const gravar = async () => {
    I = K.integrar({ rec, recs, paciente: x });
    const r = K.resumoCondicao(I);
    rec = await db.salvarAvaliacao({ ...rec, formulario: F, resultado: { condicao: cond.id, resumo: r.texto, st: r.st, cluster: I.clinicos.principal?.resultado ?? null } });
  };
  const salvar = (ja = false) => {
    clearTimeout(timer); timer = null;
    if (ja) return (fila = fila.then(gravar).catch(e => { console.error(e); avisar("Não consegui guardar a avaliação.", "erro"); }));
    timer = setTimeout(() => { timer = null; fila = fila.then(gravar).catch(e => { console.error(e); avisar("Não consegui guardar a avaliação.", "erro"); }); }, 450);
    return fila;
  };
  const recalcular = () => { I = K.integrar({ rec, recs, paciente: x }); desenharAbas(); };

  const desenharAbas = () => {
    $("#abas", el).innerHTML = abasVis.map(([k, nome]) => {
      const P = I.progresso[k];
      const rot = k === "clinicos" ? I.clinicos.titulo : nome;
      return `<button type="button" role="tab" id="aba-${k}" data-aba="${k}" aria-selected="${k === aba}" aria-controls="painel"><span>${esc(rot)}</span>${P ? `<small>${P[0]} de ${P[1]}</small>` : ""}</button>`;
    }).join("");
    const sem = $("#c-sem", el);
    if (sem) sem.textContent = fin(I.semanas) && I.semanas >= 0 ? `${I.semanas === 1 ? "1 semana" : `${I.semanas} semanas`} de pós-operatório${I.fase ? ` · ${I.fase.nome.split(" (")[0].toLowerCase()}` : ""}` : "Para saber a fase da reabilitação.";
  };
  const trocarAba = k => {
    aba = k;
    history.replaceState(null, "", `#/clinica/${rec.id}?aba=${k}`);
    marcarAtiva(rec, aba);
    desenharAbas();
    desenharPainel();
  };
  $("#abas", el).onclick = ev => { const b = ev.target.closest("[data-aba]"); if (b && b.dataset.aba !== aba) trocarAba(b.dataset.aba); };
  $("#abas", el).onkeydown = ev => {
    if (!["ArrowRight", "ArrowLeft"].includes(ev.key)) return;
    const i = abasVis.findIndex(([k]) => k === aba), j = (i + (ev.key === "ArrowRight" ? 1 : -1) + abasVis.length) % abasVis.length;
    trocarAba(abasVis[j][0]);
    $(`#aba-${abasVis[j][0]}`, el)?.focus();
  };

  // ---- dados do topo
  $("#c-data", el).onchange = async e => {
    const v = e.target.value;
    if (!v) { e.target.value = rec.data; return; }
    if (F.cirurgia && F.cirurgia > v) { avisar("A data da avaliação ficou antes da cirurgia.", "erro"); e.target.value = rec.data; return; }
    rec.data = v;
    recalcular(); desenharPainel(); await salvar(true);
  };
  $("#c-lado", el).onchange = async e => { F.lado = e.target.value || null; recalcular(); desenharPainel(); await salvar(true); };
  const cir = $("#c-cir", el);
  if (cir) cir.onchange = async e => {
    const v = e.target.value || null;
    if (v && v > rec.data) { avisar("A data da cirurgia é depois da data da avaliação.", "erro"); e.target.value = F.cirurgia || ""; return; }
    F.cirurgia = v; recalcular(); desenharPainel(); await salvar(true);
  };

  // ---- painéis
  const desenharPainel = () => {
    painel.innerHTML = { clinicos: painelClinicos, funcionais: painelFuncionais, fisicos: painelFisicos, questionarios: painelQuestionarios, laudo: painelLaudo }[aba]();
    if (aba === "fisicos") ligarAnexos(painel);
    const apagar = $("#apagar", painel);
    if (apagar) apagar.onclick = async () => {
      if (!confirm("Apagar esta avaliação por condição? Os testes, medidas e questionários feitos continuam guardados no paciente.")) return;
      clearTimeout(timer); timer = null;
      await fila;
      await db.apagarAvaliacao(rec.id);
      esquecerAtiva();
      avisar("Avaliação apagada.");
      location.hash = `#/paciente/${x.id}`;
    };
  };

  // testes clínicos e sinais de alerta
  const clustersHTML = () => {
    const C = I.clinicos;
    const caixas = C.clusters.map(c => `<div class="cluster st-${LC.stCluster(c)}"><p><b>${esc(c.nome)}</b> · ${c.pos} de ${c.total} positivos${c.principal ? " <small>(principal)</small>" : ""}</p><p>${esc(c.texto)}</p></div>`);
    if (!C.clusters.length && C.itens.some(t => t.tipo === "alerta")) {
      const faltam = C.total - C.feitos;
      caixas.push(C.alertas.length ? `<div class="cluster st-alterado"><p><b>${C.alertas.length === 1 ? "Sinal de alerta presente" : `${C.alertas.length} sinais de alerta presentes`}</b></p><p>Fale com o cirurgião antes de progredir a reabilitação.</p></div>`
        : (faltam ? `<div class="cluster st-sem_dado"><p><b>${faltam === 1 ? "Falta 1 sinal" : `Faltam ${faltam} sinais`}</b></p><p>Pergunte e observe cada um.</p></div>` : `<div class="cluster st-ok"><p><b>Nenhum sinal de alerta</b></p><p>Pode seguir a reabilitação da fase.</p></div>`));
    }
    return caixas.join("");
  };
  const testeHTML = t => {
    const alerta = t.tipo === "alerta", ops = alerta ? [["pos", "Sim"], ["neg", "Não"]] : [["pos", "Positivo"], ["neg", "Negativo"], ["nf", "Não fiz"]];
    const pr = LC.precisao(t);
    return `<div class="ctest" data-t="${esc(t.id)}"><div class="ctest-cab"><b>${esc(t.nome)}</b>${pr ? `<small>${esc(pr)}</small>` : ""}</div>
      <div class="seg" role="group" aria-label="${esc(t.nome)}">${ops.map(([v, n]) => `<button type="button" data-v="${v}" aria-pressed="${t.res === v}">${n}</button>`).join("")}</div>
      <details><summary>${alerta ? "O que perguntar e observar" : "Como fazer"}</summary><p>${esc(t.como)}</p>${t.positivo ? `<p><b>Positivo:</b> ${esc(t.positivo)}</p>` : ""}${t.ref ? `<p class="nota">${esc(K.textoRef(t.ref))}</p>` : ""}</details></div>`;
  };
  const painelClinicos = () => {
    const C = I.clinicos, alerta = C.itens.some(t => t.tipo === "alerta");
    return `${alerta ? `<p class="nota">Pergunte e observe cada sinal. Toque de novo na resposta para desmarcar.</p>` : `<p class="nota">Marque o resultado de cada teste. A combinação de testes (cluster) é mais útil que um teste sozinho. Toque de novo para desmarcar.</p>`}
      <div id="clusters" class="clusters" aria-live="polite">${clustersHTML()}</div><div class="ctestes">${C.itens.map(testeHTML).join("")}</div>`;
  };
  painel.onclick = ev => {
    const b = ev.target.closest(".ctest .seg button");
    if (!b) return;
    const id = b.closest(".ctest").dataset.t, v = b.dataset.v;
    const atual = F.clinicos[id] || "nf", novo = atual === v ? "nf" : v;
    if (novo === "nf") delete F.clinicos[id]; else F.clinicos[id] = novo;
    for (const o of $$("button", b.parentElement)) o.setAttribute("aria-pressed", String(o.dataset.v === novo));
    recalcular();
    const cl = $("#clusters", painel);
    if (cl) cl.innerHTML = clustersHTML();
    salvar();
  };

  // testes funcionais
  const seletorLigacao = (tipo, cod) => {
    const cands = K.candidatos(rec, recs, tipo, cod), chave = K.chaveLigacao(tipo, cod), escolhido = F.ligados?.[chave] || "";
    if (cands.length < 2 && !(cands.length && escolhido === "nenhum")) return "";
    return `<label class="mini-sel"><span>Entra no laudo</span><select data-lig="${esc(chave)}"><option value="">a mais recente</option>${cands.slice().reverse().map(r => `<option value="${esc(r.id)}" ${escolhido === r.id ? "selected" : ""}>${dataBR(r.data)} · ${esc(resumoRec(r).slice(0, 48))}</option>`).join("")}<option value="nenhum" ${escolhido === "nenhum" ? "selected" : ""}>nenhuma</option></select></label>`;
  };
  const painelFuncionais = () => `<p class="nota">Entram as avaliações do paciente feitas até a data desta avaliação (até 60 dias antes). Faça o teste aqui ou escolha qual avaliação entra no laudo.</p>
    ${I.funcionais.map(fu => {
      const link = fu.tipo === "medida" ? `#/medidas/${esc(fu.cod)}?p=${esc(x.id)}&c=${esc(rec.id)}` : `#/teste/${esc(fu.cod)}?p=${esc(x.id)}`;
      return `<div class="citem"><div class="citem-cab"><b>${esc(LC.nomeFuncional(fu))}</b> <small>${fu.tipo === "video" ? "vídeo" : "medida"}${fu.desde ? ` · a partir de ${fu.desde} semanas` : ""}</small></div>
        ${fu.cedo ? `<p class="nota">Ainda cedo para este teste (${I.semanas === 1 ? "1 semana" : `${I.semanas} semanas`} de pós-operatório).</p>` : ""}
        ${fu.rec ? `<p><a href="#/resultado/${esc(fu.rec.id)}">${dataBR(fu.rec.data)}</a> · ${esc(LC.resumoFuncional(fu))} ${fu.st ? LC.chip(fu.st) : ""}</p>` : `<p class="nota">Ainda não feito.</p>`}
        <div class="botoes"><a class="botao pequeno ${fu.rec || fu.cedo ? "" : "prim"}" href="${link}">${fu.rec ? "Fazer de novo" : "Fazer agora"}</a>${seletorLigacao(fu.tipo, fu.cod)}</div></div>`;
    }).join("")}`;
  painel.onchange = async ev => {
    const s = ev.target.closest("select[data-lig]");
    if (s) {
      if (s.value) F.ligados[s.dataset.lig] = s.value; else delete F.ligados[s.dataset.lig];
      recalcular(); desenharPainel(); await salvar(true);
      return;
    }
    const i = ev.target.closest("input[data-adm]");
    if (i) aoMudarADM(i, true);
  };

  // testes físicos: amplitude (goniômetro ou vídeo) e força
  const stADM = a => {
    if (!a.st) return `<span class="nota">—</span>`;
    const partes = [fin(a.pct) ? `${a.pct}% da ref.` : null, fin(a.deficit) && a.deficit > 0 ? `−${LC.n1(a.deficit, 0)}°` : (fin(a.dif) && !I.L ? `dif. ${LC.n1(a.dif, 0)}°` : null)].filter(Boolean);
    return LC.chip(a.st, partes.join(" · ") || ROT_ST[a.st]);
  };
  const celADM = (a, l) => {
    const man = F.adm?.[a.id]?.[l], vid = a[l] && a[l].fonte !== "goniômetro" ? a[l] : null;
    return `<td data-l="${l === "D" ? "Direito" : "Esquerdo"}"><input type="number" inputmode="decimal" step="1" min="0" max="360" data-adm="${esc(a.id)}" data-l="${l}" value="${fin(man) ? man : ""}" aria-label="${esc(a.nome)}, lado ${l === "D" ? "direito" : "esquerdo"}, em graus" placeholder="${vid ? LC.n1(vid.valor, 0) : "°"}">${vid ? `<small>${esc(vid.fonte)}: ${LC.n1(vid.valor, 0)}°</small>` : ""}</td>`;
  };
  const forcaHTML = () => {
    const FO = I.forca, desde = cond.etapas?.fisicos?.forca_desde, cedo = fin(desde) && fin(I.semanas) && I.semanas < desde;
    if (!FO.itens.length) return "";
    const novo = `#/forca?p=${esc(x.id)}&c=${esc(rec.id)}`;
    let h = `<h3>Força</h3>${cedo ? `<p class="nota">Teste de força a partir de ${desde} semanas (fase de fortalecimento).</p>` : ""}`;
    if (FO.rec) {
      h += `<div class="rolar"><table class="compacta tabela-forca-res"><thead><tr><th>Movimento</th><th>Direito</th><th>Esquerdo</th><th>Simetria</th></tr></thead><tbody>${FO.itens.map(i =>
        `<tr><th scope="row">${esc(i.nome)}</th><td data-l="Direito">${esc(LC.textoForca(i.D, FO.unidade))}</td><td data-l="Esquerdo">${esc(LC.textoForca(i.E, FO.unidade))}</td><td data-l="Simetria">${fin(i.lsi) ? LC.chip(i.st, `${LC.n1(i.lsi)}%`) : "—"}</td></tr>`).join("")}</tbody></table></div>
        ${FO.razao ? `<p>Razão rotação externa:interna: ${LC.textoRazao(FO.razao)} <small class="nota">(66% a 75% em atletas overhead)</small></p>` : ""}
        <p class="nota">Medida de ${dataBR(FO.rec.data)}${FO.rec.resultado?.dados?.aparelho ? ` · ${esc(FO.rec.resultado.dados.aparelho)}` : ""}.${FO.anexos.length ? ` PDF: ${FO.anexos.map(a => `<a href="#" data-anexo="${esc(a.id)}">${esc(a.nome || "relatório.pdf")}</a>`).join(", ")}` : ""}</p>`;
    } else h += `<p class="nota">Ainda não medida. Digite os valores ou envie o PDF do aplicativo do dinamômetro.</p>`;
    h += `<div class="botoes"><a class="botao pequeno ${FO.rec || cedo ? "" : "prim"}" href="${novo}">${FO.rec ? "Nova medida de força" : "Digitar ou enviar o PDF"}</a>${FO.rec ? `<a class="botao pequeno" href="#/forca?p=${esc(x.id)}&c=${esc(rec.id)}&editar=${esc(FO.rec.id)}">Corrigir valores</a>` : ""}${seletorLigacao("forca", "forca")}</div>`;
    return h;
  };
  const painelFisicos = () => {
    const A = I.adm;
    return `${A.length ? `<h3>Amplitude de movimento <small>graus</small></h3>
      <p class="nota">Digite o valor do goniômetro ou meça no vídeo (avaliação livre). O valor digitado vale mais que o do vídeo.</p>
      <div class="rolar"><table class="compacta tabela-adm"><thead><tr><th>Movimento</th><th>Direito</th><th>Esquerdo</th><th>Situação</th></tr></thead><tbody>${A.map(a =>
        `<tr><th scope="row">${esc(a.nome)}<br><small>ref. ${fin(a.ref) ? `${a.ref}°` : "—"} · <a href="#/livre?p=${esc(x.id)}&alvo=${esc(a.id)}">medir no vídeo</a></small></th>${celADM(a, "D")}${celADM(a, "E")}<td data-st="${esc(a.id)}" data-l="Situação">${stADM(a)}</td></tr>`).join("")}</tbody></table></div>` : ""}
      ${forcaHTML()}`;
  };
  function aoMudarADM(i, final = false) {
    const v = num(i.value), id = i.dataset.adm, l = i.dataset.l;
    if (Number.isNaN(v) || (fin(v) && (v < 0 || v > 360))) { if (final) avisar("Use um valor de 0 a 360 graus.", "erro"); return; }
    F.adm[id] = { ...(F.adm[id] || {}) };
    if (v === null) delete F.adm[id][l]; else F.adm[id][l] = v;
    if (!Object.keys(F.adm[id]).length) delete F.adm[id];
    recalcular();
    const a = I.adm.find(z => z.id === id), cel = painel.querySelector(`[data-st="${CSS.escape(id)}"]`);
    if (a && cel) cel.innerHTML = stADM(a);
    salvar(final);
  }
  painel.oninput = ev => { const i = ev.target.closest("input[data-adm]"); if (i) aoMudarADM(i); };
  function ligarAnexos(raiz) {
    for (const a of $$("[data-anexo]", raiz)) a.onclick = async ev => {
      ev.preventDefault();
      const u = await db.urlArquivo(a.dataset.anexo).catch(() => null);
      if (!u) { avisar("O PDF não está neste aparelho nem na nuvem.", "erro"); return; }
      const w = window.open(u, "_blank");
      if (!w) location.href = u;
    };
  }

  // questionários
  const painelQuestionarios = () => I.questionarios.map(qq => {
    const link = `#/questionario/${esc(qq.cod)}?p=${esc(x.id)}&c=${esc(rec.id)}`;
    return `<div class="citem"><div class="citem-cab"><b>${esc(qq.q.nome)}</b>${qq.q.sigla && qq.q.sigla !== qq.q.nome ? ` <small>${esc(qq.q.sigla)}</small>` : ""}</div>${qq.q.nome_longo ? `<p class="nota">${esc(qq.q.nome_longo)}</p>` : ""}
      ${qq.res ? `<p><b>${esc(qq.res.texto)}</b> ${LC.chip(qq.res.faixa?.st || "info", qq.res.faixa?.rot || "—")} · ${dataBR(qq.rec.data)}${qq.anterior?.mudanca ? `<br><small>${esc(qq.anterior.mudanca.texto)}, desde ${dataBR(qq.anterior.rec.data)}</small>` : ""}</p>` : `<p class="nota">Ainda não aplicado.</p>`}
      <div class="botoes"><a class="botao pequeno ${qq.res ? "" : "prim"}" href="${link}">${qq.res ? "Aplicar de novo" : "Aplicar"}</a>${qq.rec ? `<a class="botao pequeno" href="${link}&editar=${esc(qq.rec.id)}">Corrigir</a>` : ""}${seletorLigacao("questionario", qq.cod)}</div></div>`;
  }).join("");

  // laudo
  const painelLaudo = () => {
    const D = { h: [], add(...s) { this.h.push(...s); return this; } };
    LC.blocoCondicao(D, I, { titulo: false });
    return `<div class="doc doc-tela">${D.h.join("")}</div>
      <div class="botoes so-tela"><a class="botao prim" href="#/laudo-condicao/${esc(rec.id)}">Laudo para imprimir</a><a class="botao" href="#/laudo/${esc(x.id)}/${esc(rec.data)}">Laudo da sessão</a><button type="button" class="perigo" id="apagar">Apagar esta avaliação</button></div>`;
  };

  desenharAbas();
  desenharPainel();
  // o resumo guardado acompanha os testes feitos nas outras telas
  const r0 = K.resumoCondicao(I);
  if (rec.resultado?.resumo !== r0.texto || rec.resultado?.st !== r0.st) salvar(true);
  // sai da tela: grava o que estiver esperando
  return async () => { if (timer) { clearTimeout(timer); timer = null; fila = fila.then(gravar).catch(e => console.error(e)); } await fila; };
}

// ------------------------------------------------------------------ 5) força: digitar ou ler o PDF do aplicativo
const UNIDADES = [["kgf", "kgf (quilograma-força)"], ["N", "N (newton)"], ["Nm", "Nm (torque)"], ["lbf", "lbf (libra-força)"]];
export async function forca(el, p, q) {
  const x = q.p ? await db.paciente(q.p) : null;
  if (!x) { location.hash = "#/avaliar"; return; }
  const crec = q.c ? await db.avaliacao(q.c) : null;
  const cond = crec?.tipo === "condicao" ? K.condicao(crec.condicao) : null;
  const antigo = q.editar ? await db.avaliacao(q.editar) : null;
  if (q.editar && !(antigo?.tipo === "calculo" && antigo.teste === "forca")) throw new Error("avaliação de força não encontrada");
  const dAnt = antigo?.resultado?.dados || {};
  const todos = K.listarForca();
  const principais = (cond?.etapas?.fisicos?.forca || []).filter(id => K.movForca(id));
  const temValor = id => { const v = K.valoresForca(dAnt, K.movForca(id)); return !!v && (fin(v.D) || fin(v.E)); };
  let vis = [...new Set([...principais, ...todos.filter(temValor)])];
  if (!vis.length) vis = [...todos];
  const extras = todos.filter(id => !vis.includes(id));
  const unidAnt = dAnt.unidade || "";
  const unidSel = UNIDADES.some(([u]) => u === unidAnt) ? unidAnt : (unidAnt ? "outra" : "kgf");
  const ladoPadrao = dAnt.acometido || crec?.formulario?.lado || x.acometido || "";
  const volta = crec ? [`#/clinica/${crec.id}?aba=fisicos`, crec.nome] : [`#/avaliar?p=${x.id}`, "Escolher outro teste"];
  const linha = id => {
    const M = K.movForca(id), v = K.valoresForca(dAnt, M) || {};
    const inp = l => `<input type="number" inputmode="decimal" step="0.1" min="0" id="f_${esc(id)}_${l}" value="${fin(v[l]) ? v[l] : ""}" aria-label="${esc(M.nome)}, lado ${l === "D" ? "direito" : "esquerdo"}">`;
    return `<tr data-mov="${esc(id)}"><th scope="row">${esc(M.nome)}${M.como ? `<details><summary>Como medir</summary><p>${esc(M.como)}</p></details>` : ""}</th><td data-l="Direito">${inp("D")}</td><td data-l="Esquerdo">${inp("E")}</td><td class="fonte" data-fonte="${esc(id)}"></td></tr>`;
  };
  el.innerHTML = `${abre({ titulo: "Força", sub: `${esc(x.nome)}${cond ? ` · ${esc(cond.nome)}` : ""} · dinamômetro ou isocinético`, volta })}
  <section class="band"><div class="miolo"><div class="grade2" style="align-items:start;gap:16px 32px">
    <form id="f" novalidate>
      <div class="card pdf-card"><h3>PDF do aplicativo</h3><p class="meta">Envie o relatório em PDF do aplicativo do dinamômetro: o app procura os valores de cada lado e preenche a tabela para você conferir. O PDF fica guardado com a avaliação.</p>
        <div class="campo"><label for="pdf">Arquivo PDF</label><input id="pdf" type="file" accept="application/pdf,.pdf"></div>
        <div id="pdf-status" aria-live="polite"></div>
        ${(antigo?.anexos || []).length ? `<p class="nota">Anexado: ${antigo.anexos.map(a => `<a href="#" data-anexo="${esc(a.id)}">${esc(a.nome || "relatório.pdf")}</a>`).join(", ")}</p>` : ""}
      </div>
      <h3>Valores <small>pico de força de cada lado</small></h3>
      <div class="rolar"><table class="compacta tabela-forca"><thead><tr><th>Movimento</th><th>Direito</th><th>Esquerdo</th><th><span class="sr">Origem</span></th></tr></thead><tbody id="linhas">${vis.map(linha).join("")}</tbody></table></div>
      ${extras.length ? `<details id="mais"><summary>Outros movimentos (${extras.length})</summary><div class="rolar"><table class="compacta tabela-forca"><tbody id="linhas-extra">${extras.map(linha).join("")}</tbody></table></div></details>` : ""}
      <div class="grade2">
        <div class="campo"><label for="unidade">Unidade</label><select id="unidade">${UNIDADES.map(([u, n]) => `<option value="${u}" ${unidSel === u ? "selected" : ""}>${n}</option>`).join("")}<option value="outra" ${unidSel === "outra" ? "selected" : ""}>Outra</option></select></div>
        <div class="campo" id="outra-c" ${unidSel === "outra" ? "" : "hidden"}><label for="outra">Qual unidade</label><input id="outra" value="${esc(unidSel === "outra" ? unidAnt : "")}" autocomplete="off" placeholder="Ex.: Nm a 60°/s"></div>
        <div class="campo"><label for="aparelho">Aparelho ou aplicativo</label><input id="aparelho" value="${esc(dAnt.aparelho || "")}" autocomplete="off" placeholder="Ex.: dinamômetro manual"><small>Use o mesmo aparelho e a mesma unidade nas reavaliações.</small></div>
        <div class="campo"><label for="acometido">Lado acometido</label><select id="acometido">${opLado(ladoPadrao)}</select></div>
        <div class="campo"><label for="data">Data da avaliação</label><input id="data" type="date" value="${esc(antigo?.data || crec?.data || hoje())}"></div>
      </div>
      <div class="botoes"><button class="prim" type="submit">Calcular e guardar</button><a class="botao" href="${esc(volta[0])}">Cancelar</a></div>
      <div id="erro"></div>
    </form>
    <div><h2>Como entra no laudo</h2><ul class="lista"><li>Simetria (LSI): força do lado acometido dividida pela do outro lado; a meta para o retorno é 90% ou mais.</li>
      <li>Ombro: razão rotação externa:interna (66% a 75% em atletas overhead).</li><li>Com a massa no cadastro, a força em kgf, N ou lbf também sai em N/kg.</li></ul>
      <p class="nota">Leitura do PDF: só PDFs com texto (os gerados pelo aplicativo). Foto ou PDF escaneado não tem texto: digite os valores. Confira sempre os valores preenchidos com o PDF.</p></div>
  </div></div></section>`;
  const f = $("#f", el);
  $("#unidade", el).onchange = e => { $("#outra-c", el).hidden = e.target.value !== "outra"; };
  for (const a of $$("[data-anexo]", el)) a.onclick = async ev => {
    ev.preventDefault();
    const u = await db.urlArquivo(a.dataset.anexo).catch(() => null);
    if (!u) { avisar("O PDF não está neste aparelho nem na nuvem.", "erro"); return; }
    if (!window.open(u, "_blank")) location.href = u;
  };
  // quem digitou por cima do valor do PDF: tira a marca
  f.addEventListener("input", ev => {
    const i = ev.target.closest("input[id^=f_]");
    if (!i) return;
    i.classList.remove("do-pdf", "do-pdf-baixa");
  });

  let pdf = null;
  $("#pdf", el).onchange = async e => {
    const file = e.target.files?.[0];
    const st = $("#pdf-status", el);
    if (!file) return;
    if (file.size > 25e6) { st.innerHTML = `<div class="erro-caixa">PDF grande demais (mais de 25 MB).</div>`; e.target.value = ""; return; }
    pdf = file;
    st.innerHTML = `<p class="nota">Lendo o PDF…</p>`;
    try {
      const { lerPDF, acharForca } = await import("../pdf_forca.js");
      const lido = await lerPDF(file);
      if (!lido.linhas.length) {
        st.innerHTML = `<div class="info-caixa">Este PDF não tem texto (deve ser uma foto ou um escaneado). Digite os valores na tabela: o PDF fica anexado à avaliação.</div>`;
        return;
      }
      const res = acharForca(lido, todos, todos);
      const ids = Object.keys(res.achados);
      for (const id of ids) {
        const a = res.achados[id];
        if (extras.includes(id) && $("#mais", el)) {   // movimento que estava escondido: vai para a tabela principal
          const tr = $(`#linhas-extra tr[data-mov="${CSS.escape(id)}"]`, el);
          if (tr) $("#linhas", el).append(tr);
        }
        for (const l of ["D", "E"]) {
          const inp = $(`#f_${CSS.escape(id)}_${l}`, el);
          if (!inp || !fin(a[l])) continue;
          inp.value = String(a[l]);
          inp.classList.add("do-pdf");
          inp.classList.toggle("do-pdf-baixa", a.certeza[l] === "baixa");
        }
        const fc = $(`[data-fonte="${CSS.escape(id)}"]`, el);
        if (fc) fc.innerHTML = `<span class="chip ${a.certeza.D === "baixa" || a.certeza.E === "baixa" ? "st-atencao" : "st-ok"}">PDF</span>`;
      }
      if ($("#mais", el) && !$("#linhas-extra tr", el)) $("#mais", el).remove();
      if (res.unidade) {
        const sel = $("#unidade", el);
        if (UNIDADES.some(([u]) => u === res.unidade)) { sel.value = res.unidade; $("#outra-c", el).hidden = true; }
      }
      const baixa = ids.filter(id => ["D", "E"].some(l => res.achados[id].certeza[l] === "baixa"));
      const nomes = ids.map(id => K.movForca(id).nome.toLowerCase());
      st.innerHTML = ids.length
        ? `<div class="info-caixa"><b>Achei ${ids.length === 1 ? "1 movimento" : `${ids.length} movimentos`}:</b> ${esc(nomes.join(", "))}${res.unidade ? ` (em ${esc(res.unidade)})` : ""}. Confira com o PDF antes de guardar.${baixa.length ? `<br><b>Atenção:</b> em ${esc(baixa.map(id => K.movForca(id).nome.toLowerCase()).join(", "))}, o PDF não diz qual valor é de cada lado: o primeiro foi para o direito. Confira.` : ""}</div>
           <details><summary>Texto lido do PDF</summary><pre class="nota pdf-texto">${esc(lido.linhas.slice(0, 120).map(l => l.texto).join("\n"))}</pre></details>`
        : `<div class="info-caixa">Não achei valores de força que eu reconheça neste PDF. Digite os valores na tabela: o PDF fica anexado à avaliação.</div>
           <details><summary>Texto lido do PDF</summary><pre class="nota pdf-texto">${esc(lido.linhas.slice(0, 120).map(l => l.texto).join("\n"))}</pre></details>`;
    } catch (err) {
      console.error(err);
      st.innerHTML = `<div class="erro-caixa">Não consegui ler este PDF (${esc(err.message || err)}). Digite os valores: o PDF fica anexado à avaliação.</div>`;
    }
  };

  f.onsubmit = async ev => {
    ev.preventDefault();
    const er = $("#erro", el);
    er.innerHTML = "";
    const unidade = $("#unidade", el).value === "outra" ? $("#outra", el).value.trim() : $("#unidade", el).value;
    const acometido = $("#acometido", el).value || null;
    const dados = { acometido, unidade, aparelho: $("#aparelho", el).value.trim() || null };
    const valores = {};
    for (const id of todos) {
      const M = K.movForca(id), D = num($(`#f_${CSS.escape(id)}_D`, el)?.value), E = num($(`#f_${CSS.escape(id)}_E`, el)?.value);
      if (Number.isNaN(D) || Number.isNaN(E)) { er.innerHTML = `<div class="erro-caixa">${esc(M.nome)}: há um valor que não é número. Use vírgula ou ponto para decimais.</div>`; return; }
      if ((fin(D) && D < 0) || (fin(E) && E < 0)) { er.innerHTML = `<div class="erro-caixa">${esc(M.nome)}: a força não pode ser negativa.</div>`; return; }
      if (D === null && E === null) continue;
      valores[id] = { D, E };
      const par = limpo({ direita: D, esquerda: E });
      if (M.chave) dados[M.chave] = par;
      else (dados.medidas ||= {})[M.rotulo] = par;
    }
    // medidas livres que não estão na lista do app (de avaliações antigas) continuam
    for (const [rot, val] of Object.entries(dAnt.medidas || {})) if (!todos.some(id => K.movForca(id).rotulo === rot)) (dados.medidas ||= {})[rot] = val;
    const limpos = limparDados(dados);
    let R;
    try { R = calcular("forca", limpos); }
    catch { er.innerHTML = `<div class="erro-caixa">Preencha pelo menos um valor de força.</div>`; return; }
    const data = $("#data", el).value || hoje();
    const anexos = [...(antigo?.anexos || [])];
    try {
      if (pdf) {
        const id = await db.guardarArquivo(new Blob([pdf], { type: "application/pdf" }), "application/pdf");
        anexos.push({ id, nome: pdf.name || "relatório.pdf", tipo: "application/pdf", tamanho: pdf.size });
      }
      const rec = await db.salvarAvaliacao({ ...(antigo || {}), paciente: x.id, data, tipo: "calculo", teste: "forca", nome: R.nome, origem: "forca",
        formulario: { valores, unidade, aparelho: dados.aparelho, acometido }, resultado: { teste: "forca", dados: limpos, ...R, opcoes: { paciente: x.nome, data } }, anexos });
      avisar("Força guardada.");
      if (crec) { await ligar(crec.id, K.chaveLigacao("forca", "forca"), rec.id); location.hash = `#/clinica/${crec.id}?aba=fisicos`; }
      else location.hash = `#/resultado/${rec.id}`;
    } catch (err) { console.error(err); er.innerHTML = `<div class="erro-caixa">Não consegui guardar: ${esc(err.message || err)}</div>`; }
  };
}

// ------------------------------------------------------------------ 6) questionários
export async function questionario(el, p, q) {
  const Qd = Q.questionario(p.cod);
  if (!Qd) throw new Error("questionário não encontrado");
  const x = q.p ? await db.paciente(q.p) : null;
  if (!x) { location.hash = "#/avaliar"; return; }
  const crec = q.c ? await db.avaliacao(q.c) : null;
  const antigo = q.editar ? await db.avaliacao(q.editar) : null;
  if (q.editar && !(antigo?.tipo === "questionario" && antigo.teste === p.cod)) throw new Error("questionário não encontrado");
  const recs = await db.avaliacoes(x.id);
  const anteriores = recs.filter(r => r.tipo === "questionario" && r.teste === p.cod && r.id !== antigo?.id && fin(r.resultado?.total)).sort(ordemData);
  const modo = Q.modoDe(Qd);
  const ent0 = antigo?.formulario || {};
  const ultimo = anteriores.filter(r => !antigo || r.data < antigo.data || (r.data === antigo.data && r.criado < antigo.criado)).at(-1) || null;
  const volta = crec ? [`#/clinica/${crec.id}?aba=questionarios`, crec.nome] : [`#/paciente/${x.id}`, x.nome];
  const esc10 = Qd.escala || { min: 0, max: 10 };
  const escalaHTML = (nome, rot, val, E = esc10) => `<div class="escala" role="radiogroup" aria-label="${esc(rot)}">${Array.from({ length: E.max - E.min + 1 }, (_, k) => E.min + k).map(v => `<button type="button" role="radio" data-esc="${esc(nome)}" data-v="${v}" aria-checked="${val === v}">${v}</button>`).join("")}</div>
    ${E.rot_min || E.rot_max ? `<div class="escala-rot"><small>${esc(E.rot_min || "")}</small><small>${esc(E.rot_max || "")}</small></div>` : ""}`;
  let corpo = "";
  if (modo === "escore") {
    const defs = Qd.escores || [];
    corpo = `${Qd.ajuda_escore ? `<p class="info-caixa">${esc(Qd.ajuda_escore)}</p>` : ""}<div class="grade2">${defs.map(d => `<div class="campo"><label for="e_${esc(d.id)}">${esc(d.nome)} <small>(${d.min} a ${d.max}${d.unid === "%" ? "%" : (d.unid ? ` ${esc(d.unid)}` : "")})</small></label><input id="e_${esc(d.id)}" type="number" inputmode="decimal" step="any" min="${d.min}" max="${d.max}" value="${fin(ent0.escores?.[d.id]) ? ent0.escores[d.id] : ""}"></div>`).join("")}</div>`;
  } else if (modo === "itens") {
    const its = Q.itensDe(Qd);
    corpo = `${Qd.instrucao ? `<p class="lead-q">${esc(Qd.instrucao)}</p>` : ""}${its.map(it => `<fieldset class="q-item"><legend>${esc(it.texto)}</legend>${escalaHTML(`r${it.i}`, it.texto, ent0.respostas?.[it.i] ?? null, it.escala || esc10)}</fieldset>`).join("")}`;
  } else {
    const n = Qd.max_itens || 5;
    const base = ent0.atividades || (ultimo?.formulario?.atividades || []).map(a => ({ nome: a.nome, nota: null }));
    corpo = `${Qd.instrucao ? `<p class="lead-q">${esc(Qd.instrucao)}</p>` : ""}${!ent0.atividades && base.length ? `<p class="nota">As atividades da última aplicação (${dataBR(ultimo.data)}) já estão escritas: repita as mesmas para comparar.</p>` : ""}
      ${Array.from({ length: n }, (_, k) => `<fieldset class="q-item"><legend>Atividade ${k + 1}</legend><div class="campo"><label for="at_${k}" class="sr">Atividade ${k + 1}</label><input id="at_${k}" value="${esc(base[k]?.nome || "")}" autocomplete="off" placeholder="${k === 0 ? "Ex.: pentear o cabelo" : ""}"></div>${escalaHTML(`a${k}`, `Atividade ${k + 1}`, base[k]?.nota ?? null)}</fieldset>`).join("")}`;
  }
  el.innerHTML = `${abre({ titulo: Qd.nome, sub: `${esc(x.nome)}${Qd.nome_longo ? ` · ${esc(Qd.nome_longo)}` : ""}`, volta })}
  <section class="band"><div class="miolo"><div class="grade2" style="align-items:start;gap:16px 32px">
    <form id="f" novalidate>
      ${Qd.versao ? `<p class="nota">${esc(Qd.versao)}</p>` : ""}
      ${corpo}
      <div class="campo" style="max-width:260px"><label for="data">Data</label><input id="data" type="date" value="${esc(antigo?.data || crec?.data || hoje())}"></div>
      <div class="botoes"><button class="prim" type="submit">Guardar</button><a class="botao" href="${esc(volta[0])}">Cancelar</a></div>
      <div id="erro"></div>
    </form>
    <div><div id="res" class="q-res" aria-live="polite"></div>
      ${ultimo ? `<p class="nota">Última aplicação: ${esc(ultimo.resultado.texto)} em ${dataBR(ultimo.data)}.</p>` : ""}
      <details><summary>Como ler</summary>${Qd.faixas?.length ? `<ul class="lista">${Qd.faixas.map(fx => `<li>até ${String(fx.ate).replace(".", ",")}: ${esc(fx.rot)}</li>`).join("")}</ul>` : ""}${Qd.faixas_nota ? `<p class="nota">${esc(Qd.faixas_nota)}</p>` : ""}${Qd.mcid_texto ? `<p class="nota">Mudança importante: ${esc(Qd.mcid_texto)}.</p>` : ""}
        ${(Qd.refs || []).length ? `<ol class="refs">${Qd.refs.map(r => `<li>${esc(r)}</li>`).join("")}</ol>` : ""}</details></div>
  </div></div></section>`;
  const f = $("#f", el);
  const escolhas = {};
  for (const b of $$("[data-esc][aria-checked=true]", el)) escolhas[b.dataset.esc] = Number(b.dataset.v);
  const ler = () => {
    if (modo === "escore") {
      const E = {};
      for (const d of Qd.escores || []) { const v = num($(`#e_${CSS.escape(d.id)}`, el).value); if (v !== null) E[d.id] = v; }
      return { escores: E };
    }
    if (modo === "itens") {
      const R = {};
      for (const it of Q.itensDe(Qd)) if (fin(escolhas[`r${it.i}`])) R[it.i] = escolhas[`r${it.i}`];
      return { respostas: R };
    }
    return { atividades: Array.from({ length: Qd.max_itens || 5 }, (_, k) => ({ nome: $(`#at_${k}`, el).value.trim(), nota: fin(escolhas[`a${k}`]) ? escolhas[`a${k}`] : null })).filter(a => a.nome || fin(a.nota)) };
  };
  const mostrar = () => {
    const ent = ler();
    if (Object.values(ent.escores || {}).some(Number.isNaN)) { $("#res", el).innerHTML = `<div class="erro-caixa">Há um valor que não é número.</div>`; return null; }
    const R = Q.pontuar(Qd, ent);
    const mud = ultimo && fin(R.total) ? Q.mudanca(Qd, ultimo.resultado.total, R.total) : null;
    $("#res", el).innerHTML = `<div class="decisao st-${esc(R.faixa?.st || "info")}"><b>${esc(R.texto)}</b>${R.faixa ? `<p>${esc(R.faixa.rot)}</p>` : `<p>${modo === "itens" && R.faltam ? `Faltam ${R.faltam === 1 ? "1 resposta" : `${R.faltam} respostas`}.` : "Preencha para calcular."}</p>`}
      ${R.sub.length > 1 ? `<p class="nota">${esc(R.sub.map(s => `${s.nome}: ${String(s.valor).replace(".", ",")}${s.unid === "%" ? "%" : ""}`).join(" · "))}</p>` : ""}
      ${mud ? `<p class="nota">${esc(mud.texto)} desde ${dataBR(ultimo.data)}.</p>` : ""}</div>${R.aviso ? `<div class="erro-caixa">${esc(R.aviso)}</div>` : ""}`;
    return { ent, R };
  };
  f.addEventListener("click", ev => {
    const b = ev.target.closest("[data-esc]");
    if (!b) return;
    const k = b.dataset.esc, v = Number(b.dataset.v), novo = escolhas[k] === v ? null : v;
    if (novo === null) delete escolhas[k]; else escolhas[k] = novo;
    for (const o of $$(`[data-esc="${CSS.escape(k)}"]`, el)) o.setAttribute("aria-checked", String(Number(o.dataset.v) === novo));
    mostrar();
  });
  f.addEventListener("input", mostrar);
  mostrar();
  f.onsubmit = async ev => {
    ev.preventDefault();
    const er = $("#erro", el);
    er.innerHTML = "";
    const r = mostrar();
    if (!r) return;
    if (r.R.total === null) { er.innerHTML = `<div class="erro-caixa">${modo === "livre" ? "Escreva pelo menos uma atividade e a nota dela." : (modo === "itens" ? "Responda os itens para calcular o escore." : "Digite o escore do formulário.")}</div>`; return; }
    if (r.R.aviso && /fora da faixa/.test(r.R.aviso)) { er.innerHTML = `<div class="erro-caixa">${esc(r.R.aviso)}</div>`; return; }
    if (modo === "livre" && r.ent.atividades.some(a => a.nome && !fin(a.nota))) { er.innerHTML = `<div class="erro-caixa">Dê a nota de 0 a 10 de cada atividade escrita (ou apague a atividade).</div>`; return; }
    const data = $("#data", el).value || hoje();
    const rec = await db.salvarAvaliacao({ ...(antigo || {}), paciente: x.id, data, tipo: "questionario", teste: p.cod, nome: Qd.nome, origem: "questionario",
      formulario: r.ent, resultado: Q.resultadoQuestionario(p.cod, r.ent) });
    avisar(`${Qd.sigla || Qd.nome}: ${rec.resultado.texto}.`);
    if (crec) { await ligar(crec.id, K.chaveLigacao("questionario", p.cod), rec.id); location.hash = `#/clinica/${crec.id}?aba=questionarios`; }
    else location.hash = `#/paciente/${x.id}`;
  };
}
