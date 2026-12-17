// Avaliação livre: sem protocolo e sem critérios. Câmera ao vivo com os ângulos de todas as articulações
// (dos dois lados), análise de um vídeo do celular e o resultado: replay com esqueleto e ângulos,
// gráficos, tabela de amplitudes, momentos marcados e medidas do goniômetro. Tudo entra no laudo da sessão.
import { esc, $, $$, avisar, f, hoje, dataBR, horaBR, cap, esperar, baixar, nomeArquivo } from "../util.js";
import * as db from "../db.js";
import { abre, resumoRec, ICONE } from "./comum.js";
import { RastreioAoVivo, reamostrar, abrirVideo, buscar } from "../rastreio.js";
import { esqueleto, rotulos, pxTela, capturarQuadro, borrarRosto } from "../desenho.js";
import { analisarLivreVideo, rotulosCor, pontosNoQuadro, quadroNoTempo, tempoDoQuadro, momentoPrincipal, legendaMomento } from "../analise.js";
import * as LV from "../motor/livre.js";
import { Doc, tabelaLivre, graficosLivre, seriesDoReplay, blocoGoniometria, blocoComparacoes, avisoApp } from "../laudo.js";
import { Relogio } from "../relogio.js";

const MAX_S = 120;
const fmt = v => (Number.isFinite(v) ? `${Math.round(v)}°` : "—");
const ORIGEM = { camera: "câmera ao vivo", arquivo: "vídeo enviado", foto: "foto" };
const selectHTML = (id, rot, ops, atual = "", ajuda = "") => `<div class="campo"><label for="${id}">${rot}</label><select id="${id}">${ops.map(([v, n]) => `<option value="${esc(v)}" ${v === atual ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>${ajuda ? `<small>${ajuda}</small>` : ""}</div>`;

// ------------------------------------------------------------------ painel de ângulos (ao vivo e replay)
// todas as famílias da vista, com a caixa "mostrar no vídeo" e o valor do quadro atual de cada lado
function painelHTML(vista, ids) {
  const fams = LV.familiasDa(vista);
  const grupos = LV.GRUPOS.map(([g, nome]) => [nome, fams.filter(F => F.grupo === g)]).filter(([, fs]) => fs.length);
  return `<div class="conjuntos" role="group" aria-label="Mostrar no vídeo">${Object.entries(LV.CONJUNTOS).map(([k, c]) => `<button type="button" class="pequeno" data-conj="${k}">${esc(c.nome)}</button>`).join("")}</div>
    <div class="ang cab" aria-hidden="true"><span></span><span class="nome">Ângulo</span><span class="vals"><span class="lado-d">dir.</span><span class="lado-e">esq.</span></span></div>
    ${grupos.map(([nome, fs]) => `<div><p class="grupo-tit">${esc(nome)}</p><div class="angs">${fs.map(F => {
      const d = LV.def(F, vista);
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
function ligarPainel(raiz, vista, obter, aoMudar) {
  for (const cx of raiz.querySelectorAll("input[data-id]")) cx.onchange = () => {
    const ids = [...raiz.querySelectorAll("input[data-id]:checked")].map(c => c.dataset.id);
    aoMudar(ids);
  };
  for (const b of raiz.querySelectorAll("[data-conj]")) b.onclick = () => {
    const ids = LV.conjunto(b.dataset.conj, vista);
    for (const cx of raiz.querySelectorAll("input[data-id]")) cx.checked = ids.includes(cx.dataset.id);
    aoMudar(ids);
  };
  return obter;
}

// ------------------------------------------------------------------ início da avaliação livre
export async function hub(el, p, q) {
  const ps = await db.pacientes();
  const aj = await db.ajustes();
  el.innerHTML = `${abre({ titulo: "Avaliação livre", sub: "Sem protocolo e sem critérios: filme qualquer movimento e veja os ângulos de todas as articulações, dos dois lados, ao vivo ou num vídeo." })}
  <section class="band"><div class="miolo">
    <div class="grade2">
      <div class="campo"><label for="pac">Paciente</label><select id="pac"><option value="">Sem paciente (só ver, sem guardar)</option>${ps.map(x => `<option value="${esc(x.id)}" ${x.id === q.p ? "selected" : ""}>${esc(x.nome)}</option>`).join("")}</select><small>Para guardar no laudo, escolha o paciente. <a href="#/paciente/novo">Cadastrar paciente</a></small></div>
      <div class="campo"><label for="mov">Movimento (opcional)</label><input id="mov" autocomplete="off" placeholder="Ex.: agachamento, arremesso, corrida" value="${esc(q.mov || "")}"></div>
      ${selectHTML("vista", "Vista da câmera", [["", "Detectar sozinho"], ["sagital", "Sagital (de lado)"], ["frontal", "Frontal (de frente ou de costas)"]], q.vista || "", "Muda o nome e o sinal de cada ângulo.")}
      <div class="campo"><label for="data">Data</label><input id="data" type="date" value="${hoje()}"></div>
    </div>
    <label class="check"><input type="checkbox" id="desfocar" ${aj.desfocar ? "checked" : ""}><span>Desfocar o rosto nas imagens do laudo</span></label>
    <div id="cons"></div>
    <div class="cartoes" style="margin-top:14px">
      <div class="card"><h3>Câmera ao vivo</h3><p class="meta">Esqueleto e ângulos na tela enquanto filma. Grave para ver gráficos e amplitudes e guardar no laudo.</p><div class="rod"><button class="prim" id="ir-camera">Abrir a câmera</button></div></div>
      <div class="card"><h3>Vídeo do celular</h3><p class="meta">MP4 ou MOV. A análise roda aqui no aparelho, quadro a quadro.</p>
        <div class="campo"><label for="arquivo">Arquivo de vídeo</label><input id="arquivo" type="file" accept="video/*"></div>
        <details><summary>Câmera lenta e precisão</summary>
          ${selectHTML("lenta", "O vídeo já está desacelerado?", [["", "Não (velocidade normal ou câmera lenta original)"], ["120", "Sim, gravado a 120 qps"], ["240", "Sim, gravado a 240 qps"]], "", "Para vídeos de câmera lenta exportados mais lentos: os tempos voltam ao tempo real.")}
          ${selectHTML("precisao", "Modelo", [["normal", "Completo (mais preciso)"], ["rapida", "Leve (mais rápido)"]], aj.precisao || "normal")}
        </details>
        <p class="nota" id="nota-arq">Escolha o paciente para analisar e guardar o vídeo.</p>
        <div class="rod"><button class="prim" id="analisar" disabled>Analisar o vídeo</button></div></div>
      <div class="card"><h3>Goniômetro</h3><p class="meta">Toque em três pontos de uma foto ou de um quadro do vídeo para medir um ângulo.</p><div class="rod"><a class="botao prim" id="ir-gonio" href="#/goniometro">Abrir o goniômetro</a></div></div>
      <div class="card"><h3>Comparar dois vídeos</h3><p class="meta">Lado a lado e sincronizados: antes e depois, lado direito e esquerdo, paciente e modelo.</p><div class="rod"><a class="botao prim" id="ir-comp" href="#/comparar">Comparar</a></div></div>
    </div>
    <div id="andamento"></div>
    <div id="lista"></div>
  </div></section>`;
  const val = id => $(`#${id}`, el)?.value?.trim() || "";
  const paciente = () => ps.find(x => x.id === val("pac")) || null;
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
    const recs = (await db.avaliacoes(x.id)).filter(r => r.tipo === "livre").reverse();
    L.innerHTML = recs.length ? `<h2>Avaliações livres de ${esc(x.nome)}</h2><div class="sessao"><ul class="itens">${recs.map(r => `<li><span class="tipo">${ICONE.livre}</span><div class="desc"><a href="#/resultado/${esc(r.id)}">${esc(r.nome)}</a><br><small class="meta">${dataBR(r.data)} · ${horaBR(r.criado)} · ${esc(resumoRec(r))}</small></div></li>`).join("")}</ul></div>` : "";
  };
  $("#pac", el).onchange = atualizar;
  arq.onchange = atualizar;
  await atualizar();
  $("#ir-camera", el).onclick = () => {
    const x = paciente();
    const prm = new URLSearchParams({ data: val("data") || hoje(), desfocar: $("#desfocar", el).checked ? "1" : "0" });
    if (x) prm.set("p", x.id);
    if (val("mov")) prm.set("mov", val("mov"));
    if (val("vista")) prm.set("vista", val("vista"));
    location.hash = `#/livre/camera?${prm}`;
  };
  let ctrl = null;
  $("#analisar", el).onclick = async () => {
    const x = paciente(), file = arq.files?.[0];
    if (!x || !file) return;
    const and = $("#andamento", el);
    ctrl = new AbortController();
    and.innerHTML = `<div class="progresso" role="status"><b id="fase">Preparando…</b><div class="barra"><i id="barra"></i></div><span id="det" class="nota"></span><div><button class="pequeno" id="cancelar">Cancelar</button></div></div>`;
    and.scrollIntoView({ behavior: "smooth", block: "center" });
    $("#cancelar", and).onclick = () => ctrl.abort();
    $("#analisar", el).disabled = true;
    const fases = { modelo: "Carregando o modelo de pose…", rastreando: "Marcando os pontos do corpo quadro a quadro…", analisando: "Calculando os ângulos de todas as articulações…", guardando: "Guardando o vídeo e as imagens…" };
    try {
      const op = { movimento: val("mov") };
      if (val("vista")) op.vista = val("vista");
      const rec = await analisarLivreVideo({ blob: file, op, paciente: x, data: val("data") || hoje(), origem: "arquivo", precisao: val("precisao") || "normal",
        camLenta: val("lenta") ? Number(val("lenta")) : null, desfocar: $("#desfocar", el).checked, sinal: ctrl.signal, nomeArquivo: file.name,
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
      if (e.name === "AbortError") and.innerHTML = `<p class="nota">Análise cancelada.</p>`;
      else and.innerHTML = `<div class="erro-caixa"><b>Não deu para analisar este vídeo.</b><p>${esc(cap(avisoApp(e.message || String(e))))}</p><p>Confira o enquadramento: corpo inteiro, câmera parada e boa luz.</p></div>`;
      $("#analisar", el).disabled = false;
    }
  };
  return () => ctrl?.abort();
}

// ------------------------------------------------------------------ câmera ao vivo
export async function camera(el, p, q) {
  const x = q.p ? await db.paciente(q.p) : null;
  const mov = (q.mov || "").trim(), data = q.data || hoje(), desfocar = q.desfocar !== "0";
  let vista = LV.VISTAS.includes(q.vista) ? q.vista : "sagital";
  let vistaEscolhida = LV.VISTAS.includes(q.vista);
  let ids = [...LV.PADRAO[vista]], idsMudados = false;
  el.innerHTML = `<section class="band"><div class="miolo">
    <p><a href="#/livre${x ? `?p=${esc(x.id)}` : ""}">← Avaliação livre</a></p>
    <h1 style="font-size:clamp(26px,4vw,38px)">Avaliação livre <small style="font:400 18px Archivo,sans-serif;color:var(--ink2)">${x ? esc(x.nome) : "sem paciente"}${mov ? ` · ${esc(mov)}` : ""}</small></h1>
    <div class="palco">
      <div>
        <div class="tela-video espelho" id="tv"><video id="v" playsinline muted autoplay></video><canvas id="c" width="16" height="9"></canvas>
          <span class="selo" id="selo">Abrindo a câmera…</span><div class="contagem" id="contagem" hidden></div><div class="msg" id="msg" hidden></div></div>
        <div class="controles">
          ${x ? `<button class="gravar" id="gravar" aria-pressed="false" aria-label="Começar a gravar" disabled></button><span class="nota-grande" id="tempo" aria-live="off">0:00</span>` : ""}
          <div class="seg" role="group" aria-label="Vista">${LV.VISTAS.map(v => `<button type="button" data-vista="${v}" aria-pressed="${v === vista}">${v === "frontal" ? "Frontal" : "Sagital"}</button>`).join("")}</div>
          <button class="pequeno" id="congelar" type="button" aria-pressed="false">Congelar</button>
          <button class="pequeno" id="trocar" type="button">Trocar câmera</button>
          <button class="pequeno" id="espelhar" type="button" aria-pressed="true">Espelhar</button>
        </div>
        ${x ? `<label class="check"><input type="checkbox" id="conta3" checked><span>Contagem de 3 segundos antes de gravar</span></label>`
    : `<p class="info-caixa">Sem paciente, a câmera só mostra os ângulos. Para gravar e guardar no laudo, <a href="#/livre">escolha um paciente</a>.</p>`}
        <p class="nota">De lado (vista sagital): flexão e extensão. De frente ou de costas (vista frontal): valgo, inclinações e abdução. Corpo inteiro na imagem e câmera parada, na altura do quadril.</p>
      </div>
      <aside class="painel" id="painel"><p class="nota" id="sem-corpo">Os ângulos aparecem quando o corpo estiver na imagem.</p><div id="angs"></div><p class="nota">Leitura aproximada de cada quadro (modelo leve). Ao gravar, os números finais saem da análise completa. Lado direito em azul, esquerdo em laranja.</p><p class="nota" id="qps"></p></aside>
    </div>
    <div id="andamento"></div>
  </div></section>`;
  const v = $("#v", el), cv = $("#c", el), ctx = cv.getContext("2d"), selo = $("#selo", el), msg = $("#msg", el);
  const suave = new LV.Suave(0.5), contexto = new LV.Contexto();
  let stream = null, facing = "environment", RT = null, gravador = null, partes = [], t0 = 0, relogio = null, ultimoPainel = 0, ocupado = false, ativo = true, congelado = false;
  const mostrar = m => { msg.hidden = !m; msg.textContent = m || ""; };
  const montarPainel = () => {
    const A = $("#angs", el);
    A.innerHTML = painelHTML(vista, ids);
    ligarPainel(A, vista, null, novos => { ids = novos; idsMudados = true; });
  };
  montarPainel();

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
    if (!idsMudados) ids = [...LV.PADRAO[vista]];
    ids = ids.filter(id => LV.def(LV.FAMILIA[id], vista));
    if (!ids.length) ids = [...LV.PADRAO[vista]];
    for (const o of $$("[data-vista]", el)) o.setAttribute("aria-pressed", String(o.dataset.vista === vista));
    montarPainel();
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
  function desenhar(a) {
    if (!ativo || congelado) return;
    detectarVista(a);
    if (cv.width !== v.videoWidth || cv.height !== v.videoHeight) { cv.width = v.videoWidth || 16; cv.height = v.videoHeight || 9; }
    ctx.clearRect(0, 0, cv.width, cv.height);
    const pts = suave.passo(a.xy);
    const c = pts ? contexto.atualizar(pts) : null;
    if (pts) {
      const k = pxTela(cv);
      esqueleto(ctx, pts, { vis: a.vis, espessura: Math.max(2, 3 * k) });
      rotulos(ctx, pts, rotulosCor(LV.rotulosQuadro(pts, vista, c, ids, { vis: a.vis })), { espelhado: $("#tv", el).classList.contains("espelho"), fonte: Math.round(15 * k) });
    }
    const agora = performance.now();
    if (agora - ultimoPainel > 150) {
      ultimoPainel = agora;
      $("#sem-corpo", el).textContent = pts ? "" : "Corpo não encontrado: afaste a câmera e enquadre o corpo inteiro.";
      $("#sem-corpo", el).hidden = !!pts;
      pintarValores($("#angs", el), pts ? LV.medirQuadro(pts, vista, c) : null);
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
      $("#andamento", el).innerHTML = `<div class="erro-caixa"><p><b>${esc(nome)}</b></p><p>Você ainda pode filmar com o aplicativo da câmera do celular e enviar o vídeo.</p><a class="botao prim" href="#/livre${x ? `?p=${esc(x.id)}` : ""}">Enviar um vídeo</a></div>`;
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
    and.innerHTML = `<div class="progresso" role="status"><b>Calculando os ângulos de todas as articulações…</b><div class="barra"><i style="width:60%"></i></div></div>`;
    try {
      const dados = reamostrar(amostras, t0, t1, { fpsMax: 60, quadrosMax: 3600 });
      const op = { movimento: mov };
      if (vistaEscolhida) op.vista = vista;
      const rec = await analisarLivreVideo({ blob, op, paciente: x, data, origem: "camera", dadosPose: dados, desfocar, precisao: "rapida" });
      if (idsMudados) {   // o que a pessoa escolheu ver ao vivo vale também no resultado
        const sel = ids.filter(id => LV.def(LV.FAMILIA[id], rec.resultado.vista));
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

// ------------------------------------------------------------------ resultado
export async function resultadoLivre(el, rec) {
  const x = await db.paciente(rec.paciente);
  const d = rec.resultado || {};
  const R = rec.replay;
  const temPose = !!(R?.xy && d.angulos?.length);
  const sub = `${esc(x?.nome || "")} · ${dataBR(rec.data)} · ${horaBR(rec.criado)}${ORIGEM[rec.origem] ? ` · ${ORIGEM[rec.origem]}` : ""}${d.vista ? ` · vista ${esc(d.vista)}` : ""}${d.duracao ? ` · ${f(d.duracao, 1)} s` : ""}`;
  const acoes = `<a class="botao prim" href="#/laudo/${esc(rec.paciente)}/${esc(rec.data)}">Laudo da sessão</a><a class="botao sec" href="#/livre?p=${esc(rec.paciente)}">Nova avaliação livre</a><a class="botao sec" href="#/paciente/${esc(rec.paciente)}">Paciente</a>`;
  el.innerHTML = `${abre({ titulo: rec.nome || "Avaliação livre", sub, volta: [`#/paciente/${rec.paciente}`, x?.nome || "Paciente"], acoes })}<section class="band"><div class="miolo" id="corpo"></div></section>`;
  const corpo = $("#corpo", el);
  let limpar = null;
  const url = rec.video ? await db.urlArquivo(rec.video) : null;
  const series = temPose ? seriesDoReplay(rec) : null;
  let sel = (d.selecionados || []).filter(id => LV.FAMILIA[id] && LV.def(LV.FAMILIA[id], d.vista));
  if (temPose) {
    const relogio = url ? null : new Relogio(R);
    corpo.insertAdjacentHTML("beforeend", `<div class="palco"><div>
      ${url ? `<div class="tela-video" id="tv"><video id="v" src="${url}" playsinline controls preload="auto"></video><canvas id="c" width="16" height="9"></canvas></div>`
    : `<div class="tela-video so-esqueleto" id="tv"><canvas id="c" width="${R.w}" height="${R.h}"></canvas></div>`}
      <div class="controles">${relogio ? `<button class="pequeno prim" id="tocar" type="button">Tocar</button><input type="range" id="tempo" min="0" max="${relogio.duration.toFixed(3)}" step="0.001" value="0" aria-label="Momento do movimento">` : ""}
        <div class="seg" role="group" aria-label="Velocidade">${[0.25, 0.5, 1].map(s => `<button type="button" data-vel="${s}" aria-pressed="${s === 1}">${f(s, 2)}×</button>`).join("")}</div>
        <button class="pequeno" id="volta1" type="button" aria-label="Quadro anterior">◀ quadro</button><button class="pequeno" id="vai1" type="button" aria-label="Próximo quadro">quadro ▶</button>
        <label class="check" style="margin:0"><input type="checkbox" id="esq" checked><span>Esqueleto e ângulos</span></label></div>
      <div class="botoes" style="margin-top:10px"><button class="pequeno" id="marcar" type="button">Marcar este momento</button>
        <button class="pequeno" id="gonio" type="button">Goniômetro neste quadro</button><a class="botao pequeno" href="#/comparar?p=${esc(rec.paciente)}&a=${esc(rec.id)}">Comparar com outro vídeo</a></div>
      ${!url ? `<p class="nota">O vídeo desta avaliação ficou no aparelho onde foi gravado (para vê-lo aqui, ligue “Guardar também os vídeos na nuvem” em Ajustes naquele aparelho). Acima, só o esqueleto.</p>` : ""}
      </div>
      <aside class="painel"><div class="agora-lin"><b>Neste quadro</b> <span class="nota" id="instante">0,00 s</span></div><div id="angs"></div></aside></div>`);
    const A = $("#angs", corpo);
    let guardarSel = null;
    const montarPainel = () => {
      A.innerHTML = painelHTML(d.vista, sel);
      ligarPainel(A, d.vista, null, novos => {
        sel = novos;
        rec.resultado.selecionados = sel;
        clearTimeout(guardarSel);
        guardarSel = setTimeout(() => db.salvarAvaliacao(rec).catch(console.warn), 600);
        desenharGraficos();
        pintarAgora?.();
      });
    };
    montarPainel();
    corpo.insertAdjacentHTML("beforeend", `<h2>Ao longo do vídeo <small>toque no gráfico para ir ao momento</small></h2><div id="grafs"></div>`);
    let graficos = [], pintarAgora = null;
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
    limpar = ligarReplayLivre(corpo, rec, series, () => sel, relogio, g => { pintarAgora = g; }, () => graficos);
    $("#marcar", corpo).onclick = () => marcarMomento(corpo, rec, series, () => sel, relogio);
    $("#gonio", corpo).onclick = () => {
      const v = relogio || $("#v", corpo);
      location.hash = `#/goniometro?p=${encodeURIComponent(rec.paciente)}&a=${encodeURIComponent(rec.id)}&t=${v.currentTime.toFixed(3)}`;
    };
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
  const outra = d.vista === "sagital" ? "frontal" : "sagital";
  corpo.insertAdjacentHTML("beforeend", `<section class="so-tela"><h2>Mais opções</h2>
    <div class="grade2" style="align-items:end"><div class="campo"><label for="nmov">Movimento</label><input id="nmov" value="${esc(d.movimento || "")}" placeholder="Ex.: agachamento" autocomplete="off"></div><div class="campo"><button id="renomear" type="button">Salvar o nome</button></div></div>
    <div class="botoes">${temPose ? `<button id="revista" type="button">Medir como vista ${outra}</button>` : ""}
    ${temPose && url ? `<button id="exportar" type="button">Baixar vídeo anotado</button>` : ""}${url ? `<button id="baixar-orig" type="button">Baixar vídeo original</button>` : ""}
    <button class="perigo" id="apagar" type="button">Apagar esta avaliação</button></div><div id="exp"></div></section>`);
  $("#renomear", corpo).onclick = async () => {
    const m = $("#nmov", corpo).value.trim();
    rec.resultado.movimento = m;
    rec.nome = m ? `Avaliação livre · ${m}` : (rec.origem === "foto" ? "Goniômetro em foto" : "Avaliação livre");
    await db.salvarAvaliacao(rec);
    avisar("Nome salvo.");
    $(".abre h1", el).textContent = rec.nome;
  };
  const rv = $("#revista", corpo);
  if (rv) rv.onclick = async () => {
    if (!confirm(`Medir de novo como vista ${outra}? Os nomes e os sinais dos ângulos mudam; o vídeo não é rastreado de novo.`)) return;
    const base = { n: R.n, fps: R.fps, cobertura: d.cobertura, vista_detectada: d.vista_detectada, razao_vista: d.razao_vista, lado_perto: d.lado_perto,
      vis_pontos: d.vis_pontos, trocas: d.trocas, vista_escolhida: outra };
    const { resultado: novo } = LV.medirLivre(R.xy, base, outra, { movimento: d.movimento });
    rec.resultado = { ...novo, opcoes: { ...(d.opcoes || {}), vista: outra } };
    // a imagem principal mostrava os ângulos da outra vista: captura de novo
    if (rec.quadros?.extremo) { await db.apagarArquivo(rec.quadros.extremo); delete rec.quadros.extremo; delete rec.legendas?.extremo; }
    if (url) await capturarPrincipal(rec).catch(console.warn);
    await db.salvarAvaliacao(rec);
    avisar(`Medido como vista ${outra}.`);
    location.hash = `#/resultado/${rec.id}?v=${Date.now()}`;   // o roteador limpa a tela atual e abre de novo
  };
  const bo = $("#baixar-orig", corpo);
  if (bo) bo.onclick = async () => {
    const b = await db.arquivo(rec.video);
    if (b) baixar(b, nomeArquivo(`${rec.nome} ${rec.data}.${(b.type || "").includes("mp4") ? "mp4" : "webm"}`));
  };
  const ex = $("#exportar", corpo);
  if (ex) ex.onclick = () => exportarAnotadoLivre($("#exp", corpo), rec, series, sel);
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

function ligarReplayLivre(raiz, rec, series, obterSel, relogio, aoPintar, obterGraficos) {
  const v = relogio || $("#v", raiz), cv = $("#c", raiz), ctx = cv.getContext("2d"), R = rec.replay, vista = rec.resultado.vista;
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
    if (mostrar) {
      const pts = pontosNoQuadro(R, i);
      const naTela = pxTela(cv), e = cv.width / R.w;
      if (pts) {
        esqueleto(ctx, pts, { esc: e, espessura: Math.max(2, 3 * naTela) });
        rotulos(ctx, pts, rotulosCor(LV.rotulosQuadro(pts, vista, { d: series.ctx.d[i], r: series.ctx.r[i] }, obterSel())), { esc: e, fonte: Math.round(15 * naTela) });
      }
    }
    if (rng && document.activeElement !== rng) rng.value = String(t);
    const agora = performance.now();
    if (agora - ultimoPainel > 100) {
      ultimoPainel = agora;
      pintarValores($("#angs", raiz), valoresNoQuadro(series, i));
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

// imagem de um quadro com o esqueleto e os ângulos escolhidos (do vídeo ou, sem vídeo, só do esqueleto)
async function imagemDoQuadro(rec, series, i, sel) {
  const R = rec.replay, vista = rec.resultado.vista;
  const pts = pontosNoQuadro(R, i);
  const itens = rotulosCor(LV.rotulosQuadro(pts, vista, { d: series.ctx.d[i], r: series.ctx.r[i] }, sel));
  const desfocar = rec.quadrosDesfocados !== false;
  if (rec.video) {
    const blob = await db.arquivo(rec.video);
    if (blob) {
      const V = await abrirVideo(blob);
      try {
        await buscar(V.v, Math.min(tempoDoQuadro(R, i), Math.max(0, V.dur - 0.001)));
        return await capturarQuadro(V.v, pts, { wPts: R.w, rosto: desfocar, rotulosItens: itens });
      } finally { V.fechar(); }
    }
  }
  const e = Math.min(1, 720 / Math.max(R.w, R.h));
  const c = document.createElement("canvas");
  c.width = Math.round(R.w * e); c.height = Math.round(R.h * e);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#1c261b"; ctx.fillRect(0, 0, c.width, c.height);
  esqueleto(ctx, pts, { esc: c.width / R.w, espessura: Math.max(3, Math.round(c.width / 130)) });
  rotulos(ctx, pts, itens, { esc: c.width / R.w });
  return new Promise(ok => c.toBlob(b => ok(b), "image/jpeg", 0.85));
}

async function capturarPrincipal(rec) {
  const series = seriesDoReplay(rec);
  const mp = momentoPrincipal(rec.resultado);
  if (!series || !mp || mp.i === null) return;
  const img = await imagemDoQuadro(rec, series, mp.i, rec.resultado.selecionados || []);
  if (!img) return;
  rec.quadros = { ...(rec.quadros || {}), extremo: await db.guardarArquivo(img, "image/jpeg") };
  rec.legendas = { ...(rec.legendas || {}), extremo: legendaMomento(mp, mp.i / rec.replay.fps) };
}

async function marcarMomento(raiz, rec, series, obterSel, relogio) {
  const v = relogio || $("#v", raiz), R = rec.replay;
  v.pause();
  const i = quadroNoTempo(R, v.currentTime);
  const b = $("#marcar", raiz);
  b.disabled = true;
  try {
    const sel = obterSel();
    const img = await imagemDoQuadro(rec, series, i, sel);
    if (!img) throw new Error("não consegui gerar a imagem");
    const vals = valoresNoQuadro(series, i);
    const partes = sel.slice(0, 3).map(id => {
      const F = LV.FAMILIA[id], df = LV.def(F, rec.resultado.vista), x = vals[id] || {};
      if (!F.lados) return Number.isFinite(x.G) ? `${df.nome} ${fmt(x.G)}` : null;
      const l = [["D", "dir."], ["E", "esq."]].filter(([k]) => Number.isFinite(x[k])).map(([k, n]) => `${n} ${fmt(x[k])}`);
      return l.length ? `${df.nome} ${l.join(" / ")}` : null;
    }).filter(Boolean);
    const legenda = `${f(i / R.fps, 2)} s${partes.length ? ` · ${partes.join(" · ")}` : ""}`;
    rec.momentos = [...(rec.momentos || []), { imagem: await db.guardarArquivo(img, "image/jpeg"), t: i / R.fps, i, legenda }];
    await db.salvarAvaliacao(rec);
    avisar("Momento marcado. Ele entra no laudo.");
    await raiz._detalhes?.();
  } catch (e) { console.error(e); avisar(`Não consegui marcar: ${e.message}`, "erro"); }
  finally { b.disabled = false; }
}

// ------------------------------------------------------------------ vídeo anotado (gravado do canvas, em tempo real)
async function exportarAnotadoLivre(box, rec, series, sel) {
  if (!globalThis.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { avisar("Este navegador não grava vídeo a partir da tela.", "erro"); return; }
  const blob = await db.arquivo(rec.video);
  if (!blob) return;
  const aj = await db.ajustes();
  box.innerHTML = `<div class="progresso"><b>Gravando o vídeo anotado…</b><div class="barra"><i id="bx"></i></div><span class="nota">Leva o tempo do vídeo (em câmera lenta, mais).</span></div>`;
  let V = null;
  try {
    V = await abrirVideo(blob);
    const { v } = V, R = rec.replay, vista = rec.resultado.vista;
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
        if (aj.desfocar) borrarRosto(ctx, pts, { esc: k });
        esqueleto(ctx, pts, { esc: k });
        rotulos(ctx, pts, rotulosCor(LV.rotulosQuadro(pts, vista, { d: series.ctx.d[i], r: series.ctx.r[i] }, sel)), { esc: k, fonte: fs });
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
