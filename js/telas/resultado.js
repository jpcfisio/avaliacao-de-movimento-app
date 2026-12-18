// Resultado de uma avaliação: replay do vídeo com o esqueleto e os valores quadro a quadro, gráfico ao
// longo do vídeo (toque para ir ao momento), relatório do teste, nova análise e vídeo anotado para baixar.
import { esc, $, $$, avisar, f, dataBR, horaBR, baixar, nomeArquivo, cap } from "../util.js";
import * as db from "../db.js";
import { abre, nomeRec, resumoRec } from "./comum.js";
import { Doc, blocoVideo, blocoCalculo, blocoBateria, blocoRaciocinio, blocoGoniometria, blocoComparacoes, prep, avisoApp, unidRep } from "../laudo.js";
import * as C from "../motor/conteudo.js";
import { pontosNoQuadro, quadroNoTempo, analisarVideo } from "../analise.js";
import { esqueleto, borrarRosto, pxTela, marcadores, simboloCM } from "../desenho.js";
import { statusFaixa } from "../aovivo.js";
import { montar, serieTempo, linhaApoios } from "../graficos.js";
import { centroMassa, tabelaCM } from "../motor/ciclo.js";
import { abrirVideo, buscar } from "../rastreio.js";
import { video as catVideo } from "../catalogo.js";
import { Relogio } from "../relogio.js";

const COR_ST = { ok: "#3E9A45", atencao: "#C98A00", alterado: "#D23B3B", info: "#283727" };
const ROT_ST = { ok: "ok", atencao: "atenção", alterado: "alterado", info: "" };

// painel desenhado no canvas (replay e vídeo exportado)
function painelQuadro(ctx, rec, i, { fonte = null } = {}) {
  const series = rec.replay?.series || [];
  const reps = rec.resultado.reps || [];
  const W = ctx.canvas.width, fs = fonte || Math.max(14, Math.round(W / 48)), pad = fs * 0.6;
  const linhas = [];
  const r = reps.find(r => i >= r.ini && i <= r.fim);
  const [sing] = unidRep(rec.resultado);
  if (r) linhas.push([`${cap(sing)} ${r.n}${r.lado ? ` · ${r.lado === "D" ? "direita" : "esquerda"}` : ""} · nota ${r.nota ?? "—"}`, "info"]);
  for (const s of series.slice(0, 4)) {
    const v = s.serie[i];
    if (v === null || v === undefined) continue;
    const st = statusFaixa(v, s.faixas);
    linhas.push([`${s.rotulo}: ${f(v, 0)}${s.unid === "°" || s.unid === "%" ? s.unid : ` ${s.unid}`}${ROT_ST[st] ? ` · ${ROT_ST[st]}` : ""}`, st]);
  }
  if (!linhas.length) return;
  ctx.save();
  ctx.font = `600 ${fs}px Archivo, system-ui, sans-serif`;
  const w = Math.max(...linhas.map(l => ctx.measureText(l[0]).width)) + pad * 2 + fs;
  const h = linhas.length * fs * 1.45 + pad * 1.2;
  ctx.fillStyle = "rgba(20,26,20,.78)";
  ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(pad, pad, w, h, fs * 0.5); else ctx.rect(pad, pad, w, h); ctx.fill();
  linhas.forEach(([txt, st], k) => {
    const y = pad + pad * 0.6 + fs * 1.45 * k + fs * 0.75;
    ctx.fillStyle = COR_ST[st] || "#fff";
    ctx.beginPath(); ctx.arc(pad * 2 + fs * 0.3, y, fs * 0.3, 0, 2 * Math.PI); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.textBaseline = "middle";
    ctx.fillText(txt, pad * 2 + fs, y + 1);
  });
  ctx.restore();
}

// marcha e corrida: centro de massa de cada quadro do replay (com cache) e o rastro dos últimos 0,6 s
function cmReplay(R, C) {
  const T = tabelaCM(C?.sexo_cm), memo = new Map(), n = Math.max(2, Math.round(0.6 / (R?.passo || 1 / 30)));
  const de = i => {
    if (!memo.has(i)) { const p = pontosNoQuadro(R, i); memo.set(i, p ? centroMassa(p, C?.sexo_cm, T) : [NaN, NaN]); }
    return memo.get(i);
  };
  return { de, rastro: i => { const o = []; for (let k = Math.max(0, i - n); k <= i; k++) o.push(de(k)); return o; } };
}
// marcadores biomecânicos (nomes só com o vídeo parado) e o centro de massa por cima do esqueleto claro
function desenharCiclo(ctx, pts, C, CM, i, { e, k = 1, nomes = false, espessura = null } = {}) {
  esqueleto(ctx, pts, { esc: e, espessura, alfa: 0.35 });
  marcadores(ctx, pts, { esc: e, vista: C.vista, perto: C.lado_perto, direcao: C.direcao || 1, nomes, fonte: Math.round(12 * k), raio: Math.max(3, 4.5 * k) });
  simboloCM(ctx, CM.de(i), { esc: e, raio: Math.max(5, 7 * k), rastro: CM.rastro(i) });
}

export async function resultado(el, p) {
  const rec = await db.avaliacao(p.id);
  if (!rec) throw new Error("avaliação não encontrada");
  if (rec.tipo === "livre") return (await import("./livre.js")).resultadoLivre(el, rec);
  if (rec.tipo === "mao") return (await import("./mao.js")).resultadoMao(el, rec);
  if (rec.tipo === "condicao") { location.replace(`#/clinica/${encodeURIComponent(rec.id)}`); return; }
  if (rec.tipo === "questionario") { location.replace(`#/questionario/${encodeURIComponent(rec.teste)}?p=${encodeURIComponent(rec.paciente)}&editar=${encodeURIComponent(rec.id)}`); return; }
  const x = await db.paciente(rec.paciente);
  const nome = nomeRec(rec);
  const sub = `${esc(x?.nome || "")} · ${dataBR(rec.data)} · ${horaBR(rec.criado)}${rec.tipo === "video" ? ` · ${{ camera: "câmera ao vivo", exemplo: "exemplo (poses sintéticas)" }[rec.origem] || "vídeo enviado"} · vista ${esc(rec.resultado.vista)}` : ""}`;
  const acoes = `<a class="botao prim" href="#/laudo/${esc(rec.paciente)}/${esc(rec.data)}">Laudo da sessão</a><a class="botao sec" href="#/paciente/${esc(rec.paciente)}">Paciente</a>`;
  const Cc = rec.tipo === "video" ? rec.resultado?.ciclo : null;
  const chkMarc = Cc ? `<label class="check" style="margin:0"><input type="checkbox" id="marc" checked><span>Marcadores e centro de massa</span></label>` : "";
  const boxApoios = Cc && (Cc.apoios?.E?.length || Cc.apoios?.D?.length) ? `<div class="apoios-vid"><p class="nota">Apoio de cada pé ao longo do vídeo · toque para ir ao momento</p><div id="apoios"></div></div>` : "";
  el.innerHTML = `${abre({ titulo: nome, sub, volta: [`#/paciente/${rec.paciente}`, x?.nome || "Paciente"], acoes })}<section class="band"><div class="miolo" id="corpo"></div></section>`;
  const corpo = $("#corpo", el);
  const D = new Doc();
  let limpar = null;
  if (rec.tipo === "video") {
    const url = rec.video ? await db.urlArquivo(rec.video) : null;
    if (url) {
      corpo.insertAdjacentHTML("beforeend", `<div class="palco"><div><div class="tela-video" id="tv"><video id="v" src="${url}" playsinline controls preload="auto"></video><canvas id="c" width="16" height="9"></canvas></div>
        <div class="controles"><div class="seg" role="group" aria-label="Velocidade">${[0.25, 0.5, 1].map(s => `<button type="button" data-vel="${s}" aria-pressed="${s === 1}">${f(s, 2)}×</button>`).join("")}</div>
        <button class="pequeno" id="volta1" type="button" aria-label="Quadro anterior">◀ quadro</button><button class="pequeno" id="vai1" type="button" aria-label="Próximo quadro">quadro ▶</button>
        <label class="check" style="margin:0"><input type="checkbox" id="esq" checked><span>Esqueleto e valores</span></label>${chkMarc}</div>${boxApoios}
        <div class="botoes" style="margin-top:10px"><button class="pequeno" id="gonio" type="button">Goniômetro neste quadro</button><a class="botao pequeno" href="#/comparar?p=${esc(rec.paciente)}&a=${esc(rec.id)}">Comparar com outro vídeo</a></div></div>
        <aside class="painel"><div><b>Resumo</b><p>${esc(resumoRec(rec))}</p></div><div id="grafs"></div>
        <div class="botoes"><button id="exportar" class="pequeno">Baixar vídeo anotado</button><button id="baixar-orig" class="pequeno">Baixar vídeo original</button></div><div id="exp"></div></aside></div>`);
      limpar = ligarReplay(corpo, rec);
    } else if (rec.replay?.xy) {
      // sem vídeo (exemplo ou backup sem vídeos): replay só do esqueleto
      const R = rec.replay, relogio = new Relogio(R);
      corpo.insertAdjacentHTML("beforeend", `<div class="palco"><div><div class="tela-video so-esqueleto" id="tv"><canvas id="c" width="${R.w}" height="${R.h}"></canvas></div>
        <div class="controles"><button class="pequeno prim" id="tocar" type="button">Tocar</button><input type="range" id="tempo" min="0" max="${relogio.duration.toFixed(3)}" step="0.001" value="0" aria-label="Momento do movimento">
        <div class="seg" role="group" aria-label="Velocidade">${[0.25, 0.5, 1].map(s => `<button type="button" data-vel="${s}" aria-pressed="${s === 1}">${f(s, 2)}×</button>`).join("")}</div>
        <button class="pequeno" id="volta1" type="button" aria-label="Quadro anterior">◀ quadro</button><button class="pequeno" id="vai1" type="button" aria-label="Próximo quadro">quadro ▶</button>${chkMarc}</div>${boxApoios}
        <div class="botoes" style="margin-top:10px"><button class="pequeno" id="gonio" type="button">Goniômetro neste quadro</button><a class="botao pequeno" href="#/comparar?p=${esc(rec.paciente)}&a=${esc(rec.id)}">Comparar com outro vídeo</a></div>
        <p class="nota">${rec.exemplo ? "Exemplo com poses sintéticas: não há vídeo, só o esqueleto que o motor analisou." : "O vídeo desta avaliação ficou no aparelho onde foi gravado (para vê-lo aqui, ligue “Guardar também os vídeos na nuvem” em Ajustes naquele aparelho). Abaixo, só o esqueleto."}</p></div>
        <aside class="painel"><div><b>Resumo</b><p>${esc(resumoRec(rec))}</p></div><div id="grafs"></div></aside></div>`);
      limpar = ligarReplay(corpo, rec, relogio);
      corpo._relogio = relogio;
    } else corpo.insertAdjacentHTML("beforeend", `<p class="nota">O vídeo desta avaliação ficou no aparelho onde foi gravado (para vê-lo aqui, ligue “Guardar também os vídeos na nuvem” em Ajustes naquele aparelho).</p>`);
    D.add(`<div class="doc so-relatorio">`);
    const imgs = await imagensDe(rec);
    blocoVideo(D, rec, imgs, { titulo: false });
    if ((rec.goniometria || []).length) {
      blocoGoniometria(D, rec, imgs);
      D.add(`<div class="botoes so-tela">${rec.goniometria.map((g, k) => `<a class="botao pequeno" href="#/goniometro?a=${esc(rec.id)}&g=${k}">Editar a imagem ${k + 1}</a><button class="pequeno perigo" data-apagar-g="${k}" type="button">Tirar a imagem ${k + 1}</button>`).join("")}</div>`);
    }
    if ((rec.comparacoes || []).length) {
      blocoComparacoes(D, rec, imgs);
      D.add(`<div class="botoes so-tela">${rec.comparacoes.map((c, k) => `<button class="pequeno perigo" data-apagar-c="${k}" type="button">Tirar a comparação ${rec.comparacoes.length > 1 ? k + 1 : ""}</button>`).join("")}</div>`);
    }
    const rac = C.raciocinio([prep(rec)]);
    blocoRaciocinio(D, rac);
    D.add(`</div>`);
  } else if (rec.tipo === "calculo") {
    D.add(`<div class="doc">`);
    blocoCalculo(D, rec, { titulo: false });
    if ((rec.anexos || []).length) D.add(`<p class="nota">${rec.anexos.length === 1 ? "PDF anexado" : "PDFs anexados"}: ${rec.anexos.map(a => `<a href="#" data-anexo="${esc(a.id)}">${esc(a.nome || "relatório.pdf")}</a>`).join(", ")}</p>`);
    const rac = C.raciocinio([prep(rec)]);
    blocoRaciocinio(D, rac);
    D.add(`<details><summary>Valores digitados</summary><pre class="nota">${esc(JSON.stringify(rec.resultado.dados, null, 1))}</pre></details></div>`);
  } else {
    D.add(`<div class="doc">`);
    blocoBateria(D, rec.resultado, { titulo: false });
    D.add(`<p><a class="botao prim" href="#/relatorio-bateria/${esc(rec.id)}">Relatório completo da bateria</a></p></div>`);
  }
  const box = document.createElement("div");
  corpo.append(box);
  D.montar(box);
  for (const a of $$("[data-anexo]", box)) a.onclick = async ev => {
    ev.preventDefault();
    const u = await db.urlArquivo(a.dataset.anexo).catch(() => null);
    if (!u) { avisar("O PDF não está neste aparelho nem na nuvem.", "erro"); return; }
    if (!window.open(u, "_blank")) location.href = u;
  };
  const gb = $("#gonio", corpo);
  if (gb) gb.onclick = () => {
    const v = corpo._relogio || $("#v", corpo);
    location.hash = `#/goniometro?p=${encodeURIComponent(rec.paciente)}&a=${encodeURIComponent(rec.id)}&t=${(v?.currentTime || 0).toFixed(3)}`;
  };
  for (const b of $$("[data-apagar-c]", box)) b.onclick = async () => {
    if (!confirm("Tirar esta imagem lado a lado?")) return;
    const [c] = rec.comparacoes.splice(Number(b.dataset.apagarC), 1);
    await db.salvarAvaliacao(rec);
    await db.apagarArquivo(c?.imagem);
    location.hash = `#/resultado/${rec.id}?v=${Date.now()}`;
  };
  for (const b of $$("[data-apagar-g]", box)) b.onclick = async () => {
    if (!confirm("Tirar esta imagem e as medidas do goniômetro?")) return;
    const [g] = rec.goniometria.splice(Number(b.dataset.apagarG), 1);
    await db.salvarAvaliacao(rec);
    await db.apagarArquivo(g?.imagem);
    location.hash = `#/resultado/${rec.id}?v=${Date.now()}`;
  };
  corpo.insertAdjacentHTML("beforeend", `<section class="so-tela"><h2>Mais opções</h2><div class="botoes">
    ${rec.tipo === "video" && rec.video ? `<button id="refazer">Analisar de novo com outras opções</button>` : ""}
    ${rec.tipo === "calculo" ? `<a class="botao" href="${rec.resultado.teste === "forca" ? `#/forca?p=${esc(rec.paciente)}&editar=${esc(rec.id)}` : `#/medidas/${esc(rec.resultado.teste)}?p=${esc(rec.paciente)}&editar=${esc(rec.id)}`}">Corrigir valores</a>` : ""}
    <button class="perigo" id="apagar">Apagar esta avaliação</button></div><div id="refazer-box"></div></section>`);
  $("#apagar", corpo).onclick = async () => {
    if (!confirm("Apagar esta avaliação (e o vídeo, se houver)?")) return;
    await db.apagarAvaliacao(rec.id);
    avisar("Avaliação apagada.");
    location.hash = `#/paciente/${rec.paciente}`;
  };
  const rf = $("#refazer", corpo);
  if (rf) rf.onclick = () => formRefazer($("#refazer-box", corpo), rec, x);
  return () => limpar?.();
}

const imagensDe = rec => db.urlsArquivos(db.imagensDe(rec));

// ------------------------------------------------------------------ replay
function ligarReplay(raiz, rec, relogio = null) {
  const v = relogio || $("#v", raiz), cv = $("#c", raiz), ctx = cv.getContext("2d"), R = rec.replay;
  let mostrar = true, vivo = true;
  const C = rec.resultado?.ciclo, CM = C && R ? cmReplay(R, C) : null;
  let marc = !!CM, gA = null;
  const rng = $("#tempo", raiz), tocar = $("#tocar", raiz);
  const pintar = () => {
    if (!vivo) return;
    if (cv.width !== v.videoWidth || cv.height !== v.videoHeight) { cv.width = v.videoWidth || 16; cv.height = v.videoHeight || 9; }
    if (relogio) {
      const g = ctx.createLinearGradient(0, 0, 0, cv.height);
      g.addColorStop(0, "#33452f"); g.addColorStop(1, "#1c261b");
      ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height);
    } else ctx.clearRect(0, 0, cv.width, cv.height);
    if (!R) return;
    const t = v.currentTime;
    gA?.marcar((t - (R.desloc || 0)) / (R.passo || 1 / 30) / (R.fps || 30));
    if (rng && document.activeElement !== rng) rng.value = String(t);
    if (!mostrar) return;
    const i = quadroNoTempo(R, t);
    const pts = pontosNoQuadro(R, i);
    const naTela = pxTela(cv), e = cv.width / R.w, espessura = Math.max(2, 3 * naTela);
    if (pts) {
      if (marc) desenharCiclo(ctx, pts, C, CM, i, { e, k: naTela, nomes: v.paused, espessura });
      else esqueleto(ctx, pts, { esc: e, espessura });
    }
    painelQuadro(ctx, rec, i, { fonte: 13 * naTela });
  };
  const laco = () => { if (!vivo) return; pintar(); if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(laco); else requestAnimationFrame(laco); };
  v.addEventListener("loadeddata", pintar);
  v.addEventListener("seeked", pintar);
  v.addEventListener("pause", pintar);
  laco();
  if (rng) rng.oninput = () => { v.pause(); v.currentTime = Number(rng.value); };
  if (tocar) {
    tocar.onclick = () => (v.paused ? v.play() : v.pause());
    v.addEventListener("play", () => { tocar.textContent = "Pausar"; });
    v.addEventListener("pause", () => { tocar.textContent = "Tocar"; });
  }
  for (const b of $$("[data-vel]", raiz)) b.onclick = () => { v.playbackRate = Number(b.dataset.vel); for (const o of $$("[data-vel]", raiz)) o.setAttribute("aria-pressed", String(o === b)); };
  const passo = d => { v.pause(); v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + d * (R?.passo || 1 / 30))); };
  $("#volta1", raiz).onclick = () => passo(-1);
  $("#vai1", raiz).onclick = () => passo(1);
  const esq = $("#esq", raiz);
  if (esq) esq.onchange = e => { mostrar = e.target.checked; pintar(); };
  const mc = $("#marc", raiz);
  if (mc) mc.onchange = e => { marc = e.target.checked && !!CM; pintar(); };
  // marcha e corrida: apoios de cada pé ao longo do vídeo; tocar leva o vídeo ao momento
  const ap = $("#apoios", raiz);
  if (ap && C && R) gA = montar(ap, linhaApoios(C.apoios, R.n, R.fps, { aoClicar: tt => { v.pause(); v.currentTime = tt * (R.passo * R.fps) + (R.desloc || 0); } }));
  // gráficos das séries; tocar leva o vídeo ao momento
  const G = $("#grafs", raiz);
  const series = R?.series || [];
  if (series.length) {
    G.innerHTML = `${series.length > 1 ? `<label for="serie">Série</label><select id="serie">${series.map((s, k) => `<option value="${k}">${esc(s.rotulo)}</option>`).join("")}</select>` : `<b>${esc(series[0].rotulo)}</b>`}<div id="g1"></div><p class="nota">Toque no gráfico para ir ao momento do vídeo.</p>`;
    let g = null;
    const desenhar = k => {
      g?.parar();
      g = montar($("#g1", G), serieTempo(series[k], R.fps, rec.resultado.reps || [], { altura: 180, unidRep: unidRep(rec.resultado)[0],
        aoClicar: t => { v.pause(); v.currentTime = t * (R.passo * R.fps) + (R.desloc || 0); } }));
    };
    desenhar(0);
    const s = $("#serie", G);
    if (s) s.onchange = () => desenhar(Number(s.value));
  }
  const bo = $("#baixar-orig", raiz), ex = $("#exportar", raiz);
  if (bo) bo.onclick = async () => {
    const b = await db.arquivo(rec.video);
    if (b) baixar(b, nomeArquivo(`${rec.nome} ${rec.data}.${(b.type || "").includes("mp4") ? "mp4" : "webm"}`));
  };
  if (ex) ex.onclick = () => exportarAnotado($("#exp", raiz), rec);
  return () => { vivo = false; v.pause(); gA?.parar(); };
}

// ------------------------------------------------------------------ vídeo anotado (gravado do canvas, em tempo real)
async function exportarAnotado(box, rec) {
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
    const Cc = rec.resultado?.ciclo, CM = Cc ? cmReplay(R, Cc) : null;
    const mime = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find(m => MediaRecorder.isTypeSupported(m)) || "";
    const fluxo = c.captureStream(30);
    const mr = new MediaRecorder(fluxo, mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : undefined);
    const partes = [];
    mr.ondataavailable = ev => { if (ev.data.size) partes.push(ev.data); };
    const quadro = () => {
      ctx.drawImage(v, 0, 0, c.width, c.height);
      const i = quadroNoTempo(R, v.currentTime);
      const pts = pontosNoQuadro(R, i);
      if (pts) {
        const e = c.width / R.w;
        if (aj.desfocar) borrarRosto(ctx, pts, { esc: e });
        if (CM) desenharCiclo(ctx, pts, Cc, CM, i, { e, k: Math.max(1, c.width / 960) });
        else esqueleto(ctx, pts, { esc: e });
      }
      painelQuadro(ctx, rec, i);
      const fs = Math.max(12, Math.round(c.width / 70));
      ctx.font = `600 ${fs}px Archivo, sans-serif`; ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.textAlign = "right";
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

// ------------------------------------------------------------------ nova análise do mesmo vídeo
function formRefazer(box, rec, x) {
  const t = catVideo(rec.resultado.teste);
  const op = rec.resultado.opcoes || {};
  const s = (id, rot, ops, atual) => `<div class="campo"><label for="${id}">${rot}</label><select id="${id}">${ops.map(([v, n]) => `<option value="${esc(v)}" ${v === (atual || "") ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div>`;
  box.innerHTML = `<div class="card"><p>Roda o rastreamento de novo no vídeo guardado com o modelo completo e as opções abaixo. A avaliação atual é substituída.</p><div class="grade3">
    ${t?.variantes ? s("rvar", "Variação", t.variantes, op.variante) : ""}
    ${s("rvista", "Vista", [["", "Detectar sozinho"], ...(t?.mod.VISTAS || ["frontal", "sagital"]).map(v => [v, v])], op.vista)}
    ${t?.perna ? s("rperna", "Lado testado", [["", "Detectar sozinho"], ["D", "Direito"], ["E", "Esquerdo"]], op.perna) : ""}
    </div><button class="prim" id="rodar">Analisar de novo</button><div id="rand"></div></div>`;
  $("#rodar", box).onclick = async () => {
    const nop = {};
    for (const k of ["altura", "massa", "velocidade_esteira"]) if (op[k] !== undefined) nop[k] = op[k];
    const g = id => $(`#${id}`, box)?.value || "";
    if (g("rvar") || (t?.variantes && t.variantes[0][0])) { nop.variante = g("rvar") || t.variantes[0][0]; nop.teste_pedido = nop.variante || t.cod; }
    if (!nop.variante) delete nop.variante;
    if (g("rvista")) nop.vista = g("rvista");
    if (g("rperna")) nop.perna = g("rperna");
    const and = $("#rand", box);
    $("#rodar", box).disabled = true;
    and.innerHTML = `<div class="progresso"><b id="rf">Preparando…</b><div class="barra"><i id="rb"></i></div></div>`;
    try {
      const blob = await db.arquivo(rec.video);
      const novo = await analisarVideo({ blob, cod: rec.resultado.teste, op: nop, paciente: x, data: rec.data, origem: rec.origem, precisao: "normal",
        camLenta: op.camera_lenta || null, desfocar: rec.quadrosDesfocados !== false, nomeArquivo: rec.videoNome,
        aoProgresso: pr => { $("#rf", and).textContent = pr.fase === "rastreando" ? `Rastreando ${pr.i} de ${pr.n} quadros…` : "Analisando…"; if (pr.n) $("#rb", and).style.width = `${100 * pr.i / pr.n}%`; },
        dadosPose: null });
      await db.apagarAvaliacao(rec.id);
      avisar("Nova análise pronta.");
      location.hash = `#/resultado/${novo.id}`;
    } catch (e) {
      console.error(e);
      and.innerHTML = `<div class="erro-caixa">${esc(cap(avisoApp(e.message || String(e))))}</div>`;
      $("#rodar", box).disabled = false;
    }
  };
}
