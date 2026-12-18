// Nova avaliação: escolha do paciente e do teste; preparo do teste em vídeo (opções, como filmar) e envio
// de um arquivo de vídeo com o progresso do rastreamento.
import { esc, $, hoje, avisar, f, cap } from "../util.js";
import * as db from "../db.js";
import { abre } from "./comum.js";
import { VIDEO, GRUPOS, CALCULO, GRUPO_CALC, video } from "../catalogo.js";
import { listar as listarBaterias } from "../motor/bateria.js";
import { ficha } from "../motor/conteudo.js";
import { analisarVideo } from "../analise.js";
import { avisoApp } from "../laudo.js";

export async function escolher(el, p, q) {
  const ps = await db.pacientes();
  const x = q.p ? await db.paciente(q.p) : null;
  if (!x) {
    el.innerHTML = `${abre({ titulo: "Nova avaliação", sub: "Escolha o paciente." })}
    <section class="band"><div class="miolo">${ps.length ? `<div class="cartoes">${ps.map(p => `<a class="card" href="#/avaliar?p=${esc(p.id)}"><h3>${esc(p.nome)}</h3><p class="meta">${esc([p.esporte, p.queixa].filter(Boolean).join(" · ")) || "&nbsp;"}</p></a>`).join("")}</div>` : ""}
    <p><a class="botao prim" href="#/paciente/novo">Cadastrar paciente</a></p></div></section>`;
    return;
  }
  const porGrupo = g => VIDEO.filter(t => t.grupo === g);
  const cartao = t => `<a class="teste" href="#/teste/${esc(t.cod)}?p=${esc(x.id)}"><b>${esc(t.nome)}</b><span>${esc(t.mod.DESCRICAO)}</span><span>vista ${esc(t.mod.VISTAS.join(" ou "))}${t.variantes ? ` · ${t.variantes.length} variações` : ""}</span></a>`;
  el.innerHTML = `${abre({ titulo: "Nova avaliação", sub: `${esc(x.nome)} · escolha o teste`, volta: [`#/paciente/${x.id}`, x.nome] })}
  <section class="band"><div class="miolo">
    <a class="teste livre-atalho cond-atalho" href="#/condicao?p=${esc(x.id)}"><b>Avaliação por condição clínica</b><span>Escolha a região da lesão e a condição (por exemplo, dor subacromial no ombro): o app guia os testes clínicos com os clusters, os testes funcionais, a amplitude e a força (digitada ou pelo PDF do aplicativo do dinamômetro) e os questionários, e junta tudo no laudo com recomendações.</span></a>
    <a class="teste livre-atalho" href="#/livre?p=${esc(x.id)}"><b>Avaliação livre</b><span>Qualquer movimento, em qualquer posição (em pé, na posição sentada ou em decúbito): o app reconhece o movimento, mede a amplitude com o goniômetro na tela e compara com a referência e com o outro lado. Também: ângulos de todas as articulações, goniômetro em foto e comparação de vídeos.</span></a>
    <h2>Por vídeo <small>câmera ao vivo ou arquivo do celular</small></h2>
    ${GRUPOS.map(g => `<h3>${esc(g)}</h3><div class="testes">${porGrupo(g).map(cartao).join("")}</div>`).join("")}
    <h2>Medidas <small>fita, cronômetro, goniômetro e dinamômetro</small></h2>
    <div class="testes">${CALCULO.map(c => `<a class="teste" href="#/medidas/${esc(c.chave)}?p=${esc(x.id)}"><b>${esc(c.nome)}</b><span>${esc(c.modo)} · ${esc(GRUPO_CALC[c.chave] || "")}</span></a>`).join("")}</div>
    <h2>Baterias <small>conferem os critérios com os testes já feitos</small></h2>
    <div class="testes">${Object.entries(listarBaterias()).map(([bid, b]) => `<a class="teste" href="#/bateria/${esc(bid)}?p=${esc(x.id)}"><b>${esc(b.nome)}</b><span>${esc(b.objetivo)}</span></a>`).join("")}</div>
  </div></section>`;
}

// ------------------------------------------------------------------ preparo de um teste em vídeo
export async function preparar(el, p, q) {
  const t = video(p.cod);
  if (!t) throw new Error("teste não encontrado");
  const x = q.p ? await db.paciente(q.p) : null;
  if (!x) { location.hash = "#/avaliar"; return; }
  const aj = await db.ajustes();
  const [, fi] = ficha(t.cod);
  const mod = t.mod;
  const sel = (id, rot, ops, atual = "", ajuda = "") => `<div class="campo"><label for="${id}">${rot}</label><select id="${id}">${ops.map(([v, n]) => `<option value="${esc(v)}" ${v === atual ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>${ajuda ? `<small>${ajuda}</small>` : ""}</div>`;
  el.innerHTML = `${abre({ titulo: t.nome, sub: `${esc(x.nome)} · ${esc(mod.DESCRICAO)}`, volta: [`#/avaliar?p=${x.id}`, "Escolher outro teste"] })}
  <section class="band"><div class="miolo">
    ${!x.consentimento?.video ? `<div class="erro-caixa"><b>Sem consentimento registrado.</b> Registre a autorização do paciente para filmar em <a href="#/paciente/${esc(x.id)}/editar">Editar paciente</a> antes de gravar.</div>` : ""}
    <div class="grade2" style="align-items:start;gap:16px 32px">
      <div>
        <h2>Opções</h2>
        ${t.variantes ? sel("variante", "Variação", t.variantes) : ""}
        ${sel("vista", "Vista da câmera", [["", "Detectar sozinho"], ...mod.VISTAS.map(v => [v, v === "frontal" ? "Frontal (de frente ou de costas)" : "Sagital (de lado)"])], "", "O lado e a vista mudam os critérios usados.")}
        ${t.perna ? sel("perna", "Lado testado", [["", "Detectar sozinho"], ["D", "Direito"], ["E", "Esquerdo"]]) : ""}
        ${t.esteira ? `<div class="campo"><label for="esteira">Velocidade da esteira (km/h)</label><input id="esteira" type="number" inputmode="decimal" step="0.1" min="0" max="30" placeholder="Em branco se for no chão"></div>` : ""}
        <div class="grade2"><div class="campo"><label for="altura">Altura (cm)</label><input id="altura" type="number" inputmode="decimal" step="0.5" value="${esc(x.altura ?? "")}"><small>Para medidas em cm.</small></div>
        <div class="campo"><label for="data">Data da avaliação</label><input id="data" type="date" value="${hoje()}"></div></div>
        <label class="check"><input type="checkbox" id="desfocar" ${aj.desfocar ? "checked" : ""}><span>Desfocar o rosto nas imagens do laudo</span></label>
      </div>
      <div>
        <h2>Como filmar</h2>
        <p>${esc(mod.GRAVACAO)}</p>
        ${["marcha", "corrida"].includes(t.cod) ? `<p class="info-caixa"><b>Ciclo ${t.cod === "marcha" ? "da marcha" : "da corrida"}:</b> de lado, o resultado mostra os marcadores biomecânicos (acrômio, trocânter maior, epicôndilo lateral, maléolo lateral, calcâneo e antepé), o centro de massa, as fases do ciclo, as curvas de cada lado e os quadros-chave. Filme pelo menos 3 passadas completas de cada pé, com o corpo inteiro e os pés na imagem.${x.sexo === "feminino" || x.sexo === "masculino" ? "" : " Com o sexo no cadastro, o centro de massa usa a tabela de cada sexo."}</p>` : ""}
        ${fi?.execucao?.length ? `<details><summary>Execução do teste</summary><ul class="lista">${fi.execucao.map(e => `<li>${esc(e)}</li>`).join("")}</ul></details>` : ""}
        <p><a href="#/biblioteca/${esc(t.cod)}">Aula completa do teste</a></p>
      </div>
    </div>
    <h2>Gravar ou enviar</h2>
    <div class="cartoes">
      <div class="card"><h3>Câmera ao vivo</h3><p class="meta">Esqueleto e ângulos na tela enquanto filma; ao parar, a análise sai na hora.</p><div class="rod"><button class="prim" id="ir-camera">Abrir a câmera</button></div></div>
      <div class="card"><h3>Vídeo do celular</h3><p class="meta">MP4 ou MOV. A análise roda aqui no aparelho, quadro a quadro, com o modelo mais preciso.</p>
        <div class="campo"><label for="arquivo">Arquivo de vídeo</label><input id="arquivo" type="file" accept="video/*"></div>
        <details><summary>Câmera lenta e precisão</summary>
          ${sel("lenta", "O vídeo já está desacelerado?", [["", "Não (velocidade normal ou câmera lenta original)"], ["120", "Sim, gravado a 120 qps"], ["240", "Sim, gravado a 240 qps"]], "", "Para vídeos de câmera lenta exportados mais lentos: os tempos voltam ao tempo real.")}
          ${sel("precisao", "Modelo", [["normal", "Completo (mais preciso)"], ["rapida", "Leve (mais rápido)"]], aj.precisao || "normal")}
        </details>
        <div class="rod"><button class="prim" id="analisar" disabled>Analisar o vídeo</button></div></div>
    </div>
    <div id="andamento"></div>
  </div></section>`;
  const val = id => $(`#${id}`, el)?.value?.trim() || "";
  const opcoes = () => {
    const op = {};
    const vari = val("variante");
    if (t.variantes) { op.variante = vari || t.variantes[0][0] || undefined; op.teste_pedido = vari || t.cod; }
    if (val("vista")) op.vista = val("vista");
    if (val("perna")) op.perna = val("perna");
    if (val("altura")) op.altura = Number(val("altura").replace(",", "."));
    if (x.massa) op.massa = x.massa;
    if (val("esteira")) op.velocidade_esteira = Number(val("esteira").replace(",", "."));
    for (const k of Object.keys(op)) if (op[k] === undefined || op[k] === "" || Number.isNaN(op[k])) delete op[k];
    return op;
  };
  $("#ir-camera", el).onclick = () => {
    const prm = new URLSearchParams({ p: x.id, data: val("data") || hoje(), desfocar: $("#desfocar", el).checked ? "1" : "0", op: JSON.stringify(opcoes()) });
    location.hash = `#/camera/${t.cod}?${prm}`;
  };
  const arq = $("#arquivo", el);
  arq.onchange = () => { $("#analisar", el).disabled = !arq.files?.length; };
  let ctrl = null;
  $("#analisar", el).onclick = async () => {
    const file = arq.files?.[0];
    if (!file) return;
    const and = $("#andamento", el);
    ctrl = new AbortController();
    and.innerHTML = `<div class="progresso" role="status"><b id="fase">Preparando…</b><div class="barra"><i id="barra"></i></div><span id="det" class="nota"></span><div><button class="pequeno" id="cancelar">Cancelar</button></div></div>`;
    and.scrollIntoView({ behavior: "smooth", block: "center" });
    $("#cancelar", and).onclick = () => ctrl.abort();
    $("#analisar", el).disabled = true;
    const fases = { modelo: "Carregando o modelo de pose…", rastreando: "Marcando os pontos do corpo quadro a quadro…", analisando: "Calculando ângulos, repetições e critérios…", guardando: "Guardando o vídeo e as imagens…" };
    try {
      const rec = await analisarVideo({ blob: file, cod: t.cod, op: opcoes(), paciente: x, data: val("data") || hoje(), origem: "arquivo",
        precisao: val("precisao") || "normal", camLenta: val("lenta") ? Number(val("lenta")) : null, desfocar: $("#desfocar", el).checked, sinal: ctrl.signal, nomeArquivo: file.name,
        aoProgresso: pr => {
          $("#fase", and).textContent = fases[pr.fase] || "";
          if (pr.n && pr.i !== undefined) {
            $("#barra", and).style.width = `${(100 * pr.i / pr.n).toFixed(1)}%`;
            $("#det", and).textContent = pr.fase === "rastreando" ? `${pr.i} de ${pr.n} quadros · corpo encontrado em ${pr.achados}${pr.resta ? ` · cerca de ${Math.ceil(pr.resta)} s restantes` : ""}` : "";
          }
        } });
      avisar("Análise pronta.");
      location.hash = `#/resultado/${rec.id}`;
    } catch (e) {
      console.error(e);
      if (e.name === "AbortError") { and.innerHTML = `<p class="nota">Análise cancelada.</p>`; }
      else and.innerHTML = `<div class="erro-caixa"><b>Não deu para analisar este vídeo.</b><p>${esc(cap(avisoApp(e.message || String(e))))}</p><p>Confira o enquadramento (corpo inteiro, câmera parada, boa luz), a vista e o lado escolhidos.</p></div>`;
      $("#analisar", el).disabled = false;
    }
  };
  return () => ctrl?.abort();
}
