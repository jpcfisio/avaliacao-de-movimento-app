// Câmera ao vivo: esqueleto e ângulos sobre a imagem, medidores com as faixas do protocolo, contador de
// repetições e gravação. Ao parar, os pontos de cada quadro vão direto para a análise (sem rastrear de novo).
import { esc, $, $$, avisar, f, esperar, cap } from "../util.js";
import * as db from "../db.js";
import { video } from "../catalogo.js";
import { RastreioAoVivo, reamostrar } from "../rastreio.js";
import { PainelAoVivo, razaoVista } from "../aovivo.js";
import { esqueleto, rotulos, pxTela, marcadores, simboloCM } from "../desenho.js";
import { centroMassa, tabelaCM } from "../motor/ciclo.js";
import { medidor } from "../graficos.js";
import { analisarVideo } from "../analise.js";
import { avisoApp } from "../laudo.js";

const MAX_S = 180;
const NOME_L = { D: "dir.", E: "esq." };

export async function camera(el, p, q) {
  const t = video(p.cod);
  const x = q.p ? await db.paciente(q.p) : null;
  if (!t || !x) { location.hash = "#/avaliar"; return; }
  const op = JSON.parse(q.op || "{}");
  const data = q.data, desfocar = q.desfocar === "1";
  const mod = t.mod;
  let vista = op.vista || mod.VISTAS[0];
  el.innerHTML = `<section class="band"><div class="miolo">
    <p><a href="#/teste/${esc(t.cod)}?p=${esc(x.id)}">← ${esc(t.nome)}</a></p>
    <h1 style="font-size:clamp(26px,4vw,38px)">${esc(t.nome)} <small style="font:400 18px Archivo,sans-serif;color:var(--ink2)">${esc(x.nome)}</small></h1>
    <div class="palco">
      <div>
        <div class="tela-video espelho" id="tv"><video id="v" playsinline muted autoplay></video><canvas id="c" width="16" height="9"></canvas>
          <span class="selo" id="selo">Abrindo a câmera…</span><div class="contagem" id="contagem" hidden></div><div class="msg" id="msg" hidden></div></div>
        <div class="controles">
          <button class="gravar" id="gravar" aria-pressed="false" aria-label="Começar a gravar" disabled></button>
          <span class="nota-grande" id="tempo" aria-live="off">0:00</span>
          <div class="seg" role="group" aria-label="Vista">${mod.VISTAS.map(v => `<button type="button" data-vista="${v}" aria-pressed="${v === vista}">${v === "frontal" ? "Frontal" : "Sagital"}</button>`).join("")}</div>
          <button class="pequeno" id="trocar" type="button">Trocar câmera</button>
          <button class="pequeno" id="espelhar" type="button" aria-pressed="true">Espelhar</button>
        </div>
        <label class="check"><input type="checkbox" id="conta3" checked><span>Contagem de 3 segundos antes de gravar</span></label>
        <p class="nota">${esc(mod.GRAVACAO)}</p>
      </div>
      <aside class="painel" id="painel" aria-live="polite"><p class="nota">Os medidores aparecem quando o corpo estiver na imagem.</p></aside>
    </div>
    <div id="andamento"></div>
  </div></section>`;
  const v = $("#v", el), cv = $("#c", el), ctx = cv.getContext("2d"), selo = $("#selo", el), msg = $("#msg", el);
  const painel = new PainelAoVivo(t.cod, vista);
  let vistaEscolhida = !!op.vista;
  let stream = null, facing = "environment", RT = null, gravador = null, partes = [], t0 = 0, relogio = null, ultimoPainel = 0, ocupado = false, ativo = true;
  const mostrar = (m) => { msg.hidden = !m; msg.textContent = m || ""; };
  // marcha e corrida: marcadores biomecânicos e centro de massa (com o rastro dos últimos 0,7 s) por cima do esqueleto.
  // O lado perto da câmera é o da perna mais visível para o modelo (média suavizada).
  const ciclo = ["marcha", "corrida"].includes(t.cod), TCM = ciclo ? tabelaCM(x?.sexo) : null, rastroCM = [];
  const VIS_PERNA = { E: [23, 25, 27, 29, 31], D: [24, 26, 28, 30, 32] };
  let difVis = 0;
  function desenharCiclo(a, k) {
    if (a.vis) {
      const m = l => VIS_PERNA[l].reduce((s, i) => s + (Number.isFinite(a.vis[i]) ? a.vis[i] : 0), 0) / 5;
      difVis = 0.85 * difVis + 0.15 * (m("E") - m("D"));
    }
    marcadores(ctx, a.xy, { vista, perto: difVis >= 0 ? "E" : "D", raio: Math.max(3, 4.5 * k) });
    const cm = centroMassa(a.xy, x?.sexo, TCM), agora = performance.now();
    if (Number.isFinite(cm[0]) && Number.isFinite(cm[1])) rastroCM.push([cm[0], cm[1], agora]);
    while (rastroCM.length && agora - rastroCM[0][2] > 700) rastroCM.shift();
    simboloCM(ctx, cm, { raio: Math.max(5, 7 * k), rastro: rastroCM });
  }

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

  // vista detectada sozinha pelos primeiros quadros, até a pessoa escolher nos botões
  const razoes = [];
  function detectarVista(a) {
    if (vistaEscolhida || !a.xy || mod.VISTAS.length < 2) return;
    const r = razaoVista(a.xy);
    if (!Number.isFinite(r)) return;
    razoes.push(r); if (razoes.length > 24) razoes.shift();
    if (razoes.length < 8) return;
    const m = [...razoes].sort((p, q) => p - q)[razoes.length >> 1];
    const nova = m > 0.32 ? "frontal" : (m < 0.2 ? "sagital" : null);
    if (nova && nova !== vista && mod.VISTAS.includes(nova)) {
      vista = nova;
      painel.trocarVista(vista);
      for (const o of $$("[data-vista]", el)) o.setAttribute("aria-pressed", String(o.dataset.vista === vista));
      avisar(`Vista ${vista} detectada. Toque em ${vista === "frontal" ? "Sagital" : "Frontal"} se estiver errado.`);
    }
  }
  function desenhar(a) {
    if (!ativo) return;
    detectarVista(a);
    if (cv.width !== v.videoWidth || cv.height !== v.videoHeight) { cv.width = v.videoWidth || 16; cv.height = v.videoHeight || 9; }
    ctx.clearRect(0, 0, cv.width, cv.height);
    const res = painel.atualizar(a);
    if (a.xy) {
      const k = pxTela(cv);
      esqueleto(ctx, a.xy, { vis: a.vis, espessura: Math.max(2, 3 * k), alfa: ciclo ? 0.45 : 1 });
      if (ciclo) desenharCiclo(a, k);
      rotulos(ctx, a.xy, res.rotulos, { espelhado: $("#tv", el).classList.contains("espelho"), fonte: Math.round(15 * k) });
    }
    const agora = performance.now();
    if (agora - ultimoPainel > 120) { ultimoPainel = agora; pintarPainel(res); }
  }
  function pintarPainel(res) {
    const P = $("#painel", el);
    const cad = painel.cadencia;
    const contar = painel.modo ? `<div class="reps"><b>${painel.reps}</b><span>${painel.modo === "passos" ? "passos" : "repetições"}${cad ? ` · ${f(cad, 0)} passos/min` : ""}</span></div>` : "";
    const lin = res.linhas.map(l => {
      const vals = l.valores.filter(x => Number.isFinite(x.v));
      const pior = vals.reduce((m, x) => (m === null || Math.abs(x.v) > Math.abs(m.v) ? x : m), null);
      return `<div class="gauge"><div class="lin"><span>${esc(l.nome)}</span><span class="val">${vals.length ? vals.map(x => `<span class="${x.lado ? `lado-${x.lado.toLowerCase()}` : ""}">${x.lado && l.lados === true ? `${NOME_L[x.lado]} ` : ""}${f(x.v, 0)}°</span>`).join(" · ") : "—"}</span></div>${medidor(pior?.v, l.fx)}</div>`;
    }).join("");
    P.innerHTML = `${contar}${res.pessoa ? "" : `<p class="nota">Corpo não encontrado: afaste a câmera e enquadre o corpo inteiro.</p>`}${lin}
      <p class="nota">Leitura aproximada de cada quadro (modelo leve). Os números do laudo saem da análise completa depois de gravar. Lado direito em azul, esquerdo em laranja.</p>
      <p class="nota">${RT ? `${RT.qps} quadros/s` : ""}</p>`;
  }

  async function iniciar() {
    try {
      await abrirCamera();
      selo.textContent = "Carregando o modelo…";
      RT = new RastreioAoVivo(v, { precisao: "rapida", aoQuadro: desenhar });
      await RT.iniciar();
      selo.textContent = "Pronto";
      $("#gravar", el).disabled = false;
    } catch (e) {
      console.error(e);
      selo.textContent = "Câmera indisponível";
      const nome = e.name === "NotAllowedError" ? "A permissão da câmera foi negada. Libere a câmera para este site nas configurações do navegador." : (e.name === "NotFoundError" ? "Nenhuma câmera encontrada neste aparelho." : `Não consegui abrir a câmera: ${e.message}`);
      $("#andamento", el).innerHTML = `<div class="erro-caixa"><p><b>${esc(nome)}</b></p><p>Você ainda pode filmar com o aplicativo da câmera do celular e enviar o vídeo.</p><a class="botao prim" href="#/teste/${esc(t.cod)}?p=${esc(x.id)}">Enviar um vídeo</a></div>`;
    }
  }

  const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const tipoMime = () => ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find(m => globalThis.MediaRecorder?.isTypeSupported?.(m)) || "";

  async function comecar() {
    if (!x.consentimento?.video && !confirm("O consentimento para filmar não está registrado no cadastro. Gravar mesmo assim?")) return;
    const b = $("#gravar", el);
    b.disabled = true;
    if ($("#conta3", el).checked) {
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
    painel.zerar();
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
    and.innerHTML = `<div class="progresso" role="status"><b>Analisando a gravação…</b><div class="barra"><i style="width:60%"></i></div></div>`;
    try {
      const dados = reamostrar(amostras, t0, t1, { fpsMax: mod.FPS_MAX ?? 60, quadrosMax: mod.QUADROS_MAX ?? 1800 });
      const opv = { ...op };
      if (vistaEscolhida) opv.vista = vista;
      const rec = await analisarVideo({ blob, cod: t.cod, op: opv, paciente: x, data, origem: "camera", dadosPose: dados, desfocar, precisao: "rapida" });
      avisar("Análise pronta.");
      location.hash = `#/resultado/${rec.id}`;
    } catch (e) {
      console.error(e);
      and.innerHTML = `<div class="erro-caixa"><b>Não deu para analisar esta gravação.</b><p>${esc(cap(avisoApp(e.message || String(e))))}</p><p>Confira se o corpo inteiro aparece, a câmera está parada e a vista está certa, e grave de novo.</p></div>`;
      selo.textContent = "Pronto";
      b.disabled = false;
      $("#tempo", el).textContent = "0:00";
    } finally { ocupado = false; }
  }

  $("#gravar", el).onclick = () => (gravador && gravador.state === "recording" ? parar() : comecar());
  for (const bt of $$("[data-vista]", el)) bt.onclick = () => {
    vista = bt.dataset.vista; vistaEscolhida = true;
    for (const o of $$("[data-vista]", el)) o.setAttribute("aria-pressed", String(o === bt));
    painel.trocarVista(vista);
  };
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
  iniciar();
  return async () => {
    ativo = false;
    clearInterval(relogio);
    try { if (gravador?.state === "recording") gravador.stop(); } catch { /* nada */ }
    RT?.parar();
    stream?.getTracks().forEach(k => k.stop());
  };
}
