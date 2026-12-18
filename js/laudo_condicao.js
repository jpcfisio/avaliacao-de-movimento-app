// Laudo da avaliação por condição: síntese, recomendações integradas, testes clínicos e clusters, testes
// funcionais, amplitude, força e questionários, com o que falta e as referências. Usado na aba Laudo da
// condição, no documento para imprimir e no laudo da sessão. Todo texto vindo do banco é escapado.
import { esc, dataBR } from "./util.js";
import { ROTULO_REC, rotuloCluster } from "./motor/condicoes.js";
import { CALCULO, video } from "./catalogo.js";
import { ficha } from "./motor/conteudo.js";

const ROT_ST = { ok: "ok", atencao: "atenção", alterado: "alterado", info: "—", sem_dado: "sem dado" };
export const chip = (st, txt = null) => `<span class="chip st-${esc(st || "info")}">${esc(txt ?? ROT_ST[st] ?? st)}</span>`;
const fin = v => typeof v === "number" && Number.isFinite(v);
export const n1 = (v, casas = 1) => (fin(v) ? String(Math.round(v * 10 ** casas) / 10 ** casas).replace(".", ",") : "—");
// no celular, cada linha vira um bloco com o nome da coluna antes de cada valor (padrão .stack do app)
const semTags = c => String(c).replace(/<[^>]*>/g, "").trim();
const rotular = (linha, cab) => { let i = 0; return linha.replace(/<td\b/g, () => `<td data-l="${esc(semTags(cab[i++] ?? ""))}"`); };
const tabela = (cab, linhas, classe = "") => `<div class="rolar"><table class="stack ${classe}"><thead><tr>${cab.map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>${linhas.map(l => rotular(l, cab)).join("")}</tbody></table></div>`;
const td = (x, st = null) => `<td class="${st && st !== "info" ? `st-${st}` : ""}">${x}</td>`;

// resultado de um teste clínico (alerta: presente/ausente)
export const ROT_TESTE = { pos: "positivo", neg: "negativo", nf: "não feito" };
export const ROT_ALERTA = { pos: "presente", neg: "ausente", nf: "não perguntado" };
export const rotTeste = t => (t.tipo === "alerta" ? ROT_ALERTA : ROT_TESTE)[t.res] || "—";
export const stTeste = t => (t.res === "nf" ? "sem_dado" : (t.res === "pos" ? (t.tipo === "alerta" ? "alterado" : "atencao") : "ok"));
// cluster positivo: a condição é provável (atenção); cluster de alerta positivo: alterado
// verde só quando o cluster afasta a condição; o que só confirma e não fechou fica neutro
export const stCluster = c => (c.resultado === "positivo" ? (c.alerta ? "alterado" : "atencao") : (c.resultado === "negativo" && c.afasta ? "ok" : "sem_dado"));
export const precisao = t => [fin(t.sens) ? `sensibilidade ${n1(t.sens, 0)}%` : null, fin(t.esp) ? `especificidade ${n1(t.esp, 0)}%` : null,
  fin(t.lr_pos) ? `RV+ ${n1(t.lr_pos, 2)}` : null, fin(t.lr_neg) ? `RV− ${n1(t.lr_neg, 2)}` : null].filter(Boolean).join(" · ");

export function nomeFuncional(fu) {
  if (fu.tipo === "video") return video(fu.cod)?.nome || ficha(fu.cod)[1]?.nome || fu.cod;
  return CALCULO.find(c => c.chave === fu.cod)?.nome || ficha(fu.cod)[1]?.nome || fu.cod;
}
// "150° (goniômetro, 83%)"
export function valorADM(v) {
  if (!v) return "—";
  return `${n1(v.valor, 0)}° <small>(${esc(v.fonte)}${fin(v.pct) ? `, ${v.pct}%` : ""})</small>`;
}
export function resumoFuncional(fu) {
  if (!fu.rec) return fu.cedo ? `a partir de ${fu.desde} semanas` : "não feito";
  if (fu.tipo === "medida") {
    const ms = (fu.medidas || []).filter(m => m.status && m.status !== "info").slice(0, 3);
    const lista = ms.length ? ms : (fu.medidas || []).slice(0, 2);
    return lista.map(m => `${m.nome}: ${m.texto || `${n1(m.valor)}${m.unid ? ` ${m.unid}` : ""}`}`).join("; ") || "sem medidas";
  }
  return (fu.lados || []).map(l => `${l.lado === "G" ? "" : `${l.lado === "D" ? "direito" : "esquerdo"} `}nota ${l.nota ?? "—"}${l.achados.length ? ` (${l.achados.slice(0, 2).join(", ")})` : ""}`).join("; ") || "sem achados";
}
export const textoForca = (v, u) => (fin(v) ? `${n1(v)}${u ? ` ${u}` : ""}` : "—");
// razão rotação externa:interna de cada lado, com o aviso só no lado fora da faixa
export const textoRazao = R => ["D", "E"].filter(l => fin(R[l])).map(l => `${l === "D" ? "direita" : "esquerda"} ${n1(R[l])}%${R[`st${l}`] && R[`st${l}`] !== "ok" ? ` ${chip(R[`st${l}`])}` : ""}`).join(" · ");

// a síntese em uma caixa: cluster principal, fase, alertas e o que falta
export function sintese(I) {
  const c = I.clinicos.principal, partes = [];
  let st = "info", titulo = "Avaliação em andamento";
  if (I.clinicos.alertas.length) { st = "alterado"; titulo = `${I.clinicos.alertas.length === 1 ? "Há 1 sinal de alerta" : `Há ${I.clinicos.alertas.length} sinais de alerta`}`; }
  else if (c && c.resultado === "positivo") { st = c.alerta ? "alterado" : "atencao"; titulo = `${c.nome}: positivo (${c.pos} de ${c.total})`; }
  else if (c && c.resultado === "negativo") { st = c.afasta ? "ok" : "info"; titulo = `${c.nome}: ${rotuloCluster(c)} (${c.pos} de ${c.total})`; }
  else if (I.fase) titulo = I.fase.nome;
  if (c && c.resultado !== "incompleto") partes.push(c.texto);
  else if (c) partes.push(`${c.nome}: ${c.texto}`);
  for (const x of I.clinicos.clusters) if (x !== c && x.alerta && x.resultado === "positivo") partes.push(`${x.nome}: ${x.texto}`);
  if (I.fase && titulo !== I.fase.nome) partes.push(`Fase: ${I.fase.nome}.`);
  if (I.cond.pos_op && !fin(I.semanas)) partes.push("Informe a data da cirurgia para ver a fase da reabilitação.");
  return { st, titulo, texto: partes.join(" ") };
}

// bloco completo (D: Doc do laudo.js, ou qualquer objeto com add)
export function blocoCondicao(D, I, { titulo = true, refs = true, pendencias = true, resumo = true, recomendacoes = true } = {}) {
  const lado = I.lado ? `lado acometido: ${I.lado === "direita" ? "direito" : "esquerdo"}` : "lado não informado";
  const pos = I.cond.pos_op ? (fin(I.semanas) ? ` · ${I.semanas === 1 ? "1 semana" : `${I.semanas} semanas`} de pós-operatório` : " · data da cirurgia não informada") : "";
  if (titulo) D.add(`<h2 class="teste-tit">${esc(I.cond.nome)} <small>${esc(lado)}${esc(pos)}</small></h2>`);
  const S = sintese(I);
  if (resumo) D.add(`<div class="decisao st-${esc(S.st)}"><b>${esc(S.titulo)}</b>${S.texto ? `<p>${esc(S.texto)}</p>` : ""}${I.fase && S.titulo === I.fase.nome ? `<p>${esc(I.fase.texto)}</p>` : ""}</div>`);

  // recomendações
  if (recomendacoes && I.recomendacoes.length) {
    D.add(`<h3>Recomendações</h3><ol class="recs">${I.recomendacoes.map(r => `<li class="rec-${esc(r.st)}"><span class="rec-tipo">${esc(ROTULO_REC[r.tipo] || r.tipo)}</span> ${esc(r.texto)}</li>`).join("")}</ol>`);
  }

  // testes clínicos e clusters
  const C = I.clinicos;
  if (C.itens.length) {
    D.add(`<h3>${esc(C.titulo)} <small>${C.feitos} de ${C.total}</small></h3>`);
    D.add(tabela(["Teste", "Resultado", C.itens.some(t => t.tipo === "alerta") ? "O que observar" : "Positivo quando"], C.itens.map(t =>
      `<tr><td>${esc(t.nome)}${precisao(t) ? `<br><small>${esc(precisao(t))}</small>` : ""}</td>${td(esc(rotTeste(t)), stTeste(t) === "sem_dado" ? null : stTeste(t))}<td>${esc(t.tipo === "alerta" ? t.como : t.positivo || "")}</td></tr>`), "compacta"));
    if (C.clusters.length) D.add(tabela(["Cluster", "Positivos", "Leitura"], C.clusters.map(c =>
      `<tr><td>${esc(c.nome)}${c.principal ? " <small>(principal)</small>" : ""}</td>${td(`<b>${c.pos} de ${c.total}</b><br><small>${esc(rotuloCluster(c))}${fin(c.pos_teste) && c.resultado === "positivo" ? ` · ${c.pos_teste}% depois dos testes` : ""}</small>`, stCluster(c) === "sem_dado" ? null : stCluster(c))}<td>${esc(c.texto)}</td></tr>`), "compacta"));
  }

  // testes funcionais
  if (I.funcionais.length) {
    D.add(`<h3>Testes funcionais <small>${I.funcionais.filter(x => x.rec).length} de ${I.funcionais.length}</small></h3>`);
    D.add(tabela(["Teste", "Data", "Resultado"], I.funcionais.map(fu =>
      `<tr><td>${esc(nomeFuncional(fu))}<br><small>${fu.tipo === "video" ? "vídeo" : "medida"}</small></td><td>${fu.rec ? dataBR(fu.rec.data) : "—"}</td>${td(esc(resumoFuncional(fu)), fu.rec ? fu.st : null)}</tr>`), "compacta"));
  }

  // amplitude
  if (I.adm.length) {
    D.add(`<h3>Amplitude de movimento <small>${I.adm.filter(a => a.D || a.E).length} de ${I.adm.length}</small></h3>`);
    D.add(tabela(["Movimento", "Direito", "Esquerdo", "Diferença", "Referência"], I.adm.map(a =>
      `<tr><td>${esc(a.nome)}</td>${td(valorADM(a.D), I.L === "D" ? a.st : null)}${td(valorADM(a.E), I.L === "E" ? a.st : null)}<td>${fin(a.deficit) ? `${n1(a.deficit, 0)}° a menos no acometido` : (fin(a.dif) ? `${n1(a.dif, 0)}°` : "—")}</td><td>${fin(a.ref) ? `${a.ref}°` : "—"}</td></tr>`), "compacta"));
    D.add(`<p class="nota">Valor do goniômetro digitado na avaliação; sem ele, o maior valor medido no vídeo (avaliação livre) até 60 dias antes. Entre parênteses, a porcentagem da referência de adultos (AAOS).</p>`);
  }

  // força
  const FO = I.forca;
  if (FO.itens.length) {
    const temRel = FO.itens.some(i => fin(i.rel?.D) || fin(i.rel?.E));
    D.add(`<h3>Força${FO.unidade ? ` <small>${esc(FO.unidade)}</small>` : ""}</h3>`);
    if (!FO.rec) D.add(`<p class="nota">Força ainda não medida${I.cond.etapas?.fisicos?.forca_desde ? ` (a partir de ${I.cond.etapas.fisicos.forca_desde} semanas)` : ""}.</p>`);
    else {
      D.add(tabela(["Movimento", "Direito", "Esquerdo", "Simetria (LSI)", ...(temRel ? ["N/kg (D · E)"] : [])], FO.itens.map(i =>
        `<tr><td>${esc(i.nome)}</td><td>${esc(textoForca(i.D, FO.unidade))}</td><td>${esc(textoForca(i.E, FO.unidade))}</td>${td(fin(i.lsi) ? `<b>${n1(i.lsi)}%</b>` : "—", i.st)}${temRel ? `<td>${n1(i.rel?.D, 2)} · ${n1(i.rel?.E, 2)}</td>` : ""}</tr>`), "compacta"));
      if (FO.razao) D.add(`<p>Razão rotação externa:interna: ${textoRazao(FO.razao)} <small>(referência de 66% a 75% em atletas overhead)</small></p>`);
      D.add(`<p class="nota">Medida de ${dataBR(FO.rec.data)}${FO.rec.resultado?.dados?.aparelho ? ` · ${esc(FO.rec.resultado.dados.aparelho)}` : ""}${FO.anexos.length ? ` · ${FO.anexos.length === 1 ? "PDF do aplicativo anexado" : `${FO.anexos.length} PDFs anexados`}` : ""}. LSI: força do lado acometido dividida pela do outro lado (meta ≥ 90%); sem lado acometido, o menor sobre o maior.</p>`);
    }
  }

  // questionários
  if (I.questionarios.length) {
    D.add(`<h3>Questionários <small>${I.questionarios.filter(q => q.res).length} de ${I.questionarios.length}</small></h3>`);
    D.add(tabela(["Questionário", "Resultado", "Leitura", "Mudança"], I.questionarios.map(q =>
      `<tr><td>${esc(q.q.nome)}${q.q.sigla && q.q.sigla !== q.q.nome ? ` <small>(${esc(q.q.sigla)})</small>` : ""}</td>${q.res ? `<td><b>${esc(q.res.texto)}</b><br><small>${dataBR(q.rec.data)}${(q.res.sub || []).length > 1 ? ` · ${esc(q.res.sub.filter(s => s.id !== "total").map(s => `${s.nome} ${n1(s.valor, 0)}${s.unid === "%" ? "%" : ""}`).join(" · "))}` : ""}</small></td>${td(esc(q.res.faixa?.rot || "—"), q.res.faixa?.st)}<td>${q.anterior?.mudanca ? `${esc(q.anterior.mudanca.texto)}<br><small>desde ${dataBR(q.anterior.rec.data)}</small>` : "—"}</td>` : `<td colspan="3">não aplicado</td>`}</tr>`), "compacta"));
    const notas = I.questionarios.filter(q => q.res && q.q.faixas_nota).map(q => `${q.q.sigla || q.q.nome}: ${q.q.faixas_nota}`);
    if (notas.length) D.add(`<p class="nota">${esc(notas.join(" "))}</p>`);
  }

  if (pendencias && I.pendencias.length) D.add(`<h3>O que falta</h3><ul class="lista">${I.pendencias.map(p => `<li>${esc(p.charAt(0).toUpperCase() + p.slice(1))}</li>`).join("")}</ul>`);
  if (refs && I.referencias.length) D.add(`<h3>Referências</h3><ol class="refs">${I.referencias.map(r => `<li>${esc(r)}</li>`).join("")}</ol>`);
}

// questionários respondidos sem avaliação por condição (laudo da sessão)
export function blocoQuestionarios(D, recs) {
  if (!recs.length) return;
  D.add(`<h2 class="teste-tit">Questionários</h2>`);
  D.add(tabela(["Questionário", "Resultado", "Leitura"], recs.map(r => {
    const d = r.resultado || {};
    return `<tr><td>${esc(d.nome || r.nome)}</td><td><b>${esc(d.texto || "—")}</b>${(d.sub || []).length > 1 ? `<br><small>${esc(d.sub.filter(s => s.id !== "total").map(s => `${s.nome} ${n1(s.valor, 0)}${s.unid === "%" ? "%" : ""}`).join(" · "))}</small>` : ""}</td>${td(esc(d.faixa?.rot || "—"), d.faixa?.st)}</tr>`;
  }), "compacta"));
}
