// Documentos para imprimir ou salvar em PDF (laudo, devolutiva, caso clínico, bateria, evolução, aula)
// e a tela de ajustes (dados do profissional, backup e restauração).
import { esc, $, $$, avisar, dataBR, baixar, hoje, plural } from "../util.js";
import * as db from "../db.js";
import { abre, imagens } from "./comum.js";
import { secaoConta } from "./conta.js";
import * as L from "../laudo.js";
import * as C from "../motor/conteudo.js";
import { PROTOCOLOS } from "../motor/analisar.js";
import { integrar } from "../motor/condicoes.js";
import { blocoCondicao } from "../laudo_condicao.js";

function barra(volta, extra = "") {
  return `<div class="barra-doc so-tela"><a class="botao" href="${esc(volta[0])}">← ${esc(volta[1])}</a><button class="prim" id="imprimir">Imprimir ou salvar PDF</button>${extra}</div>`;
}
function ligarImprimir(el) {
  const b = $("#imprimir", el);
  if (b) b.onclick = () => { try { window.print(); } catch { avisar("A impressão não está disponível aqui. Abra o app no navegador.", "erro"); } };
}
async function sessao(pid, data) {
  const x = await db.paciente(pid);
  if (!x) throw new Error("paciente não encontrado");
  const todos = await db.avaliacoes(pid);
  const recs = todos.filter(r => r.data === data);
  return { x, recs, todos, aj: await db.ajustes(), imgs: await imagens(recs) };
}
function vazioSessao(el, x) {
  el.innerHTML = `<section class="band"><div class="miolo"><div class="vazio"><p><b>Nenhuma avaliação nesta data.</b></p><a class="botao" href="#/paciente/${esc(x.id)}">Voltar ao paciente</a></div></div></section>`;
}

export async function laudo(el, p) {
  const { x, recs, todos, aj, imgs } = await sessao(p.pid, p.data);
  if (!recs.length) return vazioSessao(el, x);
  el.innerHTML = `<section class="band">${barra([`#/paciente/${x.id}`, x.nome], `<a class="botao" href="#/devolutiva/${esc(x.id)}/${esc(p.data)}?publico=paciente">Devolutiva</a>`)}<article class="doc" id="doc"></article></section>`;
  const D = new L.Doc();
  L.laudo(D, { paciente: x, recs, aj, data: p.data, imgs, todos });
  D.montar($("#doc", el));
  ligarImprimir(el);
  if (!aj.profissional) $("#doc", el).insertAdjacentHTML("beforebegin", `<p class="info-caixa so-tela doc-aviso">Para assinar o laudo, preencha seu nome e registro em <a href="#/ajustes">Ajustes</a>.</p>`);
}

export async function devolutiva(el, p, q) {
  const { x, recs, aj, imgs } = await sessao(p.pid, p.data);
  if (!recs.length) return vazioSessao(el, x);
  const pub = ["paciente", "atleta", "treinador"].includes(q.publico) ? q.publico : "paciente";
  const seg = `<div class="seg" role="group" aria-label="Para quem">${[["paciente", "Paciente"], ["atleta", "Atleta"], ["treinador", "Treinador"]].map(([k, n]) => `<button type="button" data-pub="${k}" aria-pressed="${k === pub}">${n}</button>`).join("")}</div>`;
  el.innerHTML = `<section class="band">${barra([`#/paciente/${x.id}`, x.nome], seg)}<article class="doc" id="doc"></article></section>`;
  const D = new L.Doc();
  L.devolutiva(D, { paciente: x, recs, aj, data: p.data, imgs, publico: pub });
  D.montar($("#doc", el));
  for (const b of $$("[data-pub]", el)) b.onclick = () => { location.hash = `#/devolutiva/${x.id}/${p.data}?publico=${b.dataset.pub}`; };
  ligarImprimir(el);
}

export async function caso(el, p) {
  const { x, recs, todos, aj } = await sessao(p.pid, p.data);
  if (!recs.length) return vazioSessao(el, x);
  el.innerHTML = `<section class="band">${barra([`#/paciente/${x.id}`, x.nome])}<article class="doc" id="doc"></article></section>`;
  const D = new L.Doc();
  L.caso(D, { paciente: x, recs, aj, data: p.data, todos });
  D.montar($("#doc", el));
  ligarImprimir(el);
}

// laudo da avaliação por condição (para imprimir ou salvar em PDF)
export async function laudoCondicao(el, p) {
  const rec = await db.avaliacao(p.id);
  if (!rec || rec.tipo !== "condicao") throw new Error("avaliação não encontrada");
  const x = await db.paciente(rec.paciente);
  if (!x) throw new Error("paciente não encontrado");
  const recs = await db.avaliacoes(x.id), aj = await db.ajustes();
  const I = integrar({ rec, recs, paciente: x });
  el.innerHTML = `<section class="band">${barra([`#/clinica/${rec.id}?aba=laudo`, "Voltar à avaliação"], `<a class="botao" href="#/laudo/${esc(x.id)}/${esc(rec.data)}">Laudo da sessão</a>`)}<article class="doc" id="doc"></article></section>`;
  const D = new L.Doc();
  L.cabecalho(D, "Laudo da avaliação por condição", L.linhaPaciente(x, rec.data, aj), aj.metodo || "Avaliação de movimento");
  if (x.queixa) D.add(`<p>Queixa / objetivo: ${esc(x.queixa)}</p>`);
  D.add(`<section class="doc-sec">`);
  blocoCondicao(D, I, { refs: false });
  D.add(`</section><section class="doc-sec"><h2>Observações</h2><ul class="lista nota"><li>${esc(L.NOTA_CONDICAO)}</li><li>Documento de apoio à decisão clínica, gerado automaticamente a partir dos testes e revisado pelo profissional responsável.</li></ul>`);
  L.assinatura(D, aj);
  if (I.referencias.length) D.add(`<h2>Referências</h2><ol class="refs">${I.referencias.map(r => `<li>${esc(r)}</li>`).join("")}</ol>`);
  D.add(`</section>`);
  D.montar($("#doc", el));
  ligarImprimir(el);
  if (!aj.profissional) $("#doc", el).insertAdjacentHTML("beforebegin", `<p class="info-caixa so-tela doc-aviso">Para assinar o laudo, preencha seu nome e registro em <a href="#/ajustes">Ajustes</a>.</p>`);
}

export async function relatorioBateria(el, p) {
  const rec = await db.avaliacao(p.id);
  if (!rec || rec.tipo !== "bateria") throw new Error("bateria não encontrada");
  const x = await db.paciente(rec.paciente);
  const todos = await db.avaliacoes(rec.paciente);
  const base = todos.filter(r => (rec.base || []).includes(r.id));
  el.innerHTML = `<section class="band">${barra([`#/paciente/${x.id}`, x.nome])}<article class="doc" id="doc"></article></section>`;
  const D = new L.Doc();
  L.relatorioBateria(D, { paciente: x, rec, recsBase: base, aj: await db.ajustes() });
  D.montar($("#doc", el));
  ligarImprimir(el);
}

export async function evolucao(el, p) {
  const x = await db.paciente(p.pid);
  if (!x) throw new Error("paciente não encontrado");
  const recs = await db.avaliacoes(p.pid);
  const aj = await db.ajustes();
  el.innerHTML = `<section class="band">${barra([`#/paciente/${x.id}`, x.nome])}<article class="doc" id="doc"></article></section>`;
  const D = new L.Doc();
  const datas = [...new Set(recs.map(r => r.data))].sort();
  L.cabecalho(D, "Evolução", `${esc(x.nome)} · ${datas.length === 1 ? "1 sessão" : `${datas.length} sessões`}${datas.length ? ` · ${dataBR(datas[0])} a ${dataBR(datas[datas.length - 1])}` : ""}`, aj.metodo || "Avaliação de movimento");
  L.blocoEvolucao(D, recs);
  D.add(`<p class="nota">Cada gráfico mostra o valor médio de cada sessão por lado (direita em azul, esquerda em laranja). A linha tracejada é o limite do ok ou a meta. Mudanças menores que a mudança mínima detectável podem ser erro de medida.</p>`);
  D.montar($("#doc", el));
  ligarImprimir(el);
}

// ------------------------------------------------------------------ biblioteca
export async function biblioteca(el) {
  const F = C.fichas();
  const video = Object.entries(F).filter(([k]) => PROTOCOLOS[k]), medida = Object.entries(F).filter(([k]) => !PROTOCOLOS[k]);
  const card = ([k, fi]) => `<a class="card" href="#/biblioteca/${esc(k)}"><h3>${esc(fi.nome)}</h3><p class="meta">${esc(fi.simples || "")}</p><p>${esc(fi.objetivo || "")}</p><div class="rod">${(fi.indicacoes || []).slice(0, 2).map(i => `<span class="etq">${esc(i)}</span>`).join("")}</div></a>`;
  el.innerHTML = `${abre({ titulo: "Biblioteca dos testes", sub: "Aula de cada teste para alunos e fisioterapeutas: como filmar, execução, biomecânica, critérios, achados, armadilhas e perguntas de estudo." })}
  <section class="band"><div class="miolo"><h2>Testes por vídeo</h2><div class="cartoes">${video.map(card).join("")}</div>
  <h2>Testes medidos</h2><div class="cartoes">${medida.map(card).join("")}</div></div></section>`;
}
export async function aula(el, p, q) {
  const gab = q.gabarito === "1";
  el.innerHTML = `<section class="band">${barra(["#/biblioteca", "Biblioteca"], `<a class="botao" href="#/biblioteca/${esc(p.cod)}${gab ? "" : "?gabarito=1"}">${gab ? "Esconder respostas" : "Mostrar respostas"}</a>`)}<article class="doc" id="doc"></article></section>`;
  const D = new L.Doc();
  L.aula(D, p.cod, { gabarito: gab });
  D.montar($("#doc", el));
  ligarImprimir(el);
}

// ------------------------------------------------------------------ ajustes
export async function ajustes(el) {
  const aj = await db.ajustes();
  const est = await db.espaco();
  const mb = b => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} GB` : `${(b / 1024 ** 2).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`);
  el.innerHTML = `${abre({ titulo: "Ajustes", sub: "Sua conta, seus dados nos documentos, padrões da análise e cópia de segurança." })}
  <section class="band"><div class="miolo">
    <div id="conta" class="painel aj-conta"></div>
    <div class="grade2" style="align-items:start;gap:16px 40px">
    <form id="f" novalidate>
      <h2>Nos documentos</h2>
      <div class="campo"><label for="profissional">Nome do profissional</label><input id="profissional" autocomplete="name" value="${esc(aj.profissional)}"></div>
      <div class="campo"><label for="registro">Registro profissional</label><input id="registro" value="${esc(aj.registro)}" placeholder="Ex.: CREFITO-0 000000-F"></div>
      <div class="campo"><label for="servico">Clínica ou serviço</label><input id="servico" value="${esc(aj.servico)}"></div>
      <div class="campo"><label for="metodo">Nome do método (faixa dos documentos)</label><input id="metodo" value="${esc(aj.metodo)}"></div>
      <h2>Análise</h2>
      <div class="campo"><label for="precisao">Modelo para vídeos enviados</label><select id="precisao"><option value="normal" ${aj.precisao !== "rapida" ? "selected" : ""}>Completo (mais preciso)</option><option value="rapida" ${aj.precisao === "rapida" ? "selected" : ""}>Leve (mais rápido)</option></select></div>
      <label class="check"><input type="checkbox" id="desfocar" ${aj.desfocar ? "checked" : ""}><span>Desfocar o rosto nas imagens dos documentos e no vídeo anotado</span></label>
      <div class="botoes"><button class="prim" type="submit">Salvar ajustes</button></div>
    </form>
    <div>
      <h2>Cópia de segurança</h2>
      <p>Os dados ficam neste aparelho e na nuvem da sua conta. O backup em arquivo é uma cópia extra, que você guarda onde quiser.</p>
      ${est?.usage ? `<p class="nota">Em uso: ${mb(est.usage)}${est.quota ? ` de ${mb(est.quota)} disponíveis` : ""}.</p>` : ""}
      <div class="botoes"><button id="exp">Baixar backup (sem vídeos)</button><button id="expv">Baixar backup com vídeos</button></div>
      <div class="campo" style="margin-top:14px"><label for="imp">Restaurar de um backup (.json)</label><input id="imp" type="file" accept="application/json,.json"></div>
      <p class="lgpd">O backup contém dados de saúde. Guarde em local protegido e não envie por canais abertos.</p>
      <h2>Sobre</h2>
      <p class="nota">Rastreamento de pose: MediaPipe Pose Landmarker (Google, licença Apache 2.0), rodando no próprio navegador. Fonte: Archivo (SIL Open Font License). As medidas por vídeo são 2D e estimadas; apoiam a avaliação clínica e não substituem o exame físico. Este app não é um dispositivo médico certificado.</p>
      <h2>Apagar tudo</h2>
      <p class="nota">Apaga os pacientes e as avaliações desta conta em todos os aparelhos e na nuvem.</p>
      <button class="perigo" id="apagar">Apagar todos os pacientes e avaliações</button>
    </div>
  </div></div></section>`;
  $("#f", el).onsubmit = async ev => {
    ev.preventDefault();
    const g = id => $(`#${id}`, el).value.trim();
    await db.salvarAjustes({ profissional: g("profissional"), registro: g("registro"), servico: g("servico"), metodo: g("metodo") || "Avaliação de movimento",
      precisao: g("precisao"), desfocar: $("#desfocar", el).checked });
    avisar("Ajustes salvos.");
  };
  const exportar = async videos => {
    avisar("Preparando o backup…");
    const b = await db.exportar({ videos });
    await baixar(b, `avaliacao-de-movimento-backup-${hoje()}${videos ? "-com-videos" : ""}.json`);
  };
  $("#exp", el).onclick = () => exportar(false);
  $("#expv", el).onclick = () => exportar(true);
  $("#imp", el).onchange = async e => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!confirm("Restaurar este backup? Pacientes e avaliações com o mesmo código serão substituídos.")) { e.target.value = ""; return; }
    try { const r = await db.importar(f); avisar(`Restaurado: ${plural(r.pacientes, "paciente", "pacientes")} e ${plural(r.avaliacoes, "avaliação", "avaliações")}.`); }
    catch (err) { avisar(`Não consegui restaurar: ${err.message}`, "erro"); }
    e.target.value = "";
  };
  $("#apagar", el).onclick = async () => {
    if (!confirm("Apagar TODOS os pacientes, avaliações e vídeos da sua conta, neste aparelho, nos outros e na nuvem? Não dá para desfazer.")) return;
    for (const x of await db.pacientes()) await db.apagarPaciente(x.id);
    avisar("Tudo apagado.");
    location.hash = "#/";
  };
  return await secaoConta($("#conta", el));
}
