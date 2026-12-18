// Avaliação livre: sem protocolo e sem critérios, em qualquer posição (em pé, sentado, deitado de costas, de
// bruços ou de lado, quatro apoios). O app reconhece a posição e o movimento feito (articulação, sentido e lado),
// desenha o goniômetro na articulação, mede a amplitude e compara com a referência e com o outro lado. Também
// mostra os ângulos de todas as articulações: câmera ao vivo, análise de um vídeo do celular e o resultado com
// replay, gráficos, tabela, momentos marcados e medidas do goniômetro. Tudo entra no laudo da sessão.
import { esc, $, $$, avisar, f, hoje, dataBR, horaBR, cap, esperar, baixar, nomeArquivo } from "../util.js";
import * as db from "../db.js";
import { abre, resumoRec, ICONE } from "./comum.js";
import { RastreioAoVivo, reamostrar, abrirVideo, buscar } from "../rastreio.js";
import { esqueleto, rotulos, pxTela, capturarQuadro, borrarRosto, goniometro } from "../desenho.js";
import { analisarLivreVideo, analisarMaoVideo, rotulosCor, pontosNoQuadro, quadroNoTempo, tempoDoQuadro, momentoPrincipal, legendaMomento, nomeLivre } from "../analise.js";
import { refTexto as refMao, NOME_MAO } from "../motor/mao.js";
import * as LV from "../motor/livre.js";
import { Doc, tabelaLivre, graficosLivre, seriesDoReplay, blocoGoniometria, blocoComparacoes, avisoApp } from "../laudo.js";
import { Relogio } from "../relogio.js";
import { figuraMovimento, LEGENDA_CAM } from "../figuras.js";

const MAX_S = 120;
const fmt = v => (Number.isFinite(v) ? `${Math.round(v)}°` : "—");
const ORIGEM = { camera: "câmera ao vivo", arquivo: "vídeo enviado", foto: "foto" };
const selectHTML = (id, rot, ops, atual = "", ajuda = "") => `<div class="campo"><label for="${id}">${rot}</label><select id="${id}">${ops.map(([v, n]) => `<option value="${esc(v)}" ${v === atual ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>${ajuda ? `<small>${ajuda}</small>` : ""}</div>`;
const OPS_VISTA = [["", "Detectar sozinho"], ["sagital", "Sagital (de lado)"], ["frontal", "Frontal (de frente ou de costas)"]];
const OPS_POSTURA = [["", "Detectar sozinho"], ...Object.entries(LV.POSTURAS).map(([k, v]) => [k, cap(v.nome)])];
const DICA_GERAL = "Corpo inteiro na imagem, câmera parada e boa luz. De lado (vista sagital) para flexão e extensão; de frente ou de costas (vista frontal) para abdução, adução e inclinações. Com o paciente em decúbito, a câmera fica ao lado da maca, na altura do corpo, com o celular na horizontal.";
// como filmar: a câmera da posição escolhida (catálogo) ou a dica da escolha antiga
const dicaDe = (id, postura = null) => (LV.MOVIMENTO[id] ? LV.posicaoDe(LV.MOVIMENTO[id], postura).camera : LV.ALVO[id]?.dica || DICA_GERAL);
// "O que medir": os movimentos do catálogo em grupos por articulação (e a escolha antiga de uma avaliação já guardada)
function selectAlvoHTML(id, rot, atual = "", ajuda = "") {
  const op = (v, n) => `<option value="${esc(v)}" ${v === atual ? "selected" : ""}>${esc(n)}</option>`;
  const antigo = atual && !LV.MOVIMENTO[atual] && LV.ALVO[atual] ? `<optgroup label="Escolha anterior">${op(atual, LV.ALVO[atual].nome)}</optgroup>` : "";
  return `<div class="campo"><label for="${id}">${rot}</label><select id="${id}">${op("", "Reconhecer sozinho (qualquer movimento)")}${LV.ARTICULACOES.filter(A => A.modelo !== "mao").map(A => `<optgroup label="${esc(A.nome)}">${A.movimentos.map(m => op(m.id, cap(m.frase))).join("")}</optgroup>`).join("")}${antigo}</select>${ajuda ? `<small>${ajuda}</small>` : ""}</div>`;
}
// escolha guiada: os botões das posições (nome e detalhe) e a articulação de uma escolha antiga
const POSICAO_BOTAO = { em_pe: ["Em pé", ""], sentado: ["Posição sentada", ""], decubito_dorsal: ["Decúbito dorsal", "de barriga para cima"], decubito_ventral: ["Decúbito ventral", "de bruços"], decubito_lateral: ["Decúbito lateral", "de lado"], quatro_apoios: ["Quatro apoios", ""] };
const artDoAlvo = id => LV.MOVIMENTO[id]?.art || (LV.ALVO[id] ? LV.ALVO[id].fam.split("_")[0] : "");
const EM_BREVE_MSG = "Chega na próxima atualização.";
// referência do movimento escolhido, na posição (AAOS)
function refMovimento(m, postura) {
  if (m.mao) return refMao(m.id);
  const r = LV.def(LV.FAMILIA[m.fam], m.vista, postura)?.ref;
  if (!r) return "";
  if (!m.sentido) return Number.isFinite(r.pos) ? `${r.pos}° para cada lado (adultos, AAOS)` : "";
  const v = m.sentido > 0 ? r.pos : r.neg;
  if (v === 0) return "0°, a extensão completa (adultos, AAOS)";
  return Number.isFinite(v) ? `0 a ${v}° (adultos, AAOS)` : "";
}
// como medir: a figura (o paciente na tela do celular), a posição, a câmera, o goniômetro, os cuidados e a referência
export function comoMedirHTML(m, postura, { compacto = false } = {}) {
  const pz = LV.posicaoDe(m, postura);
  if (!pz) return "";
  const titulo = `${cap(m.frase)} ${LV.POSTURAS[pz.postura]?.em || ""}`.trim();
  const fig = figuraMovimento(m.id, pz.postura, pz.cam, `Figura: ${titulo}, ${LEGENDA_CAM[pz.cam].toLowerCase()}`);
  const ref = refMovimento(m, pz.postura), g = m.gonio, obs = [pz.nota, m.nota].filter(Boolean);
  return `<div class="como-medir${fig.includes("paisagem") ? " paisagem" : ""}">
    ${fig ? `<figure>${fig}<figcaption>${esc(LEGENDA_CAM[pz.cam])}</figcaption></figure>` : ""}
    <div>${compacto ? "" : `<h3>${esc(titulo)}</h3>`}<dl>
      <dt>Paciente</dt><dd>${esc(pz.paciente)}</dd>
      <dt>Câmera</dt><dd>${esc(pz.camera)}</dd>
      ${compacto ? "" : `<dt>Goniômetro</dt><dd><ul><li><b>Eixo:</b> ${esc(g.eixo)}</li><li><b>Braço fixo:</b> ${esc(g.fixo)}</li><li><b>Braço móvel:</b> ${esc(g.movel)}</li></ul></dd>`}
      ${m.cuidado ? `<dt>Cuidado</dt><dd>${esc(m.cuidado)}</dd>` : ""}
      ${obs.length ? `<dt>Observação</dt><dd>${esc(obs.join(" "))}</dd>` : ""}
      ${ref ? `<dt>Referência</dt><dd>${esc(ref)}</dd>` : ""}
    </dl></div></div>`;
}
// botões em que só um fica marcado, como num grupo de rádio (as setas do teclado mudam a escolha).
// itens: [{v, rot, sub, off}]; off: aviso de quando o botão ainda não funciona
export function chips(raiz, itens, atual, aoEscolher) {
  raiz.innerHTML = itens.map(it => `<button type="button" role="radio" data-v="${esc(it.v)}" aria-checked="${it.v === atual}"${it.off ? ` aria-disabled="true"` : ""}>${esc(it.rot)}${it.sub ? `<small>${esc(it.sub)}</small>` : ""}</button>`).join("");
  const bs = [...raiz.querySelectorAll("button")], ativos = bs.filter(b => !b.hasAttribute("aria-disabled"));
  const tab = () => { const m = ativos.find(b => b.getAttribute("aria-checked") === "true") || ativos[0]; for (const b of bs) b.tabIndex = b === m ? 0 : -1; };
  const marcar = b => { for (const x of bs) x.setAttribute("aria-checked", String(x === b)); tab(); aoEscolher(b.dataset.v); };
  bs.forEach((b, i) => {
    const it = itens[i];
    b.onclick = () => (it.off ? avisar(it.off) : b.getAttribute("aria-checked") !== "true" && marcar(b));
    b.onkeydown = e => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], k = ativos.indexOf(b);
      if (!d || k < 0) return;
      e.preventDefault();
      const n = ativos[(k + d + ativos.length) % ativos.length];
      n.focus();
      marcar(n);
    };
  });
  tab();
}
// nome curto da posição (para o selo e o subtítulo)
const POSTURA_CURTA = { em_pe: "em pé", sentado: "posição sentada", decubito_dorsal: "decúbito dorsal", decubito_ventral: "decúbito ventral", decubito_lateral: "decúbito lateral", quatro_apoios: "quatro apoios" };
const posturaCurta = k => POSTURA_CURTA[k] || "";
// "128° de flexão" (texto) e o mesmo com o número em destaque
const ampTxt = m => { const a = LV.amplitudeMov(m); return a.graus === null ? "—" : `${Math.round(a.graus)}°${a.de ? ` ${a.de}` : ""}`; };
const ampHTML = m => { const a = LV.amplitudeMov(m); return a.graus === null ? "<b>—</b>" : `<b>${Math.round(a.graus)}°</b>${a.de ? ` <small>${esc(a.de)}</small>` : ""}`; };

// ------------------------------------------------------------------ painel de ângulos (ao vivo e replay)
// todas as famílias da vista (e da posição), com a caixa "mostrar no vídeo" e o valor do quadro atual de cada lado
function painelHTML(vista, ids, postura = null) {
  const fams = LV.familiasDa(vista, postura);
  const grupos = LV.GRUPOS.map(([g, nome]) => [nome, fams.filter(F => F.grupo === g)]).filter(([, fs]) => fs.length);
  return `<div class="conjuntos" role="group" aria-label="Mostrar no vídeo">${Object.entries(LV.CONJUNTOS).map(([k, c]) => `<button type="button" class="pequeno" data-conj="${k}">${esc(c.nome)}</button>`).join("")}</div>
    <div class="ang cab" aria-hidden="true"><span></span><span class="nome">Ângulo</span><span class="vals"><span class="lado-d">dir.</span><span class="lado-e">esq.</span></span></div>
    ${grupos.map(([nome, fs]) => `<div><p class="grupo-tit">${esc(nome)}</p><div class="angs">${fs.map(F => {
      const d = LV.def(F, vista, postura);
      return `<label class="ang"><input type="checkbox" data-id="${F.id}" ${ids.includes(F.id) ? "checked" : ""}><span class="nome">${esc(d.nome)} <small>${esc(d.medida)}</small></span><span class="vals" data-vals="${F.id}">${F.lados ? `<span class="lado-d">—</span><span class="lado-e">—</span>` : `<span class="corpo">—</span>`}</span></label>`;
    }).join("")}</div></div>`).join("")}`;
}
function pintarValores(raiz, m) {
  for (const el of raiz.querySelectorAll("[data-vals]")) {
    const v = m?.[el.dataset.vals], sp = el.children;
    if (!v) { for (const s of sp) s.textContent = "—"; continue; }
    if ("G" in v) sp[0].textContent = fmt(v.G);
    else { sp[0].textContent = fmt(v.D); sp[1].textContent = fmt(v.E); }
  }
}
// liga as caixas e os conjuntos; aoMudar(ids) recebe a nova lista
function ligarPainel(raiz, vista, postura, aoMudar) {
  for (const cx of raiz.querySelectorAll("input[data-id]")) cx.onchange = () => {
    const ids = [...raiz.querySelectorAll("input[data-id]:checked")].map(c => c.dataset.id);
    aoMudar(ids);
  };
  for (const b of raiz.querySelectorAll("[data-conj]")) b.onclick = () => {
    const ids = LV.conjunto(b.dataset.conj, vista, postura);
    for (const cx of raiz.querySelectorAll("input[data-id]")) cx.checked = ids.includes(cx.dataset.id);
    aoMudar(ids);
  };
}

// ------------------------------------------------------------------ início da avaliação livre
export async function hub(el, p, q) {
  const ps = await db.pacientes();
  const aj = await db.ajustes();
  // a escolha: articulação, movimento e posição (vem do endereço quando volta da câmera)
  const sel = { art: "", mov: "", pos: "", mao: q.lado === "D" || q.lado === "E" ? q.lado : "" };
  const m0 = LV.MOVIMENTO[q.alvo];
  if (m0) Object.assign(sel, { art: m0.art, mov: m0.id, pos: LV.posicaoDe(m0, q.postura).postura });
  else if (LV.ALVO[q.alvo]) sel.art = artDoAlvo(q.alvo);
  el.innerHTML = `${abre({ titulo: "Avaliação livre", sub: "Escolha a articulação, o movimento e a posição do paciente: o app mostra como posicionar o paciente e a câmera e mede a amplitude, com o goniômetro na articulação e a comparação com a referência e com o outro lado. Ou deixe o app reconhecer sozinho qualquer movimento, em qualquer posição." })}
  <section class="band"><div class="miolo">
    <div class="grade2">
      <div class="campo"><label for="pac">Paciente</label><select id="pac"><option value="">Sem paciente (só ver, sem guardar)</option>${ps.map(x => `<option value="${esc(x.id)}" ${x.id === q.p ? "selected" : ""}>${esc(x.nome)}</option>`).join("")}</select><small>Para guardar no laudo, escolha o paciente. <a href="#/paciente/novo">Cadastrar paciente</a></small></div>
      <div class="campo"><label for="data">Data</label><input id="data" type="date" value="${hoje()}"></div>
    </div>
    <div class="escolha">
      <h2 class="passo-tit" id="t-art"><span aria-hidden="true">1</span> Articulação</h2>
      <div class="chips" role="radiogroup" aria-labelledby="t-art" id="ch-art"></div>
      <div id="passo-mov" hidden><h2 class="passo-tit" id="t-mov"><span aria-hidden="true">2</span> Movimento</h2><div class="chips" role="radiogroup" aria-labelledby="t-mov" id="ch-mov"></div></div>
      <div id="passo-pos" hidden><h2 class="passo-tit" id="t-pos"><span aria-hidden="true">3</span> Posição do paciente</h2><div class="chips" role="radiogroup" aria-labelledby="t-pos" id="ch-pos"></div></div>
      <div id="passo-mao" hidden><h2 class="passo-tit" id="t-mao"><span aria-hidden="true">4</span> Mão avaliada</h2><div class="chips" role="radiogroup" aria-labelledby="t-mao" id="ch-mao"></div></div>
      <div id="como-medir" aria-live="polite"></div>
    </div>
    <div class="grade2">
      <div class="campo"><label for="mov">Nome da avaliação (opcional)</label><input id="mov" autocomplete="off" placeholder="Ex.: agachamento, arremesso, corrida" value="${esc(q.mov || "")}"></div>
    </div>
    <div id="auto">
      <div class="grade2">
        ${selectHTML("postura", "Posição do paciente", OPS_POSTURA, LV.POSTURAS[q.postura] ? q.postura : "", "Em decúbito, entram só os ângulos entre os segmentos do corpo.")}
        ${selectHTML("vista", "Vista da câmera", OPS_VISTA, LV.VISTAS.includes(q.vista) ? q.vista : (LV.ALVO[q.alvo]?.vista || ""), "Muda o nome e o sinal de cada ângulo.")}
      </div>
      <p class="info-caixa dica-filmar"><b>Como filmar:</b> ${esc(DICA_GERAL)}</p>
    </div>
    <label class="check" id="desf-lin"><input type="checkbox" id="desfocar" ${aj.desfocar ? "checked" : ""}><span>Desfocar o rosto nas imagens do laudo</span></label>
    <p class="info-caixa" id="nota-mao" hidden>Na avaliação da mão, o app segue só a mão (o modelo da mão, com 21 pontos) e não desfoca o rosto: enquadre só a mão e o punho.</p>
    <div id="cons"></div>
    <div class="cartoes" style="margin-top:14px">
      <div class="card"><h3>Câmera ao vivo</h3><p class="meta">Esqueleto, goniômetro e ângulos na tela enquanto filma, com o máximo do movimento. Grave para ver gráficos e amplitudes e guardar no laudo.</p><div class="rod"><button class="prim" id="ir-camera">Abrir a câmera</button></div></div>
      <div class="card"><h3>Vídeo do celular</h3><p class="meta">MP4 ou MOV. A análise roda aqui no aparelho, quadro a quadro.</p>
        <div class="campo"><label for="arquivo">Arquivo de vídeo</label><input id="arquivo" type="file" accept="video/*"></div>
        <details><summary>Câmera lenta e precisão</summary>
          ${selectHTML("lenta", "O vídeo já está desacelerado?", [["", "Não (velocidade normal ou câmera lenta original)"], ["120", "Sim, gravado a 120 qps"], ["240", "Sim, gravado a 240 qps"]], "", "Para vídeos de câmera lenta exportados mais lentos: os tempos voltam ao tempo real.")}
          <div id="campo-precisao">${selectHTML("precisao", "Modelo", [["normal", "Completo (mais preciso)"], ["rapida", "Leve (mais rápido)"]], aj.precisao || "normal")}</div>
        </details>
        <p class="nota" id="nota-arq">Escolha o paciente para analisar e guardar o vídeo.</p>
        <div class="rod"><button class="prim" id="analisar" disabled>Analisar o vídeo</button></div></div>
      <div class="card"><h3>Goniômetro manual</h3><p class="meta">Toque em três pontos de uma foto ou de um quadro do vídeo para medir um ângulo.</p><div class="rod"><a class="botao prim" id="ir-gonio" href="#/goniometro">Abrir o goniômetro</a></div></div>
      <div class="card"><h3>Comparar dois vídeos</h3><p class="meta">Lado a lado e sincronizados: antes e depois, lado direito e esquerdo, paciente e modelo.</p><div class="rod"><a class="botao prim" id="ir-comp" href="#/comparar">Comparar</a></div></div>
      <div class="card" id="card-ciclo"><h3>Marcha e corrida</h3><p class="meta">Ciclo completo com os marcadores biomecânicos (acrômio, trocânter maior, epicôndilo lateral, maléolo lateral, calcâneo e antepé), o centro de massa, as fases e as curvas de cada lado.</p><div class="rod"><button class="prim" type="button" data-ciclo="marcha">Marcha</button><button type="button" data-ciclo="corrida">Corrida</button></div></div>
    </div>
    <div id="andamento"></div>
    <div id="lista"></div>
  </div></section>`;
  const val = id => $(`#${id}`, el)?.value?.trim() || "";
  const paciente = () => ps.find(x => x.id === val("pac")) || null;
  // marcha e corrida usam os protocolos (eventos do ciclo, critérios e laudo): precisam do paciente
  for (const b of $$("[data-ciclo]", el)) b.onclick = () => {
    const x = paciente();
    if (!x) { avisar("Escolha o paciente para avaliar a marcha ou a corrida."); $("#pac", el).focus(); return; }
    location.hash = `#/teste/${b.dataset.ciclo}?p=${encodeURIComponent(x.id)}`;
  };
  const arq = $("#arquivo", el);
  const atualizar = async () => {
    const x = paciente();
    const qp = x ? `?p=${encodeURIComponent(x.id)}` : "";
    $("#ir-gonio", el).href = `#/goniometro${qp}`;
    $("#ir-comp", el).href = `#/comparar${qp}`;
    $("#cons", el).innerHTML = x && !x.consentimento?.video ? `<div class="erro-caixa"><b>Sem consentimento registrado.</b> Registre a autorização do paciente para filmar em <a href="#/paciente/${esc(x.id)}/editar">Editar paciente</a> antes de gravar.</div>` : "";
    $("#analisar", el).disabled = !x || !arq.files?.length;
    $("#nota-arq", el).hidden = !!x;
    const L = $("#lista", el);
    if (!x) { L.innerHTML = ""; return; }
    const recs = (await db.avaliacoes(x.id)).filter(r => r.tipo === "livre" || r.tipo === "mao").reverse();
    L.innerHTML = recs.length ? `<h2>Avaliações livres de ${esc(x.nome)}</h2><div class="sessao"><ul class="itens">${recs.map(r => `<li><span class="tipo">${ICONE[r.tipo] || ICONE.livre}</span><div class="desc"><a href="#/resultado/${esc(r.id)}">${esc(r.nome)}</a><br><small class="meta">${dataBR(r.data)} · ${horaBR(r.criado)} · ${esc(resumoRec(r))}</small></div></li>`).join("")}</ul></div>` : "";
  };
  $("#pac", el).onchange = atualizar;
  arq.onchange = atualizar;
  // passo a passo: cada escolha mostra o passo seguinte; o movimento já marca a posição recomendada
  const pintarCartao = () => {
    const A = LV.ARTICULACOES.find(a => a.id === sel.art), m = LV.MOVIMENTO[sel.mov];
    $("#como-medir", el).innerHTML = m ? comoMedirHTML(m, sel.pos) : (A ? `<p class="nota">Escolha o movimento para ver como posicionar o paciente e a câmera e onde ficam os pontos do goniômetro.</p>` : "");
    const mao = !!m?.mao || A?.modelo === "mao";
    $("#auto", el).hidden = !!m || mao;   // a mão não tem o "reconhecer sozinho": precisa do movimento
    $("#desf-lin", el).hidden = mao; $("#nota-mao", el).hidden = !mao; $("#campo-precisao", el).hidden = mao;
    $("#passo-mao", el).hidden = !m?.mao;
    if (m?.mao) chips($("#ch-mao", el), [{ v: "D", rot: "Direita" }, { v: "E", rot: "Esquerda" }, { v: "", rot: "Detectar sozinho", sub: "pelo vídeo" }], sel.mao, v => { sel.mao = v; });
  };
  const pintarPos = () => {
    const m = LV.MOVIMENTO[sel.mov];
    $("#passo-pos", el).hidden = !m;
    if (m) chips($("#ch-pos", el), m.posicoes.map((pz, i) => {
      const [rot, det] = POSICAO_BOTAO[pz.postura] || [cap(LV.nomePostura(pz.postura)), ""];
      return { v: pz.postura, rot, sub: [det, i === 0 ? "recomendada" : ""].filter(Boolean).join(" · ") };
    }), sel.pos, v => { sel.pos = v; pintarCartao(); });
  };
  const pintarMov = () => {
    const A = LV.ARTICULACOES.find(a => a.id === sel.art);
    $("#passo-mov", el).hidden = !A;
    if (A) chips($("#ch-mov", el), A.movimentos.map(m => ({ v: m.id, rot: m.nome })), sel.mov, v => { sel.mov = v; sel.pos = LV.MOVIMENTO[v].posicoes[0].postura; pintarPos(); pintarCartao(); });
  };
  chips($("#ch-art", el), [{ v: "", rot: "Reconhecer sozinho", sub: "qualquer movimento" }, ...LV.ARTICULACOES.map(A => ({ v: A.id, rot: A.nome })),
    ...LV.EM_BREVE.map(A => ({ v: A.id, rot: A.nome, sub: "em breve", off: EM_BREVE_MSG }))], sel.art, v => { sel.art = v; sel.mov = ""; sel.pos = ""; pintarMov(); pintarPos(); pintarCartao(); });
  pintarMov(); pintarPos(); pintarCartao();
  await atualizar();
  const opcoes = () => {
    const op = { movimento: val("mov") }, m = LV.MOVIMENTO[sel.mov];
    if (m?.mao) return Object.assign(op, { alvo: m.id }, sel.mao ? { lado: sel.mao } : {});
    if (m) Object.assign(op, { alvo: m.id, vista: m.vista, postura: sel.pos });
    else for (const k of ["vista", "postura"]) if (val(k)) op[k] = val(k);
    return op;
  };
  // punho e dedos sem o movimento escolhido: pede o movimento
  const faltaMovMao = () => {
    if (LV.ARTICULACOES.find(a => a.id === sel.art)?.modelo !== "mao" || LV.MOVIMENTO[sel.mov]) return false;
    avisar("Escolha o movimento da mão (punho, dedos ou polegar).", "erro");
    $("#passo-mov", el).scrollIntoView({ behavior: "smooth", block: "center" });
    return true;
  };
  $("#ir-camera", el).onclick = () => {
    if (faltaMovMao()) return;
    const x = paciente();
    const prm = new URLSearchParams({ data: val("data") || hoje(), desfocar: $("#desfocar", el).checked ? "1" : "0" });
    if (x) prm.set("p", x.id);
    for (const [k, v] of Object.entries(opcoes())) if (v) prm.set(k === "movimento" ? "mov" : k, v);
    location.hash = LV.MOVIMENTO[sel.mov]?.mao ? `#/livre/mao?${prm}` : `#/livre/camera?${prm}`;
  };
  let ctrl = null;
  $("#analisar", el).onclick = async () => {
    const x = paciente(), file = arq.files?.[0];
    if (!x || !file || faltaMovMao()) return;
    const and = $("#andamento", el);
    ctrl = new AbortController();
    and.innerHTML = `<div class="progresso" role="status"><b id="fase">Preparando…</b><div class="barra"><i id="barra"></i></div><span id="det" class="nota"></span><div><button class="pequeno" id="cancelar">Cancelar</button></div></div>`;
    and.scrollIntoView({ behavior: "smooth", block: "center" });
    $("#cancelar", and).onclick = () => ctrl.abort();
    $("#analisar", el).disabled = true;
    const mao = !!LV.MOVIMENTO[sel.mov]?.mao;
    const fases = mao ? { modelo: "Carregando o modelo da mão…", rastreando: "Marcando os pontos da mão quadro a quadro…", analisando: "Medindo o punho e os dedos…", guardando: "Guardando o vídeo e as imagens…" }
      : { modelo: "Carregando o modelo de pose…", rastreando: "Marcando os pontos do corpo quadro a quadro…", analisando: "Reconhecendo a posição e o movimento e medindo os ângulos…", guardando: "Guardando o vídeo e as imagens…" };
    const aoProgresso = pr => {
      $("#fase", and).textContent = fases[pr.fase] || "";
      if (pr.n && pr.i !== undefined) {
        $("#barra", and).style.width = `${(100 * pr.i / pr.n).toFixed(1)}%`;
        $("#det", and).textContent = pr.fase === "rastreando" ? `${pr.i} de ${pr.n} quadros · ${mao ? "mão" : "corpo"} encontrad${mao ? "a" : "o"} em ${pr.achados}${pr.resta ? ` · cerca de ${Math.ceil(pr.resta)} s restantes` : ""}` : "";
      }
    };
    try {
      const comum = { blob: file, op: opcoes(), paciente: x, data: val("data") || hoje(), origem: "arquivo", camLenta: val("lenta") ? Number(val("lenta")) : null, sinal: ctrl.signal, nomeArquivo: file.name, aoProgresso };
      const rec = mao ? await analisarMaoVideo(comum)
        : await analisarLivreVideo({ ...comum, precisao: val("precisao") || "normal", desfocar: $("#desfocar", el).checked });
      avisar("Análise pronta.");
      location.hash = `#/resultado/${rec.id}`;
    } catch (e) {
      console.error(e);
      if (e.name === "AbortError") and.innerHTML = `<p class="nota">Análise cancelada.</p>`;
      else and.innerHTML = `<div class="erro-caixa"><b>Não deu para analisar este vídeo.</b><p>${esc(cap(avisoApp(e.message || String(e))))}</p><p>${mao ? "Confira o enquadramento: a mão inteira na imagem, perto da câmera, com boa luz e a câmera parada." : "Confira o enquadramento: corpo inteiro, câmera parada e boa luz."}</p></div>`;
      $("#analisar", el).disabled = false;
    }
  };
  return () => ctrl?.abort();
}

// ------------------------------------------------------------------ câmera ao vivo
export async function camera(el, p, q) {
  const x = q.p ? await db.paciente(q.p) : null;
  const mov = (q.mov || "").trim(), data = q.data || hoje(), desfocar = q.desfocar !== "0";
  const alvoId = LV.ALVO[q.alvo] ? q.alvo : "", alvo = LV.ALVO[alvoId] || null, movCat = LV.MOVIMENTO[alvoId] || null;
  const posturaFixa = LV.POSTURAS[q.postura] ? q.postura : null;
  let vista = LV.VISTAS.includes(q.vista) ? q.vista : (alvo ? alvo.vista : "sagital");
  let vistaEscolhida = LV.VISTAS.includes(q.vista) || !!alvo;
  let posturaDet = null;
  const posturaEfetiva = () => LV.posturaDoAlvo(posturaFixa || posturaDet, alvoId, vista);
  let postura = posturaEfetiva();
  const alvoFam = () => (alvo && alvo.vista === vista ? alvo.fam : null);
  const idsPadrao = () => {
    const pd = LV.padrao(vista, postura), a = alvoFam();
    return a && LV.def(LV.FAMILIA[a], vista, postura) ? [a, ...pd.filter(id => id !== a)] : pd;
  };
  let ids = idsPadrao(), idsMudados = false;
  const volta = new URLSearchParams(Object.entries({ p: x?.id, mov, alvo: alvoId, postura: posturaFixa, vista: LV.VISTAS.includes(q.vista) ? q.vista : "" }).filter(([, v]) => v));
  el.innerHTML = `<section class="band"><div class="miolo">
    <p><a href="#/livre?${volta}">← Avaliação livre</a></p>
    <h1 style="font-size:clamp(26px,4vw,38px)">Avaliação livre <small style="font:400 18px Archivo,sans-serif;color:var(--ink2)">${x ? esc(x.nome) : "sem paciente"}${mov ? ` · ${esc(mov)}` : ""}${alvo ? ` · ${esc(alvo.titulo)}${movCat && posturaFixa ? ` ${esc(LV.POSTURAS[posturaFixa].em)}` : ""}` : ""}</small></h1>
    <div class="palco">
      <div>
        <div class="tela-video espelho" id="tv"><video id="v" playsinline muted autoplay></video><canvas id="c" width="16" height="9"></canvas>
          <span class="selo" id="selo">Abrindo a câmera…</span><div class="contagem" id="contagem" hidden></div><div class="msg" id="msg" hidden></div></div>
        <div class="controles">
          ${x ? `<button class="gravar" id="gravar" aria-pressed="false" aria-label="Começar a gravar" disabled></button><span class="nota-grande" id="tempo" aria-live="off">0:00</span>` : ""}
          <div class="seg" role="group" aria-label="Vista">${LV.VISTAS.map(v => `<button type="button" data-vista="${v}" aria-pressed="${v === vista}">${v === "frontal" ? "Frontal" : "Sagital"}</button>`).join("")}</div>
          <button class="pequeno" id="ver-gonio" type="button" aria-pressed="true">Goniômetro</button>
          <button class="pequeno" id="congelar" type="button" aria-pressed="false">Congelar</button>
          <button class="pequeno" id="trocar" type="button">Trocar câmera</button>
          <button class="pequeno" id="espelhar" type="button" aria-pressed="true">Espelhar</button>
        </div>
        ${x ? `<label class="check"><input type="checkbox" id="conta3" checked><span>Contagem de 3 segundos antes de gravar</span></label>`
    : `<p class="info-caixa">Sem paciente, a câmera só mostra o movimento e os ângulos. Para gravar e guardar no laudo, <a href="#/livre?${volta}">escolha um paciente</a>.</p>`}
        ${movCat ? `<details class="como-pos"><summary>Como posicionar o paciente e a câmera</summary>${comoMedirHTML(movCat, posturaFixa, { compacto: true })}</details>` : `<p class="nota"><b>Como filmar:</b> ${esc(dicaDe(alvoId, posturaFixa))}</p>`}
      </div>
      <aside class="painel" id="painel">
        <div class="mov-vivo">
          <div class="mv-topo"><span class="etq" id="mv-postura">Posição: detectando…</span><button class="pequeno" id="zerar" type="button" title="Começar a medir de novo">Zerar</button></div>
          <p class="mv-nome" id="mv-nome" aria-live="polite"></p>
          <div class="mv-nums"><div><small>agora</small><span id="mv-agora"><b>—</b></span></div><div><small>máximo</small><span id="mv-max"><b>—</b></span></div></div>
          <div class="barra-ref" id="mv-barra" hidden><i></i></div>
          <p class="mv-ref" id="mv-ref"></p>
        </div>
        <p class="nota" id="sem-corpo">Os ângulos aparecem quando o corpo estiver na imagem.</p><div id="angs"></div><p class="nota">Leitura aproximada de cada quadro (modelo leve). Ao gravar, os números finais saem da análise completa. Lado direito em azul, esquerdo em laranja; o goniômetro em amarelo.</p><p class="nota" id="qps"></p></aside>
    </div>
    <div id="andamento"></div>
  </div></section>`;
  const v = $("#v", el), cv = $("#c", el), ctx = cv.getContext("2d"), selo = $("#selo", el), msg = $("#msg", el);
  const suave = new LV.Suave(0.5), contexto = new LV.Contexto(), movVivo = new LV.MovimentoAoVivo();
  let stream = null, facing = "environment", RT = null, gravador = null, partes = [], t0 = 0, relogio = null, ultimoPainel = 0, ocupado = false, ativo = true, congelado = false;
  let verGonio = true, nomeVivo = null, ultimoMv = null;
  const mostrar = m => { msg.hidden = !m; msg.textContent = m || ""; };
  const espelhado = () => $("#tv", el).classList.contains("espelho");
  const montarPainel = () => {
    const A = $("#angs", el);
    A.innerHTML = painelHTML(vista, ids, postura);
    ligarPainel(A, vista, postura, novos => { ids = novos; idsMudados = true; });
  };
  const ajustarIds = () => {
    if (!idsMudados) ids = idsPadrao();
    ids = ids.filter(id => LV.def(LV.FAMILIA[id], vista, postura));
    if (!ids.length) ids = idsPadrao();
  };
  montarPainel();
  const zerar = () => { movVivo.zerar(); ultimoMv = null; nomeVivo = null; pintarVivo(null); };

  async function abrirCamera() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error(window.isSecureContext ? "este navegador não dá acesso à câmera." : "a câmera só funciona com o app aberto por https ou localhost.");
    stream?.getTracks().forEach(k => k.stop());
    const pedir = fm => navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: fm ? { ideal: fm } : undefined, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60, max: 60 } } });
    try { stream = await pedir(facing); } catch (e) { if (e.name === "OverconstrainedError") stream = await pedir(null); else throw e; }
    v.srcObject = stream;
    await v.play().catch(() => {});
    const conf = stream.getVideoTracks()[0]?.getSettings?.() || {};
    const frente = conf.facingMode === "user" || (!conf.facingMode && facing === "user");
    $("#tv", el).classList.toggle("espelho", frente);
    $("#espelhar", el).setAttribute("aria-pressed", String(frente));
  }
  const trocarVista = (nova, escolhida) => {
    vista = nova; vistaEscolhida = vistaEscolhida || escolhida;
    contexto.hp.length = 0; contexto.postura = null; posturaDet = null;   // a posição deitada de lado depende da vista
    postura = posturaEfetiva();
    ajustarIds();
    for (const o of $$("[data-vista]", el)) o.setAttribute("aria-pressed", String(o.dataset.vista === vista));
    montarPainel();
    zerar();
  };
  // posição detectada (ou escolhida): muda os ângulos que valem e recomeça a medida do movimento
  const atualizarPostura = det => {
    posturaDet = det;
    const nova = posturaEfetiva();
    if (nova === postura) return;
    postura = nova;
    ajustarIds();
    montarPainel();
    zerar();
  };
  // vista detectada pelos primeiros quadros, até a pessoa escolher nos botões
  const razoes = [];
  function detectarVista(a) {
    if (vistaEscolhida || !a.xy) return;
    const r = LV.razaoVista(a.xy);
    if (!Number.isFinite(r)) return;
    razoes.push(r); if (razoes.length > 24) razoes.shift();
    if (razoes.length < 8) return;
    const m = [...razoes].sort((a1, b1) => a1 - b1)[razoes.length >> 1];
    const nova = m >= 0.29 ? "frontal" : (m <= 0.23 ? "sagital" : null);   // mesmo corte da análise (0,26), com folga
    if (nova && nova !== vista) {
      trocarVista(nova, false);
      avisar(`Vista ${nova} detectada. Toque em ${nova === "frontal" ? "Sagital" : "Frontal"} se estiver errado.`);
    }
  }
  function pintarVivo(mv) {
    const forcada = postura && postura !== (posturaFixa || posturaDet);
    $("#mv-postura", el).textContent = postura ? `${cap(posturaCurta(postura))} · ${posturaFixa ? "escolhida" : (forcada ? "para esta medida" : "detectada")}` : "Posição: detectando…";
    // parado: a articulação seguida ainda não se moveu; mostra o ângulo de agora e pede o movimento
    const parado = !!mv?.parado;
    const nome = !mv ? (alvoFam() ? `Faça o movimento: ${alvo.curto}.` : "Faça o movimento: o app reconhece a articulação.")
      : parado ? `${cap((mv.nome || "").toLowerCase())}${mv.lado === "D" || mv.lado === "E" ? ` ${LV.ladoDe(mv.id, mv.lado)}` : ""}: faça o movimento.`
      : LV.fraseMovimento(mv);
    if (nome !== nomeVivo) { nomeVivo = nome; $("#mv-nome", el).textContent = nome; }
    $("#mv-agora", el).innerHTML = mv ? ampHTML({ ...mv, pico: mv.agora, adm: Math.max(0, mv.dir * (mv.agora - mv.ini)) }) : "<b>—</b>";
    $("#mv-max", el).innerHTML = mv && !parado ? ampHTML(mv) : "<b>—</b>";
    const cr = mv && !parado ? LV.comparaReferencia(mv) : { texto: "", pct: null };
    $("#mv-ref", el).textContent = cr.texto ? cap(cr.texto) : "";
    const br = $("#mv-barra", el);
    br.hidden = cr.pct === null;
    if (cr.pct !== null) br.firstElementChild.style.width = `${Math.min(100, cr.pct)}%`;
  }
  pintarVivo(null);
  function desenhar(a) {
    if (!ativo || congelado) return;
    detectarVista(a);
    if (cv.width !== v.videoWidth || cv.height !== v.videoHeight) { cv.width = v.videoWidth || 16; cv.height = v.videoHeight || 9; }
    ctx.clearRect(0, 0, cv.width, cv.height);
    const pts = suave.passo(a.xy);
    const c = pts ? contexto.atualizar(pts, vista) : null;
    if (c && c.postura !== posturaDet) atualizarPostura(c.postura);
    const m = pts ? LV.medirQuadro(pts, vista, c, null, postura) : null;
    const mv = m ? movVivo.passo(m, vista, postura, alvoFam(), alvoFam() ? alvo.sentido || 0 : 0) : null;
    if (mv) ultimoMv = mv;
    if (pts) {
      const k = pxTela(cv), esp = espelhado(), fonte = Math.round(15 * k);
      esqueleto(ctx, pts, { vis: a.vis, espessura: Math.max(2, 3 * k) });
      let g = null;
      if (verGonio && mv) {
        g = LV.goniometroQuadro(pts, vista, c, mv.id, mv.lado, postura);
        if (g) g.valor = m[mv.id]?.[mv.lado];
        if (g && !Number.isFinite(g.valor)) g = null;
      }
      const ocupados = g ? goniometro(ctx, g, { espelhado: esp, fonte }) : [];
      rotulos(ctx, pts, rotulosCor(LV.rotulosQuadro(pts, vista, c, ids, { vis: a.vis, postura, exceto: g ? `${g.id}:${g.lado}` : null, valores: m })), { espelhado: esp, fonte, evitar: ocupados });
    }
    const agora = performance.now();
    if (agora - ultimoPainel > 150) {
      ultimoPainel = agora;
      $("#sem-corpo", el).textContent = pts ? "" : "Corpo não encontrado: afaste a câmera e enquadre o corpo inteiro.";
      $("#sem-corpo", el).hidden = !!pts;
      pintarValores($("#angs", el), m);
      pintarVivo(mv || ultimoMv);
      $("#qps", el).textContent = RT ? `${RT.qps} quadros/s · vista ${vista}` : "";
    }
  }
  async function iniciar() {
    try {
      await abrirCamera();
      selo.textContent = "Carregando o modelo…";
      RT = new RastreioAoVivo(v, { precisao: "rapida", aoQuadro: desenhar });
      await RT.iniciar();
      selo.textContent = "Pronto";
      const g = $("#gravar", el); if (g) g.disabled = false;
    } catch (e) {
      console.error(e);
      selo.textContent = "Câmera indisponível";
      const nome = e.name === "NotAllowedError" ? "A permissão da câmera foi negada. Libere a câmera para este site nas configurações do navegador." : (e.name === "NotFoundError" ? "Nenhuma câmera encontrada neste aparelho." : `Não consegui abrir a câmera: ${e.message}`);
      $("#andamento", el).innerHTML = `<div class="erro-caixa"><p><b>${esc(nome)}</b></p><p>Você ainda pode filmar com o aplicativo da câmera do celular e enviar o vídeo.</p><a class="botao prim" href="#/livre?${volta}">Enviar um vídeo</a></div>`;
    }
  }

  const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const tipoMime = () => ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find(m => globalThis.MediaRecorder?.isTypeSupported?.(m)) || "";
  async function comecar() {
    if (!x) return;
    if (!x.consentimento?.video && !confirm("O consentimento para filmar não está registrado no cadastro. Gravar mesmo assim?")) return;
    if (congelado) alternarCongelar();
    const b = $("#gravar", el);
    b.disabled = true; $("#congelar", el).disabled = true;
    if ($("#conta3", el)?.checked) {
      const c = $("#contagem", el);
      c.hidden = false;
      for (const n of [3, 2, 1]) { c.textContent = n; await esperar(1000); if (!ativo) return; }
      c.hidden = true;
    }
    partes = [];
    const mime = tipoMime();
    try { gravador = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 6_000_000 } : undefined); }
    catch { gravador = new MediaRecorder(stream); }
    gravador.ondataavailable = e => { if (e.data?.size) partes.push(e.data); };
    await new Promise(ok => { gravador.onstart = ok; gravador.start(1000); });
    t0 = performance.now() / 1000;
    RT.comecarGravacao(t0);
    zerar();
    selo.textContent = "gravando"; selo.classList.add("grava");
    b.setAttribute("aria-pressed", "true"); b.setAttribute("aria-label", "Parar a gravação"); b.disabled = false;
    relogio = setInterval(() => {
      const s = performance.now() / 1000 - t0;
      $("#tempo", el).textContent = mmss(s);
      if (s >= MAX_S) parar();
    }, 250);
  }
  async function parar() {
    if (!gravador || gravador.state === "inactive" || ocupado) return;
    ocupado = true;
    clearInterval(relogio);
    const t1 = performance.now() / 1000;
    const amostras = RT.pararGravacao(t1);
    const fim = new Promise(ok => { gravador.onstop = ok; });
    gravador.stop();
    await fim;
    const blob = new Blob(partes, { type: (gravador.mimeType || "video/webm").split(";")[0] });
    selo.textContent = "Analisando…"; selo.classList.remove("grava");
    const b = $("#gravar", el);
    b.setAttribute("aria-pressed", "false"); b.setAttribute("aria-label", "Começar a gravar"); b.disabled = true;
    const and = $("#andamento", el);
    and.innerHTML = `<div class="progresso" role="status"><b>Reconhecendo a posição e o movimento e medindo os ângulos…</b><div class="barra"><i style="width:60%"></i></div></div>`;
    try {
      const dados = reamostrar(amostras, t0, t1, { fpsMax: 60, quadrosMax: 3600 });
      const op = { movimento: mov };
      if (vistaEscolhida) op.vista = vista;
      if (posturaFixa) op.postura = posturaFixa;
      if (alvoId) op.alvo = alvoId;
      const rec = await analisarLivreVideo({ blob, op, paciente: x, data, origem: "camera", dadosPose: dados, desfocar, precisao: "rapida" });
      if (idsMudados) {   // o que a pessoa escolheu ver ao vivo vale também no resultado
        const sel = ids.filter(id => LV.def(LV.FAMILIA[id], rec.resultado.vista, rec.resultado.postura || null));
        if (sel.length) { rec.resultado.selecionados = sel; await db.salvarAvaliacao(rec); }
      }
      avisar("Análise pronta.");
      location.hash = `#/resultado/${rec.id}`;
    } catch (e) {
      console.error(e);
      and.innerHTML = `<div class="erro-caixa"><b>Não deu para analisar esta gravação.</b><p>${esc(cap(avisoApp(e.message || String(e))))}</p><p>Confira se o corpo inteiro aparece e se a câmera está parada, e grave de novo.</p></div>`;
      selo.textContent = "Pronto";
      b.disabled = false;
      $("#tempo", el).textContent = "0:00";
    } finally { ocupado = false; $("#congelar", el).disabled = false; }
  }
  function alternarCongelar() {
    congelado = !congelado;
    $("#congelar", el).setAttribute("aria-pressed", String(congelado));
    $("#congelar", el).textContent = congelado ? "Continuar" : "Congelar";
    if (congelado) { v.pause(); selo.textContent = "Congelado"; } else { v.play().catch(() => {}); selo.textContent = "Pronto"; }
  }
  const g = $("#gravar", el);
  if (g) g.onclick = () => (gravador && gravador.state === "recording" ? parar() : comecar());
  for (const bt of $$("[data-vista]", el)) bt.onclick = () => trocarVista(bt.dataset.vista, true);
  $("#zerar", el).onclick = zerar;
  $("#ver-gonio", el).onclick = () => { verGonio = !verGonio; $("#ver-gonio", el).setAttribute("aria-pressed", String(verGonio)); };
  $("#congelar", el).onclick = alternarCongelar;
  $("#trocar", el).onclick = async () => {
    if (gravador?.state === "recording") return;
    facing = facing === "environment" ? "user" : "environment";
    try { await abrirCamera(); } catch (e) { avisar(`Não consegui trocar: ${e.message}`, "erro"); }
  };
  $("#espelhar", el).onclick = () => {
    const tv = $("#tv", el), on = !tv.classList.contains("espelho");
    tv.classList.toggle("espelho", on);
    $("#espelhar", el).setAttribute("aria-pressed", String(on));
  };
  mostrar("");
  iniciar();
  return async () => {
    ativo = false;
    clearInterval(relogio);
    try { if (gravador?.state === "recording") gravador.stop(); } catch { /* nada */ }
    RT?.parar();
    stream?.getTracks().forEach(k => k.stop());
  };
}

// ------------------------------------------------------------------ medir de novo (outra vista, posição ou medida)
// a partir dos pontos guardados: o vídeo não é rastreado de novo. vista nula: a escolhida pela medida ou a do vídeo.
// imagem: troca a imagem principal (com vídeo, captura de novo com o goniômetro); manterSel: mantém os ângulos escolhidos
async function remedir(rec, { vista = null, postura = null, alvo = null, escolhida = null }, { imagem = true, video = false, manterSel = false } = {}) {
  const d = rec.resultado, R = rec.replay;
  const vs = LV.vistaSerie(LV.descompactarXY(R.xy), R.n);
  const r3 = v => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
  const a = LV.ALVO[alvo] || null;
  const vf = LV.VISTAS.includes(vista) ? vista : (a ? a.vista : (vs.vista === "obliqua" ? LV.vistaDaRazao(vs.razao) : vs.vista));
  const base = { n: R.n, fps: R.fps, cobertura: d.cobertura ?? 1, vista_detectada: vs.vista, razao_vista: r3(vs.razao), lado_perto: d.lado_perto ?? null,
    vis_pontos: d.vis_pontos || [], trocas: d.trocas || 0, vista_escolhida: escolhida || null };
  const op = { movimento: d.movimento || "" };
  if (LV.POSTURAS[postura]) op.postura = postura;
  if (a) op.alvo = alvo;
  const { resultado: novo } = LV.medirLivre(R.xy, base, vf, op);
  if (manterSel) {
    const s = (d.selecionados || []).filter(id => LV.FAMILIA[id] && LV.def(LV.FAMILIA[id], novo.vista, novo.postura || null));
    if (s.length) novo.selecionados = s;
  }
  const opcoes = { ...(d.opcoes || {}) };
  delete opcoes.vista; delete opcoes.postura; delete opcoes.alvo;
  if (escolhida) opcoes.vista = escolhida;
  if (op.postura) opcoes.postura = op.postura;
  if (op.alvo) opcoes.alvo = op.alvo;
  rec.resultado = { ...novo, opcoes };
  if (!novo.movimento) rec.nome = nomeLivre(rec.resultado);
  if (imagem) {
    if (rec.quadros?.extremo) { await db.apagarArquivo(rec.quadros.extremo); delete rec.quadros.extremo; if (rec.legendas) delete rec.legendas.extremo; }
    if (video) await capturarPrincipal(rec).catch(console.warn);
  }
  await db.salvarAvaliacao(rec);
}

// ------------------------------------------------------------------ movimentos reconhecidos
function cartaoMovHTML(m, k) {
  const cr = LV.comparaReferencia(m), det = [];
  if (m.reps > 1) {
    const med = m.media_picos;
    const medTxt = !Number.isFinite(med) ? "" : (m.modo === "excursao" ? `${Math.round(Math.abs(med - m.ini))}°` : ampTxt({ ...m, pico: med }));
    det.push(`${m.reps} repetições${medTxt ? ` · média dos picos ${medTxt}` : ""}`);
  }
  if (m.outro) {
    const o = m.outro, lado = `Lado ${LV.NOME_L[o.lado]}`;
    if (o.moveu) {
      const dif = Number.isFinite(m.adm) && Number.isFinite(o.adm) ? Math.round(Math.abs(m.adm - o.adm)) : null;
      det.push(`${lado}: ${ampTxt({ ...m, pico: o.pico, adm: o.adm })}${o.confiavel ? "" : " (estimado: mais longe da câmera)"}${dif !== null ? ` · diferença de ${dif}°` : ""}`);
    } else det.push(`${lado}: parado neste vídeo. Para comparar os lados, filme o outro lado também.`);
  }
  // pescoço e tronco: o outro sentido (para a esquerda, para trás); a diferença só entre a direita e a esquerda
  if (m.oposto?.moveu) {
    const o = m.oposto, lat = /direita|esquerda/.test(o.suf);
    const dif = lat && Number.isFinite(m.adm) && Number.isFinite(o.adm) ? Math.round(Math.abs(m.adm - o.adm)) : null;
    det.push(`${cap(o.suf || o.mov)}: ${ampTxt({ ...m, dir: o.dir, mov: o.mov, pico: o.pico, adm: o.adm })}${dif !== null ? ` · diferença de ${dif}°` : ""}`);
  }
  const alertas = [];
  if (!m.confiavel && m.motivo) alertas.push(m.motivo);
  if (m.plano !== null && m.plano < 0.6) alertas.push("o segmento saiu do plano da câmera");
  return `<article class="mov-cartao${k === 0 ? " prin" : ""}">
    <h3>${esc(LV.fraseMovimento(m))}</h3>
    <p class="mov-valor">${ampHTML(m)}</p>
    ${cr.pct !== null ? `<div class="barra-ref" role="img" aria-label="${esc(cap(cr.texto))}"><i style="width:${Math.min(100, cr.pct)}%"></i></div>` : ""}
    ${cr.texto ? `<p class="mov-ref">${esc(cap(cr.texto))}</p>` : ""}
    ${det.length ? `<ul class="mov-det">${det.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
    ${alertas.length ? `<p class="mov-alerta">⚠ ${esc(cap(alertas.join("; ")))}</p>` : ""}
    <div class="rod"><button class="pequeno" type="button" data-ver-mov="${k}">Ver no vídeo</button></div>
  </article>`;
}
function movimentosHTML(d) {
  const movs = d.movimentos || [];
  const onde = [d.postura ? LV.POSTURAS[d.postura].em : null, d.vista ? `vista ${d.vista}` : null].filter(Boolean).join(" · ");
  if (!movs.length) return `<section class="movs"><h2>Movimento <small>${esc(onde)}</small></h2><p class="nota">Nenhuma articulação se moveu mais de 12° de forma clara neste vídeo. Veja os ângulos ao longo do vídeo abaixo ou escolha o que medir em “Mais opções”.</p></section>`;
  return `<section class="movs"><h2>${movs.length > 1 ? "Movimentos reconhecidos" : "Movimento reconhecido"} <small>${esc(onde)}</small></h2><div class="mov-cartoes">${movs.map(cartaoMovHTML).join("")}</div></section>`;
}
// opções do goniômetro no replay: os movimentos reconhecidos e os outros ângulos escolhidos no painel
function opcoesGonio(d, sel) {
  const ops = [["", "Desligado"]];
  (d.movimentos || []).forEach((m, k) => ops.push([`mov:${k}`, LV.fraseMovimento(m)]));
  const ja = new Set((d.movimentos || []).map(m => `${m.id}:${m.lado}`));
  for (const id of sel) {
    const F = LV.FAMILIA[id], df = LV.def(F, d.vista, d.postura || null);
    if (!df?.gonio) continue;
    for (const l of F.lados ? ["D", "E"] : ["G"]) {
      if (ja.has(`${id}:${l}`)) continue;
      ops.push([`${id}:${l}`, `${df.nome}${l === "G" ? "" : ` ${LV.ladoDe(id, l)}`} (${df.medida})`]);
    }
  }
  return ops;
}
// {id, lado, mv} da opção escolhida
function gonioDaOpcao(d, opc) {
  if (!opc) return null;
  const [a, b] = opc.split(":");
  if (a === "mov") { const mv = (d.movimentos || [])[Number(b)]; return mv ? { id: mv.id, lado: mv.lado, mv } : null; }
  return LV.FAMILIA[a] ? { id: a, lado: b, mv: null } : null;
}
// goniômetro num quadro com o valor da série (o mesmo da tabela e dos gráficos)
function gonioNoQuadro(rec, pts, c, gs, vals) {
  if (!gs || !pts) return null;
  const d = rec.resultado;
  const g = LV.goniometroQuadro(pts, d.vista, c, gs.id, gs.lado, d.postura || null);
  if (!g) return null;
  g.valor = vals?.[gs.id]?.[gs.lado];
  return Number.isFinite(g.valor) ? g : null;
}

// ------------------------------------------------------------------ resultado
export async function resultadoLivre(el, rec) {
  const x = await db.paciente(rec.paciente);
  const R = rec.replay;
  const url = rec.video ? await db.urlArquivo(rec.video) : null;
  // avaliação feita antes do reconhecimento da posição e do movimento: mede de novo com os pontos guardados
  if (R?.xy && rec.resultado?.angulos?.length && rec.resultado.versao !== 2) {
    const d0 = rec.resultado;
    try { await remedir(rec, { vista: d0.vista, postura: d0.opcoes?.postura, alvo: d0.opcoes?.alvo, escolhida: d0.vista_escolhida ?? d0.opcoes?.vista ?? null }, { imagem: !!url, video: !!url, manterSel: true }); }
    catch (e) { console.warn("não consegui atualizar a avaliação", e); }
  }
  const d = rec.resultado || {};
  const temPose = !!(R?.xy && d.angulos?.length);
  const sub = `${esc(x?.nome || "")} · ${dataBR(rec.data)} · ${horaBR(rec.criado)}${ORIGEM[rec.origem] ? ` · ${ORIGEM[rec.origem]}` : ""}${d.postura ? ` · ${esc(posturaCurta(d.postura))}` : ""}${d.vista ? ` · vista ${esc(d.vista)}` : ""}${d.duracao ? ` · ${f(d.duracao, 1)} s` : ""}`;
  const acoes = `<a class="botao prim" href="#/laudo/${esc(rec.paciente)}/${esc(rec.data)}">Laudo da sessão</a><a class="botao sec" href="#/livre?p=${esc(rec.paciente)}">Nova avaliação livre</a><a class="botao sec" href="#/paciente/${esc(rec.paciente)}">Paciente</a>`;
  el.innerHTML = `${abre({ titulo: rec.nome || "Avaliação livre", sub, volta: [`#/paciente/${rec.paciente}`, x?.nome || "Paciente"], acoes })}<section class="band"><div class="miolo" id="corpo"></div></section>`;
  const corpo = $("#corpo", el);
  let limpar = null;
  const series = temPose ? seriesDoReplay(rec) : null;
  const postura = d.postura || null;
  let sel = (d.selecionados || []).filter(id => LV.FAMILIA[id] && LV.def(LV.FAMILIA[id], d.vista, postura));
  const movs = d.movimentos || [];
  let gonioOpc = movs.length ? "mov:0" : "";
  if (temPose) {
    const relogio = url ? null : new Relogio(R);
    corpo.insertAdjacentHTML("beforeend", movimentosHTML(d));
    corpo.insertAdjacentHTML("beforeend", `<div class="palco"><div>
      ${url ? `<div class="tela-video" id="tv"><video id="v" src="${url}" playsinline controls preload="auto"></video><canvas id="c" width="16" height="9"></canvas></div>`
    : `<div class="tela-video so-esqueleto" id="tv"><canvas id="c" width="${R.w}" height="${R.h}"></canvas></div>`}
      <div class="controles">${relogio ? `<button class="pequeno prim" id="tocar" type="button">Tocar</button><input type="range" id="tempo" min="0" max="${relogio.duration.toFixed(3)}" step="0.001" value="0" aria-label="Momento do movimento">` : ""}
        <div class="seg" role="group" aria-label="Velocidade">${[0.25, 0.5, 1].map(s => `<button type="button" data-vel="${s}" aria-pressed="${s === 1}">${f(s, 2)}×</button>`).join("")}</div>
        <button class="pequeno" id="volta1" type="button" aria-label="Quadro anterior">◀ quadro</button><button class="pequeno" id="vai1" type="button" aria-label="Próximo quadro">quadro ▶</button>
        <label class="check" style="margin:0"><input type="checkbox" id="esq" checked><span>Esqueleto e ângulos</span></label></div>
      <div class="campo gonio-ctl"><label for="gonio-sel">Goniômetro no vídeo</label><select id="gonio-sel"></select></div>
      <div class="botoes" style="margin-top:10px"><button class="pequeno" id="marcar" type="button">Marcar este momento</button>
        <button class="pequeno" id="gonio" type="button">Goniômetro manual neste quadro</button><a class="botao pequeno" href="#/comparar?p=${esc(rec.paciente)}&a=${esc(rec.id)}">Comparar com outro vídeo</a></div>
      ${!url ? `<p class="nota">O vídeo desta avaliação ficou no aparelho onde foi gravado (para vê-lo aqui, ligue “Guardar também os vídeos na nuvem” em Ajustes naquele aparelho). Acima, só o esqueleto.</p>` : ""}
      </div>
      <aside class="painel"><div class="agora-lin"><b>Neste quadro</b> <span class="nota" id="instante">0,00 s</span></div><div id="angs"></div></aside></div>`);
    const A = $("#angs", corpo), GS = $("#gonio-sel", corpo);
    let guardarSel = null, graficos = [], pintarAgora = null;
    const montarGonio = () => {
      const ops = opcoesGonio(d, sel);
      if (!ops.some(([v]) => v === gonioOpc)) gonioOpc = "";
      GS.innerHTML = ops.map(([v, n]) => `<option value="${esc(v)}"${v === gonioOpc ? " selected" : ""}>${esc(n)}</option>`).join("");
    };
    GS.onchange = () => { gonioOpc = GS.value; pintarAgora?.(); };
    const montarPainel = () => {
      A.innerHTML = painelHTML(d.vista, sel, postura);
      ligarPainel(A, d.vista, postura, novos => {
        sel = novos;
        rec.resultado.selecionados = sel;
        clearTimeout(guardarSel);
        guardarSel = setTimeout(() => db.salvarAvaliacao(rec).catch(console.warn), 600);
        montarGonio();
        desenharGraficos();
        pintarAgora?.();
      });
    };
    montarPainel();
    montarGonio();
    corpo.insertAdjacentHTML("beforeend", `<h2>Ao longo do vídeo <small>toque no gráfico para ir ao momento</small></h2><div id="grafs"></div>`);
    const irPara = (tAnalise) => {
      const v = relogio || $("#v", corpo);
      v.pause();
      v.currentTime = tAnalise * (R.passo * R.fps) + (R.desloc || 0);
    };
    const desenharGraficos = () => {
      for (const g of graficos) g.g?.parar();
      graficos = [];
      const G = $("#grafs", corpo);
      if (!sel.length) { G.innerHTML = `<p class="nota">Marque no painel os ângulos que quer ver.</p>`; return; }
      const D = new Doc();
      graficosLivre(D, rec, series, sel, { aoClicar: irPara, guardar: h => graficos.push(h) });
      D.montar(G);
    };
    desenharGraficos();
    const obterGonio = () => gonioDaOpcao(d, gonioOpc);
    limpar = ligarReplayLivre(corpo, rec, series, () => sel, relogio, g => { pintarAgora = g; }, () => graficos, obterGonio);
    for (const b of $$("[data-ver-mov]", corpo)) b.onclick = () => {
      const k = Number(b.dataset.verMov), m = movs[k];
      if (!m) return;
      gonioOpc = `mov:${k}`;
      montarGonio();
      const v = relogio || $("#v", corpo);
      v.pause();
      v.currentTime = tempoDoQuadro(R, m.i_pico);
      $("#tv", corpo)?.scrollIntoView({ behavior: "smooth", block: "center" });
      pintarAgora?.();
    };
    $("#marcar", corpo).onclick = () => marcarMomento(corpo, rec, series, () => sel, relogio, obterGonio);
    $("#gonio", corpo).onclick = () => {
      const v = relogio || $("#v", corpo);
      location.hash = `#/goniometro?p=${encodeURIComponent(rec.paciente)}&a=${encodeURIComponent(rec.id)}&t=${v.currentTime.toFixed(3)}`;
    };
    corpo._gonio = obterGonio;
  } else if (rec.foto) {
    if (!(rec.goniometria || []).length) {   // sem medidas: mostra a foto
      const u = await db.urlArquivo(rec.foto);
      if (u) corpo.insertAdjacentHTML("beforeend", `<figure class="foto-livre"><img src="${u}" alt="Foto da avaliação"></figure>`);
    }
    corpo.insertAdjacentHTML("beforeend", `<div class="botoes"><a class="botao prim" href="#/goniometro?a=${esc(rec.id)}">Medir mais nesta foto</a></div>`);
  }
  // tabela, momentos, goniômetro e observações
  corpo.insertAdjacentHTML("beforeend", `<div id="detalhes"></div>`);
  const detalhes = async () => {
    const imgs = new Map();
    for (const id of db.imagensDe(rec)) { const u = await db.urlArquivo(id); if (u) imgs.set(id, u); }
    const D = new Doc();
    if (d.angulos?.length) D.add(`<h2>Todos os ângulos <small>mínimo a máximo, amplitude e média de cada lado</small></h2>`, tabelaLivre(d.angulos, { tela: true }));
    const figs = [];
    if (rec.quadros?.extremo && imgs.get(rec.quadros.extremo)) figs.push({ u: imgs.get(rec.quadros.extremo), leg: rec.legendas?.extremo || "", tipo: "extremo" });
    (rec.momentos || []).forEach((m, k) => { if (imgs.get(m.imagem)) figs.push({ u: imgs.get(m.imagem), leg: m.legenda || "", tipo: "momento", k }); });
    if (figs.length) D.add(`<h2>Momentos <small>entram no laudo</small></h2><div class="quadros">${figs.map(fg => `<figure><img src="${fg.u}" alt="${esc(fg.leg || "Momento")}"><figcaption>${fg.tipo === "momento" ? `<input class="leg" data-k="${fg.k}" value="${esc(fg.leg)}" aria-label="Legenda do momento"><button class="pequeno perigo" data-apagar-m="${fg.k}" type="button">Tirar</button>` : esc(fg.leg)}</figcaption></figure>`).join("")}</div>`);
    if ((rec.goniometria || []).length) {
      blocoGoniometria(D, rec, imgs);
      const n = rec.goniometria.length;
      D.add(`<div class="botoes">${rec.goniometria.map((g, k) => `<a class="botao pequeno" href="#/goniometro?a=${esc(rec.id)}&g=${k}">Editar ${n > 1 ? `a imagem ${k + 1}` : "as medidas"}</a><button class="pequeno perigo" data-apagar-g="${k}" type="button">Tirar ${n > 1 ? `a imagem ${k + 1}` : "a imagem"}</button>`).join("")}</div>`);
    }
    if ((rec.comparacoes || []).length) {
      blocoComparacoes(D, rec, imgs);
      D.add(`<div class="botoes">${rec.comparacoes.map((c, k) => `<button class="pequeno perigo" data-apagar-c="${k}" type="button">Tirar a comparação ${rec.comparacoes.length > 1 ? k + 1 : ""}</button>`).join("")}</div>`);
    }
    if ((d.avisos || []).length) D.add(`<h2>Observações</h2><ul class="lista nota">${d.avisos.map(a => `<li>${esc(a)}</li>`).join("")}</ul>`);
    const box = $("#detalhes", corpo);
    D.montar(box);
    for (const b of $$("[data-ir]", box)) b.onclick = () => {
      const i = Number(b.dataset.ir);
      const v = $("#v", corpo) || null;
      if (v) { v.pause(); v.currentTime = tempoDoQuadro(R, i); v.scrollIntoView({ behavior: "smooth", block: "center" }); }
      else if (temPose) { const rel = corpo._relogio; if (rel) { rel.pause(); rel.currentTime = tempoDoQuadro(R, i); } $("#tv", corpo)?.scrollIntoView({ behavior: "smooth", block: "center" }); }
    };
    for (const i of $$("input.leg", box)) i.onchange = async () => { rec.momentos[Number(i.dataset.k)].legenda = i.value.trim(); await db.salvarAvaliacao(rec); avisar("Legenda salva."); };
    for (const b of $$("[data-apagar-m]", box)) b.onclick = async () => {
      const [m] = rec.momentos.splice(Number(b.dataset.apagarM), 1);
      await db.salvarAvaliacao(rec); await db.apagarArquivo(m?.imagem); detalhes();
    };
    for (const b of $$("[data-apagar-c]", box)) b.onclick = async () => {
      if (!confirm("Tirar esta imagem lado a lado?")) return;
      const [c] = rec.comparacoes.splice(Number(b.dataset.apagarC), 1);
      await db.salvarAvaliacao(rec); await db.apagarArquivo(c?.imagem); detalhes();
    };
    for (const b of $$("[data-apagar-g]", box)) b.onclick = async () => {
      if (!confirm("Tirar esta imagem e as medidas do goniômetro?")) return;
      const [g] = rec.goniometria.splice(Number(b.dataset.apagarG), 1);
      await db.salvarAvaliacao(rec); await db.apagarArquivo(g?.imagem); detalhes();
    };
  };
  corpo._detalhes = detalhes;
  await detalhes();
  // mais opções
  corpo.insertAdjacentHTML("beforeend", `<section class="so-tela"><h2>Mais opções</h2>
    <div class="grade2" style="align-items:end"><div class="campo"><label for="nmov">Nome da avaliação</label><input id="nmov" value="${esc(d.movimento || "")}" placeholder="Ex.: agachamento" autocomplete="off"></div><div class="campo"><button id="renomear" type="button">Salvar o nome</button></div></div>
    ${temPose ? `<h3>Medir de novo <small>com os pontos já marcados: o vídeo não é rastreado de novo</small></h3>
    <div class="grade2">${selectAlvoHTML("r-alvo", "O que medir", d.alvo || "")}${selectHTML("r-postura", "Posição do paciente", OPS_POSTURA, d.postura_escolhida || "", d.postura_detectada ? `Detectada no vídeo: ${esc(LV.nomePostura(d.postura_detectada))}.` : "")}
      ${selectHTML("r-vista", "Vista da câmera", OPS_VISTA, d.opcoes?.vista || "", `Detectada no vídeo: ${esc(d.vista_detectada === "obliqua" ? "oblíqua (na diagonal)" : d.vista_detectada || "—")}.`)}</div>
    <div class="botoes"><button id="remedir" type="button">Medir de novo</button></div>` : ""}
    <div class="botoes">${temPose && url ? `<button id="exportar" type="button">Baixar vídeo anotado</button>` : ""}${url ? `<button id="baixar-orig" type="button">Baixar vídeo original</button>` : ""}
    <button class="perigo" id="apagar" type="button">Apagar esta avaliação</button></div><div id="exp"></div></section>`);
  $("#renomear", corpo).onclick = async () => {
    const m = $("#nmov", corpo).value.trim();
    rec.resultado.movimento = m;
    rec.nome = m ? `Avaliação livre · ${m}` : (rec.origem === "foto" ? "Goniômetro em foto" : nomeLivre(rec.resultado));
    await db.salvarAvaliacao(rec);
    avisar("Nome salvo.");
    $(".abre h1", el).textContent = rec.nome;
  };
  const ra = $("#r-alvo", corpo);
  if (ra) ra.onchange = () => { const a = LV.ALVO[ra.value]; if (a) $("#r-vista", corpo).value = a.vista; };
  const rm = $("#remedir", corpo);
  if (rm) rm.onclick = async () => {
    if (!confirm("Medir de novo com estas opções? Os nomes e os sinais dos ângulos podem mudar; o vídeo não é rastreado de novo.")) return;
    rm.disabled = true;
    try {
      const vv = $("#r-vista", corpo).value || null;
      await remedir(rec, { vista: vv, postura: $("#r-postura", corpo).value || null, alvo: ra.value || null, escolhida: vv }, { imagem: true, video: !!url });
      avisar("Medido de novo.");
      location.hash = `#/resultado/${rec.id}?v=${Date.now()}`;   // o roteador limpa a tela atual e abre de novo
    } catch (e) { console.error(e); avisar(`Não consegui medir de novo: ${e.message}`, "erro"); rm.disabled = false; }
  };
  const bo = $("#baixar-orig", corpo);
  if (bo) bo.onclick = async () => {
    const b = await db.arquivo(rec.video);
    if (b) baixar(b, nomeArquivo(`${rec.nome} ${rec.data}.${(b.type || "").includes("mp4") ? "mp4" : "webm"}`));
  };
  const ex = $("#exportar", corpo);
  if (ex) ex.onclick = () => exportarAnotadoLivre($("#exp", corpo), rec, series, sel, corpo._gonio?.() || null);
  $("#apagar", corpo).onclick = async () => {
    if (!confirm("Apagar esta avaliação livre (com o vídeo e as imagens)?")) return;
    await db.apagarAvaliacao(rec.id);
    avisar("Avaliação apagada.");
    location.hash = `#/paciente/${rec.paciente}`;
  };
  return () => limpar?.();
}

// valores de todos os ângulos no quadro i, a partir das séries (os mesmos números da tabela)
function valoresNoQuadro(series, i) {
  const m = {};
  for (const s of series.S) { (m[s.id] ||= {})[s.lado] = s.serie[i]; }
  return m;
}

function ligarReplayLivre(raiz, rec, series, obterSel, relogio, aoPintar, obterGraficos, obterGonio) {
  const v = relogio || $("#v", raiz), cv = $("#c", raiz), ctx = cv.getContext("2d"), R = rec.replay, vista = rec.resultado.vista, postura = rec.resultado.postura || null;
  raiz._relogio = relogio;
  let mostrar = true, vivo = true, ultimoPainel = 0;
  const rng = $("#tempo", raiz), tocar = $("#tocar", raiz);
  const pintar = () => {
    if (!vivo) return;
    if (cv.width !== v.videoWidth || cv.height !== v.videoHeight) { cv.width = v.videoWidth || 16; cv.height = v.videoHeight || 9; }
    if (relogio) {
      const g = ctx.createLinearGradient(0, 0, 0, cv.height);
      g.addColorStop(0, "#33452f"); g.addColorStop(1, "#1c261b");
      ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height);
    } else ctx.clearRect(0, 0, cv.width, cv.height);
    const t = v.currentTime;
    const i = quadroNoTempo(R, t);
    const vals = valoresNoQuadro(series, i);
    if (mostrar) {
      const pts = pontosNoQuadro(R, i);
      const naTela = pxTela(cv), e = cv.width / R.w, fonte = Math.round(15 * naTela);
      if (pts) {
        const c = { d: series.ctx.d[i], r: series.ctx.r[i] };
        esqueleto(ctx, pts, { esc: e, espessura: Math.max(2, 3 * naTela) });
        const g = gonioNoQuadro(rec, pts, c, obterGonio(), vals);
        const ocupados = g ? goniometro(ctx, g, { esc: e, fonte }) : [];
        rotulos(ctx, pts, rotulosCor(LV.rotulosQuadro(pts, vista, c, obterSel(), { postura, exceto: g ? `${g.id}:${g.lado}` : null, valores: vals })), { esc: e, fonte, evitar: ocupados });
      }
    }
    if (rng && document.activeElement !== rng) rng.value = String(t);
    const agora = performance.now();
    if (agora - ultimoPainel > 100) {
      ultimoPainel = agora;
      pintarValores($("#angs", raiz), vals);
      const inst = $("#instante", raiz); if (inst) inst.textContent = `${f(i / R.fps, 2)} s`;
      for (const g of obterGraficos()) g.g?.marcar(i / R.fps);
    }
  };
  aoPintar(() => { ultimoPainel = 0; pintar(); });
  const laco = () => { if (!vivo) return; pintar(); if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(laco); else requestAnimationFrame(laco); };
  v.addEventListener("loadeddata", pintar);
  v.addEventListener("seeked", () => { ultimoPainel = 0; pintar(); });
  laco();
  if (rng) rng.oninput = () => { v.pause(); v.currentTime = Number(rng.value); };
  if (tocar) {
    tocar.onclick = () => (v.paused ? v.play() : v.pause());
    v.addEventListener("play", () => { tocar.textContent = "Pausar"; });
    v.addEventListener("pause", () => { tocar.textContent = "Tocar"; });
  }
  for (const b of $$("[data-vel]", raiz)) b.onclick = () => { v.playbackRate = Number(b.dataset.vel); for (const o of $$("[data-vel]", raiz)) o.setAttribute("aria-pressed", String(o === b)); };
  const passo = k => { v.pause(); v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + k * (R.passo || 1 / 30))); };
  $("#volta1", raiz).onclick = () => passo(-1);
  $("#vai1", raiz).onclick = () => passo(1);
  $("#esq", raiz).onchange = e => { mostrar = e.target.checked; pintar(); };
  return () => { vivo = false; v.pause(); };
}

// imagem de um quadro com o esqueleto, o goniômetro (gs: {id, lado}) e os ângulos escolhidos (do vídeo ou, sem
// vídeo, só do esqueleto)
async function imagemDoQuadro(rec, series, i, sel, gs = null) {
  const R = rec.replay, d = rec.resultado;
  const pts = pontosNoQuadro(R, i);
  const c = { d: series.ctx.d[i], r: series.ctx.r[i] }, vals = valoresNoQuadro(series, i);
  const gonio = gonioNoQuadro(rec, pts, c, gs, vals);
  const itens = rotulosCor(LV.rotulosQuadro(pts, d.vista, c, sel, { postura: d.postura || null, exceto: gonio ? `${gonio.id}:${gonio.lado}` : null, valores: vals }));
  const desfocar = rec.quadrosDesfocados !== false;
  if (rec.video) {
    const blob = await db.arquivo(rec.video);
    if (blob) {
      const V = await abrirVideo(blob);
      try {
        await buscar(V.v, Math.min(tempoDoQuadro(R, i), Math.max(0, V.dur - 0.001)));
        return await capturarQuadro(V.v, pts, { wPts: R.w, rosto: desfocar, rotulosItens: itens, gonio });
      } finally { V.fechar(); }
    }
  }
  const e = Math.min(1, 720 / Math.max(R.w, R.h));
  const cv = document.createElement("canvas");
  cv.width = Math.round(R.w * e); cv.height = Math.round(R.h * e);
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#1c261b"; ctx.fillRect(0, 0, cv.width, cv.height);
  esqueleto(ctx, pts, { esc: cv.width / R.w, espessura: Math.max(3, Math.round(cv.width / 130)) });
  const ocupados = gonio ? goniometro(ctx, gonio, { esc: cv.width / R.w }) : [];
  rotulos(ctx, pts, itens, { esc: cv.width / R.w, evitar: ocupados });
  return new Promise(ok => cv.toBlob(b => ok(b), "image/jpeg", 0.85));
}

// imagem principal do laudo: o pico do movimento reconhecido, com o goniômetro
async function capturarPrincipal(rec) {
  const series = seriesDoReplay(rec);
  const mp = momentoPrincipal(rec.resultado);
  if (!series || !mp || mp.i === null) return;
  const gs = mp.mv ? { id: mp.mv.id, lado: mp.mv.lado, mv: mp.mv } : null;
  const img = await imagemDoQuadro(rec, series, mp.i, rec.resultado.selecionados || [], gs);
  if (!img) return;
  rec.quadros = { ...(rec.quadros || {}), extremo: await db.guardarArquivo(img, "image/jpeg") };
  rec.legendas = { ...(rec.legendas || {}), extremo: legendaMomento(mp, mp.i / rec.replay.fps) };
}

async function marcarMomento(raiz, rec, series, obterSel, relogio, obterGonio) {
  const v = relogio || $("#v", raiz), R = rec.replay, d = rec.resultado;
  v.pause();
  const i = quadroNoTempo(R, v.currentTime);
  const b = $("#marcar", raiz);
  b.disabled = true;
  try {
    const sel = obterSel(), gs = obterGonio();
    const img = await imagemDoQuadro(rec, series, i, sel, gs);
    if (!img) throw new Error("não consegui gerar a imagem");
    const vals = valoresNoQuadro(series, i);
    const partes = [];
    const v0 = gs ? vals[gs.id]?.[gs.lado] : NaN;
    if (gs && Number.isFinite(v0)) {
      if (gs.mv) partes.push(`${LV.fraseMovimento(gs.mv)}: ${gs.mv.modo === "excursao" ? `${Math.round(Math.max(0, gs.mv.dir * (v0 - gs.mv.ini)))}° desde a posição inicial` : LV.valorTexto(gs.mv, v0)}`);
      else {
        const df = LV.def(LV.FAMILIA[gs.id], d.vista, d.postura || null);
        if (df) partes.push(`${df.nome}${gs.lado !== "G" ? ` ${LV.ladoDe(gs.id, gs.lado)}` : ""} (${df.medida}): ${LV.valorTexto(df, v0)}`);
      }
    }
    // a articulação do goniômetro já está na frase acima: dela, só o outro lado
    const jaDito = gs && partes.length ? gs : null;
    partes.push(...sel.slice(0, 3).map(id => {
      const F = LV.FAMILIA[id], df = LV.def(F, d.vista, d.postura || null), x = vals[id] || {};
      if (!df) return null;
      const dito = jaDito && jaDito.id === id ? jaDito.lado : null;
      if (!F.lados) return Number.isFinite(x.G) && !dito ? `${df.nome} ${fmt(x.G)}` : null;
      const l = [["D", "dir."], ["E", "esq."]].filter(([k]) => k !== dito && Number.isFinite(x[k])).map(([k, n]) => `${n} ${fmt(x[k])}`);
      return l.length ? `${df.nome} ${l.join(" / ")}` : null;
    }).filter(Boolean));
    const legenda = `${f(i / R.fps, 2)} s${partes.length ? ` · ${partes.join(" · ")}` : ""}`;
    rec.momentos = [...(rec.momentos || []), { imagem: await db.guardarArquivo(img, "image/jpeg"), t: i / R.fps, i, legenda }];
    await db.salvarAvaliacao(rec);
    avisar("Momento marcado. Ele entra no laudo.");
    await raiz._detalhes?.();
  } catch (e) { console.error(e); avisar(`Não consegui marcar: ${e.message}`, "erro"); }
  finally { b.disabled = false; }
}

// ------------------------------------------------------------------ vídeo anotado (gravado do canvas, em tempo real)
async function exportarAnotadoLivre(box, rec, series, sel, gs = null) {
  if (!globalThis.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { avisar("Este navegador não grava vídeo a partir da tela.", "erro"); return; }
  const blob = await db.arquivo(rec.video);
  if (!blob) return;
  const aj = await db.ajustes();
  box.innerHTML = `<div class="progresso"><b>Gravando o vídeo anotado…</b><div class="barra"><i id="bx"></i></div><span class="nota">Leva o tempo do vídeo (em câmera lenta, mais).</span></div>`;
  let V = null;
  try {
    V = await abrirVideo(blob);
    const { v } = V, R = rec.replay, vista = rec.resultado.vista, postura = rec.resultado.postura || null;
    const e = Math.min(1, 1280 / Math.max(V.w, V.h));
    const c = document.createElement("canvas");
    c.width = Math.round(V.w * e / 2) * 2; c.height = Math.round(V.h * e / 2) * 2;
    const ctx = c.getContext("2d");
    const lento = (R.fps || 30) > 50 ? 0.5 : 1;
    const mime = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find(m => MediaRecorder.isTypeSupported(m)) || "";
    const mr = new MediaRecorder(c.captureStream(30), mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : undefined);
    const partes = [];
    mr.ondataavailable = ev => { if (ev.data.size) partes.push(ev.data); };
    const fs = Math.max(14, Math.round(c.width / 48));
    const quadro = () => {
      ctx.drawImage(v, 0, 0, c.width, c.height);
      const i = quadroNoTempo(R, v.currentTime);
      const pts = pontosNoQuadro(R, i), k = c.width / R.w;
      if (pts) {
        const cx = { d: series.ctx.d[i], r: series.ctx.r[i] }, vals = valoresNoQuadro(series, i);
        if (aj.desfocar) borrarRosto(ctx, pts, { esc: k });
        esqueleto(ctx, pts, { esc: k });
        const g = gonioNoQuadro(rec, pts, cx, gs, vals);
        const ocupados = g ? goniometro(ctx, g, { esc: k, fonte: fs }) : [];
        rotulos(ctx, pts, rotulosCor(LV.rotulosQuadro(pts, vista, cx, sel, { postura, exceto: g ? `${g.id}:${g.lado}` : null, valores: vals })), { esc: k, fonte: fs, evitar: ocupados });
      }
      ctx.font = `600 ${Math.max(12, Math.round(c.width / 70))}px Archivo, sans-serif`; ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.textAlign = "right";
      ctx.fillText(`${aj.metodo || "Avaliação de movimento"} · ${rec.nome}`, c.width - fs, c.height - fs);
      ctx.textAlign = "left";
      $("#bx", box).style.width = `${(100 * v.currentTime / (V.dur || 1)).toFixed(1)}%`;
    };
    await buscar(v, 0);
    quadro();
    mr.start(500);
    v.playbackRate = lento;
    const fim = new Promise(ok => { v.onended = ok; });
    const laco = () => { if (v.ended) return; quadro(); if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(laco); else requestAnimationFrame(laco); };
    await v.play();
    laco();
    await fim;
    quadro();
    await new Promise(ok => { mr.onstop = ok; mr.stop(); });
    const out = new Blob(partes, { type: (mr.mimeType || "video/webm").split(";")[0] });
    await baixar(out, nomeArquivo(`${rec.nome} anotado ${rec.data}.${out.type.includes("mp4") ? "mp4" : "webm"}`));
    box.innerHTML = `<p class="nota">Vídeo anotado pronto${lento < 1 ? " (em câmera lenta, 50%)" : ""}.</p>`;
  } catch (err) {
    console.error(err);
    box.innerHTML = `<div class="erro-caixa">Não consegui gravar o vídeo anotado: ${esc(err.message)}</div>`;
  } finally { V?.fechar(); }
}
