// Punho e dedos com o modelo da mão (21 pontos): a câmera ao vivo e o resultado (replay, gráficos, momentos e
// medidas). Dedos: flexão e extensão da MCF, da IFP e da IFD (MCF e IF no polegar) e o movimento ativo total (TAM)
// de cada dedo. Punho: flexão e extensão, desvio radial e ulnar, a partir da posição neutra (o começo do vídeo, o
// "Zerar" da câmera ou o quadro escolhido). Tudo entra no laudo da sessão.
import { esc, $, $$, avisar, f, hoje, dataBR, horaBR, cap, esperar, baixar, nomeArquivo } from "../util.js";
import * as db from "../db.js";
import { abre } from "./comum.js";
import { RastreioMaoAoVivo, reamostrarMao, abrirVideo, buscar } from "../rastreio.js";
import { esqueletoMao, rotulos, pxTela, goniometro, gonioPunho, COR_ROTULO } from "../desenho.js";
import { analisarMaoVideo, imagemMao, quadroNoTempo, tempoDoQuadro } from "../analise.js";
import * as MAO from "../motor/mao.js";
import * as LV from "../motor/livre.js";
import { Doc, tabelaDedos, graficosMao, blocoGoniometria, avisoApp } from "../laudo.js";
import { Relogio } from "../relogio.js";
import { comoMedirHTML, chips } from "./livre.js";

const MAX_S = 60;
const ORIGEM = { camera: "câmera ao vivo", arquivo: "vídeo enviado" };
const graus = MAO.grausJunta;
const fin = Number.isFinite;
const tipoDe = alvo => MAO.MEDIDA_MAO[alvo]?.tipo || "dedos";
// o dedo com os valores no vídeo, de início: o polegar no polegar, o indicador nos dedos, nenhum no punho
const dedoInicial = alvo => ({ polegar: "polegar", dedos: "indicador" })[tipoDe(alvo)] || null;
const ITENS_DEDO = MAO.DEDOS.map(D => ({ v: D.id, rot: D.nome }));
const INSTRUCAO = {
  dedos: "Feche a mão devagar até o fim e abra de novo, 2 ou 3 vezes.",
  polegar: "Dobre o polegar devagar até o fim (a ponta em direção à base do dedo mínimo) e estique de novo, 2 ou 3 vezes.",
};
// "128°" com o sentido ("de flexão"), como no resto do app
const ampHTML = m => { const a = LV.amplitudeMov(m); return a.graus === null ? "<b>—</b>" : `<b>${Math.round(a.graus)}°</b>${a.de ? ` <small>${esc(a.de)}</small>` : ""}`; };
const valorPunho = (eixo, v) => LV.valorTexto(MAO.PUNHO[eixo], v);
// movimento do punho no formato dos movimentos da avaliação livre, a partir do máximo e do mínimo
function movPunho(eixo, dir, mx, mn, lado) {
  const F = MAO.PUNHO[eixo], pico = dir > 0 ? mx : mn;
  return { id: F.id, nome: F.nome, pos: F.pos, neg: F.neg, mov: dir > 0 ? F.pos : F.neg, dir, ini: 0, pico, adm: fin(pico) ? Math.max(0, dir * pico) : NaN,
    ref: F.ref[dir > 0 ? "pos" : "neg"], modo: "absoluto", lado, suf: "" };
}
// rótulos dos valores das articulações de um dedo; val(j): o valor de cada articulação
const itensDedo = (dedo, val, lado) => MAO.juntasDo(dedo).map(j => {
  const v = val(j);
  return fin(v) ? { ponto: j.pts[1], texto: `${j.sigla} ${graus(v)}`, lado: "E", cor: COR_ROTULO[lado] || COR_ROTULO.C } : null;
}).filter(Boolean);
// TAM de um dedo a partir do máximo e do mínimo de cada articulação
function tamDe(dedo, faixa) {
  const js = MAO.juntasDo(dedo).map(j => faixa(j));
  if (js.some(r => !r || !fin(r.max) || !fin(r.min))) return null;
  return js.reduce((s, r) => s + Math.max(0, r.max), 0) - js.reduce((s, r) => s + Math.max(0, r.min), 0);
}

// ------------------------------------------------------------------ tabela dos dedos (ao vivo e "neste quadro")
// cada articulação: o valor de agora em destaque e, embaixo, da extensão à flexão (desde o "Zerar" ou no vídeo todo)
function tabelaDedosHTML(sel) {
  return `<div class="rolar"><table class="dedos-vivo"><caption class="nota">Toque no dedo para ver os valores dele no vídeo.</caption>
    <thead><tr><th scope="col">Dedo</th><th scope="col">MCF</th><th scope="col">IFP <small>(IF)</small></th><th scope="col">IFD</th><th scope="col">TAM</th></tr></thead>
    <tbody>${MAO.DEDOS.map(D => {
      const js = MAO.juntasDo(D.id);
      return `<tr data-dedo="${D.id}"${D.id === sel ? ` class="sel"` : ""}><th scope="row"><button type="button" class="dedo-b" data-dedo-b="${D.id}" aria-pressed="${D.id === sel}">${esc(D.nome)}</button></th>
        ${[0, 1, 2].map(k => (js[k] ? `<td data-j="${js[k].id}"><b>—</b><small></small></td>` : `<td class="vazio" aria-label="não se aplica">·</td>`)).join("")}<td data-tam="${D.id}"><b>—</b><small></small></td></tr>`;
    }).join("")}</tbody></table></div>`;
}
// agora(j), faixa(j) -> {min, max, q}; tam(dedo) -> {tam, pct} ou null
function pintarTabelaDedos(raiz, { agora, faixa, tam }) {
  for (const td of raiz.querySelectorAll("[data-j]")) {
    const j = MAO.JUNTA[td.dataset.j], r = faixa(j), v = agora(j);
    td.firstElementChild.textContent = graus(v);
    td.lastElementChild.textContent = r && fin(r.max) ? `${graus(r.min).replace("°", "")} a ${graus(r.max)}` : "";
    td.classList.toggle("estimado", !!r && r.estimado);
    td.title = r?.estimado ? "Estimado: o dedo dobrou na direção da câmera" : "";
  }
  for (const td of raiz.querySelectorAll("[data-tam]")) {
    const t = tam(td.dataset.tam);
    td.firstElementChild.textContent = t ? `${Math.round(t.tam)}°` : "—";
    td.lastElementChild.textContent = t && fin(t.pct) ? `${t.pct}%` : "";
  }
}
function marcarDedo(raiz, dedo) {
  for (const tr of raiz.querySelectorAll("tr[data-dedo]")) tr.classList.toggle("sel", tr.dataset.dedo === dedo);
  for (const b of raiz.querySelectorAll("[data-dedo-b]")) b.setAttribute("aria-pressed", String(b.dataset.dedoB === dedo));
}

// ------------------------------------------------------------------ câmera ao vivo
export async function cameraMao(el, p, q) {
  const x = q.p ? await db.paciente(q.p) : null;
  const mov = (q.mov || "").trim(), data = q.data || hoje();
  const alvo = MAO.MEDIDA_MAO[q.alvo] ? q.alvo : "mao_fechar";
  const M = MAO.MEDIDA_MAO[alvo], tipo = M.tipo, movCat = LV.MOVIMENTO[alvo];
  const ladoEsc = q.lado === "D" || q.lado === "E" ? q.lado : null;
  const volta = new URLSearchParams(Object.entries({ p: x?.id, mov, alvo, lado: ladoEsc || "" }).filter(([, v]) => v));
  let dedo = dedoInicial(alvo);
  el.innerHTML = `<section class="band"><div class="miolo">
    <p><a href="#/livre?${volta}">← Avaliação livre</a></p>
    <h1 style="font-size:clamp(26px,4vw,38px)">Punho e dedos <small style="font:400 18px Archivo,sans-serif;color:var(--ink2)">${x ? esc(x.nome) : "sem paciente"}${mov ? ` · ${esc(mov)}` : ""} · ${esc(cap(movCat?.frase || ""))}${ladoEsc ? ` · mão ${MAO.NOME_MAO[ladoEsc]}` : ""}</small></h1>
    <div class="palco mao">
      <div>
        <div class="tela-video espelho" id="tv"><video id="v" playsinline muted autoplay></video><canvas id="c" width="16" height="9"></canvas>
          <span class="selo" id="selo">Abrindo a câmera…</span><div class="contagem" id="contagem" hidden></div><div class="msg" id="msg" hidden></div></div>
        <div class="controles">
          ${x ? `<button class="gravar" id="gravar" aria-pressed="false" aria-label="Começar a gravar" disabled></button><span class="nota-grande" id="tempo" aria-live="off">0:00</span>` : ""}
          ${tipo === "punho" ? `<button class="pequeno" id="ver-gonio" type="button" aria-pressed="true">Goniômetro</button>` : ""}
          <button class="pequeno" id="congelar" type="button" aria-pressed="false">Congelar</button>
          <button class="pequeno" id="trocar" type="button">Trocar câmera</button>
          <button class="pequeno" id="espelhar" type="button" aria-pressed="true">Espelhar</button>
        </div>
        ${x ? `<label class="check"><input type="checkbox" id="conta3" checked><span>Contagem de 3 segundos antes de gravar</span></label>`
    : `<p class="info-caixa">Sem paciente, a câmera só mostra a mão e os ângulos. Para gravar e guardar no laudo, <a href="#/livre?${volta}">escolha um paciente</a>.</p>`}
        ${movCat ? `<details class="como-pos"><summary>Como posicionar o paciente e a câmera</summary>${comoMedirHTML(movCat, "sentado", { compacto: true })}</details>` : ""}
        <p class="nota">O app segue só a mão e não desfoca o rosto: enquadre só a mão e o punho, perto da câmera, com boa luz.</p>
      </div>
      <aside class="painel" id="painel">
        <div class="mov-vivo">
          <div class="mv-topo"><span class="etq" id="mv-mao">Mão: procurando…</span><button class="pequeno" id="zerar" type="button" title="Começar a medir de novo">Zerar</button></div>
          <p class="mv-nome" id="mv-nome" aria-live="polite"></p>
          <div class="mv-nums"><div><small id="mv-r1">${tipo === "punho" ? "agora" : "TAM"}</small><span id="mv-agora"><b>—</b></span></div><div><small id="mv-r2">${tipo === "punho" ? "máximo" : "referência"}</small><span id="mv-max"><b>—</b></span></div></div>
          <div class="barra-ref" id="mv-barra" hidden><i></i></div>
          <p class="mv-ref" id="mv-ref"></p>
          <p class="mv-ref" id="mv-outro"></p>
        </div>
        <p class="nota" id="sem-mao">Os ângulos aparecem quando a mão estiver na imagem.</p>
        ${tipo === "punho" ? "" : `<div id="tab-dedos">${tabelaDedosHTML(dedo)}</div>`}
        <p class="nota">Leitura aproximada de cada quadro. Ao gravar, os números finais saem da análise do vídeo inteiro. ${tipo === "punho" ? "O zero é a posição do punho quando ele fica parado depois de abrir a câmera, de “Zerar” ou de começar a gravar." : "Em cada articulação, o valor de agora e, embaixo, da extensão (−) à flexão desde o “Zerar”; em itálico, estimado (o dedo dobrou na direção da câmera)."}</p>
        <p class="nota" id="qps"></p></aside>
    </div>
    <div id="andamento"></div>
  </div></section>`;
  const v = $("#v", el), cv = $("#c", el), ctx = cv.getContext("2d"), selo = $("#selo", el), msg = $("#msg", el);
  const suave = new MAO.SuaveMao(0.5), vivo = new MAO.MaoAoVivo();
  let stream = null, facing = "environment", RT = null, gravador = null, partes = [], t0 = 0, relogio = null, ultimoPainel = 0, ocupado = false, ativo = true, congelado = false;
  let verGonio = true, ultimo = null, nomeVivo = null;
  const mostrar = m => { msg.hidden = !m; msg.textContent = m || ""; };
  const espelhado = () => $("#tv", el).classList.contains("espelho");
  const ladoDe = out => ladoEsc || out?.lado || "D";
  const zerar = () => { vivo.zerar(); ultimo = null; pintarPainel(null, true); };
  const TD = $("#tab-dedos", el);
  if (TD) {
    TD.onclick = e => {
      const b = e.target.closest("[data-dedo-b]");
      if (!b) return;
      dedo = b.dataset.dedoB;
      marcarDedo(TD, dedo);
      ultimoPainel = 0;
      pintarPainel(ultimo, false);
    };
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

  // painel: o movimento do punho ou o TAM do dedo escolhido, e a tabela dos dedos
  function pintarPainel(out, semMao) {
    const o = out || ultimo;
    $("#mv-mao", el).textContent = o ? `Mão ${MAO.NOME_MAO[ladoDe(o)]} · ${ladoEsc ? "escolhida" : "detectada"}` : "Mão: procurando…";
    let nome, ag = "<b>—</b>", mx = "<b>—</b>", cr = { texto: "", pct: null }, outro = "";
    if (tipo === "punho") {
      const P = o?.punho, F = MAO.PUNHO[M.eixo];
      if (!o) nome = "Mostre a mão e o punho na imagem.";
      else if (!P) nome = "Segure o punho reto e parado por 1 segundo para marcar o zero.";
      else {
        const e = P[M.eixo], m = movPunho(M.eixo, M.sentido, e.max, e.min, ladoDe(o));
        nome = fin(m.adm) && m.adm >= 5 ? LV.fraseMovimento(m) : `Zero marcado. Agora faça ${/^desvio/.test(F[M.sentido > 0 ? "pos" : "neg"]) ? "o" : "a"} ${F[M.sentido > 0 ? "pos" : "neg"]} do punho.`;
        if (!semMao && out?.punho) ag = ampHTML({ ...m, pico: out.punho[M.eixo].agora });
        if (fin(m.adm) && m.adm >= 5) { mx = ampHTML(m); cr = LV.comparaReferencia(m); }
        const ox = M.eixo === "flex" ? "dev" : "flex", vo = out?.punho?.[ox]?.agora;
        if (!semMao && fin(vo)) outro = `${ox === "dev" ? "Desvio" : "Flexão e extensão"} agora: ${valorPunho(ox, vo)}${Math.abs(vo) >= 15 ? " (o punho saiu do plano do movimento?)" : ""}`;
      }
    } else {
      const D = MAO.DEDO[dedo];
      nome = o ? `${D.nome}: ${INSTRUCAO[tipo].toLowerCase()}` : INSTRUCAO[tipo];
      $("#mv-r1", el).textContent = `TAM do ${D.nome.toLowerCase()}`;
      const t = o ? tamDe(dedo, j => o.juntas[j.id]) : null;
      if (t !== null) {
        ag = `<b>${Math.round(t)}°</b>`;
        const pct = Math.round(100 * t / D.tam);
        cr = { texto: `${pct}% da referência (${D.tam}°)`, pct };
      }
      mx = `<b>${D.tam}°</b>`;
    }
    if (nome !== nomeVivo) { nomeVivo = nome; $("#mv-nome", el).textContent = nome; }
    $("#mv-agora", el).innerHTML = ag;
    $("#mv-max", el).innerHTML = mx;
    $("#mv-ref", el).textContent = cr.texto ? cap(cr.texto) : "";
    $("#mv-outro", el).textContent = outro;
    const br = $("#mv-barra", el);
    br.hidden = cr.pct === null;
    if (cr.pct !== null) br.firstElementChild.style.width = `${Math.min(100, cr.pct)}%`;
    if (TD) pintarTabelaDedos(TD, {
      agora: j => (semMao || !out ? NaN : out.juntas[j.id]?.agora),
      faixa: j => { const r = o?.juntas[j.id]; return r ? { min: r.min, max: r.max, estimado: r.q < MAO.Q_CONFIAVEL } : null; },
      tam: id => { const t = o ? tamDe(id, j => o.juntas[j.id]) : null; return t === null ? null : { tam: t, pct: Math.round(100 * t / MAO.DEDO[id].tam) }; },
    });
  }
  pintarPainel(null, true);

  function desenhar(a) {
    if (!ativo || congelado) return;
    if (cv.width !== v.videoWidth || cv.height !== v.videoHeight) { cv.width = v.videoWidth || 16; cv.height = v.videoHeight || 9; }
    ctx.clearRect(0, 0, cv.width, cv.height);
    const s = suave.passo(a.xy ? a : null);
    const out = s ? vivo.passo(s) : null;
    if (out) ultimo = out;
    if (s) {
      const k = pxTela(cv), esp = espelhado(), fonte = Math.round(15 * k), lado = ladoDe(out);
      esqueletoMao(ctx, s.xy, { lado, destaque: dedo ? MAO.DEDO[dedo].pts : null, espessura: Math.max(2, 2.5 * k) });
      let ocupados = [];
      if (tipo === "punho" && verGonio && out?.punho && vivo.N?.a) {
        const g = gonioPunho(s.xy, vivo.N.a, out.punho[M.eixo].agora, M.eixo);
        if (g) ocupados = goniometro(ctx, g, { espelhado: esp, fonte });
      }
      if (dedo && out) rotulos(ctx, s.xy, itensDedo(dedo, j => out.juntas[j.id]?.agora, lado), { espelhado: esp, fonte, evitar: ocupados });
    }
    const agora = performance.now();
    if (agora - ultimoPainel > 150) {
      ultimoPainel = agora;
      const sm = $("#sem-mao", el);
      sm.textContent = s ? "" : "Mão não encontrada: aproxime a câmera e enquadre a mão inteira, com boa luz.";
      sm.hidden = !!s;
      pintarPainel(out, !out);
      $("#qps", el).textContent = RT ? `${RT.qps} quadros/s` : "";
    }
  }
  async function iniciar() {
    try {
      await abrirCamera();
      selo.textContent = "Carregando o modelo da mão…";
      RT = new RastreioMaoAoVivo(v, { aoQuadro: desenhar, lado: ladoEsc });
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
    and.innerHTML = `<div class="progresso" role="status"><b>Medindo o punho e os dedos…</b><div class="barra"><i style="width:60%"></i></div></div>`;
    try {
      const dados = reamostrarMao(amostras, t0, t1, { fpsMax: 60, quadrosMax: 1800 });
      const op = { alvo, movimento: mov };
      if (ladoEsc) op.lado = ladoEsc;
      const rec = await analisarMaoVideo({ blob, op, paciente: x, data, origem: "camera", dadosMao: dados });
      avisar("Análise pronta.");
      location.hash = `#/resultado/${rec.id}`;
    } catch (e) {
      console.error(e);
      and.innerHTML = `<div class="erro-caixa"><b>Não deu para analisar esta gravação.</b><p>${esc(cap(avisoApp(e.message || String(e))))}</p><p>Confira se a mão inteira aparece, perto da câmera e com boa luz, e grave de novo.</p></div>`;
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
  $("#zerar", el).onclick = zerar;
  const vg = $("#ver-gonio", el);
  if (vg) vg.onclick = () => { verGonio = !verGonio; vg.setAttribute("aria-pressed", String(verGonio)); };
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

// ------------------------------------------------------------------ medir de novo (outro zero, outra mão ou outro movimento)
// a partir dos pontos guardados: o vídeo não é rastreado de novo; a imagem principal é capturada de novo
async function remedirMao(rec, op) {
  const R = rec.replay, d = rec.resultado;
  const { resultado: novo, S } = MAO.medirDoReplay(R, d, op);
  const opcoes = { ...(d.opcoes || {}) };
  delete opcoes.alvo; delete opcoes.lado; delete opcoes.neutro;
  if (novo.alvo) opcoes.alvo = novo.alvo;
  if (novo.lado_escolhido) opcoes.lado = novo.lado_escolhido;
  if (novo.punho?.neutro_escolhido) opcoes.neutro = novo.punho.neutro.i;
  rec.resultado = { ...novo, opcoes };
  if (!novo.movimento) rec.nome = MAO.nomeMao(rec.resultado);
  if (rec.quadros?.extremo) { await db.apagarArquivo(rec.quadros.extremo); delete rec.quadros.extremo; if (rec.legendas) delete rec.legendas.extremo; }
  const mo = novo.momento;
  if (mo && Number.isInteger(mo.i)) {
    const img = await imagemQuadroMao(rec, S, mo.i).catch(e => { console.warn(e); return null; });
    if (img) {
      rec.quadros = { ...(rec.quadros || {}), extremo: await db.guardarArquivo(img, "image/jpeg") };
      rec.legendas = { ...(rec.legendas || {}), extremo: MAO.legendaMao(novo, mo.i / R.fps) };
    }
  }
  await db.salvarAvaliacao(rec);
}
// imagem de um quadro: do vídeo guardado ou, sem ele, só o esqueleto da mão
async function imagemQuadroMao(rec, S, i, op = {}) {
  if (rec.video) {
    const blob = await db.arquivo(rec.video);
    if (blob) {
      const V = await abrirVideo(blob);
      try {
        await buscar(V.v, Math.min(tempoDoQuadro(rec.replay, i), Math.max(0, V.dur - 0.001)));
        return await imagemMao(V.v, rec, S, i, op);
      } finally { V.fechar(); }
    }
  }
  return imagemMao(null, rec, S, i, op);
}

// ------------------------------------------------------------------ resultado
function cartaoPunhoHTML(m, k, d, S) {
  const cr = LV.comparaReferencia(m), det = [];
  if (m.reps > 1) det.push(`${m.reps} repetições`);
  // o outro eixo no vídeo: o punho saiu do plano do movimento?
  const ox = m.id === MAO.PUNHO.flex.id ? "dev" : "flex", r = d.punho?.[ox];
  if (r && r.max !== null) det.push(`${ox === "dev" ? "Desvio" : "Flexão e extensão"} do punho no vídeo: de ${valorPunho(ox, r.min)} a ${valorPunho(ox, r.max)}`);
  const alertas = [];
  if (!m.confiavel && m.motivo) alertas.push(m.motivo);
  return `<article class="mov-cartao${k === 0 ? " prin" : ""}">
    <h3>${esc(LV.fraseMovimento(m))}</h3>
    <p class="mov-valor">${ampHTML(m)}</p>
    ${cr.pct !== null ? `<div class="barra-ref" role="img" aria-label="${esc(cap(cr.texto))}"><i style="width:${Math.min(100, cr.pct)}%"></i></div>` : ""}
    ${cr.texto ? `<p class="mov-ref">${esc(cap(cr.texto))}</p>` : ""}
    ${det.length ? `<ul class="mov-det">${det.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
    ${alertas.length ? `<p class="mov-alerta">⚠ ${esc(cap(alertas.join("; ")))}</p>` : ""}
    ${S ? `<div class="rod"><button class="pequeno" type="button" data-ver-i="${m.i_pico}">Ver no vídeo</button></div>` : ""}
  </article>`;
}
function cartaoDedoHTML(x, d, iPico) {
  const D = MAO.DEDO[x.id], J = Object.fromEntries((d.juntas || []).map(j => [j.id, j]));
  const js = MAO.juntasDo(x.id).map(j => J[j.id]).filter(Boolean);
  const est = avisosJuntas(js);
  return `<article class="mov-cartao">
    <h3>${esc(D.nome)}</h3>
    <p class="mov-valor">${x.tam === null ? "<b>—</b>" : `<b>${Math.round(x.tam)}°</b> <small>de movimento ativo total (TAM)</small>`}</p>
    ${x.tam !== null ? `<div class="barra-ref" role="img" aria-label="${x.pct}% da referência"><i style="width:${Math.min(100, Math.max(0, x.pct))}%"></i></div><p class="mov-ref">${x.pct}% da referência (${x.ref}°)</p>` : ""}
    <ul class="mov-det">${js.map(j => `<li>${esc(j.sigla)} ${esc(MAO.faixaJunta(j))}</li>`).join("")}</ul>
    ${est.length ? `<p class="mov-alerta">⚠ ${esc(est.join(". "))}.</p>` : ""}
    ${iPico >= 0 ? `<div class="rod"><button class="pequeno" type="button" data-ver-dedo="${x.id}" data-ver-i="${iPico}">Ver no vídeo</button></div>` : ""}
  </article>`;
}
// avisos das articulações de um dedo, juntos por motivo: "MCF, IFP e IFD estimadas: o dedo dobrou na direção da câmera"
const lista = xs => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}` : xs[0]);
function avisosJuntas(js) {
  const por = new Map();
  for (const j of js) if (!j.confiavel && j.motivo) for (const mt of j.motivo.split("; ")) por.set(mt, [...(por.get(mt) || []), j.sigla]);
  return [...por].map(([mt, sig]) => {
    const n = sig.length > 1;
    if (/^estimado: /.test(mt)) return `${lista(sig)} ${n ? "estimadas" : "estimada"}: ${mt.replace(/^estimado: /, "")}`;
    if (/^medido em /.test(mt)) return `${lista(sig)} ${n ? "medidas" : "medida"} ${mt.replace(/^medido /, "")}`;
    return `${lista(sig)}: ${mt}`;
  });
}
// quadro em que o dedo ficou mais dobrado (a soma das articulações)
function picoDoDedo(S, dedo, n) {
  if (!S) return -1;
  const js = MAO.juntasDo(dedo);
  let best = -Infinity, bi = -1;
  for (let t = 0; t < n; t++) {
    let s = 0, ok = true;
    for (const j of js) { const v = S.J[j.id][t]; if (!fin(v)) { ok = false; break; } s += v; }
    if (ok && s > best) { best = s; bi = t; }
  }
  return bi;
}

export async function resultadoMao(el, rec) {
  const x = await db.paciente(rec.paciente);
  const R = rec.replay, d = rec.resultado || {};
  const url = rec.video ? await db.urlArquivo(rec.video) : null;
  const tipo = tipoDe(d.alvo), M = MAO.MEDIDA_MAO[d.alvo] || null;
  const temMao = !!(R?.xy && R?.wl && R.n);
  let S = null;
  if (temMao) { try { S = MAO.medirDoReplay(R, d).S; } catch (e) { console.warn("não consegui medir de novo a mão", e); } }
  const sub = [x?.nome, dataBR(rec.data), horaBR(rec.criado), ORIGEM[rec.origem], d.lado ? `mão ${MAO.NOME_MAO[d.lado]}` : null, d.duracao ? `${f(d.duracao, 1)} s` : null].filter(Boolean).map(esc).join(" · ");
  const nova = new URLSearchParams(Object.entries({ p: rec.paciente, alvo: d.alvo || "", lado: d.lado_escolhido || "" }).filter(([, v]) => v));
  const acoes = `<a class="botao prim" href="#/laudo/${esc(rec.paciente)}/${esc(rec.data)}">Laudo da sessão</a><a class="botao sec" href="#/livre?${nova}">Nova avaliação livre</a><a class="botao sec" href="#/paciente/${esc(rec.paciente)}">Paciente</a>`;
  el.innerHTML = `${abre({ titulo: rec.nome || "Punho e dedos", sub, volta: [`#/paciente/${rec.paciente}`, x?.nome || "Paciente"], acoes })}<section class="band"><div class="miolo" id="corpo"></div></section>`;
  const corpo = $("#corpo", el);
  let limpar = null;
  const estado = { dedo: dedoInicial(d.alvo), mostrar: true, gonio: true };

  // cartões: o movimento do punho ou o TAM de cada dedo
  if (tipo === "punho") {
    const movs = d.movimentos || [];
    corpo.insertAdjacentHTML("beforeend", `<section class="movs"><h2>${movs.length > 1 ? "Movimentos do punho" : "Movimento do punho"} <small>mão ${esc(MAO.NOME_MAO[d.lado] || "")}</small></h2>
      ${movs.length ? `<div class="mov-cartoes">${movs.map((m, k) => cartaoPunhoHTML(m, k, d, S)).join("")}</div>` : `<p class="nota">O punho se moveu menos de 10° no sentido escolhido. Veja os ângulos ao longo do vídeo abaixo ou escolha o que medir em “Mais opções”.</p>`}</section>`);
  } else {
    const ds = (d.dedos || []).filter(z => (tipo === "polegar" ? z.id === "polegar" : z.id !== "polegar"));
    corpo.insertAdjacentHTML("beforeend", `<section class="movs"><h2>${tipo === "polegar" ? "Polegar" : "Dedos"} <small>mão ${esc(MAO.NOME_MAO[d.lado] || "")} · movimento ativo total (TAM)</small></h2>
      <div class="mov-cartoes">${ds.map(z => cartaoDedoHTML(z, d, picoDoDedo(S, z.id, R?.n || 0))).join("")}</div></section>`);
  }

  if (temMao && S) {
    const relogio = url ? null : new Relogio(R);
    corpo.insertAdjacentHTML("beforeend", `<div class="palco mao"><div>
      ${url ? `<div class="tela-video" id="tv"><video id="v" src="${url}" playsinline controls preload="auto"></video><canvas id="c" width="16" height="9"></canvas></div>`
    : `<div class="tela-video so-esqueleto" id="tv"><canvas id="c" width="${R.w}" height="${R.h}"></canvas></div>`}
      <div class="controles">${relogio ? `<button class="pequeno prim" id="tocar" type="button">Tocar</button><input type="range" id="tempo" min="0" max="${relogio.duration.toFixed(3)}" step="0.001" value="0" aria-label="Momento do movimento">` : ""}
        <div class="seg" role="group" aria-label="Velocidade">${[0.25, 0.5, 1].map(s => `<button type="button" data-vel="${s}" aria-pressed="${s === 1}">${f(s, 2)}×</button>`).join("")}</div>
        <button class="pequeno" id="volta1" type="button" aria-label="Quadro anterior">◀ quadro</button><button class="pequeno" id="vai1" type="button" aria-label="Próximo quadro">quadro ▶</button>
        <label class="check" style="margin:0"><input type="checkbox" id="esq" checked><span>Esqueleto e ângulos</span></label>
        ${tipo === "punho" ? `<label class="check" style="margin:0"><input type="checkbox" id="ver-gonio" checked><span>Goniômetro</span></label>` : ""}</div>
      <div class="campo"><span class="rot-campo" id="t-dedo">Dedo com os valores no vídeo</span><div class="chips" id="ch-dedo" role="radiogroup" aria-labelledby="t-dedo"></div></div>
      <div class="botoes" style="margin-top:10px"><button class="pequeno" id="marcar" type="button">Marcar este momento</button>
        ${tipo === "punho" ? `<button class="pequeno" id="zero-aqui" type="button">Usar este quadro como 0°</button>${d.punho?.neutro_escolhido ? `<button class="pequeno" id="zero-inicio" type="button">Voltar ao zero do começo</button>` : ""}` : ""}
        <button class="pequeno" id="gonio" type="button">Goniômetro manual neste quadro</button></div>
      ${tipo === "punho" ? `<p class="nota">${d.punho?.neutro_escolhido ? "O zero do punho é o quadro escolhido." : "O zero do punho é a posição do começo do vídeo."} Se o punho não estava reto nesse momento, pare o vídeo no quadro da posição neutra e toque em “Usar este quadro como 0°”.</p>` : ""}
      ${!url ? `<p class="nota">O vídeo desta avaliação ficou no aparelho onde foi gravado (para vê-lo aqui, ligue “Guardar também os vídeos na nuvem” em Ajustes naquele aparelho). Acima, só o esqueleto da mão.</p>` : ""}
      </div>
      <aside class="painel"><div class="agora-lin"><b>Neste quadro</b> <span class="nota" id="instante">0,00 s</span></div><div id="agora"></div></aside></div>`);
    const A = $("#agora", corpo);
    A.innerHTML = tipo === "punho"
      ? `<div class="mv-nums"><div><small>flexão e extensão</small><span id="q-flex"><b>—</b></span></div><div><small>desvio</small><span id="q-dev"><b>—</b></span></div></div><p class="nota">Do zero do punho. Embaixo, os dedos neste quadro.</p>${tabelaDedosHTML(estado.dedo)}`
      : tabelaDedosHTML(estado.dedo);
    // máximo e mínimo de cada articulação no vídeo (da análise) para a tabela
    const JR = Object.fromEntries((d.juntas || []).map(j => [j.id, j]));
    const faixaVideo = j => { const r = JR[j.id]; return r && r.max !== null ? { min: r.min, max: r.max, estimado: !r.confiavel } : null; };
    const tamVideo = id => { const z = (d.dedos || []).find(y => y.id === id); return z && z.tam !== null ? { tam: z.tam, pct: z.pct } : null; };
    const pintarAgora = i => {
      if (tipo === "punho") {
        for (const eixo of ["flex", "dev"]) {
          const v = S.punho[eixo][i], F = MAO.PUNHO[eixo];
          $(`#q-${eixo}`, A).innerHTML = fin(v) ? ampHTML({ pos: F.pos, neg: F.neg, pico: v, modo: "absoluto" }) : "<b>—</b>";
        }
      }
      pintarTabelaDedos(A, { agora: j => S.J[j.id][i], faixa: faixaVideo, tam: tamVideo });
    };
    let graficos = [], repintar = null;
    const irPara = tAnalise => {
      const v = relogio || $("#v", corpo);
      v.pause();
      v.currentTime = tAnalise * (R.passo * R.fps) + (R.desloc || 0);
    };
    corpo.insertAdjacentHTML("beforeend", `<h2>Ao longo do vídeo <small>toque no gráfico para ir ao momento</small></h2><div id="grafs"></div>`);
    const desenharGraficos = () => {
      for (const g of graficos) g.g?.parar();
      graficos = [];
      const D = new Doc();
      graficosMao(D, rec, S, { dedos: tipo === "punho" ? null : [estado.dedo || "indicador"], aoClicar: irPara, guardar: h => graficos.push(h) });
      if (tipo !== "punho") D.add(`<p class="nota">Linhas: MCF em azul, ${estado.dedo === "polegar" ? "IF" : "IFP"} em laranja${estado.dedo === "polegar" ? "" : " e IFD na cor do texto"}. Flexão para cima, extensão (−) para baixo. Escolha outro dedo acima para ver o gráfico dele.</p>`);
      D.montar($("#grafs", corpo));
    };
    const escolherDedo = id => {
      estado.dedo = id || null;
      marcarDedo(A, estado.dedo);
      const ch = $("#ch-dedo", corpo);
      for (const b of $$("button", ch)) b.setAttribute("aria-checked", String(b.dataset.v === (estado.dedo || "")));
      if (tipo !== "punho") desenharGraficos();
      repintar?.();
    };
    chips($("#ch-dedo", corpo), [...(tipo === "punho" ? [{ v: "", rot: "Nenhum" }] : []), ...ITENS_DEDO], estado.dedo || "", v => escolherDedo(v));
    A.onclick = e => { const b = e.target.closest("[data-dedo-b]"); if (b) escolherDedo(b.dataset.dedoB); };
    desenharGraficos();
    limpar = ligarReplayMao(corpo, rec, S, relogio, estado, g => { repintar = g; }, () => graficos, pintarAgora);
    const v = () => relogio || $("#v", corpo);
    for (const b of $$("[data-ver-i]", corpo)) b.onclick = () => {
      const i = Number(b.dataset.verI);
      if (!(i >= 0)) return;
      if (b.dataset.verDedo) escolherDedo(b.dataset.verDedo);
      v().pause();
      v().currentTime = tempoDoQuadro(R, i);
      $("#tv", corpo)?.scrollIntoView({ behavior: "smooth", block: "center" });
      repintar?.();
    };
    $("#marcar", corpo).onclick = () => marcarMomentoMao(corpo, rec, S, v(), tipo, estado);
    $("#gonio", corpo).onclick = () => { location.hash = `#/goniometro?p=${encodeURIComponent(rec.paciente)}&a=${encodeURIComponent(rec.id)}&t=${v().currentTime.toFixed(3)}`; };
    const za = $("#zero-aqui", corpo);
    if (za) za.onclick = async () => {
      v().pause();
      const i = quadroNoTempo(R, v().currentTime);
      if (!MAO.quadroMao(R, i)) { avisar("A mão não aparece neste quadro.", "erro"); return; }
      if (!confirm(`Usar o quadro de ${f(i / R.fps, 2)} s como a posição neutra do punho (0°)? As medidas do punho mudam.`)) return;
      za.disabled = true;
      try { await remedirMao(rec, { neutro: i }); avisar("Zero do punho trocado."); location.hash = `#/resultado/${rec.id}?v=${Date.now()}`; }
      catch (e) { console.error(e); avisar(`Não consegui medir de novo: ${e.message}`, "erro"); za.disabled = false; }
    };
    const zi = $("#zero-inicio", corpo);
    if (zi) zi.onclick = async () => {
      zi.disabled = true;
      try { await remedirMao(rec, { neutro: undefined }); avisar("O zero voltou para o começo do vídeo."); location.hash = `#/resultado/${rec.id}?v=${Date.now()}`; }
      catch (e) { console.error(e); avisar(`Não consegui medir de novo: ${e.message}`, "erro"); zi.disabled = false; }
    };
    const vg = $("#ver-gonio", corpo);
    if (vg) vg.onchange = () => { estado.gonio = vg.checked; repintar?.(); };
    corpo._estado = estado;
  }

  // tabela, momentos, goniômetro e observações
  corpo.insertAdjacentHTML("beforeend", `<div id="detalhes"></div>`);
  const detalhes = async () => {
    const imgs = new Map();
    for (const id of db.imagensDe(rec)) { const u = await db.urlArquivo(id); if (u) imgs.set(id, u); }
    const D = new Doc();
    if (tipo !== "punho") D.add(`<h2>Todas as articulações <small>da extensão à flexão no vídeo</small></h2>`, tabelaDedos(d));
    const figs = [];
    if (rec.quadros?.extremo && imgs.get(rec.quadros.extremo)) figs.push({ u: imgs.get(rec.quadros.extremo), leg: rec.legendas?.extremo || "", tipo: "extremo" });
    (rec.momentos || []).forEach((m, k) => { if (imgs.get(m.imagem)) figs.push({ u: imgs.get(m.imagem), leg: m.legenda || "", tipo: "momento", k }); });
    if (figs.length) D.add(`<h2>Momentos <small>entram no laudo</small></h2><div class="quadros">${figs.map(fg => `<figure><img src="${fg.u}" alt="${esc(fg.leg || "Momento")}"><figcaption>${fg.tipo === "momento" ? `<input class="leg" data-k="${fg.k}" value="${esc(fg.leg)}" aria-label="Legenda do momento"><button class="pequeno perigo" data-apagar-m="${fg.k}" type="button">Tirar</button>` : esc(fg.leg)}</figcaption></figure>`).join("")}</div>`);
    if ((rec.goniometria || []).length) {
      blocoGoniometria(D, rec, imgs);
      const n = rec.goniometria.length;
      D.add(`<div class="botoes">${rec.goniometria.map((g, k) => `<a class="botao pequeno" href="#/goniometro?a=${esc(rec.id)}&g=${k}">Editar ${n > 1 ? `a imagem ${k + 1}` : "as medidas"}</a><button class="pequeno perigo" data-apagar-g="${k}" type="button">Tirar ${n > 1 ? `a imagem ${k + 1}` : "a imagem"}</button>`).join("")}</div>`);
    }
    if ((d.avisos || []).length) D.add(`<h2>Observações</h2><ul class="lista nota">${d.avisos.map(a => `<li>${esc(a)}</li>`).join("")}</ul>`);
    D.add(`<p class="nota">Referências: ${esc(MAO.refTexto(d.alvo || "mao_fechar"))}.</p>`);
    const box = $("#detalhes", corpo);
    D.montar(box);
    for (const i of $$("input.leg", box)) i.onchange = async () => { rec.momentos[Number(i.dataset.k)].legenda = i.value.trim(); await db.salvarAvaliacao(rec); avisar("Legenda salva."); };
    for (const b of $$("[data-apagar-m]", box)) b.onclick = async () => {
      const [m] = rec.momentos.splice(Number(b.dataset.apagarM), 1);
      await db.salvarAvaliacao(rec); await db.apagarArquivo(m?.imagem); detalhes();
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
  const opsMov = (LV.ARTICULACOES.find(a => a.modelo === "mao")?.movimentos || []).map(m => [m.id, cap(m.frase)]);
  corpo.insertAdjacentHTML("beforeend", `<section class="so-tela"><h2>Mais opções</h2>
    <div class="grade2" style="align-items:end"><div class="campo"><label for="nmov">Nome da avaliação</label><input id="nmov" value="${esc(d.movimento || "")}" placeholder="Ex.: mão direita após a cirurgia" autocomplete="off"></div><div class="campo"><button id="renomear" type="button">Salvar o nome</button></div></div>
    ${temMao ? `<h3>Medir de novo <small>com os pontos já marcados: o vídeo não é rastreado de novo</small></h3>
    <div class="grade2"><div class="campo"><label for="r-alvo">O que medir</label><select id="r-alvo">${opsMov.map(([v, n]) => `<option value="${esc(v)}"${v === d.alvo ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></div>
      <div class="campo"><label for="r-lado">Mão avaliada</label><select id="r-lado">${[["", "Detectar pelo vídeo"], ["D", "Direita"], ["E", "Esquerda"]].map(([v, n]) => `<option value="${v}"${v === (d.lado_escolhido || "") ? " selected" : ""}>${n}</option>`).join("")}</select><small>Vista no vídeo: ${esc(MAO.NOME_MAO[d.lado_visto] || "—")}.</small></div></div>
    <div class="botoes"><button id="remedir" type="button">Medir de novo</button></div>` : ""}
    <div class="botoes">${temMao && S && url ? `<button id="exportar" type="button">Baixar vídeo anotado</button>` : ""}${url ? `<button id="baixar-orig" type="button">Baixar vídeo original</button>` : ""}
    <button class="perigo" id="apagar" type="button">Apagar esta avaliação</button></div><div id="exp"></div></section>`);
  $("#renomear", corpo).onclick = async () => {
    const m = $("#nmov", corpo).value.trim();
    rec.resultado.movimento = m;
    rec.nome = MAO.nomeMao(rec.resultado);
    await db.salvarAvaliacao(rec);
    avisar("Nome salvo.");
    $(".abre h1", el).textContent = rec.nome;
  };
  const rm = $("#remedir", corpo);
  if (rm) rm.onclick = async () => {
    if (!confirm("Medir de novo com estas opções? O vídeo não é rastreado de novo.")) return;
    rm.disabled = true;
    try {
      await remedirMao(rec, { alvo: $("#r-alvo", corpo).value, lado: $("#r-lado", corpo).value || null });
      avisar("Medido de novo.");
      location.hash = `#/resultado/${rec.id}?v=${Date.now()}`;
    } catch (e) { console.error(e); avisar(`Não consegui medir de novo: ${e.message}`, "erro"); rm.disabled = false; }
  };
  const bo = $("#baixar-orig", corpo);
  if (bo) bo.onclick = async () => {
    const b = await db.arquivo(rec.video);
    if (b) baixar(b, nomeArquivo(`${rec.nome} ${rec.data}.${(b.type || "").includes("mp4") ? "mp4" : "webm"}`));
  };
  const ex = $("#exportar", corpo);
  if (ex) ex.onclick = () => exportarAnotadoMao($("#exp", corpo), rec, S, { ...(corpo._estado || estado) });
  $("#apagar", corpo).onclick = async () => {
    if (!confirm("Apagar esta avaliação (com o vídeo e as imagens)?")) return;
    await db.apagarAvaliacao(rec.id);
    avisar("Avaliação apagada.");
    location.hash = `#/paciente/${rec.paciente}`;
  };
  return () => limpar?.();
}

// desenha a mão de um quadro guardado: o esqueleto, o goniômetro do punho e os valores do dedo escolhido
function desenharMaoQuadro(ctx, rec, S, i, estado, { esc: e = 1, fonte = null, espessura = null } = {}) {
  const R = rec.replay, d = rec.resultado, q = MAO.quadroMao(R, i);
  if (!q) return;
  const M = MAO.MEDIDA_MAO[d.alvo];
  esqueletoMao(ctx, q.xy, { esc: e, lado: d.lado, destaque: estado.dedo ? MAO.DEDO[estado.dedo].pts : null, espessura });
  let ocupados = [];
  if (M?.tipo === "punho" && estado.gonio) {
    const g = gonioPunho(q.xy, d.punho?.zero_img, S.punho[M.eixo][i], M.eixo);
    if (g) ocupados = goniometro(ctx, g, { esc: e, fonte });
  }
  if (estado.dedo) rotulos(ctx, q.xy, itensDedo(estado.dedo, j => S.J[j.id][i], d.lado), { esc: e, fonte, evitar: ocupados });
}

function ligarReplayMao(raiz, rec, S, relogio, estado, aoPintar, obterGraficos, pintarAgora) {
  const v = relogio || $("#v", raiz), cv = $("#c", raiz), ctx = cv.getContext("2d"), R = rec.replay;
  raiz._relogio = relogio;
  let vivo = true, ultimoPainel = 0;
  const rng = $("#tempo", raiz), tocar = $("#tocar", raiz);
  const pintar = () => {
    if (!vivo) return;
    if (cv.width !== v.videoWidth || cv.height !== v.videoHeight) { cv.width = v.videoWidth || 16; cv.height = v.videoHeight || 9; }
    if (relogio) {
      const g = ctx.createLinearGradient(0, 0, 0, cv.height);
      g.addColorStop(0, "#33452f"); g.addColorStop(1, "#1c261b");
      ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height);
    } else ctx.clearRect(0, 0, cv.width, cv.height);
    const t = v.currentTime, i = quadroNoTempo(R, t);
    if (estado.mostrar) {
      const naTela = pxTela(cv);
      desenharMaoQuadro(ctx, rec, S, i, estado, { esc: cv.width / R.w, fonte: Math.round(15 * naTela), espessura: Math.max(2, 2.5 * naTela) });
    }
    if (rng && document.activeElement !== rng) rng.value = String(t);
    const agora = performance.now();
    if (agora - ultimoPainel > 100) {
      ultimoPainel = agora;
      pintarAgora(i);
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
  $("#esq", raiz).onchange = e => { estado.mostrar = e.target.checked; pintar(); };
  return () => { vivo = false; v.pause(); };
}

async function marcarMomentoMao(raiz, rec, S, v, tipo, estado) {
  const R = rec.replay, d = rec.resultado;
  v.pause();
  const i = quadroNoTempo(R, v.currentTime);
  const b = $("#marcar", raiz);
  b.disabled = true;
  try {
    const img = await imagemQuadroMao(rec, S, i, { dedo: estado.dedo, gonio: estado.gonio });
    if (!img) throw new Error("a mão não aparece neste quadro");
    const partes = [];
    if (tipo === "punho") {
      const ps = ["flex", "dev"].filter(e => fin(S.punho[e][i])).map(e => valorPunho(e, S.punho[e][i]));
      if (ps.length) partes.push(`Punho ${NOME_PUNHO[d.lado] || ""}: ${ps.join(" e ")}`.replace("Punho :", "Punho:"));
    }
    if (estado.dedo) {
      const vs = MAO.juntasDo(estado.dedo).filter(j => fin(S.J[j.id][i])).map(j => `${j.sigla} ${graus(S.J[j.id][i])}`);
      if (vs.length) partes.push(`${MAO.DEDO[estado.dedo].nome}: ${vs.join(", ")}`);
    }
    const legenda = `${f(i / R.fps, 2)} s${partes.length ? ` · ${partes.join(" · ")}` : ""}`;
    rec.momentos = [...(rec.momentos || []), { imagem: await db.guardarArquivo(img, "image/jpeg"), t: i / R.fps, i, legenda }];
    await db.salvarAvaliacao(rec);
    avisar("Momento marcado. Ele entra no laudo.");
    await raiz._detalhes?.();
  } catch (e) { console.error(e); avisar(`Não consegui marcar: ${e.message}`, "erro"); }
  finally { b.disabled = false; }
}
const NOME_PUNHO = { D: "direito", E: "esquerdo" };

// ------------------------------------------------------------------ vídeo anotado (gravado do canvas, em tempo real)
async function exportarAnotadoMao(box, rec, S, estado) {
  if (!globalThis.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { avisar("Este navegador não grava vídeo a partir da tela.", "erro"); return; }
  const blob = await db.arquivo(rec.video);
  if (!blob) return;
  const aj = await db.ajustes();
  box.innerHTML = `<div class="progresso"><b>Gravando o vídeo anotado…</b><div class="barra"><i id="bx"></i></div><span class="nota">Leva o tempo do vídeo (em câmera lenta, mais).</span></div>`;
  let V = null;
  try {
    V = await abrirVideo(blob);
    const { v } = V, R = rec.replay;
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
      desenharMaoQuadro(ctx, rec, S, i, estado, { esc: c.width / R.w, fonte: fs, espessura: Math.max(2, Math.round(c.width / 260)) });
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
